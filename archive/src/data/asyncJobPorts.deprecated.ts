/** @deprecated superseded-by: src/supra/supraflo/ports/asyncJobPorts.ts (#7665 residency slice 3; consumers import @supra/flo; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #2358 (#1976 step 4a, ADR 0022 D-I step 4) — the
 * async-job queue family ports: THREE ports by role over the
 * single table mas_async_jobs (step-4 audit §4.5).
 *
 * ADR D-0 ruled this family DO-resident behind ports,
 * decisively (audit §3/§4.4): the record is one half of a
 * mechanism whose other half — the Agents SDK schedule/alarm
 * row in cf_agents_jobs — lives in the same instance, and the
 * claim transition relies on the instance's serialization over
 * its own storage (properties (b)(e)(f)). This module carries
 * the record types and the port interfaces ONLY (ADR 0002
 * R1/R2). Adapters: d1AsyncJobAdapter.ts (production, D1 only since #7505),
 * inMemoryAsyncJobAdapter.ts (test double). The legacy modules
 * (src/supra/supraflo/core/asyncJobs.ts, src/services/
 * asyncJobGate.ts, src/supra/supraflo/core/shardJobs.ts' chain reader,
 * src/server/routes/handlers/workflowRuns.ts, src/server/routes/handlers/
 * maintenance.ts) serve through these ports; their pure domain
 * logic (display names, follow-up planning, chain planning,
 * payload classification) stays where it lives.
 *
 * THE CLAIM RULING (audit R-7, binding): the claim is NOT
 * wrapped in a transaction. Its atomicity is (b) serialization
 * plus the guarded UPDATE (AND status='queued') whose
 * rowsWritten is verified by the caller — claim() returns
 * exactly that verification: true iff the guarded update wrote
 * one row. A second claim of a claimed (or terminal) job
 * returns false — the honest not-claimed outcome — and writes
 * nothing. No new states, no changed retry semantics: the
 * status domain stays the closed set in src/types.ts
 * (queued | running | completed | failed).
 *
 * TRANSACTION SEAM (ADR D-C): deliberately none. Every queue
 * operation is a single statement (the claim's guard makes the
 * one multi-step transition safe), submit's retention prunes
 * are idempotent bounded maintenance applied sequentially
 * exactly as in the legacy module, and the stale-running reap
 * inside the read path is a single guarded UPDATE. No wrap is
 * claimed anywhere in this family.
 *
 * DDL OWNERSHIP: mas_async_jobs' DDL had THREE homes (the
 * orchestrator's ensureTables CREATE, asyncJobs' graph
 * migration, asyncJobGate's index). ensureSchema() on the
 * queue port is now the one home: base table + session index +
 * gate index + the probed graph migration, ensure-style
 * additive so existing instances upgrade in place.
 */
import type { AsyncJobStatus } from "../types";

/** D1 handle shape (prepare/bind) — the ledger home since #7505. */
export interface AsyncJobD1Database {
  prepare(sql: string): {
    bind(...params: unknown[]): {
      run(): Promise<{ meta?: { changes?: number } }>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    };
  };
}

/** The full stored row, exactly as the table holds it. */
export interface AsyncJobAttempt {
  /** 1-based attempt number. */
  attempt: number;
  /** The attempt's error text (business message, never a stack). */
  error: string;
  /** When the attempt failed (ISO). */
  at: string;
}

