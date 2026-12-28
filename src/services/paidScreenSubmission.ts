/**
 * Issue #2186 (slice 10, program #2012) — orchestrator paid-screen seam.
 *
 * Paid screens go gate → payment workflow → screener workflow. This module
 * is the caller-side seam the orchestrator's entries use; it does NOT start
 * a screener itself, and it never starts one for free when monetization is
 * on. The PaymentWorkflow (src/supra/supraflo/adapters/paymentWorkflow.ts) remains the
 * money path: it gate-checks internally via the STABLE gate interface
 * (check()/confirmPaid()), consumes coverage, and starts the screener
 * workflow itself when covered or paid. Depending only on that stable
 * interface here is what lets this seam survive the native gate swap
 * (#2146): no cfpay client, no checkout construction, and no ledger
 * access live in this file.
 *
 * Port-first (ADR 0002): the decision and account functions below depend
 * only on port interfaces (CommercialStore, SubscriptionStore) and on the
 * existing caller seam (paymentWorkflowSubmission.ts). No domain file here
 * imports a store client, references env.AGENT_DB, or writes SQL. Callers
 * build the ports from the composition roots (createCommercialAdapter,
 * createSubscriptionAdapter — null when unbound) and pass them in; an
 * unbound store fails closed in resolvePaidScreenAccount, never as a
 * free run.
 *
 * Scheduling rules (established, must hold):
 *   - A one-off scheduled run authorized at submission (scheduleKind
 *     "one_off" + authorizedAtSubmission) may checkout: it routes to the
 *     payment workflow, which skips its second approval wait for that
 *     submission approval.
 *   - A recurring scheduled run — or a scheduled run with unstated
 *     scheduleKind, which fails closed to recurring — uses subscription
 *     included usage or prepaid credits only, never an unattended
 *     card/x402 charge. Uncovered, it is SKIPPED, audited, and explained
 *     by the caller; no payment workflow instance is started for it.
 *     The ONE exception is an active unlimited-free grant (#3245):
 *     a grant-covered recurring run routes to the payment workflow
 *     and runs free at price 0, by owner direction.
 *   - Manual runs route to the payment workflow whenever monetization is
 *     on; the workflow itself resolves coverage vs checkout, so the
 *     caller needs no coverage pre-check for them.
 *
 * No double-start on retry: the PaymentWorkflow instance id IS the run
 * request id (buildPaidScreenSubmission carries runRequestId through to
 * buildPaymentWorkflowParams, and the binding start adopts an existing
 * instance for that id), so a retried submission never starts a second
 * screener or a second charge for the same run.
 */

import {
  type CommercialAccount,
  type ScheduleKind,
  type ScreenerFamily,
} from "./cfpayMonetization";
import { isAttendedTrigger, type JobRunTrigger } from "../data/jobRunRecordPorts";
import {
  toCommercialAccount,
  type CommercialAccountRecord,
  type CommercialStore,
} from "../data/commercialPorts";
import { resolveEffectiveTier, type SubscriptionStore } from "../data/subscriptionPorts";
import {
  buildPaymentWorkflowParams,
  startPaymentWorkflowViaBinding,
  type PaymentWorkflowBinding,
} from "../supra/supraflo/adapters/paymentWorkflowSubmission";
import { isValidEmailFormat } from "@supra/sec/throttle/webhookReplay";
import type { PaymentWorkflowEventParams } from "../supra/supraflo/adapters/paymentWorkflow";
import type { WorkflowJobCommand } from "../supra/supraflo/ports/workflowPorts";
import type { Env } from "../types";
import { BusinessError } from "../outcomes/outcomeAspects";

/**
 * The gate's coverage-required reason, mirrored here so the caller's skip
 * explanation and the gate's decision can never drift apart in wording.
 * The gate inside PaymentWorkflow remains authoritative for the run itself;
 * this string is only the caller-side explanation for a skip it already
 * decided from the store snapshot.
 */
