/**
 * #7530 DO-exit batch 1 — D1 implementation of the learnings port
 * (SupraKno home). Portable ANSI SQL only; schema pre-deploy in D1
 * (mas_learnings). No runtime DDL, no deprecated catalogue imports.
 */
import type { Learning, RecordLearningInput } from "../../../data/learningsStorePorts";

export interface AsyncLearningsStore {
  record(learning: RecordLearningInput): Promise<string>;
  supersede(oldId: string, newId: string): Promise<void>;
  getActive(domain?: string): Promise<Learning[]>;
  getHistory(domain?: string): Promise<Learning[]>;
}

interface Row {
  id: string; domain: string; observation: string; evidence_refs: string;
  confidence: number; created_at: string; superseded_by: string | null;
  source: Learning["source"];
}

const mapRow = (r: Row): Learning => ({
  id: r.id, domain: r.domain, observation: r.observation,
  evidenceRefs: JSON.parse(r.evidence_refs || "[]"),
  confidence: r.confidence, createdAt: r.created_at,
  supersededBy: r.superseded_by, source: r.source,
});

export class D1LearningsStore implements AsyncLearningsStore {
  constructor(private readonly db: D1Database) {}

  async record(learning: RecordLearningInput): Promise<string> {
    const id = `learn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await this.db
      .prepare(
        `INSERT INTO mas_learnings
         (id, domain, observation, evidence_refs, confidence, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id, learning.domain, learning.observation,
        JSON.stringify(learning.evidenceRefs || []),
        learning.confidence ?? 0.5, learning.source || "reflection",
        new Date().toISOString(),
      )
      .run();
    return id;
  }

  async supersede(oldId: string, newId: string): Promise<void> {
    await this.db
      .prepare(`UPDATE mas_learnings SET superseded_by = ? WHERE id = ?`)
      .bind(newId, oldId)
      .run();
  }

  async getActive(domain?: string): Promise<Learning[]> {
    const stmt = domain
      ? this.db.prepare(
          `SELECT * FROM mas_learnings
           WHERE superseded_by IS NULL AND domain = ?
           ORDER BY created_at DESC LIMIT 50`,
        ).bind(domain)
      : this.db.prepare(
          `SELECT * FROM mas_learnings WHERE superseded_by IS NULL
           ORDER BY created_at DESC LIMIT 50`,
        );
    const { results } = await stmt.all<Row>();
    return results.map(mapRow);
  }

  async getHistory(domain?: string): Promise<Learning[]> {
    const stmt = domain
      ? this.db.prepare(
          `SELECT * FROM mas_learnings WHERE domain = ?
           ORDER BY created_at DESC LIMIT 100`,
        ).bind(domain)
      : this.db.prepare(
          `SELECT * FROM mas_learnings ORDER BY created_at DESC LIMIT 100`,
        );
    const { results } = await stmt.all<Row>();
    return results.map(mapRow);
  }
}
