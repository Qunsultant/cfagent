/**
 * Externalized DDL home: the one live module that loads the
 * migration SQL assets (`src/data/migrations/*.sql`, journal) and
 * the DO compat / framework / bookkeeping SQL, parses them into
 * catalogue entries, and resolves single statements by table,
 * index, or catalogue code. Schema creation itself is pre-deploy
 * only (`scripts/ci/predeploy-d1-migrate.mjs`); this module only
 * carries the statement text and catalogue assembly the runtime
 * recreate/migration jobs and tests resolve through.
 */
import journal from "./migrations/meta/_journal.json";
import m0000 from "./migrations/0000_initial_schema.sql";
import m0001 from "./migrations/0001_seeds.sql";
import m0002 from "./migrations/0002_restore_stock_market_screen.sql";
import m0003 from "./migrations/0003_schedule_tick_history.sql";
import m0004 from "./migrations/0004_spine_default_parents.sql";
import m0005 from "./migrations/0005_useful_princess_powerful.sql";
import m0006 from "./migrations/0006_key_atomization_6117.sql";
import m0007 from "./migrations/0007_job_definition_seeds.sql";
import m0008 from "./migrations/0008_async_jobs_d1_ledger_7505.sql";
import m0009 from "./migrations/0009_strategy_profiles_broker.sql";
import m0010 from "./migrations/0010_same_exodus.sql";
import m0011 from "./migrations/0011_join_tables_6118.sql";
import m0012 from "./migrations/0012_catalog_kind_equity_7558.sql";
import mSessionstoreExit7385 from "./migrations/20261213172223_sessionstore_exit_7385.sql";
import doFrameworkIndexesSql from "./ddl/do/do_framework_indexes.sql";
import doLegacyCompatSql from "./ddl/do/do_legacy_compat.sql";
import runnerBookkeepingSql from "./ddl/d1/bookkeeping.sql";
import recreateSeedsSql from "./ddl/d1/recreate_seeds.sql";
import {
  createCatalogue,
  type SchemaCatalogue,
} from "./schemaComponent/catalogue";
import type {
  CatalogueEntry,
  SchemaPlane,
  StatementKind,
} from "./schemaComponent/catalogueTypes";
import { BusinessError } from "../outcomes/outcomeAspects";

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
  return rawSql
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    // #7654: DDL-only migrations may be comment-only (seed rows
    // moved to the seeding job) — a comment chunk is no statement.
    .filter((s) => s.replace(/--.*$/gm, "").trim().length > 0);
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
};

export const DRIZZLE_JOURNAL: {
  version: string;
  dialect: string;
  entries: DrizzleJournalEntry[];
} = journal;

