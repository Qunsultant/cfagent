/** #7530 DO-exit: D1 adapter (suprares home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #2359 (#1976 step 4d) — the DO-SQLite implementation
 * of the screener-preset port: the mas_screener_presets
 * statements from src/server/routes/handlers/screenerPresets.ts (list,
 * insert, existence probe, delete) and
 * src/services/screenerPresetResolution.ts (the run-time
 * resolution read), moved into the data layer
 * statement-for-statement, plus the table's DDL from
 * the orchestrator agent.ensureTables (its ONE home now). Every
 * statement stays scoped by (id, user_login) or user_login —
 * the no-existence-oracle discipline is in the queries, not
 * in caller care.
 */
import type {
  OrchestratorTableSqlExecutor,
  ScreenerPresetPort,
  ScreenerPresetRow,
} from "../../../data/orchestratorTablePorts";

export class D1ScreenerPresetStore {
  constructor(private readonly db: D1Database) {}
  private exec = (sql: string, ...p: unknown[]) => execD1(this.db, sql, ...p);

  async ensureSchema(): Promise<void> { /* schema pre-deploy in D1 (#7530) */ }

  async listByUser(userLogin: string): Promise<ScreenerPresetRow[]> {
    return Array.from(
      await this.exec(
        "SELECT id, user_login, name, asset_class, criteria_json, created_at, updated_at FROM mas_screener_presets WHERE user_login = ? ORDER BY updated_at DESC, created_at DESC",
        userLogin
      )
    ) as ScreenerPresetRow[];
  }

  async insertPreset(row: ScreenerPresetRow): Promise<void> {
    await this.exec(
      "INSERT INTO mas_screener_presets (id, user_login, name, asset_class, criteria_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      row.id,
      row.user_login,
      row.name,
      row.asset_class,
      row.criteria_json,
      row.created_at,
      row.updated_at
    );
  }

  async existsForUser(id: string, userLogin: string): Promise<boolean> {
    const rows = Array.from(
      await this.exec("SELECT id FROM mas_screener_presets WHERE id = ? AND user_login = ?", id, userLogin)
    );
    return rows.length > 0;
  }

  async deleteForUser(id: string, userLogin: string): Promise<void> {
    await this.exec("DELETE FROM mas_screener_presets WHERE id = ? AND user_login = ?", id, userLogin);
  }

  async getResolutionRow(
    id: string,
    userLogin: string
  ): Promise<{ asset_class: unknown; criteria_json: unknown } | null> {
    const rows = Array.from(
      await this.exec(
        "SELECT asset_class, criteria_json FROM mas_screener_presets WHERE id = ? AND user_login = ?",
        id,
        userLogin
      )
    ) as Array<{ asset_class: unknown; criteria_json: unknown }>;
    return rows[0] ?? null;
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
