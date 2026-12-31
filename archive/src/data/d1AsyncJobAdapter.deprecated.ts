/** @deprecated superseded-by: src/supra/supraflo/adapters/d1AsyncJobAdapter.ts (#7665 residency slice 3; consumers import @supra/flo; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #7505 (slice 2b) — D1 implementation of async-job ports.
 * mas_async_jobs in D1 is the only home. Statements live in the
 * DML catalogue (dml.d1.mas_async_jobs.*, #4384) and execute only
 * through the catalogue executor; this adapter keeps the port
 * mapping and the guarded-transition verification. Claim remains
 * a single guarded UPDATE verified by changes count, never
 * transaction-wrapped. Schema DDL is pre-deployment only
 * (migration 0007, #7331): ensure is a no-op here.
 */
import type {
  AsyncJobAttempt, AsyncJobChainRow, AsyncJobD1Database,
  AsyncJobListRow, AsyncJobMaintenancePort, AsyncJobQueuePort,
  AsyncJobReadPort, AsyncJobRunningRow, AsyncJobStoredRow,
  AsyncJobWorkflowRow, InsertQueuedJobInput, InsertTerminalJobInput,
} from "./asyncJobPorts";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { DML_CATALOGUE } from "./schemaComponent/dmlCatalogue";
import { executeDmlSql } from "./schemaComponent/dmlExecutor";

function attemptsRecordedIn(v: unknown): number {
  if (typeof v !== "string" || !v) return 0;
  try { const p = JSON.parse(v); return Array.isArray(p) ? p.length : 0; } catch { return 0; }
}