export const GENERATED_SQL_MIGRATIONS: GeneratedSqlMigration[] =
  journal.entries.map((entry) => {
    const raw = SQL_BY_TAG[entry.tag];
    if (typeof raw !== "string") {
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
        reason: `Missing imported SQL migration asset for journal entry "${entry.tag}"`,
      });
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


export type DdlStatementClass =
  | "create_table"
  | "create_index"
  | "alter_table"
  | "drop_table"
  | "drop_index"
  | "seed"
  | "other";

export interface LegacyCompatRecord {
  code: string;
  plane: SchemaPlane;
  table: string;
  index?: string;
  kind: StatementKind;
  parameters?: string[];
  statement: string;
}

interface ParsedExternalDdl {
  tables: Map<string, string>;
  indexes: Map<string, string>;
  tableIndexes: Map<string, string[]>;
  doFrameworkIndexes: Map<string, string>;
  bookkeepingStatements: string[];
  seedStatements: string[];
  recreateSeedStatements: string[];
  /**
   * Issue #7353 — statements of the Drizzle migrations after the
   * 0001 seeds (version 3+: data-only restores such as
   * 0002_restore_stock_market_screen.sql), each tagged with its
   * migration version so the catalogue can map version → codes.
   * Convention: post-0001 migrations are data-only. A future DDL
   * migration re-opens this mapping (its statements are schema, not
   * seed) — see D1_MIGRATION_CODES below.
   */
  laterMigrationSeedStatements: Array<{ version: number; statement: string }>;
  allSchemaStatements: string[];
  legacyByCode: Map<string, LegacyCompatRecord>;
  legacyRecords: LegacyCompatRecord[];
}

function unquoteIdent(token: string): string {
  return token.replace(/^[`"(]+/, "").replace(/[`"(;]+.*$/, "").trim();
}

export function classifyDdlStatement(stmt: string): {
  kind: DdlStatementClass;
  name?: string;
  targetTable?: string;
  unique?: boolean;
} {
  const words = stmt.trim().split(/\s+/);
  const w0 = words[0]?.toUpperCase();
  const w1 = words[1]?.toUpperCase();
  const w2 = words[2]?.toUpperCase();

  if (w0 === "INSERT" || w0 === "UPDATE" || w0 === "DELETE") {
    const targetIdx =
      w0 === "INSERT"
        ? words.findIndex((w, i) => i > 0 && w.toUpperCase() === "INTO") + 1
        : w0 === "UPDATE"
          ? 1
          : words.findIndex((w, i) => i > 0 && w.toUpperCase() === "FROM") + 1;
    const targetTable =
      targetIdx > 0 && words[targetIdx]
        ? unquoteIdent(words[targetIdx])
        : undefined;
    return { kind: "seed", targetTable };
  }
  if (w0 === "ALTER" && w1 === "TABLE") {
    return {
      kind: "alter_table",
      targetTable: words[2] ? unquoteIdent(words[2]) : undefined,
    };
  }
  if (w0 === "DROP" && (w1 === "TABLE" || w1 === "INDEX")) {
    let idx = 2;
    if (
      words[idx]?.toUpperCase() === "IF" &&
      words[idx + 1]?.toUpperCase() === "EXISTS"
    ) {
      idx += 2;
    }
    const name = words[idx] ? unquoteIdent(words[idx]) : undefined;
    return {
      kind: w1 === "TABLE" ? "drop_table" : "drop_index",
      name,
      targetTable: w1 === "TABLE" ? name : undefined,
    };
  }
  if (w0 !== "CREATE") {
    return { kind: "other" };
  }
  let idx = 1;
  const isUnique = w1 === "UNIQUE";
  if (isUnique) {
    idx += 1;
  }
  const objKind = words[idx]?.toUpperCase();
  idx += 1;
  if (
    words[idx]?.toUpperCase() === "IF" &&
    words[idx + 1]?.toUpperCase() === "NOT" &&
    words[idx + 2]?.toUpperCase() === "EXISTS"
  ) {
    idx += 3;
  }
  const name = words[idx] ? unquoteIdent(words[idx]) : "";
  if (objKind === "TABLE" && name) {
    return { kind: "create_table", name, targetTable: name };
  }
  if (objKind === "INDEX" && name) {
    const onPos = words.findIndex((w, i) => i > idx && w.toUpperCase() === "ON");
    const targetTable =
      onPos !== -1 && words[onPos + 1]
        ? unquoteIdent(words[onPos + 1])
        : undefined;
    return { kind: "create_index", name, targetTable, unique: isUnique };
  }
  return { kind: "other" };
}

/** The column an `ALTER … ADD COLUMN <column> …` statement adds, or undefined for other ALTER forms. */
function alterTableAddColumnName(stmt: string): string | undefined {
  const words = stmt.trim().split(/\s+/);
  const addIdx = words.findIndex((w) => w.toUpperCase() === "ADD");
  if (addIdx === -1) return undefined;
  const colIdx = words.findIndex(
    (w, i) => i > addIdx && w.toUpperCase() === "COLUMN",
  );
  if (colIdx === -1 || !words[colIdx + 1]) return undefined;
  return unquoteIdent(words[colIdx + 1]);
}

function ensureIfNotExists(stmt: string): string {
  const trimmed = stmt.trim();
  const upper = trimmed.toUpperCase();
  if (upper.includes("IF NOT EXISTS")) {
    return trimmed;
  }
  const words = trimmed.split(/\s+/);
  const w0 = words[0]?.toUpperCase();
  const w1 = words[1]?.toUpperCase();
  const w2 = words[2]?.toUpperCase();
  if (w0 === "CREATE" && w1 === "UNIQUE" && w2 === "INDEX") {
    const pos = upper.indexOf("INDEX") + 5;
    return `${trimmed.slice(0, pos)} IF NOT EXISTS${trimmed.slice(pos)}`;
  }
  if (w0 === "CREATE" && (w1 === "TABLE" || w1 === "INDEX")) {
    const pos = upper.indexOf(w1) + w1.length;
    return `${trimmed.slice(0, pos)} IF NOT EXISTS${trimmed.slice(pos)}`;
  }
  return trimmed;
}

function parseLegacyBlocks(rawSql: string): LegacyCompatRecord[] {
  const records: LegacyCompatRecord[] = [];
  for (const block of splitSqlBreakpoints(rawSql)) {
    const lines = block.split(/\r?\n/);
    const metaLine = lines[0]?.startsWith("-- @code:") ? lines[0] : "";
    const sqlBody = metaLine
      ? lines.slice(1).join("\n").trim().replace(/;+$/, "")
      : block.trim().replace(/;+$/, "");
    if (!sqlBody) continue;

    const attrs = new Map<string, string>();
    if (metaLine) {
      for (const part of metaLine.slice(2).split("|")) {
        const idx = part.indexOf(":");
        if (idx === -1) continue;
        const k = part.slice(0, idx).trim().replace(/^@/, "");
        const v = part.slice(idx + 1).trim();
        attrs.set(k, v);
      }
    }
    const code = attrs.get("code") ?? "";
    const codePlane = code.split(".")[1] as SchemaPlane | undefined;
    const plane =
      (codePlane && ["d1", "do", "orm", "index", "route"].includes(codePlane)
        ? codePlane
        : (attrs.get("plane") as SchemaPlane)) ?? "do";
    const table = attrs.get("table") ?? "";
    const index = attrs.get("index");
    const kind = (attrs.get("kind") as StatementKind) ?? "schema";
    const paramsRaw = attrs.get("params");
    const parameters = paramsRaw
      ? paramsRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    if (code) {
      records.push({
        code,
        plane,
        table,
        index,
        kind,
        parameters,
        statement: sqlBody,
      });
    }
  }
  return records;
}

let cached: ParsedExternalDdl | undefined;

function getParsed(): ParsedExternalDdl {
  if (cached) return cached;

  const tables = new Map<string, string>();
  const indexes = new Map<string, string>();
  const tableIndexes = new Map<string, string[]>();
  // Schema migrations after the initial schema (journal version 3+,
  // #7320 slice 2 first): each version's statements join the initial
  // schema here, in journal order, so the catalogue always reflects
  // every applied schema migration — not just the initial snapshot.
  const laterSchemaSql = GENERATED_SQL_MIGRATIONS.filter(
    (migration) =>
      migration.version > 2 &&
      migration.tag !== "0006_key_atomization_6117" &&
      migration.tag !== "0011_join_tables_6118",
  ).map((migration) => migration.sql);
  const allSchemaStatements = [
    ...splitSqlBreakpoints(INITIAL_SCHEMA_SQL),
    ...laterSchemaSql.flatMap((sql) => splitSqlBreakpoints(sql)),
  ].map(ensureIfNotExists);

  // Later DDL migrations add columns by ALTER (0008 mas_async_jobs):
  // the catalogue's create_table statement is the table's full
  // current shape, so fold each added column into the creation.
  // The ALTER entries themselves stay in the catalogue (recreate
  // selects them against a pre-migration store); a fresh creation
  // already carries the columns, so selection skips them there.
  const alterColumnsByTable = new Map<string, string[]>();
  for (const stmt of allSchemaStatements) {
    const info = classifyDdlStatement(stmt);
    if (info.kind !== "alter_table" || !info.targetTable) continue;
    const m = stmt.match(/ADD\s+(?:COLUMN\s+)?([`"]?\w+[`"]?\s+[^;]+)$/i);
    if (!m) continue;
    const list = alterColumnsByTable.get(info.targetTable) ?? [];
    list.push(m[1].trim());
    alterColumnsByTable.set(info.targetTable, list);
  }
  for (const stmt of allSchemaStatements) {
    const info = classifyDdlStatement(stmt);
    if (info.kind === "create_table" && info.name) {
      const added = (alterColumnsByTable.get(info.name) ?? []).filter(
        (def) => !new RegExp(`(^|[(,\\s])[\`"]?${def.replace(/^[`"]?(\w+).*/, "$1")}[\`"]?\\s`, "i").test(stmt),
      );
      tables.set(
        info.name,
        added.length
          ? stmt.replace(/\s*\)\s*$/, `, ${added.join(", ")})`)
          : stmt,
      );
    } else if (info.kind === "create_index" && info.name) {
      indexes.set(info.name, stmt);
      if (info.targetTable) {
        const list = tableIndexes.get(info.targetTable) ?? [];
        list.push(stmt);
        tableIndexes.set(info.targetTable, list);
      }
    }
  }

  const doFrameworkIndexes = new Map<string, string>();
  for (const stmt of splitSqlBreakpoints(DO_FRAMEWORK_INDEXES_SQL).map(
    ensureIfNotExists,
  )) {
    const info = classifyDdlStatement(stmt);
    if (info.kind === "create_index" && info.name) {
      doFrameworkIndexes.set(info.name, stmt);
    }
  }

  const legacyRecords = parseLegacyBlocks(DO_LEGACY_COMPAT_SQL);
  const legacyByCode = new Map<string, LegacyCompatRecord>();
  for (const rec of legacyRecords) {
    legacyByCode.set(rec.code, rec);
  }

  cached = {
    tables,
    indexes,
    tableIndexes,
    doFrameworkIndexes,
    bookkeepingStatements: splitSqlBreakpoints(RUNNER_BOOKKEEPING_SQL),
    // Issue #7654 — migrations are DDL-only; seed statements in
    // migration/recreate files are retired (seeding job inserts).
    // Only actual DML classifies as seed; comment-only files
    // contribute none.
    seedStatements: splitSqlBreakpoints(SEEDS_SQL)
      .map((s) => s.trim().replace(/;+$/, ""))
      .filter((s) => classifyDdlStatement(s).kind === "seed"),
    recreateSeedStatements: splitSqlBreakpoints(RECREATE_SEEDS_SQL)
      .map((s) => s.trim().replace(/;+$/, ""))
      .filter((s) => classifyDdlStatement(s).kind === "seed"),
    // Issue #7353, #7320 slice 2 — post-0001 migrations enter the
    // catalogue as seed entries under their migration version (see
    // buildExternalD1CatalogueEntries), but ONLY their data (seed-kind)
    // statements: a DDL migration's table/index statements are
    // schema entries (via allSchemaStatements above), not seeds — listing
    // them here too would double-count them and break the version → codes
    // assembly. Version 3 (0002 restore) contributes its INSERT; version
    // 4 (0003 tick history, DDL) contributes none.
    laterMigrationSeedStatements: GENERATED_SQL_MIGRATIONS.filter(
      (m) =>
        m.version > 2 &&
        m.tag !== "0006_key_atomization_6117" &&
        m.tag !== "0011_join_tables_6118",
    ).flatMap((m) =>
      m.statements
        .filter((s) => classifyDdlStatement(s).kind === "seed")
        .map((s) => ({
          version: m.version,
          statement: s.trim().replace(/;+$/, ""),
        })),
    ),
    allSchemaStatements,
    legacyByCode,
    legacyRecords,
  };
  return cached;
}

export function substituteTemplateParams(
  template: string,
  params: Record<string, string> = {},
): string {
  return template.replace(/\$\{([A-Za-z0-9_]+)\}/g, (_full, key: string) => {
    const val = params[key];
    if (val === undefined) {
      throw new Error(`MISSING_PARAMETER: ${key}`);
    }
    return val;
  });
}

export function makeIdempotentDdlStatement(stmt: string): string {
  return ensureIfNotExists(stmt);
}

export function externalTableSql(tableName: string): string {
  const sql = getParsed().tables.get(tableName);
  if (!sql) {
    throw new Error(`No externalized SQL DDL found for table "${tableName}"`);
  }
  return sql;
}

export function tryExternalTableSql(tableName: string): string | undefined {
  return getParsed().tables.get(tableName);
}

export function externalIndexSql(indexName: string): string {
  const parsed = getParsed();
  const sql =
    parsed.indexes.get(indexName) ??
    parsed.doFrameworkIndexes.get(indexName) ??
    parsed.legacyRecords.find((r) => r.index === indexName)?.statement;
  if (!sql) {
    throw new Error(`No externalized SQL DDL found for index "${indexName}"`);
  }
  return sql;
}

export function tryExternalIndexSql(indexName: string): string | undefined {
  const parsed = getParsed();
  return (
    parsed.indexes.get(indexName) ??
    parsed.doFrameworkIndexes.get(indexName) ??
    parsed.legacyRecords.find((r) => r.index === indexName)?.statement
  );
}

export function externalTableIndexStatements(tableName: string): string[] {
  return getParsed().tableIndexes.get(tableName) ?? [];
}

export function getDoFrameworkIndexSql(indexName: string): string {
  const sql = getParsed().doFrameworkIndexes.get(indexName);
  if (!sql) {
    throw new Error(
      `No externalized DO framework index SQL found for "${indexName}"`,
    );
  }
  return sql;
}

export function listDoFrameworkIndexNames(): string[] {
  return Array.from(getParsed().doFrameworkIndexes.keys());
}

export function getRunnerBookkeepingStatements(): string[] {
  return [...getParsed().bookkeepingStatements];
}

export function getExternalSeedStatements(): string[] {
  return [...getParsed().seedStatements];
}

export function getAllExternalSchemaStatements(): string[] {
  return [...getParsed().allSchemaStatements];
}

export function listExternalTableNames(): string[] {
  return Array.from(getParsed().tables.keys());
}

export function listExternalIndexNames(): string[] {
  return Array.from(getParsed().indexes.keys());
}

export function getLegacyStatement(
  code: string,
  params?: Record<string, string>,
): string {
  const rec = getParsed().legacyByCode.get(code);
  if (!rec) {
    throw new Error(`No externalized legacy SQL found for "${code}"`);
  }
  return params ? substituteTemplateParams(rec.statement, params) : rec.statement;
}

export function tryGetLegacyStatement(code: string): LegacyCompatRecord | undefined {
  return getParsed().legacyByCode.get(code);
}

export function listLegacyRecords(): LegacyCompatRecord[] {
  return [...getParsed().legacyRecords];
}

export function externalDropTableSql(tableName: string): string {
  const byCode =
    getParsed().legacyByCode.get(`schema.do.${tableName}.drop_table`) ??
    getParsed().legacyByCode.get(`schema.sdk.${tableName}.drop_table`);
  if (!byCode) {
    throw new Error(`No externalized DROP DDL found for table "${tableName}"`);
  }
  return byCode.statement;
}

export function findLegacyAlterSql(table: string, column: string): string {
  const suffix = `alter_table_add_column_${column}`;
  const rec = getParsed().legacyRecords.find(
    (r) => r.table === table && r.code.endsWith(suffix),
  );
  if (!rec) {
    throw new Error(
      `No externalized ALTER statement found for ${table}.${column}`,
    );
  }
  return rec.statement;
}

export function buildExternalD1CatalogueEntries(): CatalogueEntry[] {
  const parsed = getParsed();
  // Table-rebuild migrations (the #6117 0006 pattern, reused by S4
  // #6118 0010) re-issue a table's DDL statements, so their codes
  // would duplicate the initial schema's.
  // They are excluded from the catalogue in getParsed (like 0006):
  // their changes already live in the updated initial schema, and
  // the catalogue is the current schema — so no dedup is needed here
  // and a duplicate code would be a real error, not a rebuild.
  const entries: CatalogueEntry[] = [];
  for (const stmt of parsed.allSchemaStatements) {
    const info = classifyDdlStatement(stmt);
    if (info.kind === "create_table" && info.name) {
      entries.push({
        code: `schema.d1.${info.name}.create_table`,
        plane: "d1",
        table: info.name,
        statement: stmt,
        kind: "schema",
        form: "literal",
      });
    } else if (info.kind === "alter_table" && info.targetTable) {
      const col = stmt.match(/ADD\s+(?:COLUMN\s+)?[`"]?(\w+)[`"]?/i)?.[1];
      if (col) {
        entries.push({
          code: `schema.d1.${info.targetTable}.alter_table_add_column_${col}`,
          plane: "d1",
          table: info.targetTable,
          statement: stmt,
          kind: "schema",
          form: "literal",
        });
      }
    } else if (info.kind === "create_index" && info.name && info.targetTable) {
      const action = info.unique ? "create_unique_index" : "create_index";
      entries.push({
        code: `schema.d1.${info.targetTable}.${action}_${info.name}`,
        plane: "d1",
        table: info.targetTable,
        index: info.name,
        statement: stmt,
        kind: "schema",
        form: "literal",
      });
    } else if (info.kind === "alter_table" && info.targetTable) {
      // Issue #7402 S3 — the first externalized D1 migration with an
      // ALTER (0007 adds the broker column to mas_strategy_profiles):
      // an ADD COLUMN is a schema entry, not a seed, so the catalogue
      // reproduces the migration SQL, the recreate runner executes it
      // in phase 1 (after the table's creation), and the equality pin
      // sees the column. Code form mirrors the DO legacy compat
      // (`schema.do.<table>.alter_table_add_column_<column>`).
      const column = alterTableAddColumnName(stmt);
      if (column) {
        entries.push({
          code: `schema.d1.${info.targetTable}.alter_table_add_column_${column}`,
          plane: "d1",
          table: info.targetTable,
          statement: stmt,
          kind: "schema",
          form: "literal",
        });
      }
    }
  }
  parsed.seedStatements.forEach((stmt, idx) => {
    const info = classifyDdlStatement(stmt);
    const tbl = info.targetTable ?? "unknown";
    entries.push({
      code: `seed.d1.${tbl}.seed_${idx + 1}`,
      plane: "d1",
      table: tbl,
      statement: stmt,
      kind: "seed",
      form: "literal",
    });
  });
  parsed.recreateSeedStatements.forEach((stmt, idx) => {
    const info = classifyDdlStatement(stmt);
    const tbl = info.targetTable ?? "unknown";
    entries.push({
      code: `seed.d1.${tbl}.recreate_${idx + 1}`,
      plane: "d1",
      table: tbl,
      statement: stmt,
      kind: "seed",
      form: "literal",
    });
  });
  // Issue #7353, #7320 slice 2 — post-0001 migration DATA statements
  // enter the catalogue as seed entries under their migration version
  // (`seed.d1.<table>.v<version>_seed_<n>`), so the version → codes
  // map below assembles every Drizzle migration's SQL.
  // DDL statements are schema entries, not seeds (see getParsed).
  const laterIdxByVersion = new Map<number, number>();
  for (const { version, statement } of parsed.laterMigrationSeedStatements) {
    const info = classifyDdlStatement(statement);
    const tbl = info.targetTable ?? "unknown";
    const idx = (laterIdxByVersion.get(version) ?? 0) + 1;
    laterIdxByVersion.set(version, idx);
    entries.push({
      code: `seed.d1.${tbl}.v${version}_seed_${idx}`,
      plane: "d1",
      table: tbl,
      statement,
      kind: "seed",
      form: "literal",
    });
  }
  return entries;
}

/* ------------------------------------------------------------------ */
/* D1 catalogue (derived from `src/data/migrations/*.sql`, #7279) */
/* ------------------------------------------------------------------ */

export const D1_CATALOGUE_ENTRIES: CatalogueEntry[] =
  buildExternalD1CatalogueEntries();

/**
 * Normalize a DDL statement for comparison: the catalogue injects
 * `IF NOT EXISTS` into CREATE TABLE/INDEX statements
 * (ensureIfNotExists) while the migration SQL carries the raw
 * generated text. Both sides normalize the same way, so a
 * catalogue entry matches exactly the migration statement it came
 * from.
 */
function normalizeDdlStatement(statement: string): string {
  return statement
    .trim()
    .replace(/;+$/, "")
    .replace(/\bIF NOT EXISTS\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Derived from the Drizzle journal (#7279, #7320 slice 2): each
 * journal version's codes are the catalogue entries whose statement
 * appears in that version's SQL — so a new migration (version 3+)
 * maps itself with no hand-listed table names. The recreate-seed
 * entries belong to no journal version and stay out of every
 * version's list, as before.
 */
const codesByVersion: Record<number, readonly string[]> = {};
for (const migration of GENERATED_SQL_MIGRATIONS) {
  if (
    migration.tag === "0006_key_atomization_6117" ||
    migration.tag === "0011_join_tables_6118"
  ) {
    codesByVersion[migration.version] = [];
    continue;
  }
  const statements = new Set(
    splitSqlBreakpoints(migration.sql).map(normalizeDdlStatement),
  );
  codesByVersion[migration.version] = D1_CATALOGUE_ENTRIES.filter((entry) =>
    statements.has(normalizeDdlStatement(entry.statement)),
  ).map((entry) => entry.code);
}
export const D1_MIGRATION_CODES: Record<number, readonly string[]> =
  codesByVersion;

export const D1_MIGRATION_VERSIONS: readonly number[] =
  GENERATED_SQL_MIGRATIONS.map((migration) => migration.version);

export interface D1MigrationSqlShape {
  prefix: string;
  separator: string;
  suffix: string;
}

export const DEFAULT_D1_MIGRATION_SQL_SHAPE: D1MigrationSqlShape = {
  prefix: "",
  separator: ";\n",
  suffix: ";",
};

export const D1_MIGRATION_SQL_SHAPES: Readonly<
  Partial<Record<number, D1MigrationSqlShape>>
> = {};

export function buildD1Catalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of D1_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

export const D1_CATALOGUE: SchemaCatalogue = buildD1Catalogue();

export function d1StatementSql(code: string): string {
  return D1_CATALOGUE.get(code).statement;
}

export function d1TableSql(table: string): string {
  return externalTableSql(table);
}

export function d1IndexSql(indexName: string): string {
  return externalIndexSql(indexName);
}

function stripForeignKeyConstraints(sqlText: string): string {
  return sqlText
    .replace(
      /,\s*(?:CONSTRAINT\s+\w+\s+)?FOREIGN\s+KEY\s*\([^)]+\)\s*REFERENCES\s+[\w"`]+(?:\s*\([^)]+\))?(?:\s+ON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT))*/gi,
      "",
    )
    .replace(
      /\s+REFERENCES\s+[\w"`]+(?:\s*\([^)]+\))?(?:\s+ON\s+(?:DELETE|UPDATE)\s+(?:CASCADE|RESTRICT|NO\s+ACTION|SET\s+NULL|SET\s+DEFAULT))*/gi,
      "",
    );
}

/**
 * Look up the externalized `create_table` entry for a table, stripping
 * cross-table FK constraints for single-table DO/SQLite fallback callers.
 */
export function findLatestD1CreateTableEntry(
  table: string,
): CatalogueEntry | undefined {
  for (let i = D1_CATALOGUE_ENTRIES.length - 1; i >= 0; i--) {
    const candidate = D1_CATALOGUE_ENTRIES[i];
    if (candidate.table === table && candidate.code.endsWith(".create_table")) {
      return {
        ...candidate,
        statement: stripForeignKeyConstraints(candidate.statement),
      };
    }
  }
  return undefined;
}

export function d1MigrationSql(version: number): string {
  const codes = D1_MIGRATION_CODES[version];
  if (!codes) {
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
      reason: `no D1 catalogue section for migration version ${version}`,
    });
  }
  const statements = codes.map((code) =>
    D1_CATALOGUE.get(code).statement.trim().replace(/;+$/, ""),
  );
  return statements.join(";\n") + ";";
}

/* ------------------------------------------------------------------ */
/* DO compat catalogue (derived from `do_legacy_compat.sql`, #7279) */
/* ------------------------------------------------------------------ */

export const DO_CATALOGUE_ENTRIES: CatalogueEntry[] = listLegacyRecords()
  .filter(
    (r) =>
      (r.plane === "do" || r.plane === "index") &&
      !r.code.endsWith(".drop_table") &&
      (r.index !== undefined || r.parameters !== undefined),
  )
  .map((r) => ({
    code: r.code,
    plane: r.plane,
    table: r.table,
    ...(r.index ? { index: r.index } : {}),
    statement: r.statement,
    kind: r.kind,
    form: r.parameters && r.parameters.length > 0 ? "parameterized" : "literal",
    ...(r.parameters && r.parameters.length > 0
      ? { parameters: r.parameters }
      : {}),
  }));

export function buildDoCatalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of DO_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

export const DO_CATALOGUE: SchemaCatalogue = buildDoCatalogue();

export function doTableSql(table: string): string {
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
      reason: `no externalized SQL entry for table ${table}`,
    });
  }
  if (table === "mas_discovery_alerts") {
    return entry.statement.replace(
      /\)\s*;?\s*$/,
      ",\n\tCONSTRAINT `mas_discovery_alerts_scope_symbol_thesis_day_uq` UNIQUE (`scope_key`,`symbol`,`thesis`,`day`)\n);",
    );
  }
  return entry.statement;
}

export function doIndexSql(indexName: string): string {
  return externalIndexSql(indexName);
}

export function doStatementSql(
  code: string,
  params: Record<string, string> = {},
): string {
  if (tryGetLegacyStatement(code)) {
    return getLegacyStatement(code, params);
  }
  const tableMatch = code.match(/^schema\.do\.([^.]+)\.create_table$/);
  const table = tableMatch?.[1];
  if (!table) {
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
      reason: `no DO catalogue entry for ${code}`,
    });
  }
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
      reason: `no D1 replacement entry for ${table}`,
    });
  }
  if (table === "mas_reports") {
    if (!params.TABLE) {
      throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
        reason: "MISSING_PARAMETER: TABLE",
      });
    }
    return entry.statement.replace(/\bmas_reports\b/, params.TABLE);
  }
  return entry.statement;
}

