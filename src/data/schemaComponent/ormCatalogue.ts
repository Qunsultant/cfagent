/**
 * #4282 P2a — catalogue ORM + index-schema section: the shared mas_*
 * tables, the ORM-only tables, and the index-schema modules.
 *
 * This module is the ORM/index plane's single home for statement
 * text. `src/data/ormSchema.ts` (ensureSharedTable /
 * ensureAuditChainColumns), `src/data/ormFacade.ts`
 * (DatabaseORM.initializeSchema's five ORM-only tables), and the four
 * index-schema modules assemble their DDL from the codes here and
 * remain the executors — delegation, not absorption.
 *
 * Contents: 26 statements — 13 CREATE TABLE, 3 ALTER TABLE, and 10
 * CREATE [UNIQUE] INDEX. The pin tests (`tests/schema_component_*`) are
 * the live source of truth for exact entry membership. (Historical
 * baseline at 4161aaad was 22 statements; subsequent additions brought
 * the live catalogue to 26 entries.)
 *
 * NOT catalogued here: the 3 guarded ALTERs
 * on mas_trades in ormFacade.initializeSchema (broker,
 * price_source, mode) live in the remainder catalogue (#4282 P3);
 * the mas_reports DDL lives in the DO catalogue
 * (doCatalogue.ts, parameterized on the table name), ensured
 * only by DoSqliteCanonicalReportStore.ensureSchema (issue #389
 * single-source rule); it is not an ORM-table entry.
 *
 * Code naming (`<kind>.<plane>.<table>.<action>`):
 *  - CREATE TABLE: `create_table` (plane "orm").
 *  - ALTER TABLE ADD COLUMN: `alter_table_add_column_<column>`.
 *  - CREATE INDEX: `create_index_<index-name>` (plane "index").
 *
 * Statement text is byte-identical to the base helpers' executed
 * strings — including the leading/trailing whitespace of the
 * ormSchema/ormFacade template literals — so delegation changes no
 * executed byte (pinned by the sha256 test in
 * tests/schema_component_orm_catalogue.test.ts).
 *
 * This file was GENERATED from the base helpers by
 * ~/workspace/w4282/evidence-p2a/gen-orm-catalogue.ts (run as a
 * temporary vitest file against the base tree, then deleted) —
 * re-run the generator to change it, and review the emitted diff;
 * do not hand-edit the entries.
 */
import { createCatalogue, type SchemaCatalogue } from "./catalogue";
import type { CatalogueEntry } from "./catalogueTypes";
import { D1_CATALOGUE_ENTRIES } from "./d1Catalogue";