export class D1AsyncJobStore implements AsyncJobQueuePort, AsyncJobReadPort, AsyncJobMaintenancePort {
  private readonly db: ReturnType<typeof createDrizzleD1Db>;
  constructor(rawDb: AsyncJobD1Database) {
    this.db = createDrizzleD1Db(rawDb as never);
  }
  private async run(action: string, params: Record<string, unknown>): Promise<number> {
    const r = (await executeDmlSql(
      DML_CATALOGUE, this.db, `dml.d1.mas_async_jobs.${action}`, params,
    )) as { meta?: { changes?: number } };
    return r?.meta?.changes ?? 0;
  }
  private async all<T>(action: string, params: Record<string, unknown>): Promise<T[]> {
    return (await executeDmlSql(
      DML_CATALOGUE, this.db, `dml.d1.mas_async_jobs.${action}`, params,
    )) as T[];
  }
  /** Pre-deployment DDL only (#7331): migration 0007 owns the schema. */
  async ensureSchema(): Promise<void> {}
  async ensureGateIndexes(): Promise<void> {}
  async pruneTerminalBefore(sessionId: string, cutoffIso: string): Promise<void> {
    await this.run("prune_terminal_before", { sessionId, cutoffIso });
  }
  async pruneTerminalToCap(sessionId: string, keep: number): Promise<void> {
    await this.run("prune_terminal_to_cap", {
      sessionId, cap: Math.max(0, Math.floor(keep)),
    });
  }
  async insertQueued(input: InsertQueuedJobInput): Promise<void> {
    await this.run("insert_queued", { ...input });
  }
  async failQueued(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number> {
    return this.run("fail_queued", { jobId, error, nowIso, errorCode: errorCode ?? null });
  }
  async insertTerminal(input: InsertTerminalJobInput): Promise<void> {
    await this.run("insert_terminal", { ...input });
  }
  async claim(jobId: string, sessionId: string, nowIso: string, hostVersion?: string | null): Promise<boolean> {
    const n = await this.run("claim", { jobId, sessionId, nowIso, hostVersion: hostVersion ?? null });
    return n === 1;
  }
  async complete(jobId: string, resultJson: string, responseStatus: number | null, nowIso: string): Promise<number> {
    return this.run("complete", { jobId, resultJson, responseStatus, nowIso });
  }
  async failRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number> {
    return this.run("fail_running", { jobId, error, nowIso, errorCode: errorCode ?? null });
  }
  async reapStaleRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number> {
    return this.run("reap_stale_running", { jobId, error, nowIso, errorCode: errorCode ?? null });
  }
  async appendAttempt(jobId: string, attempt: AsyncJobAttempt): Promise<void> {
    const rows = await this.all<{ attempts_json?: string | null }>("attempts_json_for_job", { jobId });
    if (!rows.length) return;
    let list: unknown[] = [];
    try { const p = JSON.parse(rows[0].attempts_json ?? "[]"); if (Array.isArray(p)) list = p; } catch { list = []; }
    list.push(attempt);
    await this.run("set_attempts_json", { jobId, attemptsJson: JSON.stringify(list) });
  }
  async chainAttemptCounts(chainId: string, sessionId: string): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    let rows: Array<{ job_id?: unknown; attempts_json?: unknown }>;
    try { rows = await this.all("chain_attempt_rows", { chainId, sessionId }); }
    catch { return counts; }
    for (const row of rows) { const id = String(row.job_id ?? ""); if (id) counts.set(id, attemptsRecordedIn(row.attempts_json)); }
    return counts;
  }
  async markStuckAlerted(jobId: string, nowIso: string): Promise<number> {
    return this.run("mark_stuck_alerted", { jobId, nowIso });
  }
  async heartbeat(jobId: string, nowIso: string): Promise<number> {
    return this.run("heartbeat", { jobId, nowIso });
  }
  async getRow(jobId: string, sessionId: string): Promise<AsyncJobStoredRow | undefined> {
    const rows = await this.all<AsyncJobStoredRow>("get_row", { jobId, sessionId });
    return rows[0];
  }
  async listRows(sessionId: string, limit: number): Promise<AsyncJobListRow[]> {
    return this.all("list_rows", { sessionId, limit });
  }
  async listQueued(sessionId: string): Promise<Array<{ job_id: string; not_before: string | null }>> {
    return this.all("list_queued", { sessionId });
  }
  async getExecutionState(jobId: string, sessionId: string): Promise<{ status: string; not_before: string | null } | undefined> {
    return (await this.all<{ status: string; not_before: string | null }>("get_execution_state", { jobId, sessionId }))[0];
  }
  async getClaimed(jobId: string, sessionId: string): Promise<{ capability: string; payload_json: string; stage: string | null; chain_id: string | null; tenant_id: string | null } | undefined> {
    return (await this.all<{ capability: string; payload_json: string; stage: string | null; chain_id: string | null; tenant_id: string | null }>("get_claimed", { jobId, sessionId }))[0];
  }
  async getRetrySource(jobId: string, sessionId: string) {
    return (await this.all<{ job_id: string; capability: string; display_name: string; status: string; payload_json: string; parent_job_id: string | null; job_kind: string | null; channel: string | null; stage: string | null; chain_id: string | null; trigger: string | null; triggered_by: string | null; schedule_id: string | null }>("get_retry_source", { jobId, sessionId }))[0];
  }
  async listSessionPayloads(sessionId: string): Promise<Array<{ job_id: string; status: string; payload_json: string; capability: string }>> {
    return this.all("list_session_payloads", { sessionId });
  }
  async chainRows(chainId: string, sessionId: string): Promise<AsyncJobChainRow[]> {
    return this.all("chain_rows", { chainId, sessionId });
  }
  async workflowRunRows(sessionId: string, limit: number): Promise<AsyncJobWorkflowRow[]> {
    return this.all("workflow_run_rows", { sessionId, limit });
  }
  async listRunning(sessionId: string, limit: number): Promise<AsyncJobRunningRow[]> {
    return this.all("list_running", { sessionId, limit });
  }
  async activeJobPayloads(): Promise<Array<{ payload_json: string }>> {
    return this.all("active_job_payloads", {});
  }
  async countByStatus(sessionId: string): Promise<Array<{ status: string; n: number }>> {
    return this.all("count_by_status", { sessionId });
  }
  async deleteByStatuses(sessionId: string, statuses: string[]): Promise<void> {
    if (statuses.length === 0) return;
    await this.run("delete_by_statuses", { sessionId, statuses });
  }
  async deleteAllNonRunning(sessionId: string): Promise<void> {
    await this.run("delete_all_non_running", { sessionId });
  }
}