/* ------------------------------------------------------------------ */
/* ORM/framework index catalogue (derived from `do_framework_indexes.sql`, #7279) */
/* ------------------------------------------------------------------ */

export const ORM_CATALOGUE_ENTRIES: CatalogueEntry[] =
  listDoFrameworkIndexNames().map((idxName) => ({
    code: `schema.index.cf_agents_jobs.create_index_${idxName}`,
    plane: "index",
    table: "cf_agents_jobs",
    index: idxName,
    statement: getDoFrameworkIndexSql(idxName),
    kind: "schema",
    form: "literal",
  }));

export function buildOrmCatalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of ORM_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

export const ORM_CATALOGUE: SchemaCatalogue = buildOrmCatalogue();

export function ormTableSql(table: string): string {
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
      reason: `no externalized SQL entry for table ${table}`,
    });
  }
  return entry.statement;
}

export function ormAuditChainAlterSql(column: string): string {
  const exactCode = `schema.orm.mas_events.alter_table_add_column_${column}`;
  if (tryGetLegacyStatement(exactCode)) {
    return findLegacyAlterSql("mas_events", column);
  }
  return findLegacyAlterSql("mas_events", "event_hash").replace(
    /\bevent_hash\b/,
    column,
  );
}

export function ormTransactionTenantAlterSql(): string {
  return findLegacyAlterSql("mas_transactions", "tenant_id");
}

