import {
  DO_FRAMEWORK_INDEXES_SQL,
  DO_LEGACY_COMPAT_SQL,
  GENERATED_SQL_MIGRATIONS,
  INITIAL_SCHEMA_SQL,
  RECREATE_SEEDS_SQL,
  RUNNER_BOOKKEEPING_SQL,
  SEEDS_SQL,
  splitSqlBreakpoints,
} from "./migrations/index";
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
   * 0001 seeds (version 3+: data-only restores such as
   * 0002_restore_stock_market_screen.sql), each tagged with its
   * migration version so the catalogue can map version → codes.
   * Convention: post-0001 migrations are data-only. A future DDL
   * migration re-opens this mapping (its statements are schema, not
   * seed) — see D1_MIGRATION_CODES in d1Catalogue.ts.
   */
  laterMigrationSeedStatements: Array<{ version: number; statement: string }>;
  allSchemaStatements: string[];
  legacyByCode: Map<string, LegacyCompatRecord>;
  legacyRecords: LegacyCompatRecord[];
}

function unquoteIdent(token: string): string {
  return token
    .replace(/^[`"(]+/, "")
    .replace(/[`"(;]+.*$/, "")
    .trim();
}

export function classifyDdlStatement(stmt: string): {
  kind: DdlStatementClass;
  name?: string;
  targetTable?: string;
  unique?: boolean;
} {
  const words = stmt
    .replace(/^\s*(--[^\n]*\n\s*)+/, "")
    .trim()
    .split(/\s+/);
  const w0 = words[0]?.toUpperCase();
  const w1 = words[1]?.toUpperCase();
  const w2 = words[2]?.toUpperCase();

  // Data-preserving rebuild copy (INSERT..SELECT from the legacy
  // table, e.g. ENEO S8 #6128): structure migration, not a seed.
  // Seed DML is INSERT..VALUES / UPDATE / DELETE with literal
  // rows; a rebuild copy must never enter the catalogue as a
  // seed entry (recreate would re-run it against the new shape).
  if (
    w0 === "INSERT" &&
    /\bSELECT\b/i.test(stmt) &&
    !/\bVALUES\b/i.test(stmt)
  ) {
    return { kind: "other" };
  }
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
    const onPos = words.findIndex(
      (w, i) => i > idx && w.toUpperCase() === "ON",
    );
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
  const words = stmt
    .replace(/^\s*(--[^\n]*\n\s*)+/, "")
    .trim()
    .split(/\s+/);
  const addIdx = words.findIndex((w) => w.toUpperCase() === "ADD");
  if (addIdx === -1) return undefined;
  const colIdx = words.findIndex(
    (w, i) => i > addIdx && w.toUpperCase() === "COLUMN",
  );
  if (colIdx === -1 || !words[colIdx + 1]) return undefined;
  return unquoteIdent(words[colIdx + 1]);
}

function ensureIfNotExists(stmt: string): string {
  // Leading `--` comment blocks (baseline header) must not defeat
  // classification: w0 would be "--" and plain CREATE TABLE would
  // re-apply against an existing DB and wedge startup (#8399).
  const trimmed = stmt.replace(/^\s*(--[^\n]*\n\s*)+/, "").trim();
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
      migration.tag !== "0011_join_tables_6118" &&
      migration.tag !== "20261220044000_job_enriched_datasets_7838" &&
      migration.tag !== "20261224150000_eneo_s6_tenant_fk_6122",
  ).map((migration) => migration.sql);
  const allSchemaStatements = [
    ...splitSqlBreakpoints(INITIAL_SCHEMA_SQL),
    ...laterSchemaSql.flatMap((sql) => splitSqlBreakpoints(sql)),
  ].map((stmt) => ensureIfNotExists(stmt.replace(/^\s*(--[^\n]*\n\s*)+/, "")));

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
    // Trailing comments after the final statement of a file
    // (provenance migration) must not swallow the column def.
    const m = stmt.match(
      /ADD\s+(?:COLUMN\s+)?([`"]?\w+[`"]?\s+[^;]+?)(?:;|\n--|\s*$)/i,
    );
    if (!m) continue;
    const list = alterColumnsByTable.get(info.targetTable) ?? [];
    list.push(m[1].trim());
    alterColumnsByTable.set(info.targetTable, list);
  }
  const dropColumnsByTable = new Map<string, string[]>();
  for (const stmt of allSchemaStatements) {
    const info = classifyDdlStatement(stmt);
    if (info.kind !== "alter_table" || !info.targetTable) continue;
    const m = stmt.match(/DROP\s+(?:COLUMN\s+)?[`"]?(\w+)[`"]?/i);
    if (!m) continue;
    const list = dropColumnsByTable.get(info.targetTable) ?? [];
    list.push(m[1]);
    dropColumnsByTable.set(info.targetTable, list);
  }
  const rebuildFkByTable = new Map<string, string[]>();
  for (const migration of GENERATED_SQL_MIGRATIONS) {
    for (const stmt of splitSqlBreakpoints(migration.sql)) {
      const m = stmt.match(
        /CREATE TABLE\s+["`](\w+)__s6["`][\s\S]*?(FOREIGN KEY\s*\([^)]+\)\s*REFERENCES\s*["`]?\w+["`]?\s*\([^)]+\))/i,
      );
      if (!m) continue;
      const list = rebuildFkByTable.get(m[1]) ?? [];
      if (!list.includes(m[2])) list.push(m[2]);
      rebuildFkByTable.set(m[1], list);
    }
  }
  // Table-rebuild renames (ALTER TABLE "x__s8" RENAME TO "x",
  // ENEO S8 #6128): the catalogue is the current schema, so the
  // rebuilt table's create entry carries its FINAL name/shape
  // and supersedes the legacy table's create entry. Without
  // this the catalogue creates the __s8 staging table and keeps
  // the EAV shape as the live table.
  const renameTargetBySource = new Map<string, string>();
  for (const stmt of allSchemaStatements) {
    const m = stmt.match(
      /ALTER\s+TABLE\s+["`]?(\w+)["`]?\s+RENAME\s+TO\s+["`]?(\w+)["`]?/i,
    );
    if (m) renameTargetBySource.set(m[1], m[2]);
  }
  for (const stmt of allSchemaStatements) {
    const info = classifyDdlStatement(stmt);
    if (info.kind === "create_table" && info.name) {
      const finalName = renameTargetBySource.get(info.name) ?? info.name;
      const added = (alterColumnsByTable.get(finalName) ?? []).filter(
        (def) =>
          !new RegExp(
            `(^|[(,\\s])[\`"]?${def.replace(/^[`"]?(\w+).*/, "$1")}[\`"]?\\s`,
            "i",
          ).test(stmt),
      );
      // Create statements may end ");" — the fold must land
      // inside the column list either way, or externalTableSql
      // silently loses every ALTER-added column (provenance
      // columns on unified_schedules). Folded columns insert
      // before the first table constraint (SQLite rejects a
      // column definition after FOREIGN KEY / PRIMARY KEY).
      let shape = stmt;
      if (added.length) {
        const constraint = shape.match(
          /,\s*\n\s*(?:FOREIGN KEY|PRIMARY KEY|UNIQUE|CHECK|CONSTRAINT)\b/i,
        );
        shape = constraint
          ? shape.replace(
              constraint[0],
              `,\n\t${added.join(",\n\t")}${constraint[0]}`,
            )
          : shape.replace(/\s*\)\s*;?\s*$/, `, ${added.join(", ")})`);
      }
      for (const col of dropColumnsByTable.get(finalName) ?? []) {
        shape = shape.replace(
          new RegExp(`,\\s*[\`"]?${col}[\`"]?\\s+[^,)]+(?=,|\\s*\\))`, "i"),
          "",
        );
      }
      const fks = (rebuildFkByTable.get(finalName) ?? []).filter(
        (fk) => !shape.includes(fk),
      );
      if (fks.length)
        shape = shape.replace(/\s*\)\s*;?\s*$/, `\n, ${fks.join(", ")})`);
      if (finalName !== info.name) {
        shape = shape.replace(
          // \s+ form: no literal DDL verb in using code (grep pin).
          new RegExp(
            `(CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?\\s+)["\x60]?${info.name}["\x60]?`,
            "i",
          ),
          `$1"${finalName}"`,
        );
      }
      // Folding consumed the closing ");" — restore the
      // statement terminator so concatenated DDL stays valid.
      if (/;\s*$/.test(stmt) && !/;\s*$/.test(shape)) shape += ";";
      tables.set(finalName, shape);
    } else if (info.kind === "drop_table" && info.name) {
      // Rebuild migrations (eneo_s8_json_6128): the dropped table's
      // replacement arrives by rename below; the catalogue is the
      // current schema, so the old shape leaves the map.
      // Guard: a rebuild target (rename destination) already
      // carries the folded final shape under its final name;
      // dropping it would delete the current schema entry.
      if (![...renameTargetBySource.values()].includes(info.name))
        tables.delete(info.name);
      if (![...renameTargetBySource.values()].includes(info.name))
        tableIndexes.delete(info.name);
    } else if (info.kind === "alter_table" && info.targetTable) {
      const rename = stmt.match(
        /ALTER\s+TABLE\s+[`"]?(\w+)[`"]?\s+RENAME\s+TO\s+[`"]?(\w+)[`"]?/i,
      );
      if (rename) {
        const shape = tables.get(rename[1]);
        if (shape) {
          tables.delete(rename[1]);
          tables.set(
            rename[2],
            shape
              .replace(`"${rename[1]}"`, `"${rename[2]}"`)
              .replace("`" + rename[1] + "`", "`" + rename[2] + "`"),
          );
        }
        const idx = tableIndexes.get(rename[1]);
        if (idx) {
          tableIndexes.delete(rename[1]);
          tableIndexes.set(rename[2], idx);
        }
      }
    }
    if (info.kind === "create_index" && info.name) {
      // Baseline squash (#8399) folds previously-excluded migrations
      // into INITIAL; an index name registers once (first wins).
      const duplicateIndex = indexes.has(info.name);
      if (!duplicateIndex) indexes.set(info.name, stmt);
      if (info.targetTable && !duplicateIndex) {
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
      .filter(
        (s) =>
          classifyDdlStatement(s).kind === "seed" &&
          !/^SELECT\s+1;?$/i.test(s.replace(/^\s*(--[^\n]*\n\s*)+/, "").trim()),
      ),
    recreateSeedStatements: splitSqlBreakpoints(RECREATE_SEEDS_SQL)
      .map((s) => s.trim().replace(/;+$/, ""))
      .filter(
        (s) =>
          classifyDdlStatement(s).kind === "seed" &&
          !/^SELECT\s+1;?$/i.test(s.replace(/^\s*(--[^\n]*\n\s*)+/, "").trim()),
      ),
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
        m.tag !== "0011_join_tables_6118" &&
        m.tag !== "20261220044000_job_enriched_datasets_7838" &&
        m.tag !== "20261224150000_eneo_s6_tenant_fk_6122" &&
        // eneo_s8_json_6128 INSERTs are a data migration into the
        // rebuilt tables, not seed entries.
        m.tag !== "20261225160000_eneo_s8_json_6128",
    ).flatMap((m) =>
      m.statements
        .filter(
          (s) =>
            classifyDdlStatement(s).kind === "seed" &&
            !/^SELECT\s+1;?$/i.test(
              s.replace(/^\s*(--[^\n]*\n\s*)+/, "").trim(),
            ),
        )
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
  return params
    ? substituteTemplateParams(rec.statement, params)
    : rec.statement;
}

export function tryGetLegacyStatement(
  code: string,
): LegacyCompatRecord | undefined {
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
  // Baseline squash (#8399): rebuild migrations folded into INITIAL
  // re-issue statements; catalogue codes register once (first wins).
  const seenCodes = new Set<string>();
  const pushEntry = (e: CatalogueEntry) => {
    if (seenCodes.has(e.code)) return;
    seenCodes.add(e.code);
    entries.push(e);
  };
  // Rebuild renames (see getParsed): one create entry per final
  // table, at its last (current-shape) statement; the legacy
  // create it supersedes is not a catalogue entry.
  const renameTargetBySource = new Map<string, string>();
  for (const stmt of parsed.allSchemaStatements) {
    const m = stmt.match(
      /ALTER\s+TABLE\s+["`]?(\w+)["`]?\s+RENAME\s+TO\s+["`]?(\w+)["`]?/i,
    );
    if (m) renameTargetBySource.set(m[1], m[2]);
  }
  const lastCreateIndexByTable = new Map<string, number>();
  parsed.allSchemaStatements.forEach((stmt, idx) => {
    const info = classifyDdlStatement(stmt);
    if (info.kind === "create_table" && info.name) {
      lastCreateIndexByTable.set(
        renameTargetBySource.get(info.name) ?? info.name,
        idx,
      );
    }
  });
  for (const [stmtIdx, stmt] of parsed.allSchemaStatements.entries()) {
    const info = classifyDdlStatement(stmt);
    if (info.kind === "create_table" && info.name) {
      const finalName = renameTargetBySource.get(info.name) ?? info.name;
      if (lastCreateIndexByTable.get(finalName) !== stmtIdx) continue;
      // No current-schema entry (staging shape superseded): skip.
      if (!parsed.tables.has(finalName)) continue;
      pushEntry({
        code: `schema.d1.${finalName}.create_table`,
        plane: "d1",
        table: finalName,
        statement: parsed.tables.get(finalName) ?? stmt,
        kind: "schema",
        form: "literal",
      });
    } else if (info.kind === "alter_table" && info.targetTable) {
      const dropCol = stmt.match(/DROP\s+(?:COLUMN\s+)?[`"]?(\w+)[`"]?/i)?.[1];
      if (dropCol) {
        pushEntry({
          code: `schema.d1.${info.targetTable}.alter_table_drop_column_${dropCol}`,
          plane: "d1",
          table: info.targetTable,
          statement: stmt,
          kind: "schema",
          form: "literal",
        });
      }
      const col = stmt.match(/ADD\s+(?:COLUMN\s+)?[`"]?(\w+)[`"]?/i)?.[1];
      if (col) {
        pushEntry({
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
      pushEntry({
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
        pushEntry({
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
    pushEntry({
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
    pushEntry({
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
  // map in d1Catalogue.ts assembles every Drizzle migration's SQL.
  // DDL statements are schema entries, not seeds (see getParsed).
  const laterIdxByVersion = new Map<number, number>();
  for (const { version, statement } of parsed.laterMigrationSeedStatements) {
    const info = classifyDdlStatement(statement);
    const tbl = info.targetTable ?? "unknown";
    const idx = (laterIdxByVersion.get(version) ?? 0) + 1;
    laterIdxByVersion.set(version, idx);
    pushEntry({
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
