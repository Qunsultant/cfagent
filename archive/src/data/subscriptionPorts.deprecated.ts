/** @deprecated superseded-by: src/supra/suprasub/ports/subscriptionPorts.ts (#7665 residency slice 2; consumers import @supra/sub; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issues #2020/#2127 — subscription store port.
 *
 * A subscription is a paid-through period, not a provider-managed
 * recurring billing object: cfpay is one-time-only and no provider
 * subscription API exists in-repo, so renewal is repurchase before
 * expiry (a repurchase stacks from the latest periodEnd, so no
 * paid time is lost). Provider-managed auto-renewal is NOT claimed
 * here and is a separate future slice.
 *
 * Tier model: the stored account tier is the operator-managed
 * BASELINE (Free / PayPerUse / operator-granted Subscribed). A
 * subscription is an overlay: while any subscription row is
 * unexpired, the effective tier is Subscribed regardless of the
 * stored tier. When the overlay lapses, the effective tier falls
 * back to the stored baseline — except a stored Subscribed tier
 * that was itself granted by a subscription (tierSource
 * "subscription") falls back to Free, because there is no
 * operator grant behind it. tierSource is what makes an
 * operator grant survive a lapsed subscription, and what makes a
 * lapsed subscription stop conferring Subscribed. There is no
 * background sweeper and no cron: every read computes the
 * effective tier from the rows and the clock.
 *
 * Money rules shared by both adapters live in the pure helpers
 * below so the two implementations cannot drift.
 */
import type { StoreTier, TierSource } from "./commercialPorts";
export type { TierSource };

// Issue #3289: the version fields live on the plan record —
// a plan row IS a version. The resolver and the segment rules
// are the single definitions in productPorts, never redeclared.
import {
  assertSegment,
  assertVersionBillingPeriod,
  DEFAULT_SEGMENT,
  deriveBillingPeriod,
  subscriptionProductIdForName,
  type BillingPeriod,
} from "./productPorts";
export type { BillingPeriod };

// Issue #3357: the outcome catalog resolver (static JSON, no I/O) so the
// approval asserts below throw typed, catalog-coded outcomes, never raw.
import { BusinessError } from "../outcomes/outcomeAspects";

export type SubscriptionStatus = "active" | "canceled";

export type PlanPriceApprovalStatus = "proposed" | "approved";

export interface SubscriptionPlanRecord {
  id: string;
  name: string;
  priceUSD: number;
  periodDays: number;
  includedRuns: number;
  /**
   * Issue #3243 — trial length in days, OPERATOR DATA. Null
   * (or absent on pre-0041 rows) means the plan offers no
   * trial. No trial length is hardcoded in code.
   */
  trialDays: number | null;
  /**
   * Issue #3357 — price approval, mirroring the #2547 catalogue
   * discipline (the catalogue gate never covered plan prices).
   * A plan is PROPOSED from the moment it is created until an
   * operator approves it through POST /plans/approve. Only an
   * APPROVED plan may be charged: every charging path refuses an
   * unapproved plan. Pre-0046 rows are grandfathered as approved
   * (the owner states today's monthly prices are approved), with
   * approvedBy/approvedAtMs null — no approval was recorded for
   * them, and none is invented.
   */
  approvalStatus: PlanPriceApprovalStatus;
  /** Login of the approving operator; null while proposed (or on grandfathered rows). */
  approvedBy: string | null;
  /** Epoch ms of the approval; null while proposed (or on grandfathered rows). */
  approvedAtMs: number | null;
  active: boolean;
  createdAtMs: number;
  updatedAtMs: number;
  /**
   * Issue #3289 — the plan row IS a version (migration 0058).
   * productId is the product it belongs to (derived from the
   * name when the caller does not supply it); segment is the
   * market it is sellable to (default "default"); version is
   * the per-product per-segment number from 1, server-assigned,
   * never reused, never client-supplied; effectiveFromMs /
   * effectiveToMs are the launch window (effectiveToMs null =
   * open-ended); billingPeriod is monthly|annual;
   * featuresJson is a display-only JSON array of feature
   * strings (null = none); stripePriceId is the Stripe Price
   * object for this version (null = not mapped yet).
   * approvalStatus above is per-version automatically — it
   * already lives on the row.
   */
  productId: string;
  segment: string;
  version: number;
  effectiveFromMs: number;
  effectiveToMs: number | null;
  billingPeriod: BillingPeriod;
  featuresJson: string | null;
  stripePriceId: string | null;
}

