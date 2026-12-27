// @deprecated superseded-by: src/supra/suprakno/adapters/d1CanonicalReportStoreAdapter.ts (archive census marker, #8290)
/** @deprecated superseded by src/supra/supradoc/adapters/d1CanonicalReportStoreAdapter.ts (#7800 SupraDoc residency); archived path-mirrored, content preserved. */
/** #7530 DO-exit: D1 adapter (suprakno home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #2359 (#1976 step 4d) — the DO-SQLite implementation
 * of the canonical-report store ports: every mas_reports
 * statement of src/services/scheduledReports.ts and the
 * backfill read of src/services/reportSemanticIndex.ts,
 * moved into the data layer statement-for-statement. The
 * seam module keeps the fan-out contract (#2347), the
 * outcome computation, and the never-throws discipline; this
 * store holds the SQL, including the table's DDL (its ONE
 * home now) with the #876 additive column reconciliation
 * and the #2398 tenant-scoping of the generation index
 * (shape reconciliation in ensureSchema, below).
 *
 * One class serves both roles (write / read are roles over
 * one table in one instance; the composition root hands the
 * same store out under each).
 */
import type {
  CanonicalReportReadPort,
  CanonicalReportStoredContent,
  CanonicalReportStoredRow,
  CanonicalReportWritePort,
  InsertCanonicalReportRow,
} from "@supra/doc/storage";

import {
  createStructuredLogger,
  type StructuredLogger,
} from "../../../observability/structuredLogger";
import {
  ConsoleObservabilitySink,
  type ObservabilitySink,
} from "../../../observability/observabilityPorts";

const TABLE = "mas_reports";
const HIT_COLUMNS =
  "id, run_id, title, source, summary, body, created_at, generation_id, user_login, body_r2_key, fanout_outcome";


export class D1CanonicalReportStore {
  private exec = (sql: string, ...p: unknown[]) => execD1(this.db, sql, ...p);
  // #3515 S3 batch 7 — optional sink injection (d1QueryLogger precedent);
  // env-constructed sink from the composition root when it holds env,
  // else the structured console fallback (never a `{}` sink, #5587).
  private readonly log: StructuredLogger;
  constructor(private readonly db: D1Database,
    options?: { sink?: ObservabilitySink },
  ) {
    this.log = createStructuredLogger(
      options?.sink ?? new ConsoleObservabilitySink(),
      { component: "supra/suprakno/d1CanonicalReportStoreAdapter" },
    );
  }

  // ------------------------------------------------------------------
  // Write role
  // ------------------------------------------------------------------

  async ensureSchema(): Promise<void> { /* schema pre-deploy in D1 (#7530) */ }
  private async dedupeGenerationIndexPairs(): Promise<string[]> {
    const pairs = Array.from(
      await this.exec(
        `SELECT user_login, generation_id FROM ${TABLE} WHERE user_login IS NOT NULL AND generation_id IS NOT NULL GROUP BY user_login, generation_id HAVING COUNT(*) > 1`
      )
    ) as Array<{ user_login?: unknown; generation_id?: unknown }>;
    const removed: string[] = [];
    for (const pair of pairs) {
      const owner = String(pair.user_login ?? "");
      const generationId = String(pair.generation_id ?? "");
      const rows = Array.from(
        await this.exec(
          `SELECT id FROM ${TABLE} WHERE user_login = ? AND generation_id = ? ORDER BY created_at DESC, id DESC`,
          owner,
          generationId
        )
      ) as Array<{ id?: unknown }>;
      if (rows.length <= 1) continue;
      const kept = String(rows[0]?.id ?? "");
      const victims = rows.slice(1);
      for (const victim of victims) {
        const id = String(victim.id ?? "");
        if (!id) continue;
        await this.deleteRow(id);
        removed.push(id);
      }
      this.log.error("d1CanonicalReportStore.deduped_generation_index_pair", {
        message: `[scheduledReports] ensureScheduledReportsTable: deduped generation-index pair (${owner}, ${generationId}): kept ${kept}, removed ${victims.length} duplicate row(s): ${victims.map((r) => String(r.id ?? "")).join(", ")}`,
        owner,
        generationId,
        kept,
        removed: victims.map((r) => String(r.id ?? "")),
        removedCount: victims.length,
      });
    }
    return removed;
  }

