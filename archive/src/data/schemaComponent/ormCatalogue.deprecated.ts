/** @deprecated archived from src/data/schemaComponent/ormCatalogue.deprecated.ts; successor: src/data/externalDdl.ts. Zero live consumers; frozen history only (#8250) #CDO-mha7 */
/**
 * @deprecated S4 (#6118) — deprecated by rename (gitops §22).
 * Superseded by Drizzle (`src/data/drizzleSchema.ts`): one ORM.
 * This file is FROZEN: no new features, no new consumers; delete
 * only when it has zero consumers and the owner decides (see
 * `docs/architecture/transition/deprecations.md`).
 */

/**
 * @deprecated Issue #7279 — ORM/framework index DDL superseded by src/data/externalDdl.ts
 * (`src/data/ddl/do/do_framework_indexes.sql`, `src/data/ddl/do/do_legacy_compat.sql`,
 * and `src/data/migrations/0000_initial_schema.sql`).
 */
import { createCatalogue, type SchemaCatalogue } from "./catalogue";
import type { CatalogueEntry } from "./catalogueTypes";
import { findLatestD1CreateTableEntry } from "./d1Catalogue.deprecated";
import {
  externalIndexSql,
  findLegacyAlterSql,
  getDoFrameworkIndexSql,
  listDoFrameworkIndexNames,
  tryGetLegacyStatement,
} from "../externalDdl";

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
    throw new Error(`no externalized SQL entry for table ${table}`);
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
