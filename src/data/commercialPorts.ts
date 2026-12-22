/**
 * Issues #2015/#2020/#2022 — commercial store port.
 *
 * The store is the D1 half of the money path: accounts, tenant
 * settings, credit claims, and redemptions. The DO ledger
 * (mas_transactions) stays the financial audit record; this store
 * holds the operational state the payment path reads and writes
 * (coverage balances, the ads flag, redeemable claims).
 *
 * Tenancy is enforced here, not by callers: accounts carry the
 * tenant, and every read is scoped by userId, so credits,
 * subscriptions, and claims never cross tenants. Since #2219 the
 * paid routes derive the run tenant from the stored record for
 * the verified login (platform identity) and ignore any
 * client-supplied tenantId, even on mismatch — resolved identity
 * wins, so there is no mismatch refusal anymore; the port returns
 * the record and the caller uses its tenant.
 *
 * Money rules shared by both adapters (Drizzle + in-memory) live
 * in the pure helpers below so the two implementations cannot
 * drift: tier validation, credit rounding and floors, and the
 * failure messages the endpoints map to status codes.
 */
import type { CommercialAccount } from "../services/cfpayMonetization";

// Issue #3289: the segment is an explicit operator assignment
// on the account row; the single segment rules live in
// productPorts, never redeclared here.
import { assertSegment, DEFAULT_SEGMENT } from "./productPorts";
import { BusinessError } from "../outcomes/outcomeAspects";
import { vocabularyDefaults } from "../supra/supraflo/seeds/vocabulary";

export type StoreTier = "Free" | "PayPerUse" | "Subscribed";

export const VALID_TIERS: readonly StoreTier[] = ["Free", "PayPerUse", "Subscribed"];

/**
 * Issue #3827 — the user class a feature-flag grant keys on.
 *
 * Derived from the EFFECTIVE tier + the account's credit balance
 * (the same record resolveEffectiveTier reads): a Free account
 * holding credits is "free-with-credits"; a Free account with
 * none is "free". The unlimited-free grant (#3245) does NOT change
 * the class — it is an entitlement the gate reads, and pushing it
 * into the platform context is #6152's slice; a granted account
 * with zero credits is still "free" here. A negative balance (a
 * record that should never exist — credits are asserted
 * non-negative on write) reads as no credits: the class falls back
 * to "free", never to a wider grant.
 */
export type UserClass = "free" | "free-with-credits" | "pay-per-use" | "subscribed";

export function resolveUserClass(tier: StoreTier, creditsUSD: number): UserClass {
  if (tier === "Subscribed") return "subscribed";
  if (tier === "PayPerUse") return "pay-per-use";
  return creditsUSD > 0 ? "free-with-credits" : "free";
}

/**
 * Who granted a stored Subscribed tier. "operator" = a store
 * operator set it (survives a lapsed subscription); "subscription"
 * = a purchase set it (confers nothing once every subscription
 * row has expired — see resolveEffectiveTier). NULL on
 * pre-0008 rows reads as "operator".
 */
export type TierSource = "operator" | "subscription";

/**
 * Issue #3245 (slice 1 of #3241) — unlimited-free grant for an
 * approved account. An operator-granted, account-level entitlement:
 * a granted account runs any screener family, manual or scheduled
 * (including recurring), free and unlimited, at price 0, with no
 * checkout and no credit/included-run deduction. The grant is
 * stored on the commercial account row (migration 0040) so the
 * gate reads it from the same record as tier/credits. `expiresAtMs`
 * null = no expiry; a grant whose expiry has passed lapses to the
 * normal gate. `grantedBy` is the session-verified operator login
 * that wrote it (the route sets it, never the client).
 */
export interface UnlimitedFreeGrant {
  grantedBy: string;
  reason: string;
  expiresAtMs: number | null;
}

/** A grant is live only while it exists and its expiry (if any) is in the future. */
export function isUnlimitedFreeGrantActive(
  grant: UnlimitedFreeGrant | null | undefined,
  nowMs: number,
): boolean {
  if (!grant) return false;
  return grant.expiresAtMs === null || grant.expiresAtMs > nowMs;
}

/**
 * Validate a grant object. The route passes the session-verified
 * operator login as grantedBy; a missing/blank grantedBy or reason,
 * or a non-null expiry that is not a finite positive epoch-ms,
 * throws (the route maps it to 400). Null is never valid here —
 * null means "revoke", handled by the upsert, not by this helper.
 */
export function assertUnlimitedFreeGrant(value: unknown): UnlimitedFreeGrant {
  if (typeof value !== "object" || value === null) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  const grant = value as Record<string, unknown>;
  const grantedBy = typeof grant.grantedBy === "string" ? grant.grantedBy.trim() : "";
  if (!grantedBy) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  const reason = typeof grant.reason === "string" ? grant.reason.trim() : "";
  if (!reason) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  const expiresAtMs = grant.expiresAtMs;
  if (
    expiresAtMs !== null &&
    (typeof expiresAtMs !== "number" || !Number.isFinite(expiresAtMs) || expiresAtMs <= 0)
  ) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  return { grantedBy, reason, expiresAtMs: expiresAtMs as number | null };
}