  async findIdByGeneration(generationId: string, owner: string): Promise<string> {
    const existing = Array.from(
      await this.exec(
        `SELECT id FROM ${TABLE} WHERE generation_id = ? AND user_login = ? LIMIT 1`,
        generationId,
        owner
      )
    ) as Array<{ id?: unknown }>;
    return existing[0] ? String(existing[0].id ?? "") : "";
  }

  async findStoredContent(id: string): Promise<CanonicalReportStoredContent | null> {
    const rows = Array.from(
      await this.exec(
        `SELECT title, source, summary, body, body_r2_key, user_login FROM ${TABLE} WHERE id = ? LIMIT 1`,
        id
      )
    ) as Array<Record<string, unknown>>;
    const row = rows[0];
    if (!row) return null;
    return {
      title: typeof row.title === "string" ? row.title : "",
      source: typeof row.source === "string" ? row.source : "",
      summary: typeof row.summary === "string" ? row.summary : "",
      body: typeof row.body === "string" ? row.body : "",
      bodyR2Key: typeof row.body_r2_key === "string" ? row.body_r2_key : null,
      ...(typeof row.user_login === "string" ? { userLogin: row.user_login } : {}),
    };
  }

  async insertRow(row: InsertCanonicalReportRow): Promise<void> {
    // The one INSERT both store seams share (single line —
    // MockSqlStorage's INSERT regex has no dotAll flag). Issue
    // #338: when bodyR2Key is set the body column stores "" and
    // the pointer names the R2 object; the seam passes the
    // already-resolved body value.
    await this.exec(
      `INSERT INTO ${TABLE} (id, run_id, title, source, summary, body, created_at, generation_id, user_login, body_r2_key, fanout_outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.runId,
      row.title,
      row.source,
      row.summary,
      row.body,
      row.createdAt,
      row.generationId,
      row.owner,
      row.bodyR2Key,
      row.fanoutOutcomeJson
    );
  }

  async updateFanoutOutcome(reportId: string, fanoutOutcomeJson: string): Promise<void> {
    await this.exec(
      `UPDATE ${TABLE} SET fanout_outcome = ? WHERE id = ?`,
      fanoutOutcomeJson,
      reportId
    );
  }

  async updateBody(reportId: string, bodyJson: string): Promise<void> {
    await this.exec(
      `UPDATE ${TABLE} SET body = ? WHERE id = ?`,
      bodyJson,
      reportId
    );
  }

  async getFanoutOutcomeRaw(reportId: string): Promise<string | null> {
    const rows = Array.from(
      await this.exec(
        `SELECT fanout_outcome FROM ${TABLE} WHERE id = ? LIMIT 1`,
        reportId
      )
    ) as Array<Record<string, unknown>>;
    const raw = rows[0]?.fanout_outcome;
    return typeof raw === "string" ? raw : null;
  }

  async deleteRow(reportId: string): Promise<void> {
    await this.exec(`DELETE FROM ${TABLE} WHERE id = ?`, reportId);
  }

  async backfillBodyPointer(reportId: string, bodyR2Key: string): Promise<void> {
    await this.exec(
      `UPDATE ${TABLE} SET body_r2_key = ?, body = '' WHERE id = ? AND body_r2_key IS NULL`,
      bodyR2Key,
      reportId
    );
  }

  // ------------------------------------------------------------------
  // Read role
  // ------------------------------------------------------------------

  async getRowById(reportId: string): Promise<CanonicalReportStoredRow | null> {
    const rows = Array.from(
      await this.exec(
        `SELECT ${HIT_COLUMNS} FROM ${TABLE} WHERE id = ? LIMIT 1`,
        reportId
      )
    ) as unknown as CanonicalReportStoredRow[];
    return rows[0] ?? null;
  }

  async getRowByRunIdForOwner(
    runId: string,
    owner: string | undefined
  ): Promise<CanonicalReportStoredRow | null> {
    let q = `SELECT ${HIT_COLUMNS} FROM ${TABLE} WHERE run_id = ?`;
    const params: unknown[] = [runId];
    if (owner) {
      q += ` AND user_login = ?`;
      params.push(owner);
    }
    q += ` ORDER BY created_at DESC LIMIT 1`;
    const rows = Array.from(await this.exec(q, ...params)) as unknown as CanonicalReportStoredRow[];
    return rows[0] ?? null;
  }

  async getRowByIdForOwner(
    reportId: string,
    owner: string | undefined
  ): Promise<CanonicalReportStoredRow | null> {
    let q = `SELECT ${HIT_COLUMNS} FROM ${TABLE} WHERE id = ?`;
    const params: unknown[] = [reportId];
    if (owner) {
      q += ` AND user_login = ?`;
      params.push(owner);
    }
    q += ` LIMIT 1`;
    const rows = Array.from(await this.exec(q, ...params)) as unknown as CanonicalReportStoredRow[];
    return rows[0] ?? null;
  }

  async searchRows(
    tokens: string[],
    owner: string | undefined,
    limit: number
  ): Promise<CanonicalReportStoredRow[]> {
    const clause = tokens
      .map(
        () =>
          `(LOWER(title) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(body) LIKE ?)`
      )
      .join(" OR ");
    const params: unknown[] = [];
    for (const t of tokens) {
      const like = `%${t}%`;
      params.push(like, like, like);
    }
    const ownerClause = owner ? `user_login = ? AND ` : "";
    const ownerParams: unknown[] = owner ? [owner] : [];
    return Array.from(
      await this.exec(
        `SELECT ${HIT_COLUMNS} FROM ${TABLE} WHERE ${ownerClause}(${clause}) ORDER BY created_at DESC LIMIT ?`,
        ...ownerParams,
        ...params,
        limit
      )
    ) as unknown as CanonicalReportStoredRow[];
  }

  async listRows(
    owner: string | undefined,
    sourceFilter: string | undefined,
    limit: number
  ): Promise<CanonicalReportStoredRow[]> {
    let q = `SELECT ${HIT_COLUMNS} FROM ${TABLE}`;
    const params: unknown[] = [];
    const wheres: string[] = [];
    if (owner) {
      wheres.push(`user_login = ?`);
      params.push(owner);
    }
    if (sourceFilter) {
      wheres.push(`source = ?`);
      params.push(sourceFilter);
    }
    if (wheres.length > 0) q += ` WHERE ` + wheres.join(" AND ");
    q += ` ORDER BY created_at DESC LIMIT ?`;
    params.push(limit);
    return Array.from(
      await this.exec(q, ...params)
    ) as unknown as CanonicalReportStoredRow[];
  }

  async findIdByRunId(runId: string): Promise<string | null> {
    const rows = Array.from(
      await this.exec(`SELECT id FROM ${TABLE} WHERE run_id = ?`, runId)
    ) as Array<{ id?: unknown }>;
    return rows[0] ? String(rows[0].id ?? "") : null;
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
    return Array.from(
      await this.exec(
        `SELECT id, title, source, summary, body, body_r2_key FROM ${TABLE} ORDER BY created_at ASC LIMIT ? OFFSET ?`,
        limit,
        offset
      )
    ) as Array<{
      id: string;
      title: string;
      source: string;
      summary: string;
      body: string;
      body_r2_key: string | null;
    }>;
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