export interface AsyncJobStoredRow {
  job_id: string;
  session_id: string;
  capability: string;
  display_name: string;
  status: AsyncJobStatus;
  payload_json: string | null;
  result_json: string | null;
  response_status: number | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  completed_at: string | null;
  parent_job_id: string | null;
  job_kind: string | null;
  channel: string | null;
  not_before: string | null;
  stage: string | null;
  chain_id: string | null;
  /** Issue #2567: the stuck-running alert claim — the ISO instant
   *  the (single) stuck alert was claimed for this row, or NULL
   *  while unclaimed. Probed additive column, same migration
   *  family as the graph columns above. */
  stuck_alerted_at: string | null;
  /** Issue #3810: provenance stamped at submission — the trigger
   *  that caused this job, its actor, and the originating schedule
   *  id. NULL = the submission carried none (the read model renders
   *  that as "Not recorded", never invented). Probed additive
   *  columns, same migration family as the graph columns above. */
  trigger: string | null;
  /** Issue #4417: the failed attempts, newest last — NULL/absent = no attempt recorded. */
  attempts_json?: string | null;
  triggered_by: string | null;
  schedule_id: string | null;
  /** Issue #4623: the tenant the job belongs to. Probed additive column,
   *  same migration family as the graph columns; NULL on legacy rows. */
  tenant_id: string | null;
  /** Issue #3811: the last instant the executor touched this row
   *  (claim, heartbeat, or terminal transition), or NULL for rows
   *  claimed before this slice existed. Probed additive column.
   *  The heartbeat is observation, not a state change: a running
   *  row's last_activity_at ages while its status stays 'running'. */
  last_activity_at: string | null;
  /** Issue #3811: the coded failure for a terminal failed row
   *  (the single outcome catalog's code, never a message), or NULL
   *  for rows that never failed. Probed additive column. */
  error_code: string | null;
  /** Issue #6167: the host version the executor claimed under
   *  (the deploy-time git SHA, #6216 — a plain var, so it IS
   *  visible in the DO env — falling back to
   *  CF_VERSION_METADATA.id where the deploy var was never
   *  injected), or NULL when the claim predates this slice or
   *  the platform reported no version. Probed additive column.
   *  The reap compares it with the version at reap time to name
   *  the restart class (deploy vs same-version). */
  host_version: string | null;
}

/** The list projection: the legacy list SELECT never read
 *  response_status, so the list row does not carry it. */
export type AsyncJobListRow = Omit<AsyncJobStoredRow, "response_status">;

/** The workflow-runs full-row projection (payload included). */
export type AsyncJobWorkflowRow = AsyncJobStoredRow;

/** The stale-sweep scan's row: the fields the sweep needs to
 *  decide reap-vs-alert (identity, status, age, claim stamp) —
 *  never the payload. Issue #3784. Issue #3811: the scan also
 *  carries last_activity_at so the stuck alert + reap audit can
 *  attach the stall evidence (last activity, heartbeat age). */
export interface AsyncJobRunningRow {
  job_id: string;
  session_id: string;
  capability: string;
  display_name: string;
  status: string;
  started_at: string | null;
  stuck_alerted_at: string | null;
  last_activity_at: string | null;
  created_at: string;
  /** Issue #6167: the host version the executor claimed under,
   *  or NULL when the claim predates this slice. The recovery
   *  compares it with the version at reap time to name the
   *  restart class and to gate a stillborn re-arm. */
  host_version: string | null;
}

/** One chain's rows as the shard planner reads them (raw). */
export interface AsyncJobChainRow {
  job_id: string;
  stage: string | null;
  status: string;
  payload_json: string | null;
  result_json: string | null;
  error: string | null;
  created_at: string;
  parent_job_id: string | null;
  /** Issue #4423 — the retry attempt history the row persisted (#4417), or
   *  null on a row written before the column existed. Read so the Docs row
   *  can say a retry happened; never rewritten. */
  attempts_json?: string | null;
}

export interface InsertQueuedJobInput {
  jobId: string;
  sessionId: string;
  capability: string;
  displayName: string;
  /** Serialized payload, already size-checked by the caller. */
  payloadJson: string;
  nowIso: string;
  parentJobId?: string | null;
  jobKind?: string | null;
  channel?: string | null;
  notBefore?: string | null;
  stage?: string | null;
  chainId?: string | null;
  /** Issue #3810: provenance stamped at submission. */
  trigger?: string | null;
  triggeredBy?: string | null;
  scheduleId?: string | null;
  /** Issue #4623: the tenant stamped at submission. */
  tenantId?: string | null;
}

export interface InsertTerminalJobInput {
  jobId: string;
  sessionId: string;
  capability: string;
  displayName: string;
  status: "completed" | "failed";
  payloadJson: string;
  resultJson: string;
  error: string | null;
  nowIso: string;
  jobKind?: string | null;
  stage?: string | null;
  chainId?: string | null;
  /** Issue #3810: provenance stamped at submission. */
  trigger?: string | null;
  triggeredBy?: string | null;
  scheduleId?: string | null;
}

/**
 * The lifecycle core: submit-side inserts, the guarded claim,
 * the terminal transitions, and the submit-time retention
 * prunes. Owns the status machine and the closed-domain
 * invariant. All methods are async over D1 since #7505 (the guarded UPDATE is the
 * concurrency mechanism).
 */