/** The approver is an audit identity: a blank approver approves nothing. */
export function assertApproverId(approverId: unknown): string {
  if (typeof approverId !== "string" || approverId.trim().length === 0) {
    throw new BusinessError("FAILURE_PLAN_APPROVAL_INVALID");
  }
  return approverId.trim();
}

/** Issue #3357: only an APPROVED plan price may be charged. */
export function isPlanPriceApproved(plan: { approvalStatus: PlanPriceApprovalStatus }): boolean {
  return plan.approvalStatus === "approved";
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  tenantId: string;
  planId: string;
  provider: string;
  providerPaymentRef: string;
  /**
   * Issue #2198 (slice 2, #2146) — native Stripe join keys, stored
   * alongside providerPaymentRef (which stays the route-minted
   * `sub-` draft id and the replay-guard key). The session id
   * alone cannot be refunded (POST /v1/refunds needs the
   * payment-intent id), so both are kept: null on pre-native
   * (cfpay-era) rows, which have neither.
   */
  stripeSessionId: string | null;
  stripePaymentIntentId: string | null;
  /**
   * Issue #2202 (implementation of design #2145) —
   * provider-managed Billing join keys. Null on
   * repurchase rows (one-time checkout, no provider
   * subscription) and on pre-Billing rows: a null
   * provider id is exactly what makes a row
   * NOT Billing-managed, so Billing webhooks (looked up
   * by provider id) can never touch a repurchase row —
   * the grandfather rule, enforced by the lookup, not
   * by a flag on the row.
   */
  providerSubscriptionId: string | null;
  /** Provider status string (Stripe: active, past_due, canceled, …); null on non-Billing rows. Recorded verbatim, never judged here. */
  providerStatus: string | null;
  status: SubscriptionStatus;
  periodStartMs: number;
  periodEndMs: number;
  canceledAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

/** One day in epoch-ms; subscription periods are whole days. */
export const MS_PER_DAY = 86_400_000;

/** Round money to the cent; anything finer is a caller bug. */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function assertPlan(input: {
  id?: unknown;
  name?: unknown;
  priceUSD?: unknown;
  periodDays?: unknown;
  includedRuns?: unknown;
  /** Issue #3243: trial length in days, operator data. Null/undefined/absent = no trial. */
  trialDays?: unknown;
}): {
  id: string;
  name: string;
  priceUSD: number;
  periodDays: number;
  includedRuns: number;
  trialDays: number | null;
} {
  const id = typeof input.id === "string" && input.id.trim() ? input.id.trim() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const priceUSD = Number(input.priceUSD);
  const periodDays = Number(input.periodDays);
  const includedRuns = Number(input.includedRuns);
  if (!name) throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  if (!Number.isFinite(priceUSD) || priceUSD <= 0) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  if (!Number.isFinite(periodDays) || periodDays < 1 || Math.floor(periodDays) !== periodDays) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  if (
    !Number.isFinite(includedRuns) ||
    includedRuns < 0 ||
    Math.floor(includedRuns) !== includedRuns
  ) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  // Trial days are optional: null/absent/undefined = no trial.
  // A present value must be a positive integer; anything else
  // (0, negative, fractional, non-numeric) is a caller bug.
  let trialDays: number | null = null;
  if (input.trialDays !== undefined && input.trialDays !== null) {
    const days = Number(input.trialDays);
    if (!Number.isFinite(days) || days < 1 || Math.floor(days) !== days) {
      throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    }
    trialDays = days;
  }
  return { id, name, priceUSD: round2(priceUSD), periodDays, includedRuns, trialDays };
}

export function assertSubscriptionStatus(status: unknown): SubscriptionStatus {
  if (status !== "active" && status !== "canceled") {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  return status;
}

/**
 * Issue #3289 — validate/normalize the optional version fields
 * of a createPlan input. The version NUMBER is never an input:
 * the adapter assigns max(existing) + 1 for the
 * product+segment. productId defaults to the name-derived
 * product, segment to "default", effectiveFromMs to now,
 * billingPeriod from periodDays, features/stripePrice to null.
 * effectiveToMs, when present, must be after effectiveFromMs.
 */
export function assertPlanVersionInput(
  input: {
    productId?: unknown;
    segment?: unknown;
    effectiveFromMs?: unknown;
    effectiveToMs?: unknown;
    billingPeriod?: unknown;
    featuresJson?: unknown;
    stripePriceId?: unknown;
  },
  planName: string,
  periodDays: number,
  nowMs: number,
): {
  productId: string;
  segment: string;
  effectiveFromMs: number;
  effectiveToMs: number | null;
  billingPeriod: BillingPeriod;
  featuresJson: string | null;
  stripePriceId: string | null;
} {
  const productId =
    typeof input.productId === "string" && input.productId.trim()
      ? input.productId.trim()
      : subscriptionProductIdForName(planName);
  const segment =
    input.segment === undefined || input.segment === null
      ? DEFAULT_SEGMENT
      : assertSegment(input.segment);
  const effectiveFromMs =
    input.effectiveFromMs === undefined || input.effectiveFromMs === null
      ? nowMs
      : Number(input.effectiveFromMs);
  if (!Number.isFinite(effectiveFromMs) || effectiveFromMs < 0) {
    throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
  }
  let effectiveToMs: number | null = null;
  if (input.effectiveToMs !== undefined && input.effectiveToMs !== null) {
    effectiveToMs = Number(input.effectiveToMs);
    if (!Number.isFinite(effectiveToMs) || effectiveToMs <= effectiveFromMs) {
      throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    }
  }
  const billingPeriod =
    input.billingPeriod === undefined || input.billingPeriod === null
      ? deriveBillingPeriod(periodDays)
      : assertVersionBillingPeriod(input.billingPeriod);
  let featuresJson: string | null = null;
  if (input.featuresJson !== undefined && input.featuresJson !== null) {
    if (Array.isArray(input.featuresJson)) {
      if (!input.featuresJson.every((f) => typeof f === "string")) {
        throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
      }
      featuresJson = JSON.stringify(input.featuresJson);
    } else if (typeof input.featuresJson === "string") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(input.featuresJson);
      } catch {
        throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
      }
      if (!Array.isArray(parsed) || !parsed.every((f) => typeof f === "string")) {
        throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
      }
      featuresJson = JSON.stringify(parsed);
    } else {
      throw new BusinessError("FAILURE_COMMERCIAL_REQUEST_INVALID"); // #5606 (G-3)
    }
  }
  const stripePriceId =
    typeof input.stripePriceId === "string" && input.stripePriceId.trim()
      ? input.stripePriceId.trim()
      : null;
  return {
    productId,
    segment,
    effectiveFromMs,
    effectiveToMs,
    billingPeriod,
    featuresJson,
    stripePriceId,
  };
}

