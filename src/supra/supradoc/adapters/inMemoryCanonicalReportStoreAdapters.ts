/**
 * Issue #2359 (#1976 step 4d) — the in-memory implementations
 * of the canonical-report store + usage-event ports (test
 * doubles for the conformance suite). Semantics mirror the
 * DO adapters: insert-or-throw on the id primary key AND on
 * the generation UNIQUE index (tenant-scoped since #2398 —
 * (user_login, generation_id), matching the tenant-scoped
 * dedupe lookup), owner scoping on the reads that carry it,
 * newest-first report orderings / oldest-first backfill
 * (insertion order breaks timestamp ties, matching the DO's
 * rowid order for equal keys), and the backfill pointer
 * rewrite's still-NULL guard.
 */
import type {
  CanonicalReportReadPort,
  CanonicalReportStoredContent,
  CanonicalReportStoredRow,
  CanonicalReportWritePort,
  InsertCanonicalReportRow,
  InsertUsageEventRow,
  UsageEventDetailRow,
  UsageEventPort,
  UsageEventRow,
} from "../ports/canonicalReportStorePorts";
import { DuplicateUsageEventError } from "../ports/canonicalReportStorePorts";

interface StoredReport extends CanonicalReportStoredRow {
  generation_id: string | null;
  user_login: string | null;
  seq: number;
}

function toHit(r: StoredReport): CanonicalReportStoredRow {
  return {
    id: r.id,
    run_id: r.run_id,
    title: r.title,
    source: r.source,
    summary: r.summary,
    body: r.body,
    created_at: r.created_at,
    generation_id: r.generation_id,
    user_login: r.user_login,
    body_r2_key: r.body_r2_key,
    fanout_outcome: r.fanout_outcome,
  };
}

export class InMemoryCanonicalReportStore
  implements CanonicalReportWritePort, CanonicalReportReadPort
{
  private readonly rows = new Map<string, StoredReport>();
  private seq = 0;

  async ensureSchema(): Promise<void> {}

  async findIdByGeneration(generationId: string, owner: string): Promise<string> {
    for (const r of this.rows.values()) {
      if (r.generation_id === generationId && r.user_login === owner) return r.id;
    }
    return "";
  }

  async findStoredContent(id: string): Promise<CanonicalReportStoredContent | null> {
    const r = this.rows.get(id);
    if (!r) return null;
    return {
      title: r.title,
      source: r.source,
      summary: r.summary,
      body: r.body,
      bodyR2Key: r.body_r2_key,
      ...(r.user_login ? { userLogin: r.user_login } : {}),
    };
  }

  async insertRow(row: InsertCanonicalReportRow): Promise<void> {
    if (this.rows.has(row.id)) {
      throw new Error(`UNIQUE constraint failed: mas_reports.id`);
    }
    if (row.generationId !== null) {
      for (const r of this.rows.values()) {
        if (
          r.generation_id === row.generationId &&
          r.user_login === row.owner
        ) {
          throw new Error(
            `UNIQUE constraint failed: mas_reports.user_login, mas_reports.generation_id`
          );
        }
      }
    }
    this.rows.set(row.id, {
      id: row.id,
      run_id: row.runId,
      title: row.title,
      source: row.source,
      summary: row.summary,
      body: row.body,
      created_at: row.createdAt,
      body_r2_key: row.bodyR2Key,
      fanout_outcome: row.fanoutOutcomeJson,
      generation_id: row.generationId,
      user_login: row.owner,
      seq: this.seq++,
    });
  }

  async updateFanoutOutcome(reportId: string, fanoutOutcomeJson: string): Promise<void> {
    const r = this.rows.get(reportId);
    if (r) r.fanout_outcome = fanoutOutcomeJson;
  }

  async updateBody(reportId: string, bodyJson: string): Promise<void> {
    const r = this.rows.get(reportId);
    if (r) r.body = bodyJson;
  }

  async getFanoutOutcomeRaw(reportId: string): Promise<string | null> {
    return this.rows.get(reportId)?.fanout_outcome ?? null;
  }

  async deleteRow(reportId: string): Promise<void> {
    this.rows.delete(reportId);
  }

  async backfillBodyPointer(reportId: string, bodyR2Key: string): Promise<void> {
    const r = this.rows.get(reportId);
    if (r && r.body_r2_key === null) {
      r.body_r2_key = bodyR2Key;
      r.body = "";
    }
  }

  async getRowById(reportId: string): Promise<CanonicalReportStoredRow | null> {
    const r = this.rows.get(reportId);
    return r ? toHit(r) : null;
  }

  async getRowByRunIdForOwner(
    runId: string,
    owner: string | undefined
  ): Promise<CanonicalReportStoredRow | null> {
    const matched = [...this.rows.values()].filter((r) => {
      if (r.run_id !== runId) return false;
      if (owner !== undefined && r.user_login !== owner) return false;
      return true;
    });
    matched.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.seq - a.seq));
    return matched[0] ? toHit(matched[0]) : null;
  }

  async getRowByIdForOwner(
    reportId: string,
    owner: string | undefined
  ): Promise<CanonicalReportStoredRow | null> {
    const r = this.rows.get(reportId);
    if (!r) return null;
    if (owner !== undefined && r.user_login !== owner) return null;
    return toHit(r);
  }

  async searchRows(
    tokens: string[],
    owner: string | undefined,
    limit: number
  ): Promise<CanonicalReportStoredRow[]> {
    const matched = [...this.rows.values()].filter((r) => {
      if (owner !== undefined && r.user_login !== owner) return false;
      return tokens.some((t) => {
        const like = t.toLowerCase();
        return (
          r.title.toLowerCase().includes(like) ||
          r.summary.toLowerCase().includes(like) ||
          r.body.toLowerCase().includes(like)
        );
      });
    });
    return matched
      .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.seq - a.seq))
      .slice(0, limit)
      .map(toHit);
  }

  async listRows(
    owner: string | undefined,
    sourceFilter: string | undefined,
    limit: number
  ): Promise<CanonicalReportStoredRow[]> {
    const matched = [...this.rows.values()].filter((r) => {
      if (owner !== undefined && r.user_login !== owner) return false;
      if (sourceFilter !== undefined && r.source !== sourceFilter) return false;
      return true;
    });
    return matched
      .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.seq - a.seq))
      .slice(0, limit)
      .map(toHit);
  }

  async findIdByRunId(runId: string): Promise<string | null> {
    for (const r of this.rows.values()) {
      if (r.run_id === runId) return r.id;
    }
    return null;
  }

  async listIndexBackfillRows(
    limit: number,
    offset: number
  ): Promise<Array<{
    id: string;
    title: string;
    source: string;
    summary: string;
    body: string;
    body_r2_key: string | null;
  }>> {
    return [...this.rows.values()]
      .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.seq - b.seq))
      .slice(offset, offset + limit)
      .map((r) => ({
        id: r.id,
        title: r.title,
        source: r.source,
        summary: r.summary,
        body: r.body,
        body_r2_key: r.body_r2_key,
      }));
  }
}