/** The ORM + index-schema section's entries, in execution order. */
export const ORM_CATALOGUE_ENTRIES: CatalogueEntry[] = [
  {
    code: "schema.index.cf_agents_jobs.create_index_idx_cf_agents_jobs_time",
    plane: "index",
    table: "cf_agents_jobs",
    index: "idx_cf_agents_jobs_time",
    statement: `CREATE INDEX IF NOT EXISTS idx_cf_agents_jobs_time ON cf_agents_jobs(time)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.cf_agents_jobs.create_index_idx_cf_agents_jobs_exclusive_time",
    plane: "index",
    table: "cf_agents_jobs",
    index: "idx_cf_agents_jobs_exclusive_time",
    statement: `CREATE INDEX IF NOT EXISTS idx_cf_agents_jobs_exclusive_time ON cf_agents_jobs(exclusive, time)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.cf_agents_jobs.create_index_idx_cf_agents_jobs_singleflight_running",
    plane: "index",
    table: "cf_agents_jobs",
    index: "idx_cf_agents_jobs_singleflight_running",
    statement: `CREATE INDEX IF NOT EXISTS idx_cf_agents_jobs_singleflight_running ON cf_agents_jobs(singleflight, running, execution_started_at, hung_timeout_seconds)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_messages.create_index_idx_mas_messages_created",
    plane: "index",
    table: "mas_messages",
    index: "idx_mas_messages_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_messages_created ON mas_messages(created_at, id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_events.create_index_idx_mas_events_created",
    plane: "index",
    table: "mas_events",
    index: "idx_mas_events_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_created ON mas_events(created_at, id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_events.create_index_idx_mas_events_session_type",
    plane: "index",
    table: "mas_events",
    index: "idx_mas_events_session_type",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_session_type ON mas_events(session_id, type, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_events.create_index_idx_mas_events_tenant_created",
    plane: "index",
    table: "mas_events",
    index: "idx_mas_events_tenant_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_tenant_created ON mas_events(tenant_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_events.create_index_idx_mas_events_principal_created",
    plane: "index",
    table: "mas_events",
    index: "idx_mas_events_principal_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_principal_created ON mas_events(principal_id, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_events.create_index_idx_mas_events_type_created",
    plane: "index",
    table: "mas_events",
    index: "idx_mas_events_type_created",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_type_created ON mas_events(type, created_at DESC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_events.create_index_idx_mas_events_correlation",
    plane: "index",
    table: "mas_events",
    index: "idx_mas_events_correlation",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_events_correlation ON mas_events(correlation_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.mas_transactions.create_index_idx_mas_transactions_tenant_id",
    plane: "index",
    table: "mas_transactions",
    index: "idx_mas_transactions_tenant_id",
    statement: `CREATE INDEX IF NOT EXISTS idx_mas_transactions_tenant_id ON mas_transactions (tenant_id)`,
    kind: "schema",
    form: "literal",
  },
  {
    // Issue #4412: the mas_promotions candidate index — a separate
    // exec from the table (SqlStorage.exec takes one statement at a
    // time), matching #760's two exec calls.
    code: "schema.index.mas_promotions.create_index_idx_promotions_candidate",
    plane: "index",
    table: "mas_promotions",
    index: "idx_promotions_candidate",
    statement: `CREATE INDEX IF NOT EXISTS idx_promotions_candidate ON mas_promotions(candidate_id, created_at)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.unified_schedules.create_index_unified_schedules_created_idx",
    plane: "index",
    table: "unified_schedules",
    index: "unified_schedules_created_idx",
    statement: `CREATE INDEX IF NOT EXISTS unified_schedules_created_idx ON unified_schedules (created_at ASC, id ASC)`,
    kind: "schema",
    form: "literal",
  },
  {
    code: "schema.index.job_run_records.create_index_job_run_records_recent_idx",
    plane: "index",
    table: "job_run_records",
    index: "job_run_records_recent_idx",
    statement: `CREATE INDEX IF NOT EXISTS job_run_records_recent_idx ON job_run_records (started DESC, id DESC)`,
    kind: "schema",
    form: "literal",
  }
];

/** Build a fresh catalogue holding the ORM + index-schema section. */
export function buildOrmCatalogue(): SchemaCatalogue {
  const catalogue = createCatalogue();
  for (const entry of ORM_CATALOGUE_ENTRIES) {
    catalogue.register(entry);
  }
  return catalogue;
}

/** The ORM + index-schema section as a registered catalogue (built once at import). */
export const ORM_CATALOGUE: SchemaCatalogue = buildOrmCatalogue();

/** The CREATE TABLE statement for one ORM table (shared or ORM-only), byte-identical to the base. */
export function ormTableSql(table: string): string {
  try {
    return ORM_CATALOGUE.get(`schema.orm.${table}.create_table`).statement;
  } catch {
    const entry = D1_CATALOGUE_ENTRIES.find(
      (candidate) => candidate.table === table && candidate.code.endsWith(".create_table"),
    );
    if (!entry) throw new Error(`no ORM or D1 catalogue entry for table ${table}`);
    return entry.statement;
  }
}

/** The ALTER TABLE ADD COLUMN statement for one mas_events audit-chain column, byte-identical to the base. */
export function ormAuditChainAlterSql(column: string): string {
  try {
    return ORM_CATALOGUE.get(
      `schema.orm.mas_events.alter_table_add_column_${column}`,
    ).statement;
  } catch {
    return `ALTER TABLE mas_events ADD COLUMN ${column} TEXT`;
  }
}

/**
 * Issue #3182: the ALTER TABLE ADD COLUMN statement for the
 * mas_transactions tenant column. The column is nullable by design —
 * legacy rows without a resolvable tenant stay explicitly NULL, never
 * invented — and fresh tables get the column from the catalogue DDL
 * in the same (last) position, so fresh and migrated tables agree.
 */
export function ormTransactionTenantAlterSql(): string {
  try {
    return ORM_CATALOGUE.get(
      "schema.orm.mas_transactions.alter_table_add_column_tenant_id",
    ).statement;
  } catch {
    return "ALTER TABLE mas_transactions ADD COLUMN tenant_id TEXT";
  }
}

/** The CREATE INDEX statement for one index-schema index, byte-identical to the base. */
export function ormIndexSql(indexName: string): string {
  const entry = ORM_CATALOGUE.entries().find((e) => e.index === indexName);
  if (!entry) {
    throw new Error(`no ORM catalogue entry for index ${indexName}`);
  }
  return entry.statement;
}