/**
 * The effective tier at read time. An unexpired row confers
 * Subscribed even when the stored tier says otherwise (the user
 * paid through periodEnd; the operator's lever is cancellation,
 * not the tier flag). A stored Subscribed tier granted by a
 * subscription confers nothing once every row has expired — the
 * stored tier is NOT restored to a pre-subscription value by
 * magic; it falls back to Free unless an operator granted it
 * (tierSource "operator") or the stored tier is PayPerUse, which
 * survives untouched because activation never overwrites it.
 */
/**
 * Issue #3243 — is this row a trial subscription? A trial is
 * our own $0 checkout (provider "trial", no Stripe session),
 * recorded with providerStatus "trialing" — the same status
 * string Stripe uses and billingService already treats as full
 * access. The row's own status stays "active" (the
 * SubscriptionStatus union has no trialing member), so the
 * trial is identified by provider + providerStatus, never by
 * a status value the port cannot hold.
 */
export function isTrialSubscription(row: {
  provider: string;
  providerStatus: string | null;
}): boolean {
  return row.provider === "trial" && row.providerStatus === "trialing";
}

export function resolveEffectiveTier(
  account: { tier: StoreTier; tierSource?: TierSource | null } | null,
  subscriptions: Array<{ periodEndMs: number }>,
  nowMs: number,
): StoreTier {
  if (subscriptions.some((s) => s.periodEndMs > nowMs)) return "Subscribed";
  if (!account) return "Free";
  if (account.tier === "Subscribed" && (account.tierSource ?? "operator") !== "operator") {
    return "Free";
  }
  return account.tier;
}

