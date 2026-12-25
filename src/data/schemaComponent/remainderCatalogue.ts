/**
 * Canonical live home (#8142 batch cutover, data/schema 8 (#8369)): this file is
 * the live implementation formerly at src/data/schemaComponent/remainderCatalogue.deprecated.ts;
 * body, selectors/exports and behaviour are unchanged (parity by
 * construction); every importer was rewired to this path in the
 * same PR and the deprecated copy is archived path-mirrored at
 * archive/src/data/schemaComponent/remainderCatalogue.deprecated.ts with a superseded-by marker
 */

/**
 * @deprecated Issue #7279 — Remainder DO/D1 DDL superseded by src/data/externalDdl.ts
 * (`src/data/ddl/do/do_legacy_compat.sql` and `src/data/migrations/*.sql`).
 */
import { createCatalogue, type SchemaCatalogue } from "./catalogue";
import type { CatalogueEntry } from "./catalogueTypes";
import { findLatestD1CreateTableEntry } from "./d1Catalogue";
import {
  externalIndexSql,
  externalTableSql,
  findLegacyAlterSql,
  getLegacyStatement,
  listLegacyRecords,
  tryGetLegacyStatement,
} from "../externalDdl";
import { BusinessError } from "../../outcomes/outcomeAspects";

/** @deprecated Compat remainder entries loaded from `do_legacy_compat.sql`. */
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

/** @deprecated Build the compat remainder catalogue from external SQL. */
export function buildRemainderCatalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of REMAINDER_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

/** @deprecated Backed by `src/data/migrations/*.sql` (#7279). */
export const REMAINDER_CATALOGUE: SchemaCatalogue = buildRemainderCatalogue();

/** @deprecated Resolve single-table DDL from the single Drizzle/SQL source. */
export function remainderTableSql(table: string): string {
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new BusinessError(`no externalized SQL entry for table ${table}`);
  }
  return entry.statement;
}

/** @deprecated Resolve externalized D1 DDL for a table. */
export function remainderD1TableSql(table: string): string {
  return externalTableSql(table);
}

/** @deprecated Resolve frozen v1 DDL from `do_legacy_compat.sql`. */
export function remainderFrozenTableSql(table: string): string {
  return getLegacyStatement(`schema.do.${table}.create_table_v1`);
}

/** @deprecated Resolve an externalized index statement. */
export function remainderIndexSql(indexName: string): string {
  return externalIndexSql(indexName);
}

/** @deprecated Resolve compat ALTER SQL from `do_legacy_compat.sql`. */
export function remainderAlterSql(table: string, column: string): string {
  return findLegacyAlterSql(table, column);
}

/** @deprecated Resolve a legacy/parameterized remainder statement from `.sql`. */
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
    throw new BusinessError(`no remainder catalogue entry for ${code}`);
  }
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new BusinessError(`no remainder or D1 entry for ${code}`);
  }
  return entry.statement;
}
