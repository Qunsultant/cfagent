/** @deprecated archived from src/data/schemaComponent/doCatalogue.deprecated.ts; successor: src/data/externalDdl.ts. Zero live consumers; frozen history only (#8250) #CDO-mha7 */
/**
 * @deprecated S4 (#6118) — deprecated by rename (gitops §22).
 * Superseded by the D1 schema (`src/data/drizzleSchema.ts` and
 * `src/data/migrations/*.sql`): DO application tables are gone.
 * This file is FROZEN: no new features, no new consumers; delete
 * only when it has zero consumers and the owner decides (see
 * `docs/architecture/transition/deprecations.md`).
 */

/**
 * @deprecated Issue #7279 — DO SQLite schema entries superseded by src/data/externalDdl.ts
 * (`src/data/migrations/*.sql` and `src/data/ddl/do/do_legacy_compat.sql`).
 * Recorded in `docs/architecture/transition/deprecations.md`.
 */
import { createCatalogue, type SchemaCatalogue } from "./catalogue";
import type { CatalogueEntry } from "./catalogueTypes";
import { findLatestD1CreateTableEntry } from "./d1Catalogue.deprecated";
import {
  externalIndexSql,
  externalTableIndexStatements,
  getLegacyStatement,
  listLegacyRecords,
  tryGetLegacyStatement,
} from "../externalDdl";

/** @deprecated DO compat entries loaded from `do_legacy_compat.sql`. */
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

/** @deprecated Build a catalogue from externalized DO compat records. */
export function buildDoCatalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of DO_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

/** @deprecated Backed by externalized `.sql` files (#7279). */
export const DO_CATALOGUE: SchemaCatalogue = buildDoCatalogue();

/** @deprecated Resolve single-table DO DDL from the single Drizzle/SQL source. */
export function doTableSql(table: string): string {
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new Error(`no externalized SQL entry for table ${table}`);
  }
  if (table === "mas_discovery_alerts") {
    return entry.statement.replace(
      /\)\s*;?\s*$/,
      ",\n\tCONSTRAINT `mas_discovery_alerts_scope_symbol_thesis_day_uq` UNIQUE (`scope_key`,`symbol`,`thesis`,`day`)\n);",
    );
  }
  return entry.statement;
}

/** @deprecated Resolve an externalized index statement. */
export function doIndexSql(indexName: string): string {
  return externalIndexSql(indexName);
}

/** @deprecated Resolve a parameterized or table DO SQL statement from `.sql`. */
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
    throw new Error(`no DO catalogue entry for ${code}`);
  }
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new Error(`no D1 replacement entry for ${table}`);
  }
  if (table === "mas_reports") {
    if (!params.TABLE) {
      throw new Error("MISSING_PARAMETER: TABLE");
    }
    return entry.statement.replace(/\bmas_reports\b/, params.TABLE);
  }
  return entry.statement;
}
