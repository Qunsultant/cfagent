/** #7530 DO-exit: D1 adapter (suprares home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #2357 (#1976 step 4b) — the DO-SQLite implementation
 * of the strategy policy state port: the legacy
 * src/services/strategyPolicyState.ts, moved into the data
 * layer statement-for-statement. The service module is now
 * a re-export shim over this adapter and strategyPolicyPorts.
 */
import type {
  StrategyPolicySqlExecutor,
  StrategyPolicyStore,
} from "../../../data/strategyPolicyPorts";

export class D1StrategyPolicyStore {
  constructor(private readonly db: D1Database) {}
  private exec = (sql: string, ...p: unknown[]) => execD1(this.db, sql, ...p);

  async ensureSchema(): Promise<void> { /* schema pre-deploy in D1 (#7530) */ }

  async getCap(strategy: string): Promise<number | null> {
    const rows = Array.from(
      await this.exec(`SELECT cap FROM mas_strategy_weight_caps WHERE strategy = ?`, strategy)
    ) as any[];
    return rows.length > 0 ? rows[0].cap : null;
  }

  async getCaps(): Promise<Record<string, number>> {
    const rows = Array.from(await this.exec(`SELECT strategy, cap FROM mas_strategy_weight_caps`)) as any[];
    const out: Record<string, number> = {};
    for (const r of rows) out[r.strategy] = r.cap;
    return out;
  }

  async setCap(strategy: string, cap: number | null, now: Date = new Date()): Promise<void> {
    if (cap === null) {
      await this.exec(`DELETE FROM mas_strategy_weight_caps WHERE strategy = ?`, strategy);
      return;
    }
    await this.exec(
      `INSERT INTO mas_strategy_weight_caps (strategy, cap, updated_at) VALUES (?, ?, ?) ON CONFLICT(strategy) DO UPDATE SET cap = excluded.cap, updated_at = excluded.updated_at`,
      strategy,
      cap,
      now.toISOString()
    );
  }

  async isGatedOff(strategy: string): Promise<boolean> {
    const rows = Array.from(
      await this.exec(`SELECT gated_off FROM mas_strategy_gates WHERE strategy = ?`, strategy)
    ) as any[];
    return rows.length > 0 && (rows[0].gated_off === 1 || rows[0].gated_off === true);
  }

  async hasGateRow(strategy: string): Promise<boolean> {
    const rows = Array.from(
      await this.exec(`SELECT gated_off FROM mas_strategy_gates WHERE strategy = ?`, strategy)
    ) as any[];
    return rows.length > 0;
  }

  async getGates(): Promise<Record<string, boolean>> {
    const rows = Array.from(await this.exec(`SELECT strategy, gated_off FROM mas_strategy_gates`)) as any[];
    const out: Record<string, boolean> = {};
    for (const r of rows) out[r.strategy] = r.gated_off === 1 || r.gated_off === true;
    return out;
  }

  async setGate(strategy: string, gatedOff: boolean | null, now: Date = new Date()): Promise<void> {
    if (gatedOff === null) {
      await this.exec(`DELETE FROM mas_strategy_gates WHERE strategy = ?`, strategy);
      return;
    }
    await this.exec(
      `INSERT INTO mas_strategy_gates (strategy, gated_off, updated_at) VALUES (?, ?, ?) ON CONFLICT(strategy) DO UPDATE SET gated_off = excluded.gated_off, updated_at = excluded.updated_at`,
      strategy,
      gatedOff ? 1 : 0,
      now.toISOString()
    );
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
