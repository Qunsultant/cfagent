/**
 * Migration registry & runner verification (#3189, updated for Drizzle Kit #7279).
 * Preserves this filename per `scripts/check-migration-pins.sh` and Policy Gate (i).
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { planPreCutoverReconciliation } from "../scripts/ci/predeploy-d1-migrate.mjs";
import * as migrationRunner from "../src/data/migrationRunner";
import {
  DRIZZLE_MIGRATIONS,
  applyMigrations,
  migrateD1Database,
  type DataMigration,
  type MigrationDb,
} from "../src/data/migrationRunner";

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

function makeSqliteMigrationDb(sqlite: InstanceType<typeof DatabaseSync>): MigrationDb {
  return {
    async run(query: unknown) {
      if (typeof query === "string") {
        sqlite.exec(query);
        return;
      }
      const q = query as { queryChunks?: unknown[] };
      if (Array.isArray(q?.queryChunks)) {
        const parts: string[] = [];
        const params: unknown[] = [];
        for (const c of q.queryChunks) {
          if (c && typeof c === "object" && "value" in c && Array.isArray((c as { value: unknown }).value)) {
            parts.push(((c as { value: string[] }).value).join(""));
          } else {
            parts.push("?");
            params.push(c);
          }
        }
        sqlite.prepare(parts.join("")).run(...params);
      }
    },
    async all<T = unknown>(query: unknown): Promise<T[]> {
      const q = query as { queryChunks?: unknown[] };
      if (Array.isArray(q?.queryChunks)) {
        const parts: string[] = [];
        const params: unknown[] = [];
        for (const c of q.queryChunks) {
          if (c && typeof c === "object" && "value" in c && Array.isArray((c as { value: unknown }).value)) {
            parts.push(((c as { value: string[] }).value).join(""));
          } else {
            parts.push("?");
            params.push(c);
          }
        }
        return sqlite.prepare(parts.join("")).all(...params) as T[];
      }
      return [];
    },
  };
}

describe("migration registry (canonical Drizzle externalized SQL, #7279)", () => {
  it("exposes strictly ordered generated SQL migrations with zero hardcoded MIGRATION_0* registry consts", () => {
    expect(DRIZZLE_MIGRATIONS.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < DRIZZLE_MIGRATIONS.length; i += 1) {
      const m = DRIZZLE_MIGRATIONS[i];
      expect(m.version).toBe(i + 1);
      expect(m.tag.length).toBeGreaterThan(0);
      expect(m.statements.length).toBeGreaterThan(0);
    }
    const legacyConstNames = Object.keys(migrationRunner).filter(
      (k) => k === "ALL_MIGRATIONS" || /^MIGRATION_0\d+_/.test(k),
    );
    expect(legacyConstNames).toEqual([]);
  });

  it("applies generated Drizzle SQL migrations idempotently to an empty DB and a pre-cutover v115 DB", async () => {
    const emptySqlite = new DatabaseSync(":memory:");
    const emptyDb = makeSqliteMigrationDb(emptySqlite);
    const first = await migrateD1Database(emptyDb);
    expect(first.length).toBe(DRIZZLE_MIGRATIONS.length);
    const second = await applyMigrations(emptyDb);
    expect(second).toEqual([]);

    const preCutoverSqlite = new DatabaseSync(":memory:");
    const preDb = makeSqliteMigrationDb(preCutoverSqlite);
    preCutoverSqlite.exec(
      "CREATE TABLE _migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at_ms INTEGER NOT NULL);",
    );
    preCutoverSqlite
      .prepare("INSERT INTO _migrations (version, name, applied_at_ms) VALUES (?, ?, ?)")
      .run(115, "0115_mas_reports", 1);
    const preFirst = await migrateD1Database(preDb);
    expect(preFirst).toEqual([1, 2]);
    const preSecond = await migrateD1Database(preDb);
    expect(preSecond).toEqual([]);
  });

  it("rejects mismatched custom DataMigration names for the same version", async () => {
    const sqlite = new DatabaseSync(":memory:");
    const db = makeSqliteMigrationDb(sqlite);
    const m1: DataMigration = {
      version: 1,
      name: "first",
      sql: "CREATE TABLE IF NOT EXISTS t1 (id TEXT PRIMARY KEY)",
    };
    const m1Drift: DataMigration = {
      version: 1,
      name: "renamed",
      sql: "CREATE TABLE IF NOT EXISTS t1 (id TEXT PRIMARY KEY)",
    };
    expect(await applyMigrations(db, [m1])).toEqual([1]);
    await expect(applyMigrations(db, [m1Drift])).rejects.toThrow(/different name/);
  });

  it("predeploy reconciliation upgrades a populated pre-cutover v115 DB without missing-column index errors (#7331)", () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(`
      CREATE TABLE _migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at_ms INTEGER NOT NULL);
      INSERT INTO _migrations VALUES (115, '0115_mas_reports', 1);
      CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC);
      CREATE TABLE unified_schedules (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        state TEXT NOT NULL,
        callback TEXT NOT NULL,
        operation TEXT NOT NULL,
        definition_json TEXT NOT NULL,
        owner_login TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO unified_schedules VALUES ('sched-1', 'stock', 'active', 'cb', 'op', '{}', 'alice', '2026-01-01', '2026-01-01');
    `);

    const existingTables = new Set(
      (
        sqlite
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
          .all() as Array<{ name: string }>
      ).map((r) => r.name),
    );
    const existingColumnsByTable = new Map<string, Set<string>>();
    for (const tbl of existingTables) {
      const cols = (sqlite.prepare(`PRAGMA table_info("${tbl}")`).all() as Array<{ name: string }>).map(
        (c) => c.name,
      );
      existingColumnsByTable.set(tbl, new Set(cols));
    }

    const migrationsDir = path.resolve(__dirname, "../src/data/migrations");
    const stmts = planPreCutoverReconciliation({
      existingTables,
      existingColumnsByTable,
      initialSchemaSql: readFileSync(path.join(migrationsDir, "0000_initial_schema.sql"), "utf8"),
      seedsSql: readFileSync(path.join(migrationsDir, "0001_seeds.sql"), "utf8"),
      preCutoverVersion: 115,
    });

    sqlite.exec(stmts.map((s) => `${s};`).join("\n"));

    const cols = (
      sqlite.prepare("PRAGMA table_info(unified_schedules)").all() as Array<{ name: string }>
    ).map((c) => c.name);
    expect(cols).toContain("tenant_id");

    const row = sqlite
      .prepare("SELECT id, tenant_id FROM unified_schedules WHERE id = 'sched-1'")
      .get() as { id: string; tenant_id: string | null };
    expect(row).toEqual({ id: "sched-1", tenant_id: null });

    const d1Migs = sqlite.prepare("SELECT name FROM d1_migrations ORDER BY id").all() as Array<{
      name: string;
    }>;
    expect(d1Migs.map((r) => r.name)).toEqual(["0000_initial_schema.sql", "0001_seeds.sql"]);
  });
});