export interface AsyncJobQueuePort {
  /** The family's ONE DDL home: base table, session index,
   *  gate index, and the probed graph-column migration.
   *  Ensure-style additive; idempotent. */
  ensureSchema(): Promise<void>;
  /** The already-running gate's seek index alone (the gate
   *  module's standalone ensure, as before). Idempotent. */
  ensureGateIndexes(): Promise<void>;
  /** Retention at submit: terminal rows older than the cutoff. */
  pruneTerminalBefore(sessionId: string, cutoffIso: string): Promise<void>;
  /** Retention at submit: keep only the newest `keep` terminal
   *  rows for the session. */
  pruneTerminalToCap(sessionId: string, keep: number): Promise<void>;
  /** Insert a job at 'queued' (conflict policy: insert-or-throw
   *  on the job_id primary key, ADR D-E.1). */
  insertQueued(input: InsertQueuedJobInput): Promise<void>;
  /** The arm-failure transition: queued -> failed, guarded on
   *  still-queued. Returns rows written. Issue #3811: stamps the
   *  failure code when one is supplied (the generic job code for
   *  an arming failure). */
  failQueued(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number>;
  /** Insert a row directly at a terminal status (the screener-
   *  run bridge: the run already finished elsewhere). */
  insertTerminal(input: InsertTerminalJobInput): Promise<void>;
  /**
   * THE CLAIM (audit R-7): the guarded UPDATE queued -> running.
   * Returns true iff exactly one row was written — the caller
   * treats false as the honest not-claimed outcome and stops.
   * NOT transaction-wrapped, by ruling. Issue #6167: the optional
   * hostVersion stamps the host version the executor claimed
   * under (the deploy-time git SHA, #6216); NULL/absent leaves
   * the column untouched (legacy callers, deployments that
   * report no version).
   */
  claim(jobId: string, sessionId: string, nowIso: string, hostVersion?: string | null): Promise<boolean>;
  /** The completion transition: running -> completed, guarded
   *  on still-running. Returns rows written. Issue #3811: stamps
   *  last_activity_at at the completion instant. */
  complete(jobId: string, resultJson: string, responseStatus: number | null, nowIso: string): Promise<number>;
  /** The failure transition: running -> failed, guarded on
   *  still-running. Returns rows written. Issue #3811: stamps
   *  last_activity_at and the failure code when one is supplied. */
  failRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number>;
  /** The stale-running reap (invoked from the read path):
   *  running -> failed with the unknown-outcome error, guarded
   *  on still-running. Returns rows written. Issue #3811: stamps
   *  last_activity_at and the failure code when one is supplied. */
  reapStaleRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number>;
  /** Issue #2567: the stuck-alert claim — stamps stuck_alerted_at,
   *  guarded on still-running AND not-yet-claimed, so exactly one
   *  caller ever wins the alert for a row. NOT a lifecycle
   *  transition (status and updated_at are untouched). Returns
   *  rows written: 1 = this caller claimed the alert. */
  markStuckAlerted(jobId: string, nowIso: string): Promise<number>;
  /**
   * Issue #4417: append one failed attempt to the row's durable attempt
   * history (`attempts_json`). Best-effort by contract: a missing row is a
   * no-op, and the caller never fails a shard because history could not be
   * written.
   */
  appendAttempt(jobId: string, attempt: AsyncJobAttempt): Promise<void>;
  /** Issue #3811: the execution heartbeat — stamps
   *  last_activity_at, guarded on still-running. NOT a lifecycle
   *  transition (status and updated_at are untouched): the
   *  heartbeat is observation, so a running row's last activity
   *  ages while its status stays 'running'. Returns rows written:
   *  1 = the row was running and the stamp landed. */
  heartbeat(jobId: string, nowIso: string): Promise<number>;
}

/**
 * The graph/read model: every read surface of the family —
 * the executor's own pre-reads, the jobs list/get, recovery,
 * retry's source scan, chain rows for the shard planner and
 * the chain-executor overlay, the workflow-runs full rows, and
 * the already-running gate's active-payload scan. None of
 * these readers holds the queue's write contract.
 */
export interface AsyncJobReadPort {
  /** The full row for (job, session), or undefined. */
  getRow(jobId: string, sessionId: string): Promise<AsyncJobStoredRow | undefined>;
  /** Newest-first session rows (the list projection). */
  listRows(sessionId: string, limit: number): Promise<AsyncJobListRow[]>;
  /** Queued rows for recovery re-arming, oldest first. */
  listQueued(sessionId: string): Promise<Array<{ job_id: string; not_before: string | null }>>;
  /** The executor's not-before pre-read. */
  getExecutionState(jobId: string, sessionId: string): Promise<{ status: string; not_before: string | null } | undefined>;
  /** The claimed row's execution projection. */
  getClaimed(jobId: string, sessionId: string): Promise<{ capability: string; payload_json: string; stage: string | null; chain_id: string | null; tenant_id: string | null } | undefined>;
  /** Retry's source row (identity + graph fields). */
  getRetrySource(jobId: string, sessionId: string): Promise<{
    job_id: string;
    capability: string;
    display_name: string;
    status: string;
    payload_json: string;
    parent_job_id: string | null;
    job_kind: string | null;
    channel: string | null;
    stage: string | null;
    chain_id: string | null;
  } | undefined>;
  /** Every row of the session, for retry's duplicate scan. */
  /** Issue #4416: capability rides along so a chain-scoped retry can select its shards. */
  listSessionPayloads(sessionId: string): Promise<Array<{
    job_id: string;
    status: string;
    payload_json: string;
    capability: string;
  }>>;
  /** A chain's rows in creation order (planner + overlay). */
  chainRows(chainId: string, sessionId: string): Promise<AsyncJobChainRow[]>;
  /** The workflow-runs surface's full rows, newest first. */
  /**
   * Issue #4423 — the failed-attempt count each of a chain's rows persisted
   * (#4417), by job id. A store whose table predates the attempts column
   * answers an empty map (nothing recorded), never a throw: the chain read
   * must not fail because an old table has no history to read.
   */
  chainAttemptCounts(chainId: string, sessionId: string): Promise<Map<string, number>>;
  workflowRunRows(sessionId: string, limit: number): Promise<AsyncJobWorkflowRow[]>;
  /** Issue #3784: the stale sweep's scan — the session's `running`
   *  rows, oldest first, capped at `limit`. The (session_id,
   *  created_at DESC) index seeks the session; the status filter
   *  is applied over that bounded set. */
  listRunning(sessionId: string, limit: number): Promise<AsyncJobRunningRow[]>;
  /** The already-running gate's scan: payloads of queued and
   *  running jobs (the closed-domain positive IN list). */
  activeJobPayloads(): Promise<Array<{ payload_json: string }>>;
}

/**
 * The operator surface: preview counts + confirmed clears for
 * the maintenance route. Kept separate from the queue port so
 * no queue consumer holds a bulk-delete method (the audit's
 * D-E.4 degenerating-port warning). The route's fail-closed
 * allow-list stays the only holder of this port.
 *
 * Rules carried verbatim: rows with status 'running' are NEVER
 * deleted (counted as skipped by the caller from the same
 * breakdown); scope is always the caller's session. Missing-
 * table tolerance lives in the ROUTE, exactly as before — these
 * methods surface the store's own "no such table" error.
 */
export interface AsyncJobMaintenancePort {
  /** Per-status counts for the caller's session (preview). */
  countByStatus(sessionId: string): Promise<Array<{ status: string; n: number }>>;
  /** Delete the session's rows in the given statuses. The
   *  caller never includes 'running' (the route filters it). */
  deleteByStatuses(sessionId: string, statuses: string[]): Promise<void>;
  /** Delete every non-running row of the session. */
  deleteAllNonRunning(sessionId: string): Promise<void>;
}

/** The gate's scan statement, kept as data so its query plan
 *  stays pinned by tests/asyncJobGate.test.ts (the positive IN
 *  list + the (status, created_at) index are what turn the scan
 *  into bounded seeks — issue #2280). The DO adapter executes
 *  exactly this statement for activeJobPayloads(). */
export const ACTIVE_JOB_PAYLOADS_SQL =
  "SELECT payload_json FROM mas_async_jobs WHERE status IN ('queued', 'running')";

/** The stale sweep's scan statement, kept as data so its query
 *  plan stays pinned by tests/stale_async_job_sweep_3784.test.ts
 *  (issue #3784): the session seek on
 *  idx_mas_async_jobs_session_created bounds the scan to this
 *  instance's rows, oldest first so the stalest rows are swept
 *  first when the batch cap binds. The DO adapter executes
 *  exactly this statement for listRunning(). Issue #3811: the
 *  scan also selects last_activity_at (the stall evidence).
 *  Issue #6167: the scan also selects host_version (the
 *  claim-time host version, for the restart-class naming and
 *  the stillborn re-arm gate). */
export const LIST_RUNNING_SQL =
  "SELECT job_id, session_id, capability, display_name, payload_json, status, started_at, stuck_alerted_at, last_activity_at, host_version, created_at FROM mas_async_jobs WHERE session_id = ? AND status = 'running' ORDER BY created_at ASC LIMIT ?";