export const SCHEDULED_COVERAGE_REQUIRED_REASON =
  "Scheduled runs need subscription included usage or prepaid credits. No unattended card charge is taken.";

/** How a scheduled run is covered, per the gate's coverage rule. */
export type PaidScreenCoverage =
  "subscription_included" | "credits" | "unlimited_free_grant" | null;

/**
 * Caller-side coverage read from a resolved account snapshot. Mirrors the
 * gate's rule exactly (an active unlimited-free grant first — #3245 — then
 * subscription included runs, then credits at or above price). The gate
 * re-checks inside the payment workflow, so a race between this read and
 * the workflow start can only ever resolve to a coverage_required outcome
 * there — never to a free run or a charge.
 */
export function coverageForAccount(
  account: CommercialAccount,
  priceUSD: number,
  nowMs: number = Date.now(),
): PaidScreenCoverage {
  if (
    account.unlimitedFreeGrant &&
    (account.unlimitedFreeGrant.expiresAtMs === null ||
      account.unlimitedFreeGrant.expiresAtMs > nowMs)
  ) {
    return "unlimited_free_grant";
  }
  if (account.tier === "Subscribed" && account.includedRunsRemaining > 0) {
    return "subscription_included";
  }
  if (account.creditsUSD >= priceUSD) {
    return "credits";
  }
  return null;
}

/** Routing decision for one paid-screen submission. */
export type PaidScreenAction =
  | { action: "free"; reason: string }
  | { action: "start_payment"; reason: string }
  | { action: "skip"; reason: string; priceUSD: number };

/**
 * Pure routing decision. Flag OFF → the existing free path, unchanged.
 * Manual + flag ON → always the payment workflow (it gate-checks
 * internally, so the caller never needs a coverage pre-check). Scheduled
 * + flag ON → covered runs go to the payment workflow; uncovered
 * recurring/unstated runs skip; one-off authorized runs go to the payment
 * workflow, which may checkout at submission.
 */
export function resolvePaidScreenAction(input: {
  monetizationOn: boolean;
  // Issue #6503 — the one five-mode dispatch definition: a
  // user-initiated run (manual, or Run-now "triggered") may
  // checkout at submission; an unattended run (scheduled,
  // copilot, autopilot) is coverage-only below.
  trigger: JobRunTrigger;
  scheduleKind?: ScheduleKind;
  authorizedAtSubmission?: boolean;
  coverage: PaidScreenCoverage;
  priceUSD: number;
}): PaidScreenAction {
  if (!input.monetizationOn) {
    return {
      action: "free",
      reason: "Monetization flag is OFF; the existing free path applies.",
    };
  }
  if (isAttendedTrigger(input.trigger)) {
    return {
      action: "start_payment",
      reason:
        "Monetization is ON; the run goes through the payment workflow, which gate-checks (coverage first) and starts the screener when covered or paid.",
    };
  }
  const oneOffAuthorized =
    input.scheduleKind === "one_off" && input.authorizedAtSubmission === true;
  if (oneOffAuthorized) {
    return {
      action: "start_payment",
      reason:
        "One-off scheduled run authorized at submission; the payment workflow may checkout and starts the screener when paid.",
    };
  }
  if (input.coverage) {
    return {
      action: "start_payment",
      reason:
        input.coverage === "unlimited_free_grant"
          ? "Scheduled run covered by an active unlimited-free grant (#3245); the payment workflow re-checks the grant against its per-service quota (#3263) and starts the screener with no charge and no deduction within the quota — at the cap the workflow returns quota_exhausted instead of starting."
          : `Scheduled run covered by ${input.coverage}; the payment workflow re-checks, consumes coverage, and starts the screener.`,
    };
  }
  return {
    action: "skip",
    reason: SCHEDULED_COVERAGE_REQUIRED_REASON,
    priceUSD: input.priceUSD,
  };
}

