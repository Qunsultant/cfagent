import {
  DO_FRAMEWORK_INDEXES_SQL,
  DO_LEGACY_COMPAT_SQL,
  GENERATED_SQL_MIGRATIONS,
  INITIAL_SCHEMA_SQL,
  RECREATE_SEEDS_SQL,
  RUNNER_BOOKKEEPING_SQL,
  SEEDS_SQL,
  splitSqlBreakpoints,
} from "./migrations";
import type {
  CatalogueEntry,
  SchemaPlane,
  StatementKind,
} from "./schemaComponent/catalogueTypes";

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
   * 0001 seeds (version 3+), each tagged with its migration version
   * so the catalogue can map version → codes. Version 3
   * (0002_restore_stock_market_screen.sql) is a data-only restore;
   * version 4 (#7424) is a DDL migration — its CREATE TABLE
   * statements are schema entries, not seed entries (see
   * buildExternalD1CatalogueEntries and D1_MIGRATION_CODES in
   * d1Catalogue.ts). The old "post-0001 migrations are data-only"
   * convention ended with #7424.
   */
  laterMigrationStatements: Array<{ version: number; statement: string }>;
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
  const allSchemaStatements = splitSqlBreakpoints(INITIAL_SCHEMA_SQL).map(
    ensureIfNotExists,
  );

  for (const stmt of allSchemaStatements) {
    const info = classifyDdlStatement(stmt);
    if (info.kind === "create_table" && info.name) {
      tables.set(info.name, stmt);
    } else if (info.kind === "create_index" && info.name) {
      indexes.set(info.name, stmt);
      if (info.targetTable) {
        const list = tableIndexes.get(info.targetTable) ?? [];
        list.push(stmt);
        tableIndexes.set(info.targetTable, list);
      }
    }
  }

  // Issue #7424 — a later migration can be DDL (version 4 creates
  // tables). Its CREATE TABLE / CREATE INDEX statements join the
  // same maps, in idempotent form, so externalTableSql,
  // externalIndexSql, and the reconciler cover tables a later
  // migration creates — not only the 0000 initial schema.
  for (const migration of GENERATED_SQL_MIGRATIONS.filter(
    (m) => m.version > 2,
  )) {
    for (const raw of migration.statements) {
      const stmt = ensureIfNotExists(raw.trim().replace(/;+$/, ""));
      const info = classifyDdlStatement(stmt);
      if (info.kind === "create_table" && info.name) {
        tables.set(info.name, stmt);
      } else if (info.kind === "create_index" && info.name) {
        indexes.set(info.name, stmt);
        if (info.targetTable) {
          const list = tableIndexes.get(info.targetTable) ?? [];
          list.push(stmt);
          tableIndexes.set(info.targetTable, list);
        }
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
    seedStatements: splitSqlBreakpoints(SEEDS_SQL).map((s) =>
      s.trim().replace(/;+$/, ""),
    ),
    recreateSeedStatements: splitSqlBreakpoints(RECREATE_SEEDS_SQL).map((s) =>
      s.trim().replace(/;+$/, ""),
    ),
    // Issue #7353 — post-0001 migrations (version 3+) enter the
    // catalogue under their migration version (see
    // buildExternalD1CatalogueEntries). Version 3 is a data-only
    // restore; version 4 (#7424) is DDL — its CREATE TABLE
    // statements are schema entries, and they also join the
    // tables/indexes maps below so externalTableSql and the
    // reconciler cover the tables a later migration creates.
    laterMigrationStatements: GENERATED_SQL_MIGRATIONS.filter(
      (m) => m.version > 2,
    ).flatMap((m) =>
      m.statements.map((s) => ({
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
  // Issue #7353 — post-0001 migration statements enter the catalogue
  // under their migration version
  // (`seed.d1.<table>.v<version>_seed_<n>`), so the version → codes
  // map in d1Catalogue.ts assembles every Drizzle migration's SQL.
  // Issue #7424 — a later migration can be DDL: its CREATE TABLE /
  // CREATE INDEX statements are schema entries (same code shape as
  // the 0000 entries, statement in idempotent form so the assembly
  // pin in tests/schema_component_d1_catalogue.test.ts matches),
  // and only its DML statements are seed entries. Any other DDL
  // kind in a later migration (ALTER / DROP) falls into the seed
  // branch and fails catalogue registration with the seed-verb
  // error — fail-closed, never silently catalogued as a seed.
  const laterIdxByVersion = new Map<number, number>();
  for (const { version, statement } of parsed.laterMigrationStatements) {
    const info = classifyDdlStatement(statement);
    if (info.kind === "create_table" && info.name) {
      entries.push({
        code: `schema.d1.${info.name}.create_table`,
        plane: "d1",
        table: info.name,
        statement: ensureIfNotExists(statement),
        kind: "schema",
        form: "literal",
      });
    } else if (info.kind === "create_index" && info.name && info.targetTable) {
      const action = info.unique ? "create_unique_index" : "create_index";
      entries.push({
        code: `schema.d1.${info.targetTable}.${action}_${info.name}`,
        plane: "d1",
        table: info.targetTable,
        index: info.name,
        statement: ensureIfNotExists(statement),
        kind: "schema",
        form: "literal",
      });
    } else {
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
  }
  return entries;
}