/**
 * Resolve a grant update for an upsert. `undefined` preserves the
 * stored grant (an upsert that says nothing about the grant changes
 * nothing); explicit `null` revokes it; an object grants it.
 * Anything else throws. The adapters share this so the two
 * implementations cannot drift on preserve-vs-revoke semantics.
 */
export function resolveUnlimitedFreeGrantUpdate(
  input: unknown,
  existing: UnlimitedFreeGrant | null | undefined,
): UnlimitedFreeGrant | null {
  if (input === undefined) return existing ?? null;
  if (input === null) return null;
  return assertUnlimitedFreeGrant(input);
}

export interface CommercialAccountRecord {
  id: string;
  tenantId: string;
  tier: StoreTier;
  tierSource?: TierSource | null;
  creditsUSD: number;
  includedRuns: number;
  /** Issue #3245: operator-granted unlimited-free entitlement (null = none). */
  unlimitedFreeGrant?: UnlimitedFreeGrant | null;
  /**
   * Issue #3289 — the account's segment (market), an explicit
   * operator assignment, default "default". The gate resolves
   * prices for this segment; the segment always derives from
   * the verified account row, never from a client claim.
   * Optional on the record so pre-0058 rows (no column) read
   * as the default; adapters map it to "default" when absent.
   */
  segment?: string;
  updatedAtMs: number;
}

export interface TenantSettingsRecord {
  tenantId: string;
  adsEnabled: boolean;
  updatedAtMs: number;
  /**
   * Issue #2481: per-tenant auto-refresh switch. Absent row = OFF.
   * Defaults are applied by the adapters, not by callers.
   */
  autoRefreshEnabled: boolean;
  /** Issue #2481: auto-refresh cadence in seconds. Absent row = 15. */
  autoRefreshIntervalS: number;
  /** Per-tenant data-provider selection. Absent row = alpaca (DEFAULT_TENANT_PROVIDERS, #3990). */
  dataProviderId: string;
  /** Per-tenant broker selection. Absent row = alpaca (DEFAULT_TENANT_PROVIDERS, #3812/#3937). */
  brokerId: string;
  /**
   * Issue #5423 (#3515 S4): per-step timeout for the MAS turn
   * loop, in milliseconds. Null = UNCONFIGURED — the turn refuses
   * (named refusal) instead of running unbounded. Adapters apply
   * NO default: the absent value is meaningful, not a gap.
   */
  turnStepTimeoutMs: number | null;
  /**
   * Issue #5425 (#3515 S5): the #3515 SLO thresholds for this
   * tenant. Null = UNCONFIGURED — the SLO reports
   * "unconfigured" and claims no compliance instead of
   * evaluating against an invented number. Adapters apply NO
   * default: the absent value is meaningful, not a gap.
   */
  sloUptimeTargetRatio: number | null;
  /** Issue #5425 (#3515 S5): P95 API latency max, in milliseconds. Null = UNCONFIGURED. */
  sloP95LatencyMaxMs: number | null;
}

/** Issue #2481: the auto-refresh half of a tenant settings row. */
export interface TenantAutoRefresh {
  enabled: boolean;
  intervalS: number;
}

/** Issue #2481: defaults for a tenant with no settings row. */
export const DEFAULT_TENANT_AUTO_REFRESH: TenantAutoRefresh = {
  enabled: false,
  intervalS: 15,
};

/** Per-tenant data-provider / broker selections. */
export interface TenantProviders {
  dataProviderId: string;
  brokerId: string;
}

/**
 * Defaults for a tenant with no settings row. Issue #3812 (owner rule on
 * #3451): the platform's default BROKER is Alpaca, in paper mode. Issue
 * #3990 moves the data provider to Alpaca as well, so the pair is one
 * provider on both axes: the Alpaca data adapter now declares and serves
 * optionsChains (the repo's own Alpaca options read path), which is what
 * the options gate requires — a default tenant's chains no longer depend
 * on E*TRADE data, and no tenant silently mixes two firms' data and money
 * paths. Fundamentals for an Alpaca-default tenant come from Yahoo by
 * design (ADR 0019; the registry's fundamentals route is Yahoo).
 * Paper is not stored here: it is the mode default (TEST) applied by the
 * trade-environment resolver, so live remains an explicit act.
 *
 * Issue #5516: the two ids are read through to the one externalized block
 * (`config/vocabulary.json` → `provider` / `broker`) on every access, so a
 * config change moves them and this is not a second default table.
 */
