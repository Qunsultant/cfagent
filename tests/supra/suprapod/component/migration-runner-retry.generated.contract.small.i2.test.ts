// Generated mirrored contract for SupraPod migration convergence (#7530):
// flat manual tests/migration_runner_retry_7249.test.ts retired into
// this suite, titles preserved; comment-prefixed ALTER cases added.
// @vitest-environment node
/**
 * Issue #7249 — the migration runner must converge on retry after a
 * partial apply.
 *
 * Live failure (2026-12-05): the Schedules list and the workflow-runs
 * canonical reads fail because `applyMigrations` retries migration
 * 0109 and dies on `ALTER TABLE agent_bundle_purchases RENAME TO
 * agent_bundle_purchases_legacy` — the rename already landed on the
 * first (half-applied) attempt, and the runner re-runs every
 * statement of an unmarked migration one by one, NOT in a
 * transaction, marker LAST. The same wedge shows in the test env:
 * the inventory pin's probes trigger `ensureD1Marketplace` →
 * `applyMigrations(ALL_MIGRATIONS)`, and the retry dies on
 * `ALTER TABLE agent_commercial_accounts ADD COLUMN tier_source`
 * ("duplicate column name: tier_source", migration 0008).
 *
 * Both violate the runner's own header contract ("statements are all
 * `IF NOT EXISTS` / `OR IGNORE` shaped, so a partial apply converges
 * on retry"): a bare `ALTER TABLE … ADD COLUMN`, a bare `ALTER
 * TABLE … RENAME TO …`, and a bare `CREATE TABLE …` are not
 * idempotent. The fix is statement-level already-achieved skips in
 * `applyMigrations`; these tests pin the convergence property
 * (red-first: they fail on the unpatched runner).
 */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { SQL } from "drizzle-orm";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import {
  applyMigrations,
  type DataMigration,
  type MigrationDb,
} from "../../../../src/data/migrationRunner";

const dialect = new SQLiteSyncDialect();

class SqliteMigrationDb implements MigrationDb {
  readonly sqlite = new DatabaseSync(":memory:");

  async all<T>(query: SQL): Promise<T[]> {
    const built = dialect.sqlToQuery(query);
    return this.sqlite.prepare(built.sql).all(...(built.params as any[])) as T[];
  }

  async run(query: SQL): Promise<unknown> {
    const built = dialect.sqlToQuery(query);
    return this.sqlite.prepare(built.sql).run(...(built.params as any[]));
  }
}

