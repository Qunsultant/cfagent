/**
 * #7530 DO-exit batch 1 — D1 implementation of the adaptation-audit
 * port (SupraLin home). Append-only: no UPDATE/DELETE path exists.
 * Portable ANSI SQL only; schema pre-deploy in D1.
 */
import type {
  AdaptationAuditRow,
  AdaptationRecord,
} from "../../../data/adaptationAuditPorts";

export interface AsyncAdaptationAuditStore {
  async insert(
    rec: AdaptationRecord,
    status: "applied" | "blocked",
    blockReason: string | null,
    now: Date,
  ): Promise<string>;
  list(subject?: string, limit?: number): Promise<AdaptationAuditRow[]>;
}

interface Row {
  id: string; actor: string; subject: string; parameter: string;
  before_value: string; after_value: string; delta: number | null;
  rationale: string; data_window: string; status: "applied" | "blocked";
  block_reason: string | null; created_at: string;
}

export class D1AdaptationAuditStore implements AsyncAdaptationAuditStore {
  constructor(private readonly db: D1Database) {}

  async insert(
    rec: AdaptationRecord,
    status: "applied" | "blocked",
    blockReason: string | null,
    now: Date,
  ): Promise<string> {
    const id = `adapt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await this.db
      .prepare(
        `INSERT INTO mas_adaptation_audit
         (id, actor, subject, parameter, before_value, after_value, delta,
          rationale, data_window, status, block_reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id, rec.actor, rec.subject, rec.parameter, rec.before, rec.after,
        rec.delta, rec.rationale, rec.dataWindow, status, blockReason,
        rec.createdAt ?? now.toISOString(),
      )
      .run();
    return id;
  }

  async list(subject?: string, limit = 100): Promise<AdaptationAuditRow[]> {
    const lim = Math.max(1, Math.min(500, Math.floor(limit)));
    const stmt = subject
      ? this.db.prepare(
          `SELECT * FROM mas_adaptation_audit WHERE subject = ?
           ORDER BY created_at DESC LIMIT ?`,
        ).bind(subject, lim)
      : this.db.prepare(
          `SELECT * FROM mas_adaptation_audit ORDER BY created_at DESC LIMIT ?`,
        ).bind(lim);
    const { results } = await stmt.all<Row>();
    return results.map((r) => ({
      id: r.id, actor: r.actor, subject: r.subject, parameter: r.parameter,
      before: r.before_value, after: r.after_value, delta: r.delta,
      rationale: r.rationale, dataWindow: r.data_window, status: r.status,
      blockReason: r.block_reason ?? null, createdAt: r.created_at,
    }));
  }
}