/** Port inputs for account resolution (adapters satisfy these structurally). */
export interface PaidScreenStorePorts {
  commercial: CommercialStore | null;
  subscriptions: SubscriptionStore | null;
}

/**
 * Resolve the verified commercial account for a paid-screen submission,
 * mirroring the submit route's read: stored account + effective tier at
 * read time (a lapsed subscription stops covering even when the stored
 * tier still reads Subscribed). Fail-closed throughout: an unbound store
 * throws (no coverage can be verified), a tenant mismatch throws (no
 * cross-tenant billing), and a subscription-read failure throws (no run
 * starts on unverified coverage). A missing store row is a Free account
 * with no balance, never an error — Free is implicit.
 */
/**
 * Issue #4604 — pinned HTTP status for any seam-level "Tenant mismatch" throw
 * across every HTTP route caller (screenerResearch, sagaEntry, paidStockScreenSeam,
 * agenticPayments).
 */
export const TENANT_MISMATCH_HTTP_STATUS = 403 as const;

/**
 * Returns true when an error (or message string) represents a seam-level
 * tenant-mismatch refusal (`"Tenant mismatch: ..."`).
 */
export function isTenantMismatchError(err: unknown): boolean {
  // Issue #5606 (G-3): a typed tenant-mismatch refusal is detected by its catalog code first.
  // The message-text fallback covers the one remaining plain throw: resolvePaidScreenAccount's
  // seam-level "Tenant mismatch: ..." (#4604 pins that throw's text for the gate/saga/mesh callers,
  // so it stays plain until the seam conversion follow-up).
  if (err instanceof BusinessError) return err.code === "FAILURE_COMMERCIAL_FORBIDDEN";
  const message = typeof err === "string" ? err : err instanceof Error ? err.message : String(err);
  return /Tenant mismatch/.test(message);
}

