// @vitest-environment node
/**
 * Issue #7245 — reconciler idempotency & post-Drizzle compatibility (#7279, #7296).
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import {
  isReferentialSpineComplete,
  reconcileReferentialSpine,
} from "../src/data/migrationReconciler";
import { migrateD1Database, type MigrationDb } from "../src/data/migrationRunner.deprecated";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): {
      run(...args: unknown[]): unknown;
      all(...args: unknown[]): unknown[];
      get(...args: unknown[]): unknown;
    };
  };
};

const dialect = new SQLiteSyncDialect();

class TestMigrationDb implements MigrationDb {
  readonly sqlite = new DatabaseSync(":memory:");

  async all<T>(query: SQL): Promise<T[]> {
    const built = dialect.sqlToQuery(query);
    return this.sqlite.prepare(built.sql).all(...(built.params as any[])) as T[];
  }

  async run(query: SQL): Promise<unknown> {
    const built = dialect.sqlToQuery(query);
    return this.sqlite.prepare(built.sql).run(...(built.params as any[]));
  }

  async execRaw(text: string): Promise<void> {
    await this.run(sql.raw(text));
  }

  indexExists(name: string): boolean {
    const row = this.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?")
      .get(name) as { name?: string } | undefined;
    return row !== undefined;
  }
}

describe("d1 referential-spine reconciler (#7245, #7279, #7296)", () => {
  it("fresh DB: converges via Drizzle externalized SQL and is idempotent on re-run", async () => {
    const db = new TestMigrationDb();
    const summary = await reconcileReferentialSpine(db);
    expect(summary.mastersCreated).toBeGreaterThanOrEqual(220);
    expect(summary.indexesCreated).toBeGreaterThanOrEqual(190);
    expect(summary.emptyShellsDropped).toBe(0);
    expect(db.indexExists("job_run_records_identity_idx")).toBe(true);
    expect(await isReferentialSpineComplete(db)).toBe(true);

    const repeat = await reconcileReferentialSpine(db);
    expect(repeat.mastersCreated).toBe(0);
    expect(repeat.indexesCreated).toBe(0);
    expect(repeat.emptyShellsDropped).toBe(0);
    expect(repeat.alreadyComplete).toBeGreaterThanOrEqual(400);
    expect(await migrateD1Database(db)).toEqual([]);
  });
});