/**
 * Issue #2660 (monetization Phase 2.5): the deactivation subscription
 * gate, pure. An unexpired ACTIVE row blocks deactivation; expired or
 * canceled rows do not. Same unexpired rule resolveEffectiveTier uses —
 * no new semantics, so the gate and the tier read can never disagree
 * about whether a subscription is live.
 */
export function hasUnexpiredSubscription(
  subscriptions: Array<{ status: SubscriptionStatus; periodEndMs: number }>,
  nowMs: number,
): boolean {
  return subscriptions.some((s) => s.status === "active" && s.periodEndMs > nowMs);
}

/**
 * Issue #2522 (slice 3, #2405 Phase 1.3): the tier transition for
 * audit payloads. Pure: both sides are the same
 * resolveEffectiveTier rule applied to the before/after rows, so
 * an audit row can state previous → new effective tier without
 * re-implementing the rule. Callers read the before rows, run
 * their mutation, read the after rows, and audit this pair.
 * Cancel-at-period-end is the unchanged case: periodEndMs is
 * untouched by cancel, so previous and new are equal — the audit
 * states the effective tier at cancel time, not a change.
 */
export function resolveTierTransition(
  previousAccount: { tier: StoreTier; tierSource?: TierSource | null } | null,
  previousSubscriptions: Array<{ periodEndMs: number }>,
  nextAccount: { tier: StoreTier; tierSource?: TierSource | null } | null,
  nextSubscriptions: Array<{ periodEndMs: number }>,
  nowMs: number,
): { previousEffectiveTier: StoreTier; newEffectiveTier: StoreTier } {
  return {
    previousEffectiveTier: resolveEffectiveTier(previousAccount, previousSubscriptions, nowMs),
    newEffectiveTier: resolveEffectiveTier(nextAccount, nextSubscriptions, nowMs),
  };
}

/** Repurchase stacking: a new period starts at the latest paid-through instant, never earlier. */
export function nextPeriodStartMs(existingPeriodEndsMs: number[], nowMs: number): number {
  return Math.max(nowMs, ...existingPeriodEndsMs);
}

/** Patch for a Billing-managed row's provider state. Every field is optional; updatedAtMs is always refreshed. Single-statement update in the D1 adapter. */
export interface ProviderBillingPatch {
  providerSubscriptionId?: string | null;
  providerStatus?: string | null;
  /** Issue #2662: operator plan change on a Billing row. */
  planId?: string;
  periodStartMs?: number;
  periodEndMs?: number;
  status?: SubscriptionStatus;
  canceledAtMs?: number | null;
}

