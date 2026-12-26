/**
 * Shared test-only D1Database stand-in over node:sqlite.
 *
 * Extracted verbatim from tests/audit_policy_ports.test.ts (#2183)
 * so agent-harness tests (e.g. the payments route tests) can bind
 * a working AGENT_DB without duplicating the mock. Test helper
 * only — never imported by src/.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SPINE_SEED_AREAS } from "../src/supra/suprareg/core/seedRows";

const MIGRATIONS_DIR = path.resolve(__dirname, "../src/data/migrations");
const DDL_DIR = path.resolve(__dirname, "../src/data/ddl/d1");

let cachedInitSql: string | null = null;
function getCachedInitSql(): string {
  if (cachedInitSql !== null) return cachedInitSql;
  const schemaSql = readFileSync(
    path.join(MIGRATIONS_DIR, "0000_initial_schema.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  const seedsSql = readFileSync(path.join(MIGRATIONS_DIR, "0001_seeds.sql"), "utf8").replaceAll(
    "--> statement-breakpoint",
    ";",
  );
  // Issue #7353 — version 3 (0002_restore_stock_market_screen.sql)
  // is part of the pre-deployed baseline: the fixture is a fully
  // migrated DB, so it carries the restored schedule row and the
  // version-3 tag, exactly like production after deploy.
  const restoreSql = readFileSync(
    path.join(MIGRATIONS_DIR, "0002_restore_stock_market_screen.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Issue #7320 slice 2 — version 4 (0003_schedule_tick_history.sql)
  // is part of the baseline too: the fixture carries the tick-history
  // table and the version-4 tag, exactly like production after deploy.
  const tickHistorySql = readFileSync(
    path.join(MIGRATIONS_DIR, "0003_schedule_tick_history.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Issue #7146 (one fix) — version 5 (0004_spine_default_parents.sql)
  // is part of the pre-deployed baseline too: the fixture carries
  // the default spine parents (tenant `primary`, platform `cfagent`)
  // and the version-5 tag, exactly like production after deploy.
  const spineParentsSql = readFileSync(
    path.join(MIGRATIONS_DIR, "0004_spine_default_parents.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Issue #7481 — version 6 (0005_useful_princess_powerful.sql) is
  // part of the baseline too: the fixture carries the
  // agent_schedule_loop_settings table and the version-6 tag,
  // exactly like production after deploy.
  const loopSettingsSql = readFileSync(
    path.join(MIGRATIONS_DIR, "0005_useful_princess_powerful.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Issue #6117 — 0006 is upgrade-only; the fresh schema already has atomic
  // keys, so the fixture records the migration without running its table rebuild.
  // Issue #7146 — version 8 (0007_job_definition_seeds.sql) is recorded the
  // same way: the seed rows are definition data, not schema, so the fixture
  // records the migration tag (applyMigrations is a no-op, exactly like
  // production after deploy) without populating the 52 definition rows in
  // every test DB. Tests that need definition rows seed them explicitly
  // (seed generator, or applyMigrations on an empty DB).
  // Issue #7402 (S3) — version 10 (0009_strategy_profiles_broker.sql)
  // is part of the pre-deployed baseline too: the fixture carries the
  // profile broker column and the version-10 tag, exactly like
  // production after deploy.
  // Issue #7505 — version 9 (0008_async_jobs_d1_ledger_7505.sql)
  // completes mas_async_jobs columns; baseline carries them.
  const asyncJobsSql = readFileSync(
    path.join(MIGRATIONS_DIR, "0008_async_jobs_d1_ledger_7505.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Issue #6117 — 0006 is upgrade-only; the fresh schema already has atomic
  // keys, so the fixture records the migration without running its table rebuild.
  // Issue #7146 — version 8 (0007_job_definition_seeds.sql) is recorded the
  // same way: the seed rows are definition data, not schema, so the fixture
  // records the migration tag (applyMigrations is a no-op, exactly like
  // production after deploy) without populating the 52 definition rows in
  // every test DB. Tests that need definition rows seed them explicitly
  // (seed generator, or applyMigrations on an empty DB).
  const profilesBrokerSql = readFileSync(
    path.join(MIGRATIONS_DIR, "0009_strategy_profiles_broker.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Issue #7424 — version 11 (0010_same_exodus.sql) creates the
  // watchdog marker tables (schedule_watchdog_first_seen,
  // goal_firing_markers). The fixture carries them, exactly like
  // production after deploy.
  const watchdogMarkersSql = readFileSync(
    path.join(MIGRATIONS_DIR, "0010_same_exodus.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Issue #6118 — 0011 is upgrade-only too; the fresh schema already has the
  // three join tables and no JSON columns, so the fixture records it without
  // running its table rebuilds.
  // Issue #7385 — version 13 (20261213172223_sessionstore_exit_7385.sql)
  // creates the social + slack-link tables that replace the
  // SessionQuota DO. The fixture carries them, exactly like
  // production after deploy.
  const sessionQuotaExitSql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261213172223_sessionstore_exit_7385.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Versions 15-17 + 19-20 (timestamp migrations the fixture
  // omitted, so applyMigrations re-applied [15,16,17,19,20] on a
  // supposedly fully migrated DB): schedule settings (#7894),
  // job enriched datasets restore (#7838, idempotent CREATE),
  // SupraTik goals (#7853), ENEO S5 derived-counter drops
  // (#6120 — contract_count/ideas_count leave the fresh schema),
  // and ENEO S6 tenant-FK rebuilds (#6122). All run in journal
  // order below, exactly like production after deploy.
  // Issue #7895 — 20261218001338_research_tasks_7895 creates the
  // research_tasks ledger table (SupraRec run-ledger contract);
  // sorted journal order places it after schedule settings.
  const scheduleSettingsSql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261217144600_schedule_settings_d1_7894.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  const researchTasksSql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261218001338_research_tasks_7895.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  const jobEnrichedSql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261220044000_job_enriched_datasets_7838.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  const tikGoalsSql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261220161800_tik_goals_7853.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  const eneoS6Sql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261224150000_eneo_s6_tenant_fk_6122.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Issue #8015 — preset scope/cloned_from columns; the fixture
  // carries them, exactly like production after deploy.
  const presetScopeSql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261224230000_preset_scope_8015.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // ENEO S8 (#6128): typed billing policy + plan features tables.
  const eneoS8Sql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261225160000_eneo_s8_json_6128.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // Issue #7530 — 20261223040147_stock_copilot_activity_mode_7530.sql
  // adds stock_copilot_activity.mode + critic_verdict_json (the D1
  // surface adapter writes both). The fixture is a fully migrated DB,
  // so it carries the columns and the tag, exactly like production
  // after the pre-deploy migration runs.
  // ENEO S5 (#6120) — derived counters dropped (research_runs.ideas_count,
  // mas_options_chain_cache.contract_count); fixture is post-migration.
  const eneoS5Sql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261224140000_eneo_s5_derived_counters_6120.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  const stockCopilotModeSql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261223040147_stock_copilot_activity_mode_7530.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  // #7827 item 5 — 20261225235900_supraset_seed_provenance_7827.sql
  // adds seed_hash/seed_version/operator_modified to every seed-area
  // table. The fixture is a fully migrated DB, so it carries the
  // columns and the tag, exactly like production after deploy.
  const seedProvenanceSql = readFileSync(
    path.join(MIGRATIONS_DIR, "20261225235900_supraset_seed_provenance_7827.sql"),
    "utf8",
  ).replaceAll("--> statement-breakpoint", ";");
  const bookkeepingSql = readFileSync(path.join(DDL_DIR, "bookkeeping.sql"), "utf8").replaceAll(
    "--> statement-breakpoint",
    ";",
  );
  cachedInitSql =
    `PRAGMA foreign_keys = OFF;\n` +
    `${schemaSql};\n` +
    `${seedsSql};\n` +
    `${restoreSql};\n` +
    `${tickHistorySql};\n` +
    `${spineParentsSql};\n` +
    `${loopSettingsSql};\n` +
    `${asyncJobsSql};\n` +
    `${profilesBrokerSql};\n` +
    `${watchdogMarkersSql};\n` +
    `${sessionQuotaExitSql};\n` +
    `${scheduleSettingsSql};\n` +
    `${researchTasksSql};\n` +
    `${jobEnrichedSql};\n` +
    `${tikGoalsSql};\n` +
    `${stockCopilotModeSql};\n` +
    `${eneoS5Sql};\n` +
    `${eneoS6Sql};\n` +
    `${presetScopeSql};\n` +
    `${eneoS8Sql};\n` +
    `${seedProvenanceSql};\n` +
    `${bookkeepingSql};\n` +
    `CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);\n` +
    `INSERT OR IGNORE INTO d1_migrations (name) VALUES ('0000_initial_schema.sql'), ('0001_seeds.sql'), ('0002_restore_stock_market_screen.sql'), ('0003_schedule_tick_history.sql'), ('0004_spine_default_parents.sql'), ('0005_useful_princess_powerful.sql'), ('0006_key_atomization_6117.sql'), ('0007_job_definition_seeds.sql'), ('0008_async_jobs_d1_ledger_7505.sql'), ('0009_strategy_profiles_broker.sql'), ('0010_same_exodus.sql'), ('0011_join_tables_6118.sql'), ('0012_catalog_kind_equity_7558.sql'), ('20261213172223_sessionstore_exit_7385.sql'), ('20261217144600_schedule_settings_d1_7894.sql'), ('20261218001338_research_tasks_7895.sql'), ('20261220044000_job_enriched_datasets_7838.sql'), ('20261220161800_tik_goals_7853.sql'), ('20261223040147_stock_copilot_activity_mode_7530.sql'), ('20261224140000_eneo_s5_derived_counters_6120.sql'), ('20261224150000_eneo_s6_tenant_fk_6122.sql'), ('20261224230000_preset_scope_8015.sql'), ('20261225160000_eneo_s8_json_6128.sql'), ('20261225235900_supraset_seed_provenance_7827.sql');\n` +
    `INSERT OR IGNORE INTO __drizzle_migrations (hash, created_at) VALUES ('0000_initial_schema', 1), ('0001_seeds', 1), ('0002_restore_stock_market_screen', 1), ('0003_schedule_tick_history', 1), ('0004_spine_default_parents', 1), ('0005_useful_princess_powerful', 1), ('0006_key_atomization_6117', 1), ('0007_job_definition_seeds', 1), ('0008_async_jobs_d1_ledger_7505', 1), ('0009_strategy_profiles_broker', 1), ('0010_same_exodus', 1), ('0011_join_tables_6118', 1), ('0012_catalog_kind_equity_7558', 1), ('20261213172223_sessionstore_exit_7385', 1), ('20261217144600_schedule_settings_d1_7894', 1), ('20261218001338_research_tasks_7895', 1), ('20261220044000_job_enriched_datasets_7838', 1), ('20261220161800_tik_goals_7853', 1), ('20261223040147_stock_copilot_activity_mode_7530', 1), ('20261224140000_eneo_s5_derived_counters_6120', 1), ('20261224150000_eneo_s6_tenant_fk_6122', 1), ('20261224230000_preset_scope_8015', 1), ('20261225160000_eneo_s8_json_6128', 1), ('20261225235900_supraset_seed_provenance_7827', 1);\n`;
  return cachedInitSql;
}

/**
 * Provision an in-memory SQLite D1 stand-in with the pre-deployed Drizzle 3NF
 * schema and seeds (#7331). Test-only helper; mirrors pre-deploy migrations.
 */
