/** #7790 (Thin Orchestrator slice 4, #7456) — SupraLin home. */
/**
 * Issue #3185 — the usage-events doors, #7530 DO-exit form: one D1
 * store (`agent_usage_events`) is the only home. No per-instance DO
 * rows, no ResearchExecutor fan-out (that leg read the same D1 table),
 * no mirror twin. Fail-closed without AGENT_DB: prune/erase/count
 * throw by name, reconcile refuses by name — never a DO fallback.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import {
  reconcileUsageEventsProjection,
  type ReconcileUsageEventsResult,
} from "./usageEventsReconcile";
import { USAGE_EVENTS_RETENTION_MAX_AGE_DAYS } from "../adapters/d1UsageEventAdapter";
import {
  createUsageEventMirrorAdapter,
  ensureUsageEventMirrorTables,
} from "../../../data/createUsageEventMirrorPorts";
import type { D1UsageEventMirrorAdapter } from "../../../data/d1UsageEventMirrorAdapter";
import type { Env } from "../../../types";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supralin/usageEventsDoors",
});

export interface UsageEventsDoorsDeps {
  env: Env;
  sessionKey: () => string;
}

function requireStore(env: Env): D1UsageEventMirrorAdapter {
  const adapter = createUsageEventMirrorAdapter(env);
  if (!adapter) {
    throw new BusinessError(
      "Usage-events store unavailable: AGENT_DB is not bound (#7530)",
    );
  }
  return adapter;
}

/**
 * The reconcile sweep: NULL-tenant stamp repair + 365d prune over
 * the D1 store. Operator-invoked (POST /api/ops/usage-events-
 * reconcile); never auto-run.
 */
export async function reconcileUsageEvents(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: UsageEventsDoorsDeps,
  args?: { limit?: number },
): Promise<ReconcileUsageEventsResult> {
  void execution;
  void universal;
  return reconcileUsageEventsProjection({
    env: deps.env,
    sourceInstance: deps.sessionKey(),
    limit: args?.limit,
    nowMs: Date.now(),
    pruneMirror: false,
  });
}

/**
 * Retention prune: deletes D1 usage_events rows older than 365d.
 * `prunedDo` is retained in the result shape and is always 0 —
 * there is no DO store. `prunedMirror` is the D1 count (-1 when
 * the driver reports no count).
 */
export async function pruneUsageEvents(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: UsageEventsDoorsDeps,
  args?: { nowMs?: number },
): Promise<{ prunedDo: number; prunedMirror: number }> {
  void execution;
  void universal;
  const adapter = requireStore(deps.env);
  const nowMs = args?.nowMs ?? Date.now();
  const cutoffIso = new Date(
    nowMs - USAGE_EVENTS_RETENTION_MAX_AGE_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  await ensureUsageEventMirrorTables(adapter);
  const prunedMirror = await adapter.pruneBefore(cutoffIso);
  return { prunedDo: 0, prunedMirror };
}

/**
 * DSAR erasure for usage_events: deletes one login's D1 rows.
 * THROWS when AGENT_DB is unbound, so the DSAR cascade records the
 * leg as failed instead of reporting a false erasure. Anonymous
 * x402/MPP payer rows are not erasable by a subject login.
 */
export async function eraseUsageEvents(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: UsageEventsDoorsDeps,
  userLogin: string,
): Promise<{ deleted: number; residual: number }> {
  void execution;
  void universal;
  const adapter = requireStore(deps.env);
  await ensureUsageEventMirrorTables(adapter);
  const deleted = await adapter.deleteByUser(userLogin);
  const residual = await adapter.countByUser(userLogin);
  return { deleted, residual };
}

/** DSAR count door for usage_events (D1 only). */
export async function countUsageEvents(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: UsageEventsDoorsDeps,
  userLogin: string,
): Promise<number> {
  void execution;
  void universal;
  const adapter = requireStore(deps.env);
  await ensureUsageEventMirrorTables(adapter);
  return adapter.countByUser(userLogin);
}

/**
 * Retention pruning on the maintenance path, isolated: a prune
 * failure never affects sweeps. Tuple shape retained for the
 * maintenance log: [prunedDo (always 0), prunedMirror (D1),
 * prunedResearch (always 0 — no per-instance store)].
 */
export async function pruneUsageEventsMaintenance(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: UsageEventsDoorsDeps,
  userLogin: string,
): Promise<[number, number, number]> {
  void execution;
  void universal;
  let prunedMirror = -1;
  try {
    const pruned = await pruneUsageEvents(execution, universal, deps);
    prunedMirror = pruned.prunedMirror;
  } catch (error) {
    structuredLog.warn("orchestrator.usage_events_retention_prune_failed", {
      message: `[OrchestratorAgent] Usage-events retention prune failed for ${userLogin}:`,
      userLogin,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return [0, prunedMirror, 0];
}
