/**
 * Canonical live home (#8142 batch cutover, data/schema 8 (#8369)): this file is
 * the live implementation formerly at src/data/migrations/index.deprecated.ts;
 * body, selectors/exports and behaviour are unchanged (parity by
 * construction); every importer was rewired to this path in the
 * same PR and the deprecated copy is archived path-mirrored at
 * archive/src/data/migrations/index.deprecated.ts with a superseded-by marker
 */

import journal from "./meta/_journal.json";
import m0000 from "./0000_initial_schema.sql";
import m0001 from "./0001_seeds.sql";
import m0002 from "./0002_restore_stock_market_screen.sql";
import m0003 from "./0003_schedule_tick_history.sql";
import m0004 from "./0004_spine_default_parents.sql";
import m0005 from "./0005_useful_princess_powerful.sql";
import m0006 from "./0006_key_atomization_6117.sql";
import m0007 from "./0007_job_definition_seeds.sql";
import m0008 from "./0008_async_jobs_d1_ledger_7505.sql";
import m0009 from "./0009_strategy_profiles_broker.sql";
import m0010 from "./0010_same_exodus.sql";
import m0011 from "./0011_join_tables_6118.sql";
import m0012 from "./0012_catalog_kind_equity_7558.sql";
import mSessionstoreExit7385 from "./20261213172223_sessionstore_exit_7385.sql";
import m20261217144600 from "./20261217144600_schedule_settings_d1_7894.sql";
import m20261220044000 from "./20261220044000_job_enriched_datasets_7838.sql";
import m20261220161800 from "./20261220161800_tik_goals_7853.sql";
import m20261223040147 from "./20261223040147_stock_copilot_activity_mode_7530.sql";
import m20261224140000 from "./20261224140000_eneo_s5_derived_counters_6120.sql";
import m20261224150000 from "./20261224150000_eneo_s6_tenant_fk_6122.sql";
import m20261224230000 from "./20261224230000_preset_scope_8015.sql";
import m20261225160000 from "./20261225160000_eneo_s8_json_6128.sql";
import m20261218001338 from "./20261218001338_research_tasks_7895.sql";
import m20261225235900 from "./20261225235900_supraset_seed_provenance_7827.sql";
import doFrameworkIndexesSql from "../ddl/do/do_framework_indexes.sql";
import doLegacyCompatSql from "../ddl/do/do_legacy_compat.sql";
import runnerBookkeepingSql from "../ddl/d1/bookkeeping.sql";
import recreateSeedsSql from "../ddl/d1/recreate_seeds.sql";
import { BusinessError } from "../../outcomes/outcomeAspects";

export interface DrizzleJournalEntry {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints: boolean;
}

export interface GeneratedSqlMigration {
  tag: string;
  version: number;
  when: number;
  sql: string;
  statements: string[];
}

export function splitSqlBreakpoints(rawSql: string): string[] {
  return (
    rawSql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      // #7654: DDL-only migrations may be comment-only (seed rows
      // moved to the seeding job) — a comment chunk is no statement.
      .filter((s) => s.replace(/--.*$/gm, "").trim().length > 0)
      .filter((s) => !/^SELECT\s+1;?$/i.test(s.replace(/^\s*(--[^\n]*\n\s*)+/, "").trim()))
  );
}

const SQL_BY_TAG: Record<string, string> = {
  "0000_initial_schema": m0000,
  "0001_seeds": m0001,
  "0002_restore_stock_market_screen": m0002,
  "0003_schedule_tick_history": m0003,
  "0004_spine_default_parents": m0004,
  "0005_useful_princess_powerful": m0005,
  "0006_key_atomization_6117": m0006,
  "0007_job_definition_seeds": m0007,
  "0008_async_jobs_d1_ledger_7505": m0008,
  "0009_strategy_profiles_broker": m0009,
  "0010_same_exodus": m0010,
  "0011_join_tables_6118": m0011,
  "0012_catalog_kind_equity_7558": m0012,
  "20261213172223_sessionstore_exit_7385": mSessionstoreExit7385,
  "20261217144600_schedule_settings_d1_7894": m20261217144600,
  "20261220044000_job_enriched_datasets_7838": m20261220044000,
  "20261220161800_tik_goals_7853": m20261220161800,
  "20261223040147_stock_copilot_activity_mode_7530": m20261223040147,
  "20261224140000_eneo_s5_derived_counters_6120": m20261224140000,
  "20261224150000_eneo_s6_tenant_fk_6122": m20261224150000,
  "20261224230000_preset_scope_8015": m20261224230000,
  "20261225160000_eneo_s8_json_6128": m20261225160000,
  "20261218001338_research_tasks_7895": m20261218001338,
  "20261225235900_supraset_seed_provenance_7827": m20261225235900,
};

export const DRIZZLE_JOURNAL: {
  version: string;
  dialect: string;
  entries: DrizzleJournalEntry[];
} = journal;

export const GENERATED_SQL_MIGRATIONS: GeneratedSqlMigration[] = journal.entries.map((entry) => {
  const raw = SQL_BY_TAG[entry.tag];
  if (typeof raw !== "string") {
    throw new BusinessError(
      `Missing imported SQL migration asset for journal entry "${entry.tag}"`,
    );
  }
  return {
    tag: entry.tag,
    version: entry.idx + 1,
    when: entry.when,
    sql: raw,
    statements: splitSqlBreakpoints(raw),
  };
});

export const INITIAL_SCHEMA_SQL = m0000;
export const SEEDS_SQL = m0001;
export const RECREATE_SEEDS_SQL = recreateSeedsSql;
export const DO_FRAMEWORK_INDEXES_SQL = doFrameworkIndexesSql;
export const DO_LEGACY_COMPAT_SQL = doLegacyCompatSql;
export const RUNNER_BOOKKEEPING_SQL = runnerBookkeepingSql;