export interface SubscriptionStore {
  /**
   * Issue #3289 — create a plan = create a version of a
   * product. The version fields are optional (see
   * assertPlanVersionInput for the defaults); the version
   * NUMBER is always server-assigned (max existing + 1 for
   * the product+segment), never client-supplied. A duplicate
   * effectiveFromMs for the product+segment throws.
   */
  createPlan(input: {
    id?: unknown;
    name?: unknown;
    priceUSD?: unknown;
    periodDays?: unknown;
    includedRuns?: unknown;
    trialDays?: unknown;
    /** Issue #3289: optional version fields (productId, segment, effectiveFromMs, effectiveToMs, billingPeriod, featuresJson, stripePriceId). */
    productId?: unknown;
    segment?: unknown;
    effectiveFromMs?: unknown;
    effectiveToMs?: unknown;
    billingPeriod?: unknown;
    featuresJson?: unknown;
    stripePriceId?: unknown;
  }): Promise<SubscriptionPlanRecord>;
  getPlan(planId: string): Promise<SubscriptionPlanRecord | null>;
  listPlans(activeOnly: boolean): Promise<SubscriptionPlanRecord[]>;
  /**
   * Issue #3289 — all versions of one product (optionally one
   * segment), oldest effective first. A plan row IS a version,
   * so this is the version-chain read for subscription
   * products.
   */
  listVersions(productId: string, segment?: string): Promise<SubscriptionPlanRecord[]>;
  /**
   * Issue #3289 — the effective version for a product+segment
   * at nowMs, via the one resolver (null when none is
   * effective). Segment is required, never defaulted here —
   * callers pass the account's segment.
   */
  getEffectiveVersion(
    productId: string,
    segment: string,
    nowMs: number,
  ): Promise<SubscriptionPlanRecord | null>;
  /**
   * Issue #3289 — the move primitive: set a subscription row's
   * planId to another version in one statement. The caller
   * (versionMoves service) validates the target is effective +
   * approved for the holder's segment and belongs to the same
   * product; this method only performs the update. Refuses a
   * missing subscription row. Follows the updateProviderBilling
   * precedent (#2662), extended from Billing rows to all rows.
   */
  moveSubscriptionToVersion(subscriptionId: string, versionId: string): Promise<SubscriptionRecord>;
  deactivatePlan(planId: string): Promise<SubscriptionPlanRecord>;
  /**
   * Issue #3357 — approve a plan's price, recording the approver
   * and the approval time. Approving a missing plan throws; a blank
   * approver approves nothing. Re-approval updates the record
   * (the operator re-affirms). Deactivation does not un-approve:
   * approval is about the price, not about whether the plan is sold.
   */
  approvePlan(planId: string, approverId: string): Promise<SubscriptionPlanRecord>;
  createSubscription(input: {
    id: string;
    userId: string;
    tenantId: string;
    planId: string;
    provider: string;
    providerPaymentRef: string;
    stripeSessionId?: string | null;
    stripePaymentIntentId?: string | null;
    providerSubscriptionId?: string | null;
    providerStatus?: string | null;
    periodStartMs: number;
    periodEndMs: number;
  }): Promise<SubscriptionRecord>;
  getSubscription(subscriptionId: string): Promise<SubscriptionRecord | null>;
  /** The Billing-managed row for this provider subscription id, if any — the webhook lookup. Repurchase rows (null id) never match. */
  findByProviderSubscriptionId(providerSubscriptionId: string): Promise<SubscriptionRecord | null>;
  /** Apply a provider-state patch to a Billing-managed row (webhook / cancel flows). Refuses a patch on a missing row. */
  updateProviderBilling(
    subscriptionId: string,
    patch: ProviderBillingPatch,
  ): Promise<SubscriptionRecord>;
  /** All rows for the user, oldest first. */
  listSubscriptions(userId: string): Promise<SubscriptionRecord[]>;
  /**
   * Issue #3289 slice 2 — every subscription row, ordered by
   * user then id (deterministic). The bulk-move driver pages
   * this list to find the holders of one product; no other
   * reader enumerates all subscriptions. Single-statement read.
   */
  listAllSubscriptions(): Promise<SubscriptionRecord[]>;
  /** The subscription activated by this payment reference, if any — the replay guard. */
  findByPaymentRef(providerPaymentRef: string): Promise<SubscriptionRecord | null>;
  /** Cancel every unexpired row for the user (cancel-at-period-end: access continues to periodEnd). */
  cancelUnexpiredSubscriptions(userId: string, nowMs: number): Promise<SubscriptionRecord[]>;
  /**
   * Issue #2656 (Phase 2.1) — cancel ONE row at period end:
   * status canceled, periodEndMs KEPT (access continues to
   * periodEnd), canceledAtMs set. Null when the row does not
   * exist. The Billing-aware cancel route uses this for
   * repurchase rows after provider-canceling Billing rows, so
   * one cancel request never cancels rows it did not mean to
   * (cancelUnexpiredSubscriptions cancels ALL unexpired rows).
   */
  cancelSubscription(subscriptionId: string, nowMs: number): Promise<SubscriptionRecord | null>;
  /**
   * Issue #2204 (refunds) — revoke ONE subscription immediately:
   * status canceled AND periodEndMs moved to nowMs, so the
   * effective tier stops conferring Subscribed at the next read
   * (resolveEffectiveTier keys on periodEndMs, not on status, so
   * cancel alone cannot revoke). Returns the updated row, or null
   * when the id is unknown. This is the full-refund consequence
   * for policy effect "revoke_immediately"; it changes no other
   * subscription semantics.
   */
  revokeSubscription(subscriptionId: string, nowMs: number): Promise<SubscriptionRecord | null>;
}