describe("migration runner retry convergence (#7249)", () => {
  it("two concurrent applyMigrations() calls both converge (concurrent-ensure race)", async () => {
    const db = new SqliteMigrationDb();
    const results = await Promise.allSettled([
      applyMigrations(db),
      applyMigrations(db),
    ]);
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    expect(rejected).toEqual([]);
    // And the schema is fully applied exactly once.
    const third = await applyMigrations(db);
    expect(third).toEqual([]);
  });

  it("a half-applied RENAME migration converges on retry (live 0109 wedge)", async () => {
    const db = new SqliteMigrationDb();
    const migration: DataMigration = {
      version: 999001,
      name: "999001_rename_wedge",
      sql: [
        "ALTER TABLE agent_bundle_purchases RENAME TO agent_bundle_purchases_legacy",
        "CREATE TABLE IF NOT EXISTS agent_bundle_purchases (id TEXT PRIMARY KEY)",
      ].join(";\n"),
    };
    // Pre-seed the post-RENAME state with no marker, exactly as a
    // half-applied first attempt leaves it: the legacy table exists,
    // the source table is gone.
    db.sqlite.exec(
      "CREATE TABLE agent_bundle_purchases_legacy (id TEXT PRIMARY KEY)",
    );
    await expect(applyMigrations(db, [migration])).resolves.toBeDefined();
    // The fresh table the second statement creates must exist.
    const rows = db.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('agent_bundle_purchases', 'agent_bundle_purchases_legacy') ORDER BY name",
      )
      .all() as { name: string }[];
    expect(rows.map((r) => r.name)).toEqual([
      "agent_bundle_purchases",
      "agent_bundle_purchases_legacy",
    ]);
  });

  it("a half-applied 0109 version-move converges on retry (RENAME + CREATE + copy landed, DROP pending)", async () => {
    const db = new SqliteMigrationDb();
    // The exact 0109 shape: rename, recreate, copy back from the
    // legacy table, drop the legacy table.
    const migration: DataMigration = {
      version: 999003,
      name: "999003_version_move_wedge",
      sql: [
        "ALTER TABLE agent_bundle_purchases RENAME TO agent_bundle_purchases_legacy",
        "CREATE TABLE agent_bundle_purchases (id TEXT PRIMARY KEY, status TEXT NOT NULL)",
        "INSERT INTO agent_bundle_purchases (id, status) SELECT id, status FROM agent_bundle_purchases_legacy",
        "DROP TABLE agent_bundle_purchases_legacy",
      ].join(";\n"),
    };
    // Pre-seed the half-applied state: the rename landed, the fresh
    // table was created AND the rows copied, the DROP has not run,
    // no marker.
    db.sqlite.exec(
      "CREATE TABLE agent_bundle_purchases_legacy (id TEXT PRIMARY KEY, status TEXT NOT NULL)",
    );
    db.sqlite.exec(
      "INSERT INTO agent_bundle_purchases_legacy VALUES ('b1', 'active')",
    );
    db.sqlite.exec(
      "CREATE TABLE agent_bundle_purchases (id TEXT PRIMARY KEY, status TEXT NOT NULL)",
    );
    db.sqlite.exec("INSERT INTO agent_bundle_purchases VALUES ('b1', 'active')");
    await expect(applyMigrations(db, [migration])).resolves.toBeDefined();
    // The DROP ran: the legacy table is gone and the row survives.
    const tables = db.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'agent_bundle_purchases%' ORDER BY name",
      )
      .all() as { name: string }[];
    expect(tables.map((t) => t.name)).toEqual(["agent_bundle_purchases"]);
    const rows = db.sqlite
      .prepare("SELECT id, status FROM agent_bundle_purchases")
      .all();
    expect(rows).toEqual([{ id: "b1", status: "active" }]);
  });

  it("a half-applied ADD COLUMN migration converges on retry (test-env 0008 wedge)", async () => {
    const db = new SqliteMigrationDb();
    const migration: DataMigration = {
      version: 999002,
      name: "999002_add_column_wedge",
      sql: [
        "CREATE TABLE IF NOT EXISTS agent_commercial_accounts (id TEXT PRIMARY KEY, tier TEXT NOT NULL)",
        "ALTER TABLE agent_commercial_accounts ADD COLUMN tier_source TEXT",
        "CREATE TABLE IF NOT EXISTS agent_journal_accounts (code TEXT PRIMARY KEY)",
      ].join(";\n"),
    };
    // Pre-seed the half-applied state: the column already landed,
    // the later table did not, no marker.
    db.sqlite.exec(
      "CREATE TABLE agent_commercial_accounts (id TEXT PRIMARY KEY, tier TEXT NOT NULL, tier_source TEXT)",
    );
    await expect(applyMigrations(db, [migration])).resolves.toBeDefined();
    const columns = db.sqlite
      .prepare("PRAGMA table_info(agent_commercial_accounts)")
      .all() as { name: string }[];
    expect(columns.map((c) => c.name)).toContain("tier_source");
    const journal = db.sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'agent_journal_accounts'",
      )
      .all();
    expect(journal).toHaveLength(1);
  });

  it("a drizzle-wrapped duplicate-column error still converges (the pin-run shape)", async () => {
    // The pin run's unhandled rejection was a DrizzleQueryError:
    // its message is only "Failed query: <sql>" and the SQLite
    // reason ("duplicate column name: …") lives in `cause`. The
    // already-achieved check must read the cause chain, or the
    // convergent retry rethrows and the floating ensure surfaces
    // as an unhandled rejection (vitest exit 1 with all tests
    // green).
    const inner = new SqliteMigrationDb();
    const wrappingDb: MigrationDb = {
      async all<T>(query: SQL): Promise<T[]> {
        return inner.all<T>(query);
      },
      async run(query: SQL): Promise<unknown> {
        try {
          return await inner.run(query);
        } catch (err) {
          const wrapped = new Error(
            `Failed query: ${dialect.sqlToQuery(query).sql}\nparams: `,
          );
          (wrapped as { cause?: unknown }).cause = err;
          throw wrapped;
        }
      },
    };
    const migration: DataMigration = {
      version: 999004,
      name: "999004_wrapped_error_wedge",
      sql: [
        "CREATE TABLE IF NOT EXISTS agent_commercial_accounts (id TEXT PRIMARY KEY, tier TEXT NOT NULL)",
        "ALTER TABLE agent_commercial_accounts ADD COLUMN tier_source TEXT",
      ].join(";\n"),
    };
    inner.sqlite.exec(
      "CREATE TABLE agent_commercial_accounts (id TEXT PRIMARY KEY, tier TEXT NOT NULL, tier_source TEXT)",
    );
    await expect(applyMigrations(wrappingDb, [migration])).resolves.toBeDefined();
  });

  it("batch path converges on backtick ADD duplicate column (0008 parent_job_id shape)", async () => {
    // Owner Docker 2026-12-16: local D1 already carried
    // mas_async_jobs.parent_job_id with migration 0008 unrecorded;
    // the atomic batch failed duplicate-column, health gate 503,
    // container restart loop. 0008 uses ALTER TABLE `t` ADD `c`
    // (no COLUMN keyword, backticks) — the already-achieved regex
    // must recognise it and the batch path must fall back to it.
    const inner = new SqliteMigrationDb();
    inner.sqlite.exec(
      "CREATE TABLE mas_async_jobs (job_id TEXT PRIMARY KEY, parent_job_id TEXT)",
    );
    const batchDb = Object.assign(Object.create(Object.getPrototypeOf(inner)), inner, {
      $client: {
        prepare(sqlText: string) {
          return {
            bind: (...params: unknown[]) => ({
              run: async () => inner.sqlite.prepare(sqlText).run(...(params as any[])),
            }),
          };
        },
        async batch(statements: Array<{ run(): Promise<unknown> }>) {
          const out = [];
          for (const s of statements) out.push(await s.run());
          return out;
        },
      },
    }) as MigrationDb;
    // Bind all/run to inner (Object.assign copies own props only).
    batchDb.all = inner.all.bind(inner);
    batchDb.run = inner.run.bind(inner);
    const migration: DataMigration = {
      version: 999005,
      name: "999005_async_jobs_ledger_shape",
      sql: [
        "ALTER TABLE `mas_async_jobs` ADD `parent_job_id` text",
        "ALTER TABLE `mas_async_jobs` ADD `job_kind` text",
      ].join(";\n"),
    };
    await expect(applyMigrations(batchDb, [migration])).resolves.toBeDefined();
    const columns = inner.sqlite
      .prepare("PRAGMA table_info(mas_async_jobs)")
      .all() as { name: string }[];
    expect(columns.map((c) => c.name)).toEqual(
      expect.arrayContaining(["parent_job_id", "job_kind"]),
    );
    // Retry is a no-op (marker recorded).
    await expect(applyMigrations(batchDb, [migration])).resolves.toEqual([]);
  });
  it("comment-prefixed ADD COLUMN converges when column exists, no marker (#7530)", async () => {
    const db = new SqliteMigrationDb();
    db.sqlite.exec(
      "CREATE TABLE stock_copilot_activity (id TEXT PRIMARY KEY, mode TEXT, critic_verdict_json TEXT)",
    );
    const migration: DataMigration = {
      version: 9997530,
      name: "9997530_stock_copilot_activity_mode",
      sql: [
        "-- Issue #7530 — mode/critic columns.",
        "-- Leading comments must not defeat already-achieved skip.",
        "ALTER TABLE `stock_copilot_activity` ADD COLUMN `mode` text",
        "--> statement-breakpoint",
        "ALTER TABLE `stock_copilot_activity` ADD COLUMN `critic_verdict_json` text",
      ].join("\n"),
    };
    await expect(applyMigrations(db, [migration])).resolves.toEqual([9997530]);
    await expect(applyMigrations(db, [migration])).resolves.toEqual([]);
  });

  it("comment-prefixed ADD COLUMN applies on fresh table (#7530)", async () => {
    const db = new SqliteMigrationDb();
    db.sqlite.exec("CREATE TABLE stock_copilot_activity (id TEXT PRIMARY KEY)");
    const migration: DataMigration = {
      version: 9997531,
      name: "9997531_stock_copilot_activity_mode_fresh",
      sql: "-- #7530 fresh\nALTER TABLE `stock_copilot_activity` ADD COLUMN `mode` text",
    };
    await expect(applyMigrations(db, [migration])).resolves.toEqual([9997531]);
    const cols = db.sqlite
      .prepare("PRAGMA table_info(stock_copilot_activity)")
      .all() as { name: string }[];
    expect(cols.map((c) => c.name)).toContain("mode");
  });
});
