/**
 * Issue #755 (P2-4.2): adaptation budgets + audit trail for autonomous
 * changes — the substrate Phase 4 bounded adaptation (#754) runs on.
 *
 * #232's constraint — "audit everything: every self-modification logged
 * with before/after and rationale" — has a store here, and bounded
 * adaptation is bounded in aggregate, not just per-step: budgets cap
 * how many adaptations a subject may take per period and how far it
 * may cumulatively drift, enforced BEFORE application. A blocked
 * attempt is itself audited and consumes no budget.
 *
 * The audit table is append-only: this module exports no update or
 * delete path for audit rows (pinned by test). Adapters apply changes
 * exclusively through `applyAdaptation`, which evaluates the budget,
 * runs the caller's apply callback only when allowed, and writes the
 * audit record either way — there is no supported apply-without-audit
 * path.
 *
 * #7530 DO-exit: persistence is the D1 adaptation-audit store
 * (SupraLin barrel) and the budget/kill-switch settings reads run
 * over the async D1 settings port (mas_settings), composed by
 * createStrategyClusterPorts.ts over AGENT_DB. Unbound AGENT_DB
 * fails closed (the kill switch reads halted). The budget policy
 * and the applyAdaptation seam stay here, unchanged.
 */

import { D1AdaptationAuditStore } from "@supra/lin";
import { DEFAULT_ADAPTATION_BUDGET } from "../data/adaptationAuditPorts";
import type {
  AdaptationBudget,
  AdaptationRecord,
} from "../data/adaptationAuditPorts";
import {
  createD1StrategyClusterPorts,
  requireAgentDb,
  type StrategyClusterEnv  } from "@supra/res/data/ports/createStrategyClusterPorts";
import type { AsyncSettingsPort } from "../data/d1RetentionAdapters";

export type { StrategyClusterEnv };
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/adaptationAudit",
});

export { DEFAULT_ADAPTATION_BUDGET };
export type {
  AdaptationAuditRow,
  AdaptationBudget,
  AdaptationRecord,
} from "../data/adaptationAuditPorts";

const SETTING_KEYS = {
  maxPerPeriod: "adaptation.maxPerPeriod",
  periodDays: "adaptation.periodDays",
  maxCumulativeDrift: "adaptation.maxCumulativeDrift",
} as const;

function auditStore(env: StrategyClusterEnv): D1AdaptationAuditStore {
  return new D1AdaptationAuditStore(requireAgentDb(env, "adaptation-audit"));
}

function settingsRead(env: StrategyClusterEnv): AsyncSettingsPort {
  return createD1StrategyClusterPorts(env).settings;
}

export async function ensureAdaptationAuditTable(
  env: StrategyClusterEnv,
): Promise<void> {
  requireAgentDb(env, "adaptation-audit"); // D1 schema pre-deploy (#7530)
}

/**
 * Budget configuration: mas_settings overrides over code defaults.
 * Settings are a tuning convenience, never a failure mode — any read
 * problem falls back to the defaults.
 */
export async function getAdaptationBudget(
  env: StrategyClusterEnv,
): Promise<AdaptationBudget> {
  requireAgentDb(env, "adaptation-audit");
  const budget = { ...DEFAULT_ADAPTATION_BUDGET };
  try {
    const read = settingsRead(env);
    for (const field of Object.keys(SETTING_KEYS) as Array<keyof AdaptationBudget>) {
      const value = await read.get(SETTING_KEYS[field]);
      if (value !== null) {
        const v = Number(value);
        if (Number.isFinite(v) && v > 0) budget[field] = v;
      }
    }
  } catch {
    /* defaults stand */
  }
  return budget;
}

/** Append an applied adaptation to the audit trail. */
export async function recordAdaptation(
  env: StrategyClusterEnv,
  rec: AdaptationRecord,
  now: Date = new Date(),
): Promise<string> {
  return auditStore(env).insert(rec, "applied", null, now);
}

/** Append a blocked attempt to the audit trail (audited, never counted). */
export async function recordBlockedAdaptation(
  env: StrategyClusterEnv,
  rec: AdaptationRecord,
  blockReason: string,
  now: Date = new Date(),
): Promise<string> {
  return auditStore(env).insert(rec, "blocked", blockReason, now);
}

/** Full audit history for a subject (or all subjects), newest first. */
export async function listAdaptationAudit(
  env: StrategyClusterEnv,
  subject?: string,
  limit = 100,
): Promise<import("../data/adaptationAuditPorts").AdaptationAuditRow[]> {
  return auditStore(env).list(subject, limit);
}

