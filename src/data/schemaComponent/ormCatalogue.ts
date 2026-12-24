/**
 * Canonical live home (#8142 batch cutover, data/schema 8 (#8369)): this file is
 * the live implementation formerly at src/data/schemaComponent/ormCatalogue.deprecated.ts;
 * body, selectors/exports and behaviour are unchanged (parity by
 * construction); every importer was rewired to this path in the
 * same PR and the deprecated copy is archived path-mirrored at
 */

/**
 * @deprecated Issue #7279 — ORM/framework index DDL superseded by src/data/externalDdl.ts
 * (`src/data/ddl/do/do_framework_indexes.sql`, `src/data/ddl/do/do_legacy_compat.sql`,
 * and `src/data/migrations/0000_initial_schema.sql`).
 */
import { createCatalogue, type SchemaCatalogue } from "./catalogue";
import type { CatalogueEntry } from "./catalogueTypes";
import { findLatestD1CreateTableEntry } from "./d1Catalogue";
import {
  externalIndexSql,
  findLegacyAlterSql,
  getDoFrameworkIndexSql,
  listDoFrameworkIndexNames,
  tryGetLegacyStatement,
} from "../externalDdl";
import { BusinessError } from "../../outcomes/outcomeAspects";

/** @deprecated Framework queue index entries loaded from `do_framework_indexes.sql`. */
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

/** @deprecated Build the framework index catalogue from external SQL. */
export function buildOrmCatalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of ORM_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

/** @deprecated Backed by `src/data/migrations/do_framework_indexes.sql`. */
export const ORM_CATALOGUE: SchemaCatalogue = buildOrmCatalogue();

/** @deprecated Resolve single-table DDL from the single Drizzle/SQL source. */
export function ormTableSql(table: string): string {
  const entry = findLatestD1CreateTableEntry(table);
  if (!entry) {
    throw new BusinessError(`no externalized SQL entry for table ${table}`);
  }
  return entry.statement;
}

/** @deprecated Resolve compat ALTER SQL for `mas_events` from `.sql`. */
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

/** @deprecated Resolve compat ALTER SQL for `mas_transactions.tenant_id` from `.sql`. */
export function ormTransactionTenantAlterSql(): string {
  return findLegacyAlterSql("mas_transactions", "tenant_id");
}

/** @deprecated Resolve an externalized index statement. */
export function ormIndexSql(indexName: string): string {
  return externalIndexSql(indexName);
}
