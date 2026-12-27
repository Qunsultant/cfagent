/**
 * Canonical live home (#8142 batch cutover, data/schema 8 (#8369)): this file is
 * the live implementation formerly at src/data/migrations/index.deprecated.ts;
 * body, selectors/exports and behaviour are unchanged (parity by
 * construction); every importer was rewired to this path in the
 * same PR and the deprecated copy is archived path-mirrored at
 * archive/src/data/migrations/index.deprecated.ts with a superseded-by marker
 */

import journal from "./meta/_journal.json";
import baseline8399 from "./20261226214246_baseline_8399.sql";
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
  "20261226214246_baseline_8399": baseline8399,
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

export const INITIAL_SCHEMA_SQL = baseline8399;
// Seeds folded into the baseline squash (#8399); no separate seed migration.
export const SEEDS_SQL = "-- seeds in baseline_8399\nSELECT 1;\n";
export const RECREATE_SEEDS_SQL = recreateSeedsSql;
export const DO_FRAMEWORK_INDEXES_SQL = doFrameworkIndexesSql;
export const DO_LEGACY_COMPAT_SQL = doLegacyCompatSql;
export const RUNNER_BOOKKEEPING_SQL = runnerBookkeepingSql;
