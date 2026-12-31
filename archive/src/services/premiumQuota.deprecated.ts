/** @deprecated superseded-by: src/supra/suprasub/core/premiumQuota.ts (#7665 residency slice 2; consumers import @supra/sub; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #4622 — per-payer quota for the premium options-scan and
 * market-research routes.
 *
 * Stock-signals already charges the #2842 per-user request quota. The other
 * two premium routes had no quota at all: the only inbound control was the
 * shared per-IP burst cap (and that only in `unified` ingress mode), so one
 * funded payer — or a runaway client loop — could hammer them with only a
 * per-call payment in the way.
 *
 * This module is the one gate for both routes. It does not add a counter:
 * it reuses `checkAndChargeUserRequestQuota` (the #2842 gate, windows and
 * store) with two new consuming kinds, partitioned by tenant + payer, so the
 * per-payer pool is the one the screens already use.
 *
 * Two halves, deliberately:
 *  - `premiumQuotaGate` is pure over an injected port — the testable half;
 *  - `chargePremiumQuota` is the production wiring (policy from env, tenant
 *    from the account store, port from the bound D1 client).
 *
 * Fail closed on the store: a port throw refuses the request as
 * `quota unavailable` — the same posture stock-signals takes. An unbound
 * AGENT_DB is QUOTA_UNAVAILABLE, never an unenforced proceed (#7173).
 * Tenant attribution is best effort and never a reason to refuse: the payer
 * login is the partition, and an unattributable payer is charged under the
 * explicit `unattributed` segment rather than turned away.
 */
import { checkAndChargeUserRequestQuota, checkAndChargeUserRequestQuotaAsync, quotaExceededDetails, resolveUserRequestQuota, UserRequestQuotaExceededError, type QuotaExceededDetails, type UserRequestQuotaPolicy } from "@supra/sec/throttle/userRequestQuota";
import { createD1QuotaPort } from "@supra/sec";
import { createD1McpStore } from "../data/d1McpStore";
import { deriveInternalUserId } from "@supra/sec/identity/identityBinding";
import { readUserRequestQuotaSettingsFromStore } from "@supra/set";
import { createOtelMetrics } from "../observability/otelMetricsProvider";
import type { OtelMetricsHandle } from "../observability/otelMetricsProvider";
import type { OtelMetricsRecorder } from "../observability/otelMetricsRecorder";
import type { UserRequestQuotaPort } from "@supra/sec";
import type { Env } from "../types";

/** The two premium capabilities this gate covers (the #2842 kinds). */
export const PREMIUM_QUOTA_KINDS = {
  optionsScan: "optionsScan",
  marketResearch: "marketResearch",
} as const;

export type PremiumQuotaKind = (typeof PREMIUM_QUOTA_KINDS)[keyof typeof PREMIUM_QUOTA_KINDS];

/**
 * Tenant segment used when the deployment cannot attribute a payer to an
 * account tenant. The payer login is still the partition that matters for
 * per-payer isolation; the tenant segment only separates one login's tenants.
 * Never a guessed tenant id.
 */
export const UNATTRIBUTED_PREMIUM_TENANT = "unattributed";

export type PremiumQuotaOutcome =
  | { ok: true; charged: boolean; usage: Record<string, number> }
  | { ok: false; code: "QUOTA_EXCEEDED"; details: QuotaExceededDetails | null }
  | { ok: false; code: "QUOTA_UNAVAILABLE"; reason: string };

/**
 * The pure gate: enforce-before-run over the injected port. No I/O of its
 * own, so the behavior is testable without a route or a database.
 */