/** Applied-adaptation usage for a subject inside the budget window. */
export async function adaptationUsage(
  env: StrategyClusterEnv,
  subject: string,
  now: Date = new Date(),
  budget?: AdaptationBudget,
): Promise<{ count: number; cumulativeDrift: number }> {
  const effectiveBudget = budget ?? (await getAdaptationBudget(env));
  const since = new Date(
    now.getTime() - effectiveBudget.periodDays * 86_400_000,
  ).toISOString();
  const rows = (await listAdaptationAudit(env, subject, 500)).filter(
    (r) => r.status === "applied" && r.createdAt >= since
  );
  return {
    count: rows.length,
    cumulativeDrift: rows.reduce((sum, r) => sum + Math.abs(r.delta ?? 0), 0),
  };
}

/** mas_settings key for the global adaptation kill switch (#756). */
export const ADAPTATION_KILL_SWITCH_KEY = "adaptation.killSwitch";

/**
 * Issue #756's switch, read by every adaptation entry point: when
 * `adaptation.killSwitch` is "on" (also "1"/"true"), all autonomous
 * adaptation halts. Fail-closed with a log: if the settings read itself
 * fails, adaptation halts rather than proceeding unverified — a safety
 * switch that cannot be read is treated as thrown, never silently
 * ignored.
 */
export async function isAdaptationHalted(
  env: StrategyClusterEnv,
): Promise<boolean> {
  try {
    const value = await settingsRead(env).get(ADAPTATION_KILL_SWITCH_KEY);
    if (value === null) return false;
    const v = String(value).trim().toLowerCase();
    return v === "on" || v === "1" || v === "true";
  } catch (err) {
    structuredLog.error("adaptation.kill_switch_read_failed", {
      message: "[Adaptation] Kill-switch read failed; halting adaptation (fail-closed)",
      error: err instanceof Error ? err.message : String(err),
    });
    return true;
  }
}

export interface BudgetVerdict {
  allowed: boolean;
  reason?: string;
  usage: { count: number; cumulativeDrift: number };
  budget: AdaptationBudget;
}

/** Enforce per-period count and cumulative-drift budgets for a subject. */
export async function evaluateAdaptationBudget(
  env: StrategyClusterEnv,
  subject: string,
  proposedDelta: number | null,
  now: Date = new Date(),
): Promise<BudgetVerdict> {
  const budget = await getAdaptationBudget(env);
  const usage = await adaptationUsage(env, subject, now, budget);
  if (usage.count >= budget.maxPerPeriod) {
    return {
      allowed: false,
      reason:
        `per-period adaptation count exhausted for ${subject}: ` +
        `${usage.count}/${budget.maxPerPeriod} in ${budget.periodDays}d`,
      usage,
      budget,
    };
  }
  const driftAfter = usage.cumulativeDrift + Math.abs(proposedDelta ?? 0);
  if (driftAfter > budget.maxCumulativeDrift) {
    return {
      allowed: false,
      reason:
        `cumulative drift cap would be exceeded for ${subject}: ` +
        `${usage.cumulativeDrift.toFixed(3)} + ${Math.abs(proposedDelta ?? 0).toFixed(3)} > ${budget.maxCumulativeDrift} in ${budget.periodDays}d`,
      usage,
      budget,
    };
  }
  return { allowed: true, usage, budget };
}

/**
 * The enforcement seam every adapter goes through: evaluate the budget;
 * when blocked, audit the attempt and do not apply; when allowed, run
 * `apply` exactly once and audit the applied record. If `apply` throws,
 * nothing is audited as applied — the caller sees the throw.
 */
export async function applyAdaptation(
  env: StrategyClusterEnv,
  rec: AdaptationRecord,
  apply: () => void | Promise<void>,
  now: Date = new Date(),
  opts: { enforceBudgets?: boolean } = {},
): Promise<{ applied: boolean; reason?: string }> {
  // Budgets bound AUTONOMOUS adaptation (the #754 self-service loop).
  // Human-gated staged promotions (#760) pass enforceBudgets: false —
  // their bound is the #759 gate + stages + automatic rollback — but
  // they are still audited here, and the kill switch is still
  // enforced by the caller before the seam is reached. Default true:
  // every pre-#760 caller keeps the original enforcement.
  if (opts.enforceBudgets !== false) {
    const verdict = await evaluateAdaptationBudget(env, rec.subject, rec.delta, now);
    if (!verdict.allowed) {
      await recordBlockedAdaptation(env, rec, verdict.reason!, now);
      structuredLog.error("adaptation.blocked", {
        message: `[Adaptation] Blocked adaptation for ${rec.subject}: ${verdict.reason}`,
        subject: rec.subject,
        reason: verdict.reason,
      });
      return { applied: false, reason: verdict.reason };
    }
  }
  await apply();
  await recordAdaptation(env, rec, now);
  return { applied: true };
}