export async function resolvePaidScreenAccount(
  ports: PaidScreenStorePorts,
  input: { userId: string; email: string; tenantId: string; nowMs: number },
): Promise<{ account: CommercialAccount; stored: CommercialAccountRecord | null }> {
  if (!ports.commercial || !ports.subscriptions) {
    throw new Error(
      "Commercial account store is unavailable; refusing to route a paid screen without verified coverage.",
    );
  }
  const stored = await ports.commercial.getAccount(input.userId);
  if (stored && stored.tenantId !== input.tenantId) {
    throw new Error("Tenant mismatch: run tenant must equal the verified account tenant.");
  }
  let subscriptions: Array<{ periodEndMs: number }>;
  try {
    subscriptions = await ports.subscriptions.listSubscriptions(input.userId);
  } catch (err) {
    throw new Error(
      `Subscription state unavailable: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const effectiveTier = resolveEffectiveTier(stored, subscriptions, input.nowMs);
  return {
    account: {
      ...toCommercialAccount(input.userId, stored, input.email, input.tenantId),
      tier: effectiveTier,
    },
    stored,
  };
}

/** Result of tick-tenant resolution (issue #3179). */
export interface TickTenantResolution {
  /**
   * The tenant the tick runs under: the schedule owner's stored
   * account tenant, or the env default when no owner account row
   * exists (see usedEnvDefaultFallback).
   */
  tenantId: string;
  /**
   * True when no stored owner account row existed and the env
   * default was used instead. Callers MUST log this explicitly —
   * the fallback is never silent (#3179 scope).
   */
  usedEnvDefaultFallback: boolean;
}

/**
 * Issue #3179: resolve the tenant a scheduled tick runs under from
 * the schedule OWNER's stored commercial account row — never from
 * the deployment default. The schedule record carries ownerLogin
 * only (UnifiedScheduleRecord has no tenant field), so the owner
 * tenant is derived at tick time from the stored row and threaded
 * through the tick context by the caller.
 *
 * Fallback (issue scope, explicit and logged by the caller): a
 * schedule with NO owner account row — or an unbound store — runs
 * under the deployment default resolved by resolveIaaaTenant
 * (env IAAA_TENANT_ID, else "primary"), with
 * usedEnvDefaultFallback set. The fallback is the ONLY case in
 * which the env default stamps a tick; an owner row always wins,
 * so a mismatched-default deployment no longer fails owner ticks
 * closed on the mismatch throw in resolvePaidScreenAccount (that
 * guard is unchanged — it still throws when a caller passes a
 * tenant that differs from the stored row).
 *
 * A store READ failure propagates: the paid gates fail closed on
 * it (coverage unknown is not a skip), and the free path catches
 * it and falls back explicitly. The helper never invents a tenant
 * beyond the documented env default.
 */
export async function resolveTickTenant(
  commercial: CommercialStore | null,
  input: { userId: string; env: Partial<Env> | null | undefined },
): Promise<TickTenantResolution> {
  const stored = commercial ? await commercial.getAccount(input.userId) : null;
  if (stored) {
    return { tenantId: stored.tenantId, usedEnvDefaultFallback: false };
  }
  // No owner row (or no store): the explicit env-default fallback.
  // Lazy import matches the existing call-site pattern and keeps
  // the IAAA wiring layer out of this seam's static graph.
  const { resolveIaaaTenant } = await import("@supra/sec");
  return { tenantId: resolveIaaaTenant(input.env), usedEnvDefaultFallback: true };
}

/** Inputs to a paid-screen payment-workflow submission. */
export interface PaidScreenSubmissionInput {
  runRequestId: string;
  family: ScreenerFamily;
  trigger: JobRunTrigger;
  scheduleKind?: ScheduleKind;
  authorizedAtSubmission?: boolean;
  tenantId: string;
  userId: string;
  email: string;
  account: CommercialAccount;
  screenerCommand: WorkflowJobCommand;
}

/**
 * Build the payment-workflow params for one paid screen, via the existing
 * caller seam (tenant mismatch and missing identity still throw there).
 * paymentWorkflowInstanceId(runRequestId) is the payment workflow instance id (#8988), so a retried
 * submission adopts the existing instance instead of double-starting.
 * Issue #2373 (S1b): the email is the checkout contact, not identity —
 * a submission with no email builds; the gate demands one only when a
 * checkout is actually minted.
 */
export function buildPaidScreenSubmission(
  input: PaidScreenSubmissionInput,
): PaymentWorkflowEventParams {
  return buildPaymentWorkflowParams({
    runRequestId: input.runRequestId,
    family: input.family,
    trigger: input.trigger,
    scheduleKind: input.scheduleKind,
    authorizedAtSubmission: input.authorizedAtSubmission,
    tenantId: input.tenantId,
    userId: input.userId,
    email: input.email,
    account: input.account,
    screenerCommand: input.screenerCommand,
  });
}

/* ------------------------------------------------------------------ */
/* The ONE submitPaidScreen door (SupraFlo audit dedup).               */
/*                                                                     */
/* Every duplicated paid-screen call site (nlqPorts chat,            */
/* generated screener door, paidStockScreenSeam, screenerResearch goal        */
/* inline, scheduledTasks stock + goal ticks) routes through this    */
/* door. The door owns the ORDER and the decisions; callers keep     */
/* only adapters: surface wording, error/response shaping, audit,    */
/* command construction, store/binding composition, and the await    */
/* implementation. Differences between surfaces are explicit         */
/* inputs — emailPolicy, budgetCheck, awaitOutcome, pricing,         */
/* routing — never re-derived per call site.                         */
/*                                                                     */
/* Order (each step fail-closed; a step runs only when its policy    */
/* asks for it, preserving each surface's established order):        */
/*   1. supplied_required email presence (route surface)             */
/*   2. catalogue price (chat + scheduled surfaces)                  */
/*   3. budget check (chat surfaces)                                 */
/*   4. required email resolution + format (chat surfaces)           */
/*   5. store composition (+ stores-unavailable refusal)             */
/*   6. beforeAccount adapter hook (provider-mismatch check)         */
/*   7. tenant resolution (fixed, or schedule-owner tick tenant)     */
/*   8. fail-closed account resolution (tenant-checked)              */
/*   9. gate_before_email coverage probe (REST stock seam)           */
/*  10. scheduled routing decision (coverage/action, skip,          */
/*      direct consume for the stock tick, checkout-contact skip)    */
/*  11. command build (adapter) → submission params → ONE            */
/*      PaymentWorkflow start (run id IS the command job id)         */
/*  12. awaitOutcome adapter (chat surfaces)                         */
/*                                                                     */
/* Refusals/skips return as a discriminated outcome; adapters map    */
/* them to their surface (throw, MeshDoorError, HTTP response,       */
/* audited skip). Account-resolution, command-build, and start      */
/* failures THROW, exactly as the call sites behaved before — the    */
/* door never invents a fallback and never runs a screen free.      */
/* ------------------------------------------------------------------ */

/** Read-only coverage probe shape (paidScreenCoverageProbe's result). */
export interface PaidScreenCoverageProbe {
  covered: boolean;
  refusedAtLimit?: boolean;
  outcomeCode?: string;
  reason?: string;
  nextStep?: unknown;
}

/**
 * How the checkout/receipt email is obtained — the surfaces differ
 * deliberately, so the policy is an explicit input:
 * - required: chat surfaces. Sources resolve in order; the first
 *   non-empty address wins and is format-checked; a malformed
 *   supplied address and a missing address both refuse coded
 *   checkout_email_required with the caller's surface wording.
 * - supplied_required: route surface. Presence checked before any
 *   store/account work; no format check (the gate enforces the
 *   contact only when a checkout is minted).
 * - gate_before_email: REST stock seam (#2373 S1b). The gate decides
 *   coverage first: a covered no-email run starts, a quota-cap
 *   refusal answers directly, only payment-needed demands the email.
 * - scheduled_contact: scheduled goal tick. Coverage/action decide
 *   first; a missing checkout contact then SKIPS (audited), never
 *   an invented address.
 * - identity_only: scheduled stock tick. The address rides account
 *   resolution as an identity field only; no checkout ever starts.
 */
export type PaidScreenEmailPolicy =
  | {
      kind: "required";
      sources: ReadonlyArray<{
        source: string;
        resolve: () => Promise<string | undefined> | string | undefined;
        invalidMessage: string;
      }>;
      missingMessage: string;
    }
  | { kind: "supplied_required"; email: string; missingMessage: string }
  | {
      kind: "gate_before_email";
      email: string;
      missingMessage: string;
      probeCoverage: (account: CommercialAccount) => Promise<PaidScreenCoverageProbe>;
    }
  | {
      kind: "scheduled_contact";
      email?: string;
      missingSkip: { status: string; reason: string };
    }
  | { kind: "identity_only"; email: string };

/**
 * PaymentsAgent budget check (chat surfaces): catalogue price first,
 * then the S5 door check; a refusal starts nothing and never falls
 * back to a free run. Other surfaces state `none` explicitly.
 */
export type PaidScreenBudgetCheck =
  | { kind: "none" }
  | {
      kind: "required";
      operation: string;
      check: (input: {
        operation: string;
        amountCents: number;
      }) => Promise<{ allowed: boolean; reason?: string }>;
      deniedMessage: (
        verdict: { allowed: boolean; reason?: string },
        amountCents: number,
      ) => string;
    };

/**
 * What happens after the payment workflow starts: chat surfaces
 * await the run's outcome through their adapter (start hop, bridge,
 * collation polling, async-dispatch receipt); route/scheduled
 * surfaces answer payment_started immediately (`none`).
 */
export type PaidScreenAwaitOutcome<T> =
  | { kind: "none" }
  | {
      kind: "await";
      run: (started: {
        workflowId: string;
        email: string;
        receiptEmailSource?: string;
        account: CommercialAccount;
        params: PaymentWorkflowEventParams;
        command: WorkflowJobCommand;
      }) => Promise<T>;
    };

/** Catalogue price input: chat/scheduled surfaces price fail-closed. */
export type PaidScreenPricing =
  | { kind: "none" }
  | {
      kind: "catalogue";
      resolve: () => Promise<number | null>;
      invalidMessage: string;
      invalidCode: string;
    };

/**
 * Routing: manual runs always start the payment workflow (it
 * gate-checks internally). Scheduled runs decide from coverage:
 * uncovered recurring/unstated runs skip; the goal tick then starts
 * the payment workflow, while the stock tick consumes coverage
 * directly (no payment workflow can carry its chain/monolith run)
 * and proceeds — an uncovered one-off stock run skips honestly.
 */
export type PaidScreenRouting =
  | { kind: "manual" }
  | {
      kind: "scheduled";
      scheduleKind?: ScheduleKind;
      authorizedAtSubmission?: boolean;
      consume:
        | { kind: "workflow" }
        | {
            kind: "direct";
            consume: (
              coverage: Exclude<PaidScreenCoverage, null>,
              priceUSD: number,
            ) => Promise<void>;
            oneOffUnavailableSkip: { status: string; reason: string };
            consumeFailedSkip: (err: unknown) => { status: string; reason: string };
          };
    };

export interface SubmitPaidScreenInput<T = never> {
  family: ScreenerFamily;
  trigger: JobRunTrigger;
  userId: string;
  /** Account-derived tenant (#3179): stored account row wins; env default only when no row exists, audited via onEnvDefaultFallback. Manual and scheduled callers alike — never a fixed env tenant, which mismatches login-derived personal tenants (login:<login>) on a pristine DB. */
  tenant: {
    kind: "account";
    env: Partial<Env> | null | undefined;
    onEnvDefaultFallback: (tenantId: string) => void;
  };
  emailPolicy: PaidScreenEmailPolicy;
  budgetCheck: PaidScreenBudgetCheck;
  awaitOutcome: PaidScreenAwaitOutcome<T>;
  pricing: PaidScreenPricing;
  routing: PaidScreenRouting;
  /**
   * Lazy store composition (adapters ensure schemas). Null = stores
   * unavailable: `storesUnavailable` maps it to a refusal, or —
   * absent — account resolution throws fail-closed (chat surfaces).
   */
  stores: () => Promise<PaidScreenStorePorts | null>;
  storesUnavailable?: (email: string) => { code: string; message: string; status?: number };
  /** Adapter hook after store composition, before account resolution. */
  beforeAccount?: () => Promise<{
    code: string;
    message: string;
    status?: number;
    adapterPayload?: unknown;
  } | null>;
  nowMs?: () => number;
  /** Adapter command construction; runRequestId is the command's jobId. */
  buildCommand: (ctx: {
    account: CommercialAccount;
    email: string;
    tenantId: string;
  }) => Promise<WorkflowJobCommand> | WorkflowJobCommand;
  /** Payment workflow binding; absent refuses at start (never free). */
  paymentBinding?: PaymentWorkflowBinding | undefined;
}

/** Discriminated outcome of one submitPaidScreen call. */
export type PaidScreenOutcome<T = never> =
  | {
      kind: "refused";
      code: string;
      message: string;
      status?: number;
      probe?: PaidScreenCoverageProbe;
      adapterPayload?: unknown;
    }
  | { kind: "skipped"; status: string; reason: string; priceUSD: number }
  | {
      kind: "covered";
      coverage: Exclude<PaidScreenCoverage, null>;
      account: CommercialAccount;
      priceUSD: number;
    }
  | {
      kind: "started";
      workflowId: string;
      email: string;
      receiptEmailSource?: string;
      account: CommercialAccount;
      params: PaymentWorkflowEventParams;
      command: WorkflowJobCommand;
    }
  | {
      kind: "awaited";
      result: T;
      workflowId: string;
      email: string;
      receiptEmailSource?: string;
      account: CommercialAccount;
      params: PaymentWorkflowEventParams;
      command: WorkflowJobCommand;
    };

/**
 * The one paid-screen submission door. See the section header for
 * the order, the policy inputs, and what stays adapter-side.
 */
export async function submitPaidScreen<T = never>(
  input: SubmitPaidScreenInput<T>,
): Promise<PaidScreenOutcome<T>> {
  const policy = input.emailPolicy;
  let email = "";
  let receiptEmailSource: string | undefined;

  // 1. Route surface: checkout contact presence before any work.
  if (policy.kind === "supplied_required") {
    email = policy.email.trim();
    if (!email) {
      return {
        kind: "refused",
        code: "checkout_email_required",
        message: policy.missingMessage,
        status: 400,
      };
    }
  } else if (policy.kind === "gate_before_email" || policy.kind === "identity_only") {
    email = policy.email.trim();
  } else if (policy.kind === "scheduled_contact") {
    email = (policy.email ?? "").trim();
  }

  // 2. Catalogue price — fail closed before budget/email/account;
  // no amount is ever invented.
  let priceUSD: number | null = null;
  if (input.pricing.kind === "catalogue") {
    priceUSD = await input.pricing.resolve();
    if (typeof priceUSD !== "number" || !Number.isFinite(priceUSD) || priceUSD <= 0) {
      return {
        kind: "refused",
        code: input.pricing.invalidCode,
        message: input.pricing.invalidMessage,
      };
    }
  }

  // 3. Budget check (chat surfaces), priced in cents.
  if (input.budgetCheck.kind === "required") {
    if (priceUSD === null) {
      throw new BusinessError("submitPaidScreen: budgetCheck requires catalogue pricing.");
    }
    const amountCents = Math.round(priceUSD * 100);
    const verdict = await input.budgetCheck.check({
      operation: input.budgetCheck.operation,
      amountCents,
    });
    if (!verdict.allowed) {
      return {
        kind: "refused",
        code: "budget_denied",
        message: input.budgetCheck.deniedMessage(verdict, amountCents),
      };
    }
  }

  // 4. Chat surfaces: resolve + format-check the receipt email.
  if (policy.kind === "required") {
    for (const candidate of policy.sources) {
      const resolved = ((await candidate.resolve()) ?? "").trim();
      if (!resolved) continue;
      if (!isValidEmailFormat(resolved)) {
        return {
          kind: "refused",
          code: "checkout_email_required",
          message: candidate.invalidMessage,
        };
      }
      email = resolved;
      receiptEmailSource = candidate.source;
      break;
    }
    if (!email) {
      return { kind: "refused", code: "checkout_email_required", message: policy.missingMessage };
    }
  }

  // 5. Store composition; unavailable stores refuse or fail closed
  // in account resolution, per the surface's adapter.
  const stores = await input.stores();
  if (!stores && input.storesUnavailable) {
    const refusal = input.storesUnavailable(email);
    return { kind: "refused", ...refusal };
  }

  // 6. Adapter hook (e.g. the REST seam's provider-mismatch check,
  // which runs after store composition and before the gate).
  if (input.beforeAccount) {
    const refusal = await input.beforeAccount();
    if (refusal) return { kind: "refused", ...refusal };
  }

  // 7. Tenant: the account's stored tenant (#3179) with the
  // audited env-default fallback when no account row exists.
  const accountTenant = await resolveTickTenant(stores?.commercial ?? null, {
    userId: input.userId,
    env: input.tenant.env,
  });
  const tenantId = accountTenant.tenantId;
  if (accountTenant.usedEnvDefaultFallback) input.tenant.onEnvDefaultFallback(tenantId);

  // 8. Fail-closed account resolution (tenant-checked stores).
  const { account } = await resolvePaidScreenAccount(
    stores ?? { commercial: null, subscriptions: null },
    { userId: input.userId, email, tenantId, nowMs: (input.nowMs ?? Date.now)() },
  );

  // 9. Gate-before-email (#2373 S1b): only a no-email run probes.
  if (policy.kind === "gate_before_email" && !email) {
    const probe = await policy.probeCoverage(account);
    if (probe.refusedAtLimit) {
      return {
        kind: "refused",
        code: probe.outcomeCode ?? "approved_free_quota_exhausted",
        message: probe.reason ?? "",
        status: 402,
        probe,
      };
    }
    if (!probe.covered) {
      return {
        kind: "refused",
        code: "checkout_email_required",
        message: policy.missingMessage,
        status: 400,
      };
    }
  }

  // 10. Scheduled routing: coverage decides; uncovered runs skip
  // audited, never charged unattended, never run free.
  if (input.routing.kind === "scheduled") {
    if (priceUSD === null) {
      throw new BusinessError("submitPaidScreen: scheduled routing requires catalogue pricing.");
    }
    const coverage = coverageForAccount(account, priceUSD, (input.nowMs ?? Date.now)());
    const action = resolvePaidScreenAction({
      monetizationOn: true,
      trigger: "scheduled",
      scheduleKind: input.routing.scheduleKind,
      authorizedAtSubmission: input.routing.authorizedAtSubmission,
      coverage,
      priceUSD,
    });
    if (action.action === "skip") {
      return { kind: "skipped", status: "skipped_uncovered", reason: action.reason, priceUSD };
    }
    if (input.routing.consume.kind === "direct") {
      if (!coverage) {
        // Uncovered one-off authorized: no payment workflow can
        // carry this run, so no checkout can happen — honest skip.
        return { kind: "skipped", ...input.routing.consume.oneOffUnavailableSkip, priceUSD };
      }
      try {
        // A grant-covered run consumes nothing (#3245); only the
        // spending coverages consume, through the adapter.
        if (coverage !== "unlimited_free_grant") {
          await input.routing.consume.consume(coverage, priceUSD);
        }
      } catch (err) {
        return { kind: "skipped", ...input.routing.consume.consumeFailedSkip(err), priceUSD };
      }
      return { kind: "covered", coverage, account, priceUSD };
    }
    // Workflow consume (scheduled goal): checkout contact required
    // before the payment workflow starts; missing contact skips.
    if (policy.kind === "scheduled_contact" && !email) {
      return { kind: "skipped", ...policy.missingSkip, priceUSD };
    }
  }

  // 11. Command (adapter) → submission params → one payment
  // workflow start. The run id IS the command job id, so a retry
  // adopts the same instance instead of double-charging.
  const command = await input.buildCommand({ account, email, tenantId });
  const params = buildPaidScreenSubmission({
    runRequestId: command.jobId,
    family: input.family,
    trigger: input.trigger,
    ...(input.routing.kind === "scheduled"
      ? {
          scheduleKind: input.routing.scheduleKind,
          authorizedAtSubmission: input.routing.authorizedAtSubmission,
        }
      : {}),
    tenantId,
    userId: input.userId,
    email,
    account,
    screenerCommand: command,
  });
  const started = await startPaymentWorkflowViaBinding(input.paymentBinding, params);
  const startedOutcome = {
    workflowId: started.workflowId,
    email,
    ...(receiptEmailSource ? { receiptEmailSource } : {}),
    account,
    params,
    command,
  };

  // 12. Await adapter (chat surfaces) or immediate payment_started.
  if (input.awaitOutcome.kind === "await") {
    const result = await input.awaitOutcome.run(startedOutcome);
    return { kind: "awaited", result, ...startedOutcome };
  }
  return { kind: "started", ...startedOutcome };
}