export const DEFAULT_TENANT_PROVIDERS: TenantProviders = {
  get dataProviderId() {
    return vocabularyDefaults().provider;
  },
  get brokerId() {
    return vocabularyDefaults().broker;
  },
};

export interface CreditClaimRecord {
  creditRunId: string;
  userId: string;
  family: string;
  amountUSD: number;
  /**
   * Issue #3289 — per-charge recording (§3.9): the product and
   * version whose charge this credit replaces, and the price
   * that was charged. Null on legacy rows (written before
   * 0058); the redemption journal mapping reads them when
   * present.
   */
  productId?: string | null;
  versionId?: string | null;
  priceUSD?: number | null;
  createdAtMs: number;
}

export interface CreditRedemptionRecord {
  creditRunId: string;
  redeemedByRunId: string;
  redeemedAtMs: number;
}

/**
 * Issue #2137 (checkout follow-ups): who submitted a paid run.
 * Recorded by the submit route at submission time, from the
 * verified session login — never from a caller claim — so the
 * submission-status read can enforce ownership instead of
 * trusting that a workflowId is unguessable. One row per
 * submission; workflowId is the primary key because the status
 * read is keyed by it. For the payment path the workflowId is
 * the runRequestId (the binding creates the instance with
 * id = runRequestId); for a credit-redeemed run it is the
 * screener workflow id the submit route returns.
 */
export interface PaidSubmissionRecord {
  workflowId: string;
  userId: string;
  runRequestId: string;
  createdAtMs: number;
}