export function seedSpineRows(sqlite: DatabaseSync): void {
  for (const area of SPINE_SEED_AREAS) {
    const stmt = sqlite.prepare(
      `INSERT OR IGNORE INTO ${area.table} (${area.columns.join(", ")}) VALUES (${area.columns.map(() => "?").join(", ")})`,
    );
    for (const row of area.rows) stmt.run(...(row as never[]));
  }
}

export function initTestD1Sqlite(sqlite: DatabaseSync): void {
  sqlite.exec(getCachedInitSql());
  // #7654 startup gate seeding leg: migration DDL-only, spine
  // seed rows inserted by the seeding mechanism (fixture mirrors
  // a gated production DB).
  seedSpineRows(sqlite);
}

/** Minimal D1Database stand-in over node:sqlite (test-only). */
export class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor(options?: { empty?: boolean }) {
    if (!options?.empty) {
      initTestD1Sqlite(this.sqlite);
    }
  }
  prepare(sql: string) {
    const db = this.sqlite;
    const statement = {
      // Real D1PreparedStatement exposes run/all/first/raw unbound too.
      async run() {
        return statement.bind().run();
      },
      async all() {
        return statement.bind().all();
      },
      async first() {
        return statement.bind().first();
      },
      async raw() {
        return statement.bind().raw();
      },
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return {
              success: true,
              meta: {
                changes: info.changes,
                last_row_id: info.lastInsertRowid,
              },
              results: [],
            };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as any[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as any[])) ?? null;
          },
          async raw() {
            return db
              .prepare(sql)
              .all(...(params as any[]))
              .map((row: any) => Object.values(row));
          },
        };
      },
    };
    return statement;
  }
  async batch(statements: any[]) {
    const results: any[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}