export function premiumQuotaGate(input: {
  port: UserRequestQuotaPort;
  policy: UserRequestQuotaPolicy;
  tenantId: string;
  userLogin: string;
  kind: PremiumQuotaKind;
  runId: string;
  nowMs?: number;
  /**
   * Issue #5082 (S2) — optional metrics hook, passed through to
   * the #2842 gate's onCharge (one quota.report_runs metric per
   * charged report run). Best-effort; when absent, the gate
   * behaves exactly as before.
   */
  onCharge?: (charge: { userLogin: string; kind: string; tenantId: string }) => void;
}): PremiumQuotaOutcome {
  try {
    const outcome = checkAndChargeUserRequestQuota({
      port: input.port,
      policy: input.policy,
      tenantId: input.tenantId,
      userLogin: input.userLogin,
      kind: input.kind,
      runId: input.runId,
      nowMs: input.nowMs,
      onCharge: input.onCharge,
    });
    return {
      ok: true,
      charged: outcome.charged,
      usage: Object.fromEntries(
        Object.entries(outcome.usage).filter(([, v]) => typeof v === "number"),
      ) as Record<string, number>,
    };
  } catch (err) {
    if (err instanceof UserRequestQuotaExceededError) {
      return { ok: false, code: "QUOTA_EXCEEDED", details: quotaExceededDetails(err) };
    }
    return {
      ok: false,
      code: "QUOTA_UNAVAILABLE",
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Issue #6699 — the async gate over the D1 quota port: the same
 * outcome mapping as premiumQuotaGate, charging the one D1 pool.
 */
export async function premiumQuotaGateAsync(input: {
  port: import("@supra/sec").UserRequestQuotaAsyncPort;
  policy: UserRequestQuotaPolicy;
  tenantId: string;
  userLogin: string;
  kind: PremiumQuotaKind;
  runId: string;
  nowMs?: number;
  onCharge?: (charge: { userLogin: string; kind: string; tenantId: string }) => void;
}): Promise<PremiumQuotaOutcome> {
  try {
    const outcome = await checkAndChargeUserRequestQuotaAsync({
      port: input.port,
      policy: input.policy,
      tenantId: input.tenantId,
      userLogin: input.userLogin,
      kind: input.kind,
      runId: input.runId,
      nowMs: input.nowMs,
      onCharge: input.onCharge,
    });
    return {
      ok: true,
      charged: outcome.charged,
      usage: Object.fromEntries(
        Object.entries(outcome.usage).filter(([, v]) => typeof v === "number"),
      ) as Record<string, number>,
    };
  } catch (err) {
    if (err instanceof UserRequestQuotaExceededError) {
      return { ok: false, code: "QUOTA_EXCEEDED", details: quotaExceededDetails(err) };
    }
    return {
      ok: false,
      code: "QUOTA_UNAVAILABLE",
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Production wiring: policy from env, the payer's tenant from the account
 * store, the port from the bound D1 client, then the async gate.
 *
 * Issue #7173 — the quota ledger's one home is D1 and the
 * consolidated adapter (`D1QuotaPort`) is the only port:
 * the DO-backed sync fallback is retired. An unbound
 * AGENT_DB fails closed as QUOTA_UNAVAILABLE (the async
 * gate's unavailable mapping) — the request never proceeds
 * unenforced. The `sql` handle is gone: no quota code reads
 * DO SQLite anymore.
 */
export async function chargePremiumQuota(input: {
  env: Env;
  userLogin: string;
  /** Present only after payment verification; binds the payer scope to its stable ID. */
  verifiedPayer?: { payer: string; verified: true };
  kind: PremiumQuotaKind;
  runId: string;
  nowMs?: number;
}): Promise<PremiumQuotaOutcome> {
  // Issue #7322 — the payer's settings govern the policy (settings >
  // env > recorded default). An unbound AGENT_DB reads no settings,
  // so the disabled-policy early return below keeps its exact
  // behavior when the store is unavailable.
  const premiumD1 = (input.env as { AGENT_DB?: D1Database }).AGENT_DB;
  const policy = resolveUserRequestQuota(
    input.env,
    premiumD1
      ? await readUserRequestQuotaSettingsFromStore(
          createD1McpStore(premiumD1),
          input.userLogin,
        )
      : {},
  );
  // A disabled policy is an explicit deployment choice; the gate reports
  // `skipped` and the request proceeds (the caller sees ok:true, charged:false).
  if (!policy.enabled) return { ok: true, charged: false, usage: {} };

  // Issue #7173 — fail closed: without the D1 binding there
  // is no quota store to charge, and proceeding unenforced
  // would let a payer run without a budget. The async gate
  // maps this to QUOTA_UNAVAILABLE, the same mapping the
  // screener's unbound-AGENT_DB stub takes.
  const d1 = (input.env as { AGENT_DB?: D1Database }).AGENT_DB;
  if (!d1) {
    return {
      ok: false,
      code: "QUOTA_UNAVAILABLE",
      reason: "AGENT_DB unbound: user request quota ledger unavailable",
    };
  }

  // Tenant attribution is best effort: the payer login is the per-payer
  // partition, so an unattributable request is still charged to that payer
  // under the explicit `unattributed` segment — never refused (a host without
  // the account store must still serve), and never attributed by a guess.
  let tenantId: string = UNATTRIBUTED_PREMIUM_TENANT;
  try {
    const { createCommercialAdapter, ensureCommercialSchema } = await import("../data/createCommercialPorts");
    const { resolveTickTenant } = await import("./paidScreenSubmission");
    const commercial = createCommercialAdapter(input.env as { AGENT_DB?: unknown });
    if (commercial) {
      await ensureCommercialSchema(commercial.db);
      const tenant = await resolveTickTenant(commercial, {
        userId: input.userLogin,
        env: input.env,
      });
      tenantId = tenant.tenantId ?? UNATTRIBUTED_PREMIUM_TENANT;
    }
  } catch {
    tenantId = UNATTRIBUTED_PREMIUM_TENANT;
  }

  return premiumQuotaGateAsync({
    port: createD1QuotaPort(d1, {
      resolveVerifiedIdentity: async (userLogin) => {
        const verifiedPayer = input.verifiedPayer;
        if (
          !verifiedPayer ||
          userLogin !== `x402:${verifiedPayer.payer}`
        ) {
          return null;
        }
        return deriveInternalUserId("x402", verifiedPayer.payer);
      },
    }),
    policy,
    tenantId,
    userLogin: input.userLogin,
    kind: input.kind,
    runId: input.runId,
    nowMs: input.nowMs,
    onCharge: (charge) => {
      try {
        const recorder = premiumQuotaMetricsRecorder(input.env);
        recorder?.recordQuotaCharge(charge);
        premiumQuotaMetricsFlush()?.catch(() => {
          // Best-effort.
        });
      } catch {
        // Best-effort metrics hook.
      }
    },
  });
}

/**
 * Issue #5082 (S2) — the module-level cached OTel metrics
 * handle for the premium quota path (one MeterProvider per
 * isolate, not one per charge — the premium routes are
 * per-request, and a MeterProvider per charge would leak a
 * periodic reader per request). A creation failure returns
 * null (the hook is a no-op) — metrics never fail a charge.
 */
let premiumQuotaMetricsHandle: OtelMetricsHandle | null = null;

function premiumQuotaMetricsRecorder(env: Env): OtelMetricsRecorder | null {
  try {
    if (!premiumQuotaMetricsHandle) premiumQuotaMetricsHandle = createOtelMetrics(env);
    return premiumQuotaMetricsHandle.recorder;
  } catch {
    return null;
  }
}

function premiumQuotaMetricsFlush(): Promise<void> | null {
  try {
    return premiumQuotaMetricsHandle?.flush() ?? null;
  } catch {
    return null;
  }
}

/**
 * The refusal body both premium routes return — the same shape the
 * stock-signals quota refusal already uses, so a client sees one contract
 * across the three paid services.
 */
export function premiumQuotaRefusalBody(outcome: Extract<PremiumQuotaOutcome, { ok: false }>): {
  error: string;
  retryable: boolean;
  limit: number | null;
  usage: number | null;
  window: string | null;
  resetAt: string | null;
  resetAtMs: number | null;
} {
  if (outcome.code === "QUOTA_EXCEEDED") {
    return {
      error: "Request quota exceeded.",
      retryable: true,
      limit: outcome.details?.limit ?? null,
      usage: outcome.details?.usage ?? null,
      window: outcome.details?.window ?? null,
      resetAt: outcome.details?.resetAtIso ?? null,
      resetAtMs: outcome.details?.resetAtMs ?? null,
    };
  }
  return {
    error: "Request quota unavailable.",
    retryable: true,
    limit: null,
    usage: null,
    window: null,
    resetAt: null,
    resetAtMs: null,
  };
}