export function assertStoreTier(tier: unknown): StoreTier {
  if (tier !== "Free" && tier !== "PayPerUse" && tier !== "Subscribed") {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  return tier;
}

/** Money is stored to the cent; anything finer is a caller bug, not a rounding policy. */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function assertNonNegativeCredits(creditsUSD: unknown): number {
  const value = Number(creditsUSD);
  if (!Number.isFinite(value) || value < 0) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  return round2(value);
}

export function assertIncludedRuns(includedRuns: unknown): number {
  const value = Number(includedRuns);
  if (!Number.isFinite(value) || value < 0) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  return Math.floor(value);
}

/**
 * Map a store record to the payment gate's account shape. A missing
 * record is a Free account with no balance — Free is implicit
 * (#1076), never a stored row the caller must create first.
 */
export function toCommercialAccount(
  userId: string,
  record: CommercialAccountRecord | null,
  email: string,
  fallbackTenantId: string,
): CommercialAccount {
  if (!record) {
    return {
      userId,
      email,
      tenantId: fallbackTenantId,
      tier: "Free",
      creditsUSD: 0,
      includedRunsRemaining: 0,
      // Issue #3289: no account row = the default segment.
      segment: DEFAULT_SEGMENT,
    };
  }
  return {
    userId,
    email,
    tenantId: record.tenantId,
    tier: record.tier,
    creditsUSD: record.creditsUSD,
    includedRunsRemaining: record.includedRuns,
    // Issue #3245: the grant rides on the resolved account so the
    // gate sees it without a second store read. The gate, not this
    // mapping, decides whether it is live at run time (expiry).
    unlimitedFreeGrant: record.unlimitedFreeGrant ?? null,
    // Issue #3289: the segment rides on the resolved account so
    // the gate prices for the customer's segment without a
    // second store read. Pre-0058 rows read as the default.
    segment: record.segment ?? DEFAULT_SEGMENT,
  };
}

export interface CommercialStore {
  getAccount(userId: string): Promise<CommercialAccountRecord | null>;
  upsertAccount(input: {
    userId: string;
    tenantId: string;
    tier: unknown;
    tierSource?: unknown;
    creditsUSD?: unknown;
    includedRuns?: unknown;
    /**
     * Issue #3245: undefined preserves the stored grant, null
     * revokes it, an object grants it (see
     * resolveUnlimitedFreeGrantUpdate).
     */
    unlimitedFreeGrant?: unknown;
  }): Promise<CommercialAccountRecord>;
  adjustCredits(userId: string, deltaUSD: number): Promise<CommercialAccountRecord>;
  consumeIncludedRun(userId: string): Promise<CommercialAccountRecord>;
  consumeCredits(userId: string, amountUSD: number): Promise<CommercialAccountRecord>;
  /** Issue #3289 — set an account's segment (operator act, audited by the route). */
  setAccountSegment(userId: string, segment: string): Promise<CommercialAccountRecord>;
  getTenantAdsEnabled(tenantId: string): Promise<boolean>;
  setTenantAdsEnabled(tenantId: string, adsEnabled: boolean): Promise<TenantSettingsRecord>;
  /** Issue #2481: per-tenant auto-refresh switch (absent row = OFF). */
  getTenantAutoRefresh(tenantId: string): Promise<TenantAutoRefresh>;
  setTenantAutoRefresh(
    tenantId: string,
    autoRefresh: TenantAutoRefresh,
  ): Promise<TenantSettingsRecord>;
  getTenantProviders(tenantId: string): Promise<TenantProviders>;
  /**
   * The tenant's STORED broker selection, or null when no broker
   * selection is stored (no settings row, or a row whose brokerId
   * is empty). Unlike getTenantProviders this applies NO default:
   * the absent-row default is a getTenantProviders behavior
   * for its existing consumers, and callers whose absent-selection
   * default differs (the Stock Copilot, #3451: no selection ⇒
   * alpaca) must be able to tell "no selection stored" apart from
   * an explicitly stored etrade selection.
   */
  getTenantBrokerSelection(tenantId: string): Promise<string | null>;
  /**
   * Issue #2373 (S1b, F9) — the tenant's STORED data-provider
   * selection, or null when no data-provider selection is stored
   * (no settings row, or a row whose dataProviderId is empty).
   * The mirror of getTenantBrokerSelection: getTenantProviders
   * applies the platform default, so a caller that must tell
   * "no selection stored" apart from an explicitly stored one
   * (the paid seam's provider-mismatch refusal must not refuse
   * an unconfigured tenant) reads through here instead.
   */
  getTenantDataProviderSelection(tenantId: string): Promise<string | null>;
  setTenantProviders(
    tenantId: string,
    providers: TenantProviders,
  ): Promise<TenantSettingsRecord>;
  /**
   * Issue #5423 (#3515 S4): the tenant's STORED per-step timeout
   * for the MAS turn loop, in milliseconds — or null when no
   * timeout is configured (no settings row, or a row whose
   * turnStepTimeoutMs is null). Applies NO default: null is the
   * unconfigured state, and the turn refuses (named refusal)
   * rather than running unbounded.
   */
  getTenantTurnStepTimeoutMs(tenantId: string): Promise<number | null>;
  /** Issue #5423 (#3515 S4): store the tenant's per-step timeout (ms). */
  setTenantTurnStepTimeoutMs(
    tenantId: string,
    timeoutMs: number,
  ): Promise<TenantSettingsRecord>;
  /**
   * Issue #5425 (#3515 S5): the tenant's STORED uptime target
   * ratio for the API uptime SLO — or null when no target is
   * configured (no settings row, or a row whose
   * sloUptimeTargetRatio is null). Applies NO default: null is
   * the unconfigured state, and the SLO reports "unconfigured"
   * rather than evaluating against an invented number.
   */
  getTenantSloUptimeTargetRatio(tenantId: string): Promise<number | null>;
  /** Issue #5425 (#3515 S5): store the tenant's uptime target ratio. */
  setTenantSloUptimeTargetRatio(
    tenantId: string,
    targetRatio: number,
  ): Promise<TenantSettingsRecord>;
  /**
   * Issue #5425 (#3515 S5): the tenant's STORED P95 API latency
   * max (ms) — or null when no max is configured. Applies NO
   * default: null is the unconfigured state.
   */
  getTenantSloP95LatencyMaxMs(tenantId: string): Promise<number | null>;
  /** Issue #5425 (#3515 S5): store the tenant's P95 API latency max (ms). */
  setTenantSloP95LatencyMaxMs(
    tenantId: string,
    maxMs: number,
  ): Promise<TenantSettingsRecord>;
  /** Idempotent: re-recording the same claim is a no-op (the DO ledger row is the audit). Issue #3289: the optional productId/versionId/priceUSD record which charge the credit replaces (§3.9). */
  recordCreditClaim(claim: {
    creditRunId: string;
    userId: string;
    family: string;
    amountUSD: number;
    productId?: string | null;
    versionId?: string | null;
    priceUSD?: number | null;
  }): Promise<CreditClaimRecord>;
  /** Oldest unredeemed claim for the family, FIFO by creation. Issue #3289: carries the per-charge recording fields when the claim has them. */
  findUnredeemedCredit(
    userId: string,
    family: string,
  ): Promise<{
    creditRunId: string;
    amountUSD: number;
    productId?: string | null;
    versionId?: string | null;
    priceUSD?: number | null;
  } | null>;
  /** The atomic claim: throws /already redeemed/ on replay. */
  redeemCredit(creditRunId: string, redeemedByRunId: string): Promise<CreditRedemptionRecord>;
  /**
   * Record who submitted a paid run. Idempotent on workflowId:
   * the FIRST record wins, so a re-record (retry, replay) can
   * never steal ownership from the original submitter.
   */
  recordPaidSubmission(input: {
    workflowId: string;
    userId: string;
    runRequestId: string;
  }): Promise<PaidSubmissionRecord>;
  /** The submission that owns this workflowId, or null when unknown. */
  getPaidSubmission(workflowId: string): Promise<PaidSubmissionRecord | null>;
}
