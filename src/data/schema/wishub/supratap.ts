/** supratap schema — wishub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { desc } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { tenants, users } from "../sechub/suprawho";

/**
 * Data-provider platform (#1976 step 1, issue #2303; ADR 0022
 * D-0/D-I step 1). This schema MAPS the tables; it does not
 * create them — DDL authority lives in migration 0019
 * (src/data/migrationRunner.ts), and a test pins that this
 * mapping and that DDL agree on columns. The timestamp columns
 * are ISO-8601 TEXT by stated deviation (see the migration's
 * header): the platform record contract carries ISO strings.
 */
export const agentDataProviders = sqliteTable(
  "agent_data_providers",
  {
    // #7827 item 5: SupraSet smart-seeding provenance columns lead
    // (migration 20261225235900_supraset_seed_provenance_7827), one table.
    seedHash: text("seed_hash"),
    seedVersion: integer("seed_version"),
    operatorModified: integer("operator_modified").default(0).notNull(),
    id: text("id").primaryKey(),
    adapterKind: text("adapter_kind").notNull(),
    lifecycleState: text("lifecycle_state").notNull(),
    enabled: integer("enabled").notNull().default(0),
    precedence: integer("precedence").notNull(),
    credentialRef: text("credential_ref"),
    configJson: text("config_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("agent_data_providers_precedence_idx").on(table.precedence)],
);

export const agentDataProviderRoutes = sqliteTable(
  "agent_data_provider_routes",
  {
    // #7827 item 5: SupraSet smart-seeding provenance columns lead
    // (migration 20261225235900_supraset_seed_provenance_7827), one table.
    seedHash: text("seed_hash"),
    seedVersion: integer("seed_version"),
    operatorModified: integer("operator_modified").default(0).notNull(),
    capability: text("capability").primaryKey(),
    primaryProviderId: text("primary_provider_id")
      .notNull()
      .references(() => agentDataProviders.id),
    gapFillProviderId: text("gap_fill_provider_id").references(() => agentDataProviders.id),
    minTier: text("min_tier").notNull().default("freemium"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("agent_data_provider_routes_primary_provider_id_fk_idx").on(table.primaryProviderId),
    index("agent_data_provider_routes_gap_fill_provider_id_fk_idx").on(table.gapFillProviderId),
  ],
);

export const agentDataCaptures = sqliteTable(
  "agent_data_captures",
  {
    id: text("id").primaryKey(),
    providerId: text("provider_id")
      .notNull()
      .references(() => agentDataProviders.id),
    capability: text("capability").notNull(),
    requestParamsJson: text("request_params_json").notNull().default("{}"),
    runId: text("run_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    userLogin: text("user_login"),
    fetchedAt: text("fetched_at").notNull(),
    status: text("status").notNull(),
    rawKind: text("raw_kind"),
    rawBlobRef: text("raw_blob_ref"),
    rawByteSize: integer("raw_byte_size"),
    rawSha256: text("raw_sha256"),
    normalizedDigest: text("normalized_digest"),
    retentionClass: text("retention_class").notNull(),
    failureError: text("failure_error"),
    failureKind: text("failure_kind"),
    failureMessage: text("failure_message"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_data_captures_user",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_data_captures_run_idx").on(table.tenantId, table.runId),
    index("agent_data_captures_provider_idx").on(table.tenantId, table.providerId),
    index("agent_data_captures_provider_id_fk_idx").on(table.providerId),
    index("agent_data_captures_tenant_id_user_login_fk_idx").on(table.tenantId, table.userLogin),
  ],
);

/**
 * IV history (#1976 step 2, issue #2337; ADR 0022 D-I step 2).
 * This schema MAPS the table; it does not create it — DDL
 * authority lives in migration 0020 (src/data/migrationRunner
 * .ts), and a test pins that this mapping and that DDL agree
 * on columns. The family's only tenant-free table: keyed
 * (symbol, date), first-write-wins. Dates are ISO TEXT (the
 * record contract's own shape — IvHistoryRecord.date is an ISO
 * day string), mirroring the DO table's columns exactly.
 */
export const agentIvHistory = sqliteTable(
  "agent_iv_history",
  {
    symbol: text("symbol").notNull(),
    date: text("date").notNull(),
    atmIv: real("atm_iv").notNull(),
    spot: real("spot").notNull(),
    expiryDate: text("expiry_date").notNull(),
    dte: integer("dte").notNull(),
    collectedAt: text("collected_at").notNull(),
    /** Issue #3326: broker whose chain produced the observation (migration 0045). */
    broker: text("broker").notNull().default("etrade"),
  },
  (table) => [
    primaryKey({ columns: [table.symbol, table.date] }),

    index("agent_iv_history_symbol_date_idx").on(table.symbol, desc(table.date)),
  ],
);

/**
 * #4282 P6a (#4384) — mappings for the two tables the D1 builder-DML
 * migration needs and no adapter had mapped yet. Columns are verbatim
 * from the catalogued CREATE DDL (remainder catalogue
 * schema.d1.mas_feed_datasets.create_table; DO catalogue
 * schema.do.mas_index_lists.create_table). This schema MAPS tables;
 * it does not create them.
 */
export const masFeedDatasets = sqliteTable("mas_feed_datasets", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
  sourceId: text("source_id").notNull(),
  dataset: text("dataset").notNull(),
  jobId: text("job_id").notNull(),
  runId: text("run_id").notNull(),
  status: text("status").notNull(),
  asOf: text("as_of").notNull(),
  rowsPersisted: integer("rows_persisted").notNull(),
  artifactJson: text("artifact_json").notNull(),
});

export const masDataCaptures = sqliteTable(
  "mas_data_captures",
  {
    id: text("id").primaryKey(),
    providerId: text("provider_id").notNull(),
    capability: text("capability").notNull(),
    requestParamsJson: text("request_params_json").notNull().default("{}"),
    runId: text("run_id").notNull(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    userLogin: text("user_login"),
    fetchedAt: text("fetched_at").notNull(),
    status: text("status").notNull(),
    rawKind: text("raw_kind"),
    rawBlobRef: text("raw_blob_ref"),
    rawByteSize: integer("raw_byte_size"),
    rawSha256: text("raw_sha256"),
    normalizedDigest: text("normalized_digest"),
    retentionClass: text("retention_class").notNull(),
    failureError: text("failure_error"),
    failureKind: text("failure_kind"),
    failureMessage: text("failure_message"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_mas_data_captures_provider").on(table.tenantId, table.providerId),
    index("idx_mas_data_captures_run").on(table.tenantId, table.runId),
  ],
);

export const masDataProviderRoutes = sqliteTable("mas_data_provider_routes", {
  capability: text("capability").primaryKey(),
  primaryProviderId: text("primary_provider_id").notNull(),
  gapFillProviderId: text("gap_fill_provider_id"),
  minTier: text("min_tier").notNull().default("freemium"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const masDataProviders = sqliteTable(
  "mas_data_providers",
  {
    id: text("id").primaryKey(),
    adapterKind: text("adapter_kind").notNull(),
    lifecycleState: text("lifecycle_state").notNull(),
    enabled: integer("enabled").notNull().default(0),
    precedence: integer("precedence").notNull(),
    credentialRef: text("credential_ref"),
    configJson: text("config_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_mas_data_providers_precedence").on(table.precedence)],
);

export const masFeedSnapshots = sqliteTable(
  "mas_feed_snapshots",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    userLogin: text("user_login").notNull(),
    symbol: text("symbol").notNull(),
    asOf: text("as_of").notNull(),
    dataSource: text("data_source").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    loadParamsJson: text("load_params_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_feed_snapshots_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_feed_snapshots_lookup").on(table.userLogin, table.symbol, desc(table.createdAt)),
    index("idx_mas_feed_snapshots_tenant_id").on(table.tenantId),
    index("idx_mas_feed_snapshots_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masIvHistory = sqliteTable(
  "mas_iv_history",
  {
    symbol: text("symbol").notNull(),
    date: text("date").notNull(),
    atmIv: real("atm_iv").notNull(),
    spot: real("spot").notNull(),
    expiryDate: text("expiry_date").notNull(),
    dte: integer("dte").notNull(),
    collectedAt: text("collected_at").notNull(),
    broker: text("broker").notNull().default("etrade"),
  },
  (table) => [
    primaryKey({ columns: [table.symbol, table.date] }),

    index("idx_mas_iv_history_symbol_date").on(table.symbol, desc(table.date)),
  ],
);

export const masOptionsChainCache = sqliteTable("mas_options_chain_cache", {
  id: text("id").primaryKey(),
  symbol: text("symbol").notNull(),
  expirationsJson: text("expirations_json").notNull(),
  chainsJson: text("chains_json").notNull(),
  fetchedAt: integer("fetched_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});
