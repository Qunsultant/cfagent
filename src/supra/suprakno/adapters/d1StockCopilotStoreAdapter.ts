/** #7530 DO-exit: D1 adapter (suprakno home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #3391 (parent #3380) — the DO-SQLite implementation of
 * the Stock Copilot position-store port: every
 * `stock_copilot_positions` statement of the legacy
 * src/services/stockCopilotStore.ts, moved into the data layer
 * statement-for-statement. The service module keeps the record
 * construction and the async API; this store holds the SQL,
 * including the table's DDL (its one home now).
 */
import {
  COPILOT_POSITIONS_TABLE,
  type CloseCopilotPositionPatch,
  type CopilotPositionRecord,
  type StockCopilotPositionPort,
  type StockCopilotStoreSqlExecutor,
} from "../../../data/stockCopilotStorePorts";

const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0));
const str = (v: unknown): string => (typeof v === "string" ? v : String(v ?? ""));
const numOrNull = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);
const strOrNull = (v: unknown): string | null =>
  v === null || v === undefined ? null : String(v);

function mapPosition(row: Record<string, unknown>): CopilotPositionRecord {
  return {
    id: str(row.id),
    userLogin: str(row.user_login),
    symbol: str(row.symbol),
    strategy: str(row.strategy),
    quantity: num(row.quantity),
    entryPrice: num(row.entry_price),
    stopPrice: num(row.stop_price),
    targetPrice: num(row.target_price),
    brokerOrderRef: str(row.broker_order_ref),
    entrySession: strOrNull(row.entry_session),
    entryOrderType: strOrNull(row.entry_order_type),
    status: str(row.status) === "closed" ? "closed" : "open",
    openedAt: str(row.opened_at),
    closedAt: strOrNull(row.closed_at),
    exitBrokerOrderRef: strOrNull(row.exit_broker_order_ref),
    exitPrice: numOrNull(row.exit_price),
    exitReason: strOrNull(row.exit_reason),
  };
}

export class D1StockCopilotPositionStore {
  constructor(private readonly db: D1Database) {}
  private exec = (sql: string, ...p: unknown[]) => execD1(this.db, sql, ...p);

  async ensureSchema(): Promise<void> { /* schema pre-deploy in D1 (#7530) */ }

  async insertPosition(record: CopilotPositionRecord): Promise<void> {
    await this.exec(
      `INSERT INTO ${COPILOT_POSITIONS_TABLE} (id, user_login, symbol, strategy, quantity, entry_price, stop_price, target_price, broker_order_ref, status, opened_at, closed_at, exit_broker_order_ref, exit_price, exit_reason, entry_session, entry_order_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      record.id,
      record.userLogin,
      record.symbol,
      record.strategy,
      record.quantity,
      record.entryPrice,
      record.stopPrice,
      record.targetPrice,
      record.brokerOrderRef,
      record.status,
      record.openedAt,
      record.closedAt,
      record.exitBrokerOrderRef,
      record.exitPrice,
      record.exitReason,
      record.entrySession ?? null,
      record.entryOrderType ?? null,
    );
  }

  async listOpenPositions(userLogin: string): Promise<CopilotPositionRecord[]> {
    const rows = [
      ...await this.exec(
        `SELECT * FROM ${COPILOT_POSITIONS_TABLE} WHERE user_login = ? AND status = 'open' ORDER BY opened_at ASC`,
        userLogin,
      ),
    ] as Array<Record<string, unknown>>;
    return rows.map(mapPosition);
  }

  async closePosition(id: string, patch: CloseCopilotPositionPatch): Promise<void> {
    await this.exec(
      `UPDATE ${COPILOT_POSITIONS_TABLE} SET status = ?, exit_broker_order_ref = ?, exit_price = ?, exit_reason = ?, closed_at = ? WHERE id = ?`,
      "closed",
      patch.exitBrokerOrderRef,
      patch.exitPrice,
      patch.exitReason,
      patch.closedAt,
      id,
    );
  }

  async listClosedPositions(
    userLogin: string,
    limit: number,
  ): Promise<CopilotPositionRecord[]> {
    const rows = [
      ...await this.exec(
        `SELECT * FROM ${COPILOT_POSITIONS_TABLE} WHERE user_login = ? AND status = 'closed' ORDER BY closed_at DESC, rowid DESC LIMIT ?`,
        userLogin,
        limit,
      ),
    ] as Array<Record<string, unknown>>;
    return rows.map(mapPosition);
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
