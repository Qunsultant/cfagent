/** #7530 DO-exit: D1 adapter (suprares home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #2356 (#1976 step 4c) — the DO-SQLite implementation
 * of the strategy-review port: the legacy src/services/
 * strategyReviews.ts, moved into the data layer
 * statement-for-statement. The service module is now a
 * re-export shim over this adapter and strategyReviewPorts.
 */
import type {
  StrategyCandidateInput,
  StrategyCandidateReview,
  StrategyReviewSqlExecutor,
  StrategyReviewStore,
} from "../../../data/strategyReviewPorts";

export class D1StrategyReviewStore {
  constructor(private readonly db: D1Database) {}
  private exec = (sql: string, ...p: unknown[]) => execD1(this.db, sql, ...p);

  async ensureSchema(): Promise<void> { /* schema pre-deploy in D1 (#7530) */ }

  async recordCandidates(symbol: string, candidates: StrategyCandidateInput[]): Promise<void> {
    
    const now = new Date().toISOString();
    for (const c of candidates) {
      const id = `${symbol}:${c.id}:${now.slice(0, 10)}`;
      await this.exec(
        `INSERT OR REPLACE INTO mas_strategy_reviews
       (id, symbol, candidate_id, label, rank, rationale, quant_status, decision, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        id, symbol, c.id, c.label, c.rank, c.rationale, c.quantStatus, now
      );
    }
  }

  async list(decision?: string): Promise<StrategyCandidateReview[]> {
    
    const where = decision ? `WHERE decision = '${decision}'` : "";
    const rows = Array.from(
      await this.exec(`SELECT * FROM mas_strategy_reviews ${where} ORDER BY created_at DESC, rank ASC LIMIT 100`)
    ) as any[];
    return rows.map((r) => ({
      id: r.id,
      symbol: r.symbol,
      candidateId: r.candidate_id,
      label: r.label,
      rank: r.rank,
      rationale: r.rationale,
      quantStatus: r.quant_status,
      decision: r.decision,
      decidedAt: r.decided_at,
      createdAt: r.created_at,
    }));
  }

  async decide(id: string, decision: "approved" | "rejected"): Promise<boolean> {
    
    const result = await this.exec(
      `UPDATE mas_strategy_reviews SET decision = ?, decided_at = CURRENT_TIMESTAMP
     WHERE id = ? AND decision = 'pending'`,
      decision, id
    );
    return (result as any).changes > 0;
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
