/** @deprecated superseded by D1 adapter; archived #7531 #CDO-mha7 */
/**
 * @deprecated Issue #7505 — retired by deprecation rename only
 * (gitops §22: never deleted). Superseded by
 * `src/data/d1AsyncJobAdapter.ts`. Successor:
 * `src/data/d1AsyncJobAdapter.ts`. This file is FROZEN:
 * no new features, no new consumers; delete only when it has zero
 * consumers and the owner decides (see
 * `docs/architecture/transition/deprecations.md`).
 *

 * Issue #2358 (#1976 step 4a) — the DO-SQLite implementation
 * of the async-job ports: every statement of the legacy family
 * (src/supra/supraflo/core/asyncJobs.ts' queue statements,
 * src/supra/supraflo/core/asyncJobGate.ts' index, the readers in
 * shardJobs / workflowRuns, and the maintenance route's
 * async-job clears), moved into the data layer statement-for-
 * statement. The legacy modules are now domain logic over
 * these ports.
 *
 * One class serves all three ports (queue / read / maintenance
 * are roles over one table in one instance; the composition
 * root hands the same store out under each role).
 *
 * THE CLAIM (audit R-7): claim() is the legacy guarded UPDATE,
 * verbatim — `AND status = 'queued'` — and its verification is
 * the cursor's rowsWritten, exactly as the legacy executor
 * checked it (`!== 1` meant not claimed). No transaction wrap.
 */
import {
  ACTIVE_JOB_PAYLOADS_SQL,
  LIST_RUNNING_SQL,
  type AsyncJobChainRow,
  type AsyncJobListRow,
  type AsyncJobRunningRow,
  type AsyncJobStoredRow,
  type AsyncJobWorkflowRow,
  type InsertQueuedJobInput,
  type InsertTerminalJobInput,
} from "../../../src/data/asyncJobPorts";
import type { SqlStorage } from "../../../src/orm";
import { doIndexSql, doTableSql } from "../../../src/data/schemaComponent/doCatalogue.deprecated";
import { remainderAlterSql } from "../../../src/data/schemaComponent/remainderCatalogue.deprecated";

function rowsWritten(result: unknown): number {
  const cursor = result as { rowsWritten?: number };
  return typeof cursor.rowsWritten === "number" ? cursor.rowsWritten : 0;
}

