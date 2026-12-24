/**
 * Migration registry & runner verification (#3189, updated for Drizzle Kit #7279).
 * Preserves this filename per `scripts/check-migration-pins.sh` and Policy Gate (i).
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { handleMigratorRequest } from "../scripts/ci/d1-migrator-worker.mjs";
import {
  extractWorkersDevUrl,
  listMigrationFiles,
  loadPredeployConfig,
  parseWranglerD1Binding,
  planMigrationStatements,
  planPreCutoverReconciliation,
} from "../scripts/ci/predeploy-d1-migrate.mjs";
import * as migrationRunner from "../src/data/migrationRunner.deprecated";
import {
  DRIZZLE_MIGRATIONS,
  applyMigrations,
  migrateD1Database,
  type DataMigration,
  type MigrationDb,
} from "../src/data/migrationRunner.deprecated";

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
    // Strictly ordered; version 11 is reserved for CDO S4's 0010
    // (#7558 takes 0011 / version 12), so contiguity allows that
    // one reserved gap until S4 lands.
    let previous = 0;
    for (let i = 0; i < DRIZZLE_MIGRATIONS.length; i += 1) {
      const m = DRIZZLE_MIGRATIONS[i];
      expect(m.version).toBeGreaterThan(previous);
      previous = m.version;
      expect(m.tag.length).toBeGreaterThan(0);
      // #7654: retired seed migrations are comment-only DDL.
      if (!["0001_seeds","0002_restore_stock_market_screen","0004_spine_default_parents","0007_job_definition_seeds"].includes(m.tag)) {
        expect(m.statements.length).toBeGreaterThan(0);
      }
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
    // Issue #7353 — version 3 (the 0002 stock-screen restore)
    // applies on the pre-cutover DB too: 0001 is recorded without
    // running (its seeds are skipped), but 0002 runs.
    // Issue #7320 slice 2 — version 4 (0003 tick history) runs too;
    // its DDL creates schedule_tick_history.
    // Issue #7146 — version 5 (0004 spine parents) runs too;
    // its INSERTs seed the default parents.
    // Issue #7481 — version 6 (0005 loop settings) runs too;
    // its DDL creates agent_schedule_loop_settings.
    // Issue #6117 — version 7 (0006 atomic keys) runs too;
    // its DDL atomizes keys into composite PKs.
    // Issue #7146 — version 8 (0007 job definition seeds) runs too;
    // its INSERTs seed the job-definition rows the definition FKs need.
    // #7402 S3 — version 9 (0008 async jobs ledger); version 10 (0009 profile broker); version 12 (0011 catalog kind equity, #7558; 0010 reserved for CDO S4) runs too;
    // its DDL adds the broker column only (no new table; no data migration).
    // Issue #7424 — version 11 (0010 watchdog markers) runs too;
    // its DDL creates schedule_watchdog_first_seen + goal_firing_markers.
    // #6118 S4 — version 12 (0011 join tables) runs too; its rebuilds
    // drop the three JSON FK columns and create the three join tables.
    expect(preFirst).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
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

function makeFakeD1Binding(sqlite: InstanceType<typeof DatabaseSync>) {
  const prepare = (sql: string) => ({
    sql,
    bind(...params: unknown[]) {
      return { sql, params };
    },
    async all<T = unknown>() {
      return { results: sqlite.prepare(sql).all() as T[] };
    },
    async first<T = unknown>() {
      return (sqlite.prepare(sql).get() as T | undefined) ?? null;
    },
    async run() {
      sqlite.prepare(sql).run();
      return { success: true };
    },
  });
  return {
    prepare,
    async batch(stmts: Array<{ sql: string }>) {
      for (const stmt of stmts) {
        sqlite.exec(stmt.sql);
      }
      return stmts.map(() => ({ success: true }));
    },
  };
}

describe("pre-deploy D1 migrator Worker & config (#7331)", () => {
  const VALID_TOKEN = "a".repeat(64);

  it("loads externalized predeploy config and wrangler AGENT_DB binding", () => {
    const cfg = loadPredeployConfig(path.resolve(__dirname, "../scripts/ci/predeploy-d1.config.json"));
    expect(cfg.bindingName).toBe("AGENT_DB");
    expect(cfg.migratorWorkerName).toBe("ai-search-agent-d1-migrator");
    expect(cfg.workerBatchSize).toBeGreaterThan(0);

    const d1 = parseWranglerD1Binding(path.resolve(__dirname, "../wrangler.jsonc"), cfg.bindingName);
    expect(d1.binding).toBe("AGENT_DB");
    expect(d1.database_name).toBe("agentdb");
    expect(d1.database_id).toMatch(/^[0-9a-f-]{36}$/);

    const files = listMigrationFiles(path.resolve(__dirname, "../", cfg.migrationsDir));
    expect(files.slice(0, 2)).toEqual(["0000_initial_schema.sql", "0001_seeds.sql"]);
  });

  it("plans the key-atomization upgrade only for a complete legacy schema", () => {
    const config = loadPredeployConfig();
    const migrationsDir = path.resolve(__dirname, "../", config.migrationsDir);
    const migrationFiles = listMigrationFiles(migrationsDir);
    const freshPlan = planMigrationStatements({
      existingTables: [],
      existingColumnsByTable: {},
      preCutoverVersion: 0,
      migrationsDir,
      migrationFiles,
    });
    expect(freshPlan.mode).toBe("fresh");
    expect(freshPlan.statements).not.toContainEqual(
      expect.stringContaining("ALTER TABLE `job_pipeline_artifacts` RENAME TO"),
    );
    expect(freshPlan.statements).toContain(
      "INSERT OR IGNORE INTO d1_migrations (name) VALUES ('0006_key_atomization_6117.sql')",
    );

    const legacyColumns = {
      job_pipeline_artifacts: ["id", "run_id", "artifact_key"],
      job_pipeline_definition_versions: ["id", "job_id", "version"],
      agent_price_catalogue: ["id", "product_id", "segment", "version"],
      mas_delivery_claims: ["key"],
      job_pipeline_instances: ["job_id"],
    };
    const legacyTables = Object.keys(legacyColumns);
    const legacyPlan = planMigrationStatements({
      existingTables: ["d1_migrations", ...legacyTables],
      existingColumnsByTable: legacyColumns,
      preCutoverVersion: 0,
      appliedD1Migrations: migrationFiles.filter((file) => file !== "0006_key_atomization_6117.sql"),
      migrationsDir,
      migrationFiles,
    });
    expect(legacyPlan.mode).toBe("managed-incremental");
    expect(legacyPlan.statements).toContainEqual(
      expect.stringContaining("ALTER TABLE `job_pipeline_artifacts` RENAME TO"),
    );
    expect(() =>
      planMigrationStatements({
        existingTables: ["d1_migrations", ...legacyTables.slice(0, 1)],
        existingColumnsByTable: { job_pipeline_artifacts: legacyColumns.job_pipeline_artifacts },
        preCutoverVersion: 0,
        migrationsDir,
        migrationFiles,
      }),
    ).toThrow(/only 1 of 5 legacy key tables are present/);
  });

  it("skips ALTER ADD for existing columns and stamps the migration (parent_job_id RCA)", () => {
    const config = loadPredeployConfig();
    const migrationsDir = path.resolve(__dirname, "../", config.migrationsDir);
    const plan = planMigrationStatements({
      existingTables: ["d1_migrations", "mas_async_jobs"],
      existingColumnsByTable: { mas_async_jobs: ["job_id", "parent_job_id"] },
      preCutoverVersion: 0,
      appliedD1Migrations: ["0000_initial_schema.sql"],
      migrationsDir,
      migrationFiles: ["0008_async_jobs_d1_ledger_7505.sql"],
    });
    expect(plan.statements.some((s: string) => /ADD.*parent_job_id/.test(s))).toBe(false);
    expect(plan.statements.some((s: string) => /ADD.*job_kind/.test(s))).toBe(true);
    expect(plan.statements).toContain(
      "INSERT OR IGNORE INTO d1_migrations (name) VALUES ('0008_async_jobs_d1_ledger_7505.sql')",
    );
  });

  it("#8377 managed DB with markers but missing profile tables reconciles baseline", () => {
    const config = loadPredeployConfig();
    const migrationsDir = path.resolve(__dirname, "../", config.migrationsDir);
    const migrationFiles = listMigrationFiles(migrationsDir);
    const plan = planMigrationStatements({
      existingTables: ["d1_migrations", "iaaa_sessions"],
      existingColumnsByTable: { iaaa_sessions: ["id"] },
      preCutoverVersion: 115,
      appliedD1Migrations: migrationFiles,
      migrationsDir,
      migrationFiles,
    });
    expect(plan.mode).toBe("managed-reconcile");
    expect(plan.statements).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS `agent_user_profiles`"),
    );
    expect(plan.statements).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS `agent_profile_idempotency_keys`"),
    );
    expect(plan.statements).toContainEqual(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS `agent_identity_attribute_index`"),
    );
  });

  it("validates deployed workers.dev URLs strictly before issuing HTTP calls", () => {
    const sampleOut = `
Deployed ai-search-agent-d1-migrator triggers (0.50 sec)
  https://ai-search-agent-d1-migrator.example-acct.workers.dev
`;
    expect(extractWorkersDevUrl(sampleOut, "ai-search-agent-d1-migrator")).toBe(
      "https://ai-search-agent-d1-migrator.example-acct.workers.dev",
    );
    expect(() =>
      extractWorkersDevUrl("https://evil.example.com", "ai-search-agent-d1-migrator"),
    ).toThrow(/Could not locate/);
    expect(() =>
      extractWorkersDevUrl("https://other-worker.example-acct.workers.dev", "ai-search-agent-d1-migrator"),
    ).toThrow(/Could not locate/);
  });

  it("fails closed when MIGRATE_TOKEN is missing/short and rejects unauthorized requests", async () => {
    const sqlite = new DatabaseSync(":memory:");
    const AGENT_DB = makeFakeD1Binding(sqlite);

    const unconfigured = await handleMigratorRequest(
      new Request("https://migrator.workers.dev/inspect", {
        method: "POST",
        headers: { Authorization: `Bearer ${VALID_TOKEN}` },
      }),
      { AGENT_DB },
    );
    expect(unconfigured.status).toBe(503);

    const badToken = await handleMigratorRequest(
      new Request("https://migrator.workers.dev/inspect", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-token" },
      }),
      { AGENT_DB, MIGRATE_TOKEN: VALID_TOKEN },
    );
    expect(badToken.status).toBe(401);

    const badMethod = await handleMigratorRequest(
      new Request("https://migrator.workers.dev/inspect", {
        method: "GET",
        headers: { Authorization: `Bearer ${VALID_TOKEN}` },
      }),
      { AGENT_DB, MIGRATE_TOKEN: VALID_TOKEN },
    );
    expect(badMethod.status).toBe(405);
  });

  it("inspects and upgrades a pre-cutover DB missing mas_report_confirmations.tenant_id end-to-end", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(`
      CREATE TABLE _migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at_ms INTEGER NOT NULL);
      INSERT INTO _migrations VALUES (115, '0115_mas_reports', 1);
      CREATE TABLE mas_report_confirmations (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        decided_at TEXT,
        decided_by TEXT,
        report_id TEXT,
        created_by TEXT
      );
      INSERT INTO mas_report_confirmations (id, kind, payload_json, status, created_at)
      VALUES ('conf-1', 'k', '{}', 'pending', '2026-01-01');
    `);

    const env = { AGENT_DB: makeFakeD1Binding(sqlite), MIGRATE_TOKEN: VALID_TOKEN };
    const inspectRes = await handleMigratorRequest(
      new Request("https://migrator.workers.dev/inspect", {
        method: "POST",
        headers: { Authorization: `Bearer ${VALID_TOKEN}` },
      }),
      env,
    );
    expect(inspectRes.status).toBe(200);
    const state = (await inspectRes.json()) as {
      ok: boolean;
      existingTables: string[];
      existingColumnsByTable: Record<string, string[]>;
      preCutoverVersion: number;
      appliedD1Migrations: string[];
    };
    expect(state.ok).toBe(true);
    expect(state.preCutoverVersion).toBe(115);
    expect(state.existingColumnsByTable.mas_report_confirmations).not.toContain("tenant_id");

    const migrationsDir = path.resolve(__dirname, "../src/data/migrations");
    const migrationFiles = listMigrationFiles(migrationsDir);
    const { mode, statements } = planMigrationStatements({
      existingTables: state.existingTables,
      existingColumnsByTable: state.existingColumnsByTable,
      preCutoverVersion: state.preCutoverVersion,
      appliedD1Migrations: state.appliedD1Migrations,
      migrationsDir,
      migrationFiles,
    });
    expect(mode).toBe("pre-cutover");
    expect(statements.length).toBeGreaterThan(200);

    for (let i = 0; i < statements.length; i += 25) {
      const chunk = statements.slice(i, i + 25);
      const execRes = await handleMigratorRequest(
        new Request("https://migrator.workers.dev/exec-batch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${VALID_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ statements: chunk }),
        }),
        env,
      );
      expect(execRes.status, await execRes.clone().text()).toBe(200);
    }

    const postInspectRes = await handleMigratorRequest(
      new Request("https://migrator.workers.dev/inspect", {
        method: "POST",
        headers: { Authorization: `Bearer ${VALID_TOKEN}` },
      }),
      env,
    );
    const postState = (await postInspectRes.json()) as {
      existingColumnsByTable: Record<string, string[]>;
      appliedD1Migrations: string[];
    };
    expect(postState.existingColumnsByTable.mas_report_confirmations).toContain("tenant_id");
    expect(postState.appliedD1Migrations).toEqual(migrationFiles);

    const noopPlan = planMigrationStatements({
      existingTables: Object.keys(postState.existingColumnsByTable),
      existingColumnsByTable: postState.existingColumnsByTable,
      preCutoverVersion: state.preCutoverVersion,
      appliedD1Migrations: postState.appliedD1Migrations,
      migrationsDir,
      migrationFiles,
    });
    expect(noopPlan.mode).toBe("managed-up-to-date");
    expect(noopPlan.statements).toEqual([]);
  });
});
