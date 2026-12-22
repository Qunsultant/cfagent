/** #7530 DO-exit: D1 adapter (suprares home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #2357 (#1976 step 4b) — the DO-SQLite implementation
 * of the reselection port: the persistence section of the
 * legacy src/services/strategyBankReselection.ts, moved into
 * the data layer statement-for-statement. The service module
 * keeps the pure policy and delegates persistence here.
 */
import type {
  ReselectionProposal,
  ReselectionProposalRecord,
  ReselectionSqlExecutor,
  ReselectionStore,
} from "../../../data/reselectionPorts";

export class D1ReselectionStore {
  constructor(private readonly db: D1Database) {}
  private exec = (sql: string, ...p: unknown[]) => execD1(this.db, sql, ...p);

  async ensureSchema(): Promise<void> { /* schema pre-deploy in D1 (#7530) */ }

  async insertProposal(id: string, userLogin: string, proposal: ReselectionProposal): Promise<void> {
    await this.exec(
      `INSERT INTO mas_strategy_bank_proposals (id, user_login, regime, proposal_json, created_at) VALUES (?, ?, ?, ?, ?)`,
      id,
      userLogin,
      proposal.regime,
      JSON.stringify(proposal),
      proposal.generatedAt
    );
  }

  async listProposals(userLogin: string, limit = 20): Promise<ReselectionProposalRecord[]> {
    
    const rows = Array.from(
      await this.exec(
        `SELECT id, regime, proposal_json, created_at FROM mas_strategy_bank_proposals WHERE user_login = ? ORDER BY created_at DESC LIMIT ?`,
        userLogin,
        limit
      )
    ) as any[];
    return rows.map((row) => ({
      id: String(row.id),
      regime: String(row.regime),
      createdAt: String(row.created_at),
      proposal: JSON.parse(String(row.proposal_json)) as ReselectionProposal,
    }));
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