/** A malformed or absent attempt history reads 0 recorded attempts. */
function attemptsRecordedIn(attemptsJson: unknown): number {
  if (typeof attemptsJson !== "string" || !attemptsJson) return 0;
  try {
    const parsed = JSON.parse(attemptsJson);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export class DoSqliteAsyncJobStore {
  constructor(private readonly sql: SqlStorage) {}

  // ------------------------------------------------------------------
  // Queue: DDL — the family's ONE schema home (audit §4.1: the
  // base CREATE lived in orchestrator.ensureTables, the graph
  // migration in asyncJobs, the gate index in asyncJobGate).
  // ------------------------------------------------------------------

  ensureSchema(): void {
    this.sql.exec(doTableSql("mas_async_jobs"));
    this.sql.exec(doIndexSql("idx_mas_async_jobs_session_created"));
    this.ensureGateIndexes();
    this.ensureGraphColumns();
  }

  ensureGateIndexes(): void {
    this.sql.exec(
      doIndexSql("idx_mas_async_jobs_status_created"),
    );
  }

  /** The probed graph migration (issue #1123 + consolidation
   *  C3 #1277): additive columns, added when missing so existing
   *  DO tables upgrade in place. */
  private ensureGraphColumns(): void {
    const cols = Array.from(this.sql.exec("PRAGMA table_info(mas_async_jobs)")) as Array<{ name?: unknown }>;
    const names = new Set(cols.map((c) => String(c?.name ?? "")));
    if (!names.has("parent_job_id")) {
      this.sql.exec(remainderAlterSql("mas_async_jobs", "parent_job_id"));
    }
    if (!names.has("job_kind")) {
      this.sql.exec(remainderAlterSql("mas_async_jobs", "job_kind"));
    }
    if (!names.has("channel")) {
      this.sql.exec(remainderAlterSql("mas_async_jobs", "channel"));
    }
    if (!names.has("not_before")) {
      this.sql.exec(remainderAlterSql("mas_async_jobs", "not_before"));
    }
    if (!names.has("stage")) {
      this.sql.exec(remainderAlterSql("mas_async_jobs", "stage"));
    }
    if (!names.has("chain_id")) {
      this.sql.exec(remainderAlterSql("mas_async_jobs", "chain_id"));
    }
    if (!names.has("stuck_alerted_at")) {
      // Issue #2567: the stuck-running alert claim stamp.
      this.sql.exec(remainderAlterSql("mas_async_jobs", "stuck_alerted_at"));
    }
    if (!names.has("trigger")) {
      // Issue #3810: provenance stamped at submission — the trigger
      // that caused this job. NULL = the submission carried none.
      this.sql.exec(remainderAlterSql("mas_async_jobs", "trigger"));
    }
    if (!names.has("triggered_by")) {
      // Issue #3810: the trigger's actor (a login, a goal id).
      this.sql.exec(remainderAlterSql("mas_async_jobs", "triggered_by"));
    }
    if (!names.has("tenant_id")) {
      // Issue #4623: the tenant a job belongs to. Probed additive column,
      // NULL on legacy rows (the read model never invents one).
      this.sql.exec(remainderAlterSql("mas_async_jobs", "tenant_id"));
    }
    if (!names.has("schedule_id")) {
      // Issue #3810: the originating schedule's id (NULL = not scheduled).
      this.sql.exec(remainderAlterSql("mas_async_jobs", "schedule_id"));
    }
    if (!names.has("last_activity_at")) {
      // Issue #3811: the executor's last-activity stamp (claim,
      // heartbeat, terminal transition). NULL on legacy rows.
      this.sql.exec(remainderAlterSql("mas_async_jobs", "last_activity_at"));
    }
    if (!names.has("error_code")) {
      // Issue #3811: the coded failure (single outcome catalog),
      // NULL on rows that never failed.
      this.sql.exec(remainderAlterSql("mas_async_jobs", "error_code"));
    }
    if (!names.has("host_version")) {
      // Issue #6167: the host version the executor claimed under
      // (the deploy-time git SHA, #6216). NULL on legacy rows and
      // when the platform reported no version at claim time.
      this.sql.exec(remainderAlterSql("mas_async_jobs", "host_version"));
    }
    this.sql.exec(doIndexSql("idx_mas_async_jobs_parent"));
    this.sql.exec(doIndexSql("idx_mas_async_jobs_chain"));
  }

  // ------------------------------------------------------------------
  // Queue: retention prunes (at submit)
  // ------------------------------------------------------------------

  pruneTerminalBefore(sessionId: string, cutoffIso: string): void {
    this.sql.exec(
      "DELETE FROM mas_async_jobs WHERE session_id = ? AND status IN ('completed', 'failed') AND created_at < ?",
      sessionId,
      cutoffIso,
    );
  }

  pruneTerminalToCap(sessionId: string, keep: number): void {
    const cap = Math.max(0, Math.floor(keep));
    this.sql.exec(
      `DELETE FROM mas_async_jobs WHERE job_id IN (
      SELECT job_id FROM mas_async_jobs WHERE session_id = ?
      AND status IN ('completed', 'failed') ORDER BY created_at DESC LIMIT -1 OFFSET ${cap}
    )`,
      sessionId,
    );
  }

  // ------------------------------------------------------------------
  // Queue: lifecycle transitions
  // ------------------------------------------------------------------

  insertQueued(input: InsertQueuedJobInput): void {
    // Single-line column list: the shared MockSqlStorage INSERT parser does
    // not span newlines inside the column list (tests would silently drop
    // the row) — keep this statement on one line.
    this.sql.exec(
      "INSERT INTO mas_async_jobs (job_id, session_id, capability, display_name, status, payload_json, created_at, updated_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, trigger, triggered_by, schedule_id, tenant_id) VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      input.jobId,
      input.sessionId,
      input.capability,
      input.displayName,
      input.payloadJson,
      input.nowIso,
      input.nowIso,
      input.parentJobId ?? null,
      input.jobKind ?? "main",
      input.channel ?? null,
      input.notBefore ?? null,
      input.stage ?? null,
      input.chainId ?? null,
      input.trigger ?? null,
      input.triggeredBy ?? null,
      input.scheduleId ?? null,
      input.tenantId ?? null,
    );
  }

  failQueued(jobId: string, error: string, nowIso: string, errorCode?: string | null): number {
    const cursor = this.sql.exec(
      "UPDATE mas_async_jobs SET status = 'failed', error = ?, error_code = ?, last_activity_at = ?, updated_at = ?, completed_at = ? WHERE job_id = ? AND status = 'queued'",
      error,
      errorCode ?? null,
      nowIso,
      nowIso,
      nowIso,
      jobId,
    );
    Array.from(cursor as Iterable<unknown>);
    return rowsWritten(cursor);
  }

  insertTerminal(input: InsertTerminalJobInput): void {
    // Single-line INSERT per the MockSqlStorage lesson (multi-line
    // column lists silently no-op in the shared mock).
    this.sql.exec(
      "INSERT INTO mas_async_jobs (job_id, session_id, capability, display_name, status, payload_json, result_json, error, created_at, updated_at, completed_at, job_kind, stage, chain_id, trigger, triggered_by, schedule_id, last_activity_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      input.jobId,
      input.sessionId,
      input.capability,
      input.displayName,
      input.status,
      input.payloadJson,
      input.resultJson,
      input.error,
      input.nowIso,
      input.nowIso,
      input.nowIso,
      input.jobKind ?? "main",
      input.stage ?? null,
      input.chainId ?? null,
      input.trigger ?? null,
      input.triggeredBy ?? null,
      input.scheduleId ?? null,
      input.nowIso,
    );
  }

  claim(jobId: string, sessionId: string, nowIso: string, hostVersion?: string | null): boolean {
    const cursor = this.sql.exec(
      `UPDATE mas_async_jobs SET status = 'running', started_at = ?, last_activity_at = ?, updated_at = ?, host_version = ?
     WHERE job_id = ? AND session_id = ? AND status = 'queued'`,
      nowIso,
      nowIso,
      nowIso,
      // Issue #6167: the host version the executor claimed under;
      // NULL when the caller reports none (legacy caller, or the
      // platform reported no version). Issue #6216: the value is
      // the deploy-time git SHA where the deploy workflow injected
      // it (CF_DEPLOY_VERSION), falling back to
      // CF_VERSION_METADATA.id.
      hostVersion ?? null,
      jobId,
      sessionId,
    );
    // The cursor must be consumed before rowsWritten is final
    // (the legacy executor read it directly off the exec result;
    // consuming first is the same value on the real cursor).
    Array.from(cursor as Iterable<unknown>);
    return rowsWritten(cursor) === 1;
  }

  complete(jobId: string, resultJson: string, responseStatus: number | null, nowIso: string): number {
    const cursor = this.sql.exec(
      `UPDATE mas_async_jobs SET status = 'completed', result_json = ?, response_status = ?,
       last_activity_at = ?, updated_at = ?, completed_at = ? WHERE job_id = ? AND status = 'running'`,
      resultJson,
      responseStatus,
      nowIso,
      nowIso,
      nowIso,
      jobId,
    );
    Array.from(cursor as Iterable<unknown>);
    return rowsWritten(cursor);
  }

  failRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): number {
    const cursor = this.sql.exec(
      `UPDATE mas_async_jobs SET status = 'failed', error = ?, error_code = ?, last_activity_at = ?, updated_at = ?, completed_at = ?
       WHERE job_id = ? AND status = 'running'`,
      error,
      errorCode ?? null,
      nowIso,
      nowIso,
      nowIso,
      jobId,
    );
    Array.from(cursor as Iterable<unknown>);
    return rowsWritten(cursor);
  }

  reapStaleRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): number {
    const cursor = this.sql.exec(
      // Issue #4418: the reap does NOT overwrite last_activity_at — that value
      // is the pre-reap evidence the owner needs; the reap instant is recorded
      // by updated_at / completed_at instead.
      `UPDATE mas_async_jobs SET status = 'failed',
       error = ?,
       error_code = ?,
       updated_at = ?, completed_at = ? WHERE job_id = ? AND status = 'running'`,
      error,
      errorCode ?? null,
      nowIso,
      nowIso,
      jobId,
    );
    Array.from(cursor as Iterable<unknown>);
    return rowsWritten(cursor);
  }

  appendAttempt(jobId: string, attempt: { attempt: number; error: string; at: string }): void {
    const rows = Array.from(
      this.sql.exec("SELECT attempts_json FROM mas_async_jobs WHERE job_id = ?", jobId),
    ) as Array<{ attempts_json?: string | null }>;
    if (rows.length === 0) return;
    let list: unknown[] = [];
    try {
      const parsed = JSON.parse(rows[0].attempts_json ?? "[]");
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
    list.push(attempt);
    Array.from(
      this.sql.exec("UPDATE mas_async_jobs SET attempts_json = ? WHERE job_id = ?", JSON.stringify(list), jobId),
    );
  }

  /**
   * Issue #4423 — the retry history per chain row. The attempts column landed
   * after the base table (#4417), so an unmigrated store's "no such column" is
   * a recorded absence, not a failure of the chain read.
   */
  chainAttemptCounts(chainId: string, sessionId: string): Map<string, number> {
    const counts = new Map<string, number>();
    let rows: Array<{ job_id?: unknown; attempts_json?: unknown }>;
    try {
      rows = Array.from(
        this.sql.exec(
          "SELECT job_id, attempts_json FROM mas_async_jobs WHERE chain_id = ? AND session_id = ?",
          chainId,
          sessionId,
        ),
      ) as Array<{ job_id?: unknown; attempts_json?: unknown }>;
    } catch {
      return counts;
    }
    for (const row of rows) {
      const jobId = String(row.job_id ?? "");
      if (!jobId) continue;
      counts.set(jobId, attemptsRecordedIn(row.attempts_json));
    }
    return counts;
  }

  markStuckAlerted(jobId: string, nowIso: string): number {
    const cursor = this.sql.exec(
      `UPDATE mas_async_jobs SET stuck_alerted_at = ?
       WHERE job_id = ? AND status = 'running' AND stuck_alerted_at IS NULL`,
      nowIso,
      jobId,
    );
    Array.from(cursor as Iterable<unknown>);
    return rowsWritten(cursor);
  }

  heartbeat(jobId: string, nowIso: string): number {
    // Issue #3811: observation only — the stamp lands on a running
    // row; status and updated_at are untouched.
    const cursor = this.sql.exec(
      `UPDATE mas_async_jobs SET last_activity_at = ?
       WHERE job_id = ? AND status = 'running'`,
      nowIso,
      jobId,
    );
    Array.from(cursor as Iterable<unknown>);
    return rowsWritten(cursor);
  }

  // ------------------------------------------------------------------
  // Read
  // ------------------------------------------------------------------

  getRow(jobId: string, sessionId: string): AsyncJobStoredRow | undefined {
    // Single-line SELECT: the shared MockSqlStorage SELECT parser
    // does not span newlines inside the column list (a multi-line
    // SELECT silently returns no rows under the mock) — the same
    // lesson as insertQueued's single-line INSERT below. The SQL
    // is identical; only the layout changes.
    const rows = Array.from(this.sql.exec(
      "SELECT job_id, session_id, capability, display_name, status, result_json, response_status, error, created_at, updated_at, started_at, completed_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, stuck_alerted_at, trigger, triggered_by, schedule_id, tenant_id, last_activity_at, error_code, host_version FROM mas_async_jobs WHERE job_id = ? AND session_id = ?",
      jobId,
      sessionId,
    )) as unknown as AsyncJobStoredRow[];
    return rows[0];
  }

  listRows(sessionId: string, limit: number): AsyncJobListRow[] {
    return Array.from(this.sql.exec(
      `SELECT job_id, session_id, capability, display_name, status, result_json, error, created_at, updated_at, started_at, completed_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, stuck_alerted_at, trigger, triggered_by, schedule_id, tenant_id, last_activity_at, error_code, host_version
     FROM mas_async_jobs WHERE session_id = ?
     ORDER BY created_at DESC LIMIT ?`,
      sessionId,
      limit,
    )) as unknown as AsyncJobListRow[];
  }

  listQueued(sessionId: string): Array<{ job_id: string; not_before: string | null }> {
    return Array.from(this.sql.exec(
      "SELECT job_id, not_before FROM mas_async_jobs WHERE session_id = ? AND status = 'queued' ORDER BY created_at ASC LIMIT 100",
      sessionId,
    )) as Array<{ job_id: string; not_before: string | null }>;
  }

  getExecutionState(jobId: string, sessionId: string): { status: string; not_before: string | null } | undefined {
    const rows = Array.from(this.sql.exec(
      "SELECT status, not_before FROM mas_async_jobs WHERE job_id = ? AND session_id = ?",
      jobId,
      sessionId,
    )) as Array<{ status: string; not_before: string | null }>;
    return rows[0];
  }

  getClaimed(jobId: string, sessionId: string): { capability: string; payload_json: string; stage: string | null; chain_id: string | null; tenant_id: string | null } | undefined {
    const rows = Array.from(this.sql.exec(
      "SELECT capability, payload_json, stage, chain_id, tenant_id FROM mas_async_jobs WHERE job_id = ? AND session_id = ?",
      jobId,
      sessionId,
    )) as Array<{ capability: string; payload_json: string; stage: string | null; chain_id: string | null; tenant_id: string | null }>;
    return rows[0];
  }

  getRetrySource(jobId: string, sessionId: string) {
    const rows = Array.from(this.sql.exec(
      `SELECT job_id, capability, display_name, status, payload_json, parent_job_id, job_kind, channel, stage, chain_id, trigger, triggered_by, schedule_id
     FROM mas_async_jobs WHERE job_id = ? AND session_id = ?`,
      jobId,
      sessionId,
    )) as Array<{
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
      trigger: string | null;
      triggered_by: string | null;
      schedule_id: string | null;
    }>;
    return rows[0];
  }

  listSessionPayloads(sessionId: string): Array<{
    job_id: string;
    status: string;
    payload_json: string;
    capability: string;
  }> {
    return Array.from(this.sql.exec(
      "SELECT job_id, status, payload_json, capability FROM mas_async_jobs WHERE session_id = ?",
      sessionId,
    )) as Array<{ job_id: string; status: string; payload_json: string; capability: string }>;
  }

  chainRows(chainId: string, sessionId: string): AsyncJobChainRow[] {
    return Array.from(this.sql.exec(
      "SELECT job_id, stage, status, payload_json, result_json, error, created_at, parent_job_id FROM mas_async_jobs WHERE chain_id = ? AND session_id = ? ORDER BY created_at ASC",
      chainId,
      sessionId,
    )) as unknown as AsyncJobChainRow[];
  }

  workflowRunRows(sessionId: string, limit: number): AsyncJobWorkflowRow[] {
    return Array.from(this.sql.exec(
      "SELECT * FROM mas_async_jobs WHERE session_id = ? ORDER BY created_at DESC LIMIT ?",
      sessionId,
      limit,
    )) as unknown as AsyncJobWorkflowRow[];
  }

  listRunning(sessionId: string, limit: number): AsyncJobRunningRow[] {
    return Array.from(this.sql.exec(
      LIST_RUNNING_SQL,
      sessionId,
      limit,
    )) as unknown as AsyncJobRunningRow[];
  }

  activeJobPayloads(): Array<{ payload_json: string }> {
    return Array.from(this.sql.exec(ACTIVE_JOB_PAYLOADS_SQL)) as Array<{ payload_json: string }>;
  }

  // ------------------------------------------------------------------
  // Maintenance
  // ------------------------------------------------------------------

  countByStatus(sessionId: string): Array<{ status: string; n: number }> {
    return Array.from(this.sql.exec(
      "SELECT status, COUNT(*) AS n FROM mas_async_jobs WHERE session_id = ? GROUP BY status",
      sessionId,
    )) as Array<{ status: string; n: number }>;
  }

  deleteByStatuses(sessionId: string, statuses: string[]): void {
    const placeholders = statuses.map(() => "?").join(", ");
    this.sql.exec(
      `DELETE FROM mas_async_jobs WHERE session_id = ? AND status IN (${placeholders})`,
      sessionId,
      ...statuses,
    );
  }

  deleteAllNonRunning(sessionId: string): void {
    this.sql.exec(
      "DELETE FROM mas_async_jobs WHERE session_id = ? AND status <> 'running'",
      sessionId,
    );
  }
}