export function ormIndexSql(indexName: string): string {
  return externalIndexSql(indexName);
}

/* ------------------------------------------------------------------ */
/* Remainder compat catalogue (derived from `do_legacy_compat.sql`, #7279) */
/* ------------------------------------------------------------------ */

export const REMAINDER_CATALOGUE_ENTRIES: CatalogueEntry[] = listLegacyRecords()
  .filter(
    (r) =>
      !r.code.endsWith(".drop_table") &&
      !(
        (r.plane === "do" || r.plane === "index") &&
        (r.index !== undefined || r.parameters !== undefined)
      ),
  )
  .map((r) => ({
    code: r.code,
    plane: r.plane,
    table: r.table,
    ...(r.index ? { index: r.index } : {}),
    statement: r.statement,
    kind: r.kind,
    form: r.parameters && r.parameters.length > 0 ? "parameterized" : "literal",
    ...(r.parameters && r.parameters.length > 0
      ? { parameters: r.parameters }
      : {}),
  }));

export function buildRemainderCatalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of REMAINDER_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

export const REMAINDER_CATALOGUE: SchemaCatalogue = buildRemainderCatalogue();

export function remainderTableSql(table: string): string {
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
      reason: `no externalized SQL entry for table ${table}`,
    });
  }
  return entry.statement;
}

export function remainderD1TableSql(table: string): string {
  return externalTableSql(table);
}

export function remainderFrozenTableSql(table: string): string {
  return getLegacyStatement(`schema.do.${table}.create_table_v1`);
}

export function remainderIndexSql(indexName: string): string {
  return externalIndexSql(indexName);
}

export function remainderAlterSql(table: string, column: string): string {
  return findLegacyAlterSql(table, column);
}

export function remainderStatementSql(
  code: string,
  params: Record<string, string> = {},
): string {
  if (tryGetLegacyStatement(code)) {
    return getLegacyStatement(code, params);
  }
  const tableMatch = code.match(/^schema\.do\.([^.]+)\.create_table$/);
  const table = tableMatch?.[1];
  if (!table) {
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
      reason: `no remainder catalogue entry for ${code}`,
    });
  }
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new BusinessError("FAILURE_UNEXPECTED_ERROR", {
      reason: `no remainder or D1 entry for ${code}`,
    });
  }
  return entry.statement;
}
