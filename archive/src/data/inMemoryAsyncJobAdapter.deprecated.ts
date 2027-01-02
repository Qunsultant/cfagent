/** @deprecated superseded-by: src/supra/supraflo/adapters/inMemoryAsyncJobAdapter.ts (#7665 residency slice 3; consumers import @supra/flo; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #2358 (#1976 step 4a) — the in-memory implementation
 * of the async-job ports, with semantics identical to the
 * DO-SQLite adapter: the guarded claim (exactly one winner),
 * guarded terminal transitions, submit-time retention prunes,
 * and the maintenance clears that never touch running rows.
 * NEW with this port — the legacy family had no in-memory twin.
 */
import type {
  AsyncJobChainRow,
  AsyncJobListRow,
  AsyncJobMaintenancePort,
  AsyncJobQueuePort,
  AsyncJobReadPort,
  AsyncJobRunningRow,
  AsyncJobStoredRow,
  AsyncJobWorkflowRow,
  InsertQueuedJobInput,
  InsertTerminalJobInput,
} from "./asyncJobPorts";

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class InMemoryAsyncJobStore
  implements AsyncJobQueuePort, AsyncJobReadPort, AsyncJobMaintenancePort
{
  private rows = new Map<string, AsyncJobStoredRow>();

  async ensureSchema(): Promise<void> {
    // In-memory: nothing to ensure.
  }

  async ensureGateIndexes(): Promise<void> {
    // In-memory: nothing to ensure.
  }

  async pruneTerminalBefore(sessionId: string, cutoffIso: string): Promise<void> {
    for (const [id, row] of this.rows) {
      if (
        row.session_id === sessionId &&
        (row.status === "completed" || row.status === "failed") &&
        row.created_at < cutoffIso
      ) {
        this.rows.delete(id);
      }
    }
  }

  async pruneTerminalToCap(sessionId: string, keep: number): Promise<void> {
    const cap = Math.max(0, Math.floor(keep));
    const terminal = [...this.rows.values()]
      .filter(
        (r) =>
          r.session_id === sessionId &&
          (r.status === "completed" || r.status === "failed"),
      )
      .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
    for (const row of terminal.slice(cap)) {
      this.rows.delete(row.job_id);
    }
  }

  async insertQueued(input: InsertQueuedJobInput): Promise<void> {
    if (this.rows.has(input.jobId)) {
      throw new Error(`UNIQUE constraint failed: mas_async_jobs.job_id`);
    }
    this.rows.set(input.jobId, {
      job_id: input.jobId,
      session_id: input.sessionId,
      capability: input.capability,
      display_name: input.displayName,
      status: "queued",
      payload_json: input.payloadJson,
      result_json: null,
      response_status: null,
      error: null,
      created_at: input.nowIso,
      updated_at: input.nowIso,
      started_at: null,
      completed_at: null,
      parent_job_id: input.parentJobId ?? null,
      job_kind: input.jobKind ?? "main",
      channel: input.channel ?? null,
      not_before: input.notBefore ?? null,
      stage: input.stage ?? null,
      chain_id: input.chainId ?? null,
      stuck_alerted_at: null,
      trigger: input.trigger ?? null,
      triggered_by: input.triggeredBy ?? null,
      schedule_id: input.scheduleId ?? null,
      tenant_id: input.tenantId ?? null,
      last_activity_at: null,
      error_code: null,
      host_version: null,
    });
  }

  async failQueued(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number> {
    const row = this.rows.get(jobId);
    if (!row || row.status !== "queued") return 0;
    row.status = "failed";
    row.error = error;
    row.error_code = errorCode ?? null;
    row.last_activity_at = nowIso;
    row.updated_at = nowIso;
    row.completed_at = nowIso;
    return 1;
  }

  async insertTerminal(input: InsertTerminalJobInput): Promise<void> {
    if (this.rows.has(input.jobId)) {
      throw new Error(`UNIQUE constraint failed: mas_async_jobs.job_id`);
    }
    this.rows.set(input.jobId, {
      job_id: input.jobId,
      session_id: input.sessionId,
      capability: input.capability,
      display_name: input.displayName,
      status: input.status,
      payload_json: input.payloadJson,
      result_json: input.resultJson,
      response_status: null,
      error: input.error,
      created_at: input.nowIso,
      updated_at: input.nowIso,
      started_at: null,
      completed_at: input.nowIso,
      parent_job_id: null,
      job_kind: input.jobKind ?? "main",
      channel: null,
      not_before: null,
      stage: input.stage ?? null,
      chain_id: input.chainId ?? null,
      stuck_alerted_at: null,
      trigger: input.trigger ?? null,
      triggered_by: input.triggeredBy ?? null,
      schedule_id: input.scheduleId ?? null,
      tenant_id: null,
      last_activity_at: input.nowIso,
      error_code: null,
      host_version: null,
    });
  }

  async claim(jobId: string, sessionId: string, nowIso: string, hostVersion?: string | null): Promise<boolean> {
    const row = this.rows.get(jobId);
    if (!row || row.session_id !== sessionId || row.status !== "queued") return false;
    row.status = "running";
    row.started_at = nowIso;
    row.last_activity_at = nowIso;
    row.updated_at = nowIso;
    // Issue #6167: the host version the executor claimed under;
    // NULL when the caller reports none.
    row.host_version = hostVersion ?? null;
    return true;
  }

  async complete(jobId: string, resultJson: string, responseStatus: number | null, nowIso: string): Promise<number> {
    const row = this.rows.get(jobId);
    if (!row || row.status !== "running") return 0;
    row.status = "completed";
    row.result_json = resultJson;
    row.response_status = responseStatus;
    row.last_activity_at = nowIso;
    row.updated_at = nowIso;
    row.completed_at = nowIso;
    return 1;
  }

  async failRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number> {
    const row = this.rows.get(jobId);
    if (!row || row.status !== "running") return 0;
    row.status = "failed";
    row.error = error;
    row.error_code = errorCode ?? null;
    row.last_activity_at = nowIso;
    row.updated_at = nowIso;
    row.completed_at = nowIso;
    return 1;
  }

  async reapStaleRunning(jobId: string, error: string, nowIso: string, errorCode?: string | null): Promise<number> {
    // Issue #4418: preserve the pre-reap last activity (the evidence), while
    // failRunning records the reap instant on updated_at/completed_at.
    const row = this.rows.get(jobId);
    if (!row || row.status !== "running") return 0;
    const previous = row.last_activity_at;
    const written = await this.failRunning(jobId, error, nowIso, errorCode ?? null);
    if (written === 1) row.last_activity_at = previous;
    return written;
  }

  async appendAttempt(jobId: string, attempt: { attempt: number; error: string; at: string }): Promise<void> {
    const row = this.rows.get(jobId) as (Record<string, unknown> & { attempts_json?: string | null }) | undefined;
    if (!row) return;
    let list: unknown[] = [];
    try {
      const parsed = JSON.parse(row.attempts_json ?? "[]");
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
    list.push(attempt);
    row.attempts_json = JSON.stringify(list);
  }

  async markStuckAlerted(jobId: string, nowIso: string): Promise<number> {
    const row = this.rows.get(jobId);
    if (!row || row.status !== "running" || row.stuck_alerted_at !== null) return 0;
    row.stuck_alerted_at = nowIso;
    return 1;
  }

  async heartbeat(jobId: string, nowIso: string): Promise<number> {
    const row = this.rows.get(jobId);
    if (!row || row.status !== "running") return 0;
    row.last_activity_at = nowIso;
    return 1;
  }

  async getRow(jobId: string, sessionId: string): Promise<AsyncJobStoredRow | undefined> {
    const row = this.rows.get(jobId);
    if (!row || row.session_id !== sessionId) return undefined;
    return clone(row);
  }

  async listRows(sessionId: string, limit: number): Promise<AsyncJobListRow[]> {
    return [...this.rows.values()]
      .filter((r) => r.session_id === sessionId)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
      .slice(0, limit)
      .map((r) => {
        const { response_status: _responseStatus, ...rest } = clone(r);
        return rest;
      });
  }

  async listQueued(sessionId: string): Promise<Array<{ job_id: string; not_before: string | null }>> {
    return [...this.rows.values()]
      .filter((r) => r.session_id === sessionId && r.status === "queued")
      .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0))
      .slice(0, 100)
      .map((r) => ({ job_id: r.job_id, not_before: r.not_before }));
  }

  async getExecutionState(jobId: string, sessionId: string): Promise<{ status: string; not_before: string | null } | undefined> {
    const row = this.rows.get(jobId);
    if (!row || row.session_id !== sessionId) return undefined;
    return { status: row.status, not_before: row.not_before };
  }

  async getClaimed(jobId: string, sessionId: string): Promise<{ capability: string; payload_json: string; stage: string | null; chain_id: string | null; tenant_id: string | null } | undefined> {
    const row = this.rows.get(jobId);
    if (!row || row.session_id !== sessionId) return undefined;
    return {
      capability: row.capability,
      payload_json: row.payload_json as string,
      stage: row.stage,
      chain_id: row.chain_id,
      tenant_id: row.tenant_id ?? null,
    };
  }

  async getRetrySource(jobId: string, sessionId: string) {
    const row = this.rows.get(jobId);
    if (!row || row.session_id !== sessionId) return undefined;
    return {
      job_id: row.job_id,
      capability: row.capability,
      display_name: row.display_name,
      status: row.status,
      payload_json: row.payload_json as string,
      parent_job_id: row.parent_job_id,
      job_kind: row.job_kind,
      channel: row.channel,
      stage: row.stage,
      chain_id: row.chain_id,
    };
  }

  async listSessionPayloads(sessionId: string): Promise<Array<{
    job_id: string;
    status: string;
    payload_json: string;
    capability: string;
  }>> {
    return [...this.rows.values()]
      .filter((r) => r.session_id === sessionId)
      .map((r) => ({
        job_id: r.job_id,
        status: r.status,
        payload_json: r.payload_json as string,
        capability: r.capability as string,
      }));
  }

  /** Issue #4423 — the recorded attempt count per chain row. */
  async chainAttemptCounts(chainId: string, sessionId: string): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const row of this.rows.values()) {
      if (row.chain_id !== chainId || row.session_id !== sessionId) continue;
      const value = (row as { attempts_json?: string | null }).attempts_json;
      let count = 0;
      if (value) {
        try {
          const parsed = JSON.parse(value);
          count = Array.isArray(parsed) ? parsed.length : 0;
        } catch {
          count = 0;
        }
      }
      counts.set(row.job_id, count);
    }
    return counts;
  }

  async chainRows(chainId: string, sessionId: string): Promise<AsyncJobChainRow[]> {
    return [...this.rows.values()]
      .filter((r) => r.chain_id === chainId && r.session_id === sessionId)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0))
      .map((r) => ({
        job_id: r.job_id,
        stage: r.stage,
        status: r.status,
        payload_json: r.payload_json,
        result_json: r.result_json,
        error: r.error,
        created_at: r.created_at,
        parent_job_id: r.parent_job_id,
        attempts_json: r.attempts_json ?? null,
      }));
  }

  async workflowRunRows(sessionId: string, limit: number): Promise<AsyncJobWorkflowRow[]> {
    return [...this.rows.values()]
      .filter((r) => r.session_id === sessionId)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
      .slice(0, limit)
      .map((r) => clone(r));
  }

  async listRunning(sessionId: string, limit: number): Promise<AsyncJobRunningRow[]> {
    return [...this.rows.values()]
      .filter((r) => r.session_id === sessionId && r.status === "running")
      .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0))
      .slice(0, limit)
      .map((r) => ({
        job_id: r.job_id,
        session_id: r.session_id,
        capability: r.capability,
        display_name: r.display_name,
        status: r.status,
        started_at: r.started_at,
        stuck_alerted_at: r.stuck_alerted_at,
        last_activity_at: r.last_activity_at,
        created_at: r.created_at,
        host_version: r.host_version,
      }));
  }

  async activeJobPayloads(): Promise<Array<{ payload_json: string }>> {
    return [...this.rows.values()]
      .filter((r) => r.status === "queued" || r.status === "running")
      .map((r) => ({ payload_json: r.payload_json as string }));
  }

  async countByStatus(sessionId: string): Promise<Array<{ status: string; n: number }>> {
    const counts = new Map<string, number>();
    for (const row of this.rows.values()) {
      if (row.session_id !== sessionId) continue;
      counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
    }
    return [...counts.entries()].map(([status, n]) => ({ status, n }));
  }

  async deleteByStatuses(sessionId: string, statuses: string[]): Promise<void> {
    for (const [id, row] of this.rows) {
      if (row.session_id === sessionId && statuses.includes(row.status)) {
        this.rows.delete(id);
      }
    }
  }

  async deleteAllNonRunning(sessionId: string): Promise<void> {
    for (const [id, row] of this.rows) {
      if (row.session_id === sessionId && row.status !== "running") {
        this.rows.delete(id);
      }
    }
  }
}
