/**
 * Issue #7505 (slice 2b) — D1 implementation of async-job ports.
 * mas_async_jobs in D1 is the only home; statements carried verbatim
 * from the retired DO adapter. Claim remains single guarded UPDATE,
 * verified by changes count, never transaction-wrapped.
 */
import {
  ACTIVE_JOB_PAYLOADS_SQL, LIST_RUNNING_SQL,
  type AsyncJobAttempt, type AsyncJobChainRow, type AsyncJobD1Database,
  type AsyncJobListRow, type AsyncJobMaintenancePort, type AsyncJobQueuePort,
  type AsyncJobReadPort, type AsyncJobRunningRow, type AsyncJobStoredRow,
  type AsyncJobWorkflowRow, type InsertQueuedJobInput, type InsertTerminalJobInput,
} from "./asyncJobPorts";

/** Additive columns probed+added on legacy tables (#1123/#1277/#2567/#3810/#3811/#4417/#4623/#6167; D1 migration 0007 owns them in production). */
const ADDITIVE_COLUMNS = ["tenant_id", "parent_job_id", "job_kind", "channel", "not_before", "stage", "chain_id", "stuck_alerted_at", "trigger", "attempts_json", "triggered_by", "schedule_id", "last_activity_at", "error_code", "host_version"] as const;

/** Schema-ensure once per D1 binding (ports are composed per request). */
const schemaReadyByDb = new WeakMap<object, Promise<void>>();

function attemptsRecordedIn(v: unknown): number {
  if (typeof v !== "string" || !v) return 0;
  try { const p = JSON.parse(v); return Array.isArray(p) ? p.length : 0; } catch { return 0; }
}