export class InMemoryUsageEventStore implements UsageEventPort {
  private readonly rows: Array<InsertUsageEventRow & { seq: number }> = [];
  private seq = 0;

  async ensureSchema(): Promise<void> {}

  async insertEvent(row: InsertUsageEventRow): Promise<void> {
    if (this.rows.some((r) => r.id === row.id)) {
      // #5606 (G-3): the duplicate is typed at the boundary — the
      // route answers 201 duplicate without sniffing dialect text.
      throw new DuplicateUsageEventError(row.id);
    }
    this.rows.push({ ...row, seq: this.seq++ });
  }

  async listByUser(userLogin: string, limit: number): Promise<UsageEventRow[]> {
    return this.rows
      .filter((r) => r.userLogin === userLogin)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.seq - a.seq))
      .slice(0, limit)
      .map(({ id, userLogin: u, runId, category, createdAt, tenantId }) => ({
        id,
        userLogin: u,
        runId,
        category,
        createdAt,
        tenantId,
      }));
  }

  async listByTenant(tenantId: string, limit: number): Promise<UsageEventRow[]> {
    return this.rows
      .filter((r) => r.tenantId === tenantId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.seq - a.seq))
      .slice(0, limit)
      .map(({ id, userLogin, runId, category, createdAt, tenantId: t }) => ({
        id,
        userLogin,
        runId,
        category,
        createdAt,
        tenantId: t,
      }));
  }

  async listAllWithDetail(): Promise<UsageEventDetailRow[]> {
    return [...this.rows]
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.seq - b.seq))
      .map(({ id, userLogin, runId, category, createdAt, detailJson, tenantId }) => ({
        id,
        userLogin,
        runId,
        category,
        createdAt,
        detailJson,
        tenantId,
      }));
  }

  /** Issue #3185 (bridge slice) — retention prune (365d, PRUNE-CLASS). */
  async pruneBefore(cutoffIso: string): Promise<number> {
    let removed = 0;
    for (let i = this.rows.length - 1; i >= 0; i--) {
      if (this.rows[i].createdAt < cutoffIso) {
        this.rows.splice(i, 1);
        removed++;
      }
    }
    return removed;
  }

  /** Issue #3185 (bridge slice) — DSAR erasure for one login. */
  async deleteByUser(userLogin: string): Promise<number> {
    let removed = 0;
    for (let i = this.rows.length - 1; i >= 0; i--) {
      if (this.rows[i].userLogin === userLogin) {
        this.rows.splice(i, 1);
        removed++;
      }
    }
    return removed;
  }

  async countByUser(userLogin: string): Promise<number> {
    return this.rows.filter((r) => r.userLogin === userLogin).length;
  }
}
