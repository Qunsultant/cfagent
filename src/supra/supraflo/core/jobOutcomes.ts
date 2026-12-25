/**
 * Issue #1333 (job-truth program #1332): the one outcome-event sink
 * for every job producer. A JobOutcome is the uniform shape — job id,
 * kind, trigger, status, counts, coded error, artifact links, delivery
 * states, origin — emitted by the job-tree hook, the bus subscriber,
 * goal-screen, discovery, and manual paths, and rendered by Autopilot
 * Control as its job feed (labeled by origin).
 *
 * DO-exit (#7530): every function is async over the D1 adapter
 * (@supra/rec D1JobOutcomeStore) resolved from the AGENT_DB binding via
 * resolveAgentDbBinding; without the binding it fails closed with
 * the catalogued BusinessError — no DO fallback. The leading sql
 * parameter is retained positionally for callers not yet migrated
 * and is ignored.
 *
 * Upsert is by stable id: the run's deliveryId when one exists
 * (shared by the tree hook and the bus subscriber, so a run
 * recorded twice converges to one row), otherwise a caller-
 * supplied run key. Re-records MERGE: defined scalar fields
 * win, undefined never wipes an existing value, delivery
 * states merge key-wise, and a completed/partial re-record
 * without a coded error clears a stale one (errors belong to
 * failed outcomes).
 */

import { D1JobOutcomeStore } from "@supra/rec";
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { SqlStorage } from "../../../orm";
import type {
  JobOutcomeInput,
  JobOutcomeRow,
  PruneJobOutcomesOptions,
  PruneJobOutcomesResult,
} from "../../../data/jobOutcomePorts";

export {
  JOB_OUTCOMES_KEEP_ROWS,
  JOB_OUTCOMES_PRUNE_INTERVAL_MS,
  JOB_OUTCOMES_RETENTION_DEFAULT_DAYS,
  type JobOutcomeInput,
  type JobOutcomeKind,
  type JobOutcomeRow,
  type JobOutcomeStatus,
  type JobOutcomeTrigger,
  type PruneJobOutcomesOptions,
  type PruneJobOutcomesResult,
} from "../../../data/jobOutcomePorts";

export type AgentDbEnv = { AGENT_DB?: unknown } | null | undefined;

function store(env?: AgentDbEnv): D1JobOutcomeStore {
  const db = resolveAgentDbBinding(env);
  if (!db) throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "job outcomes require the D1 AGENT_DB binding (#7530)" });
  return new D1JobOutcomeStore(db);
}

export async function ensureJobOutcomesTable(_sql: SqlStorage, env?: AgentDbEnv): Promise<void> {
  await store(env).ensureSchema();
}

export async function recordJobOutcome(_sql: SqlStorage, input: JobOutcomeInput, env?: AgentDbEnv): Promise<JobOutcomeRow> {
  return store(env).record(input);
}

export async function pruneJobOutcomes(
  _sql: SqlStorage,
  options: PruneJobOutcomesOptions = {},
  env?: AgentDbEnv,
): Promise<PruneJobOutcomesResult> {
  return store(env).prune(options);
}

export async function maybePruneJobOutcomes(_sql: SqlStorage, nowMs: number = Date.now(), env?: AgentDbEnv): Promise<boolean> {
  return store(env).maybePrune(nowMs);
}

export async function listJobOutcomes(_sql: SqlStorage, limit = 50, env?: AgentDbEnv): Promise<JobOutcomeRow[]> {
  return store(env).list(limit);
}
