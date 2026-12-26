/**
 * Issue #7895 — interrupted-task recovery as a bounded,
 * observable service sweep (SupraRec run-ledger contract;
 * SupraTik decides when it fires, this service executes the
 * recovery leg). Replaces ResearchAgent's wake-triggered
 * onStart recovery (#2761): nothing runs because an instance
 * woke; recovery runs because the SupraTik maintenance dispatch
 * fired the sweep.
 *
 * Semantics preserved from #2761/#615: active records past the
 * stale bound are terminally marked interrupted (failed →
 * escalated, the interruption recorded in history), never
 * auto-rerun, idempotency slot respected in both directions,
 * terminal records untouched, replay-safe (a second sweep over
 * a recovered ledger recovers nothing). The one deliberate
 * change: recovery is heartbeat-gated (the stale bound), not
 * incarnation-keyed — there is no incarnation in D1 residency,
 * and a record whose execution is genuinely live keeps
 * heartbeating inside the bound.
 *
 * Bounded: at most `limit` stale records close per run and at
 * most `limit` terminal records prune; the result reports
 * examined/recovered/pruned/remaining so every run is
 * observable from its return value alone.
 */
import {
  DEFAULT_STALE_AFTER_MS,
  DEFAULT_SWEEP_LIMIT,
  type ResearchTask,
  type ResearchTaskLedger,
} from "./researchTaskLedger";

export interface ResearchTaskRecoverySweepResult {
  /** Stale records closed as interrupted this run. */
  recovered: ResearchTask[];
  /** Terminal records pruned past their retention tier. */
  pruned: string[];
  /** Stale records beyond this run's bound (next sweep's work). */
  remaining: number;
  /** The bound this run applied. */
  limit: number;
  staleAfterMs: number;
}

export async function runResearchTaskRecoverySweep(
  ledger: ResearchTaskLedger,
  opts?: { staleAfterMs?: number; limit?: number; at?: string },
): Promise<ResearchTaskRecoverySweepResult> {
  const staleAfterMs = opts?.staleAfterMs ?? DEFAULT_STALE_AFTER_MS;
  const limit = opts?.limit ?? DEFAULT_SWEEP_LIMIT;
  const { recovered, remaining } = await ledger.sweepStale(staleAfterMs, {
    at: opts?.at,
    limit,
  });
  const pruned = await ledger.pruneExpired({ limit }, opts?.at);
  return { recovered, pruned, remaining, limit, staleAfterMs };
}
