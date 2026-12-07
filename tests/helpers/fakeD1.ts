// @vitest-environment node
/**
 * Shared D1Database stand-in over node:sqlite (test-only).
 *
 * One fake, one home: D1-backed tests import this instead of
 * defining their own stand-in. `prepare`/`bind`/`run`/`all`/
 * `first`/`raw` execute against a real in-memory SQLite database,
 * `batch` runs statements in one transaction, and `exec` runs raw
 * SQL — so Drizzle adapters and the migration runner execute
 * faithfully, with no DO and no live D1.
 *
 * Shape history: the Phase 1 #6892 stand-in (plain statement
 * objects) merged with the #6699 stand-in (statement class,
 * `first(columnName?)`, `exec`) — the union of both, so either
 * test's callers keep working.
 */
import { DatabaseSync } from "node:sqlite";
import { initTestD1Sqlite } from "../mock-d1";

class FakeD1Statement {
  readonly #sqlite: DatabaseSync;
  readonly #sql: string;
  readonly #params: unknown[];
  constructor(sqlite: DatabaseSync, sql: string, params: unknown[] = []) {
    this.#sqlite = sqlite;
    this.#sql = sql;
    this.#params = params;
  }
  bind(...params: unknown[]): FakeD1Statement {
    return new FakeD1Statement(this.#sqlite, this.#sql, params);
  }
  async run(): Promise<{ success: boolean; meta: Record<string, unknown>; results: unknown[] }> {
    const info = this.#sqlite.prepare(this.#sql).run(...(this.#params as never[]));
    return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid }, results: [] };
  }
  async all(): Promise<{ success: boolean; meta: Record<string, unknown>; results: unknown[] }> {
    const rows = this.#sqlite.prepare(this.#sql).all(...(this.#params as never[])) as unknown[];
    return { success: true, meta: {}, results: rows };
  }
  async first<T = unknown>(colName?: string): Promise<T | null> {
    const rows = this.#sqlite.prepare(this.#sql).all(...(this.#params as never[])) as Record<string, unknown>[];
    if (rows.length === 0) return null;
    const row = rows[0] as Record<string, unknown>;
    return (colName === undefined ? row : row[colName]) as T;
  }
  async raw<T = unknown>(): Promise<T[]> {
    const rows = this.#sqlite.prepare(this.#sql).all(...(this.#params as never[])) as Record<string, unknown>[];
    return rows.map((row) => Object.values(row)) as T[];
  }
}

export class FakeD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor(empty = false) {
    if (!empty) initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string): FakeD1Statement {
    return new FakeD1Statement(this.sqlite, sql);
  }
  async batch(statements: FakeD1Statement[]): Promise<unknown[]> {
    const results: unknown[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) results.push(await stmt.run());
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
  async exec(query: string): Promise<{ count: number; duration: number }> {
    this.sqlite.exec(query);
    return { count: 0, duration: 0 };
  }
}