export class D1AsyncJobStore implements AsyncJobQueuePort, AsyncJobReadPort, AsyncJobMaintenancePort {
  constructor(private readonly db: AsyncJobD1Database) {}
  private async run(sql: string, ...params: unknown[]): Promise<number> {
    const r = await this.db.prepare(sql).bind(...params).run();
    return r.meta?.changes ?? 0;
  }
  private async all<T>(sql: string, ...params: unknown[]): Promise<T[]> {
    const r = await this.db.prepare(sql).bind(...params).all<T>();
    return r.results ?? [];
  }
  async ensureSchema(): Promise<void> {
    await this.run("CREATE TABLE IF NOT EXISTS mas_async_jobs (job_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, capability TEXT NOT NULL, display_name TEXT NOT NULL, status TEXT NOT NULL, payload_json TEXT NOT NULL, result_json TEXT, response_status INTEGER, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, started_at TEXT, completed_at TEXT, tenant_id TEXT, parent_job_id TEXT, job_kind TEXT, channel TEXT, not_before TEXT, stage TEXT, chain_id TEXT, stuck_alerted_at TEXT, trigger TEXT, attempts_json TEXT, triggered_by TEXT, schedule_id TEXT, last_activity_at TEXT, error_code TEXT, host_version TEXT)");
    // Probed upgrade: a legacy table keeps its base columns under
    // CREATE IF NOT EXISTS, so add each missing additive column.
    const cols = await this.all<{ name?: unknown }>("PRAGMA table_info(mas_async_jobs)");
    const names = new Set(cols.map((c) => String(c?.name ?? "")));
    for (const col of ADDITIVE_COLUMNS) {
      if (names.has(col)) continue;
      try {
        await this.run(`ALTER TABLE mas_async_jobs ADD COLUMN ${col} TEXT`);
      } catch {
        // Best-effort additive ensure: migration 0007 owns the
        // production schema; a duplicate-column race is a no-op.
      }
    }
    await this.run("CREATE INDEX IF NOT EXISTS idx_mas_async_jobs_session_created ON mas_async_jobs (session_id, created_at DESC)");
    await this.ensureGateIndexes();
  }
  private async ready(): Promise<void> {
    let pending = schemaReadyByDb.get(this.db as object);
    if (!pending) {
      pending = this.ensureSchema();
      schemaReadyByDb.set(this.db as object, pending);
    }
    await pending;
  }
  async ensureGateIndexes(): Promise<void> {
    await this.run("CREATE INDEX IF NOT EXISTS idx_mas_async_jobs_status_created ON mas_async_jobs (status, created_at)");
  }
  async pruneTerminalBefore(sessionId: string, cutoffIso: string): Promise<void> {
    await this.ready();
    await this.run("DELETE FROM mas_async_jobs WHERE session_id = ? AND status IN ('completed', 'failed') AND created_at < ?", sessionId, cutoffIso);
  }
  async pruneTerminalToCap(sessionId: string, keep: number): Promise<void> {
    await this.ready();
    const cap = Math.max(0, Math.floor(keep));
    await this.run(`DELETE FROM mas_async_jobs WHERE job_id IN (SELECT job_id FROM mas_async_jobs WHERE session_id = ? AND status IN ('completed', 'failed') ORDER BY created_at DESC LIMIT -1 OFFSET ${cap})`, sessionId);
  }
  async insertQueued(input: InsertQueuedJobInput): Promise<void> {
    await this.ready();
    await this.run("INSERT INTO mas_async_jobs (job_id, session_id, capability, display_name, status, payload_json, created_at, updated_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, trigger, triggered_by, schedule_id, tenant_id) VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      input.jobId, input.sessionId, input.capability, input.displayName, input.payloadJson, input.nowIso, input.nowIso,
      input.parentJobId ?? null, input.jobKind ?? "main", input.channel ?? null, input.notBefore ?? null, input.stage ?? null,
      input.chainId ?? null, input.trigger ?? null, input.triggeredBy ?? null, input.scheduleId ?? null, input.tenantId ?? null);
  }
  async failQueued(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number> {
    await this.ready();
    return this.run("UPDATE mas_async_jobs SET status = 'failed', error = ?, error_code = ?, last_activity_at = ?, updated_at = ?, completed_at = ? WHERE job_id = ? AND status = 'queued'", error, errorCode ?? null, nowIso, nowIso, nowIso, jobId);
  }
  async insertTerminal(input: InsertTerminalJobInput): Promise<void> {
    await this.ready();
    await this.run("INSERT INTO mas_async_jobs (job_id, session_id, capability, display_name, status, payload_json, result_json, error, created_at, updated_at, completed_at, job_kind, stage, chain_id, trigger, triggered_by, schedule_id, last_activity_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      input.jobId, input.sessionId, input.capability, input.displayName, input.status, input.payloadJson, input.resultJson, input.error,
      input.nowIso, input.nowIso, input.nowIso, input.jobKind ?? "main", input.stage ?? null, input.chainId ?? null,
      input.trigger ?? null, input.triggeredBy ?? null, input.scheduleId ?? null, input.nowIso);
  }
  async claim(jobId: string, sessionId: string, nowIso: string, hostVersion?: string | null): Promise<boolean> {
    await this.ready();
    const n = await this.run("UPDATE mas_async_jobs SET status = 'running', started_at = ?, last_activity_at = ?, updated_at = ?, host_version = ? WHERE job_id = ? AND session_id = ? AND status = 'queued'", nowIso, nowIso, nowIso, hostVersion ?? null, jobId, sessionId);
    return n === 1;
  }
  async complete(jobId: string, resultJson: string, responseStatus: number | null, nowIso: string): Promise<number> {
    await this.ready();
    return this.run("UPDATE mas_async_jobs SET status = 'completed', result_json = ?, response_status = ?, last_activity_at = ?, updated_at = ?, completed_at = ? WHERE job_id = ? AND status = 'running'", resultJson, responseStatus, nowIso, nowIso, nowIso, jobId);
  }
  async failRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number> {
    await this.ready();
    return this.run("UPDATE mas_async_jobs SET status = 'failed', error = ?, error_code = ?, last_activity_at = ?, updated_at = ?, completed_at = ? WHERE job_id = ? AND status = 'running'", error, errorCode ?? null, nowIso, nowIso, nowIso, jobId);
  }
  async reapStaleRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number> {
    await this.ready();
    return this.run("UPDATE mas_async_jobs SET status = 'failed', error = ?, error_code = ?, updated_at = ?, completed_at = ? WHERE job_id = ? AND status = 'running'", error, errorCode ?? null, nowIso, nowIso, jobId);
  }
  async appendAttempt(jobId: string, attempt: AsyncJobAttempt): Promise<void> {
    await this.ready();
    const rows = await this.all<{ attempts_json?: string | null }>("SELECT attempts_json FROM mas_async_jobs WHERE job_id = ?", jobId);
    if (!rows.length) return;
    let list: unknown[] = [];
    try { const p = JSON.parse(rows[0].attempts_json ?? "[]"); if (Array.isArray(p)) list = p; } catch { list = []; }
    list.push(attempt);
    await this.run("UPDATE mas_async_jobs SET attempts_json = ? WHERE job_id = ?", JSON.stringify(list), jobId);
  }
  async chainAttemptCounts(chainId: string, sessionId: string): Promise<Map<string, number>> {
    await this.ready();
    const counts = new Map<string, number>();
    let rows: Array<{ job_id?: unknown; attempts_json?: unknown }>;
    try { rows = await this.all("SELECT job_id, attempts_json FROM mas_async_jobs WHERE chain_id = ? AND session_id = ?", chainId, sessionId); }
    catch { return counts; }
    for (const row of rows) { const id = String(row.job_id ?? ""); if (id) counts.set(id, attemptsRecordedIn(row.attempts_json)); }
    return counts;
  }
  async markStuckAlerted(jobId: string, nowIso: string): Promise<number> {
    await this.ready();
    return this.run("UPDATE mas_async_jobs SET stuck_alerted_at = ? WHERE job_id = ? AND status = 'running' AND stuck_alerted_at IS NULL", nowIso, jobId);
  }
  async heartbeat(jobId: string, nowIso: string): Promise<number> {
    await this.ready();
    return this.run("UPDATE mas_async_jobs SET last_activity_at = ? WHERE job_id = ? AND status = 'running'", nowIso, jobId);
  }
  async getRow(jobId: string, sessionId: string): Promise<AsyncJobStoredRow | undefined> {
    await this.ready();
    const rows = await this.all<AsyncJobStoredRow>("SELECT job_id, session_id, capability, display_name, status, result_json, response_status, error, created_at, updated_at, started_at, completed_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, stuck_alerted_at, trigger, triggered_by, schedule_id, tenant_id, last_activity_at, error_code, host_version FROM mas_async_jobs WHERE job_id = ? AND session_id = ?", jobId, sessionId);
    return rows[0];
  }
  async listRows(sessionId: string, limit: number): Promise<AsyncJobListRow[]> {
    await this.ready();
    return this.all("SELECT job_id, session_id, capability, display_name, status, result_json, error, created_at, updated_at, started_at, completed_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, stuck_alerted_at, trigger, triggered_by, schedule_id, tenant_id, last_activity_at, error_code, host_version FROM mas_async_jobs WHERE session_id = ? ORDER BY created_at DESC LIMIT ?", sessionId, limit);
  }
  async listQueued(sessionId: string): Promise<Array<{ job_id: string; not_before: string | null }>> {
    await this.ready();
    return this.all("SELECT job_id, not_before FROM mas_async_jobs WHERE session_id = ? AND status = 'queued' ORDER BY created_at ASC LIMIT 100", sessionId);
  }
  async getExecutionState(jobId: string, sessionId: string): Promise<{ status: string; not_before: string | null } | undefined> {
    await this.ready();
    return (await this.all<{ status: string; not_before: string | null }>("SELECT status, not_before FROM mas_async_jobs WHERE job_id = ? AND session_id = ?", jobId, sessionId))[0];
  }
  async getClaimed(jobId: string, sessionId: string): Promise<{ capability: string; payload_json: string; stage: string | null; chain_id: string | null; tenant_id: string | null } | undefined> {
    await this.ready();
    return (await this.all<{ capability: string; payload_json: string; stage: string | null; chain_id: string | null; tenant_id: string | null }>("SELECT capability, payload_json, stage, chain_id, tenant_id FROM mas_async_jobs WHERE job_id = ? AND session_id = ?", jobId, sessionId))[0];
  }
  async getRetrySource(jobId: string, sessionId: string) {
    await this.ready();
    return (await this.all<{ job_id: string; capability: string; display_name: string; status: string; payload_json: string; parent_job_id: string | null; job_kind: string | null; channel: string | null; stage: string | null; chain_id: string | null; trigger: string | null; triggered_by: string | null; schedule_id: string | null }>("SELECT job_id, capability, display_name, status, payload_json, parent_job_id, job_kind, channel, stage, chain_id, trigger, triggered_by, schedule_id FROM mas_async_jobs WHERE job_id = ? AND session_id = ?", jobId, sessionId))[0];
  }
  async listSessionPayloads(sessionId: string): Promise<Array<{ job_id: string; status: string; payload_json: string; capability: string }>> {
    await this.ready();
    return this.all("SELECT job_id, status, payload_json, capability FROM mas_async_jobs WHERE session_id = ?", sessionId);
  }
  async chainRows(chainId: string, sessionId: string): Promise<AsyncJobChainRow[]> {
    await this.ready();
    return this.all("SELECT job_id, stage, status, payload_json, result_json, error, created_at, parent_job_id FROM mas_async_jobs WHERE chain_id = ? AND session_id = ? ORDER BY created_at ASC", chainId, sessionId);
  }
  async workflowRunRows(sessionId: string, limit: number): Promise<AsyncJobWorkflowRow[]> {
    await this.ready();
    return this.all("SELECT * FROM mas_async_jobs WHERE session_id = ? ORDER BY created_at DESC LIMIT ?", sessionId, limit);
  }
  async listRunning(sessionId: string, limit: number): Promise<AsyncJobRunningRow[]> {
    await this.ready();
    return this.all(LIST_RUNNING_SQL, sessionId, limit);
  }
  async activeJobPayloads(): Promise<Array<{ payload_json: string }>> {
    await this.ready();
    return this.all(ACTIVE_JOB_PAYLOADS_SQL);
  }
  async countByStatus(sessionId: string): Promise<Array<{ status: string; n: number }>> {
    await this.ready();
    return this.all("SELECT status, COUNT(*) AS n FROM mas_async_jobs WHERE session_id = ? GROUP BY status", sessionId);
  }
  async deleteByStatuses(sessionId: string, statuses: string[]): Promise<void> {
    await this.ready();
    const ph = statuses.map(() => "?").join(", ");
    await this.run(`DELETE FROM mas_async_jobs WHERE session_id = ? AND status IN (${ph})`, sessionId, ...statuses);
  }
  async deleteAllNonRunning(sessionId: string): Promise<void> {
    await this.ready();
    await this.run("DELETE FROM mas_async_jobs WHERE session_id = ? AND status <> 'running'", sessionId);
  }
}
