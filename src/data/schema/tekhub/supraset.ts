/** supraset schema — tekhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tenants } from "../sechub/suprawho";

/** Per-tenant system settings (#2022): the ads flag. Absent = ads enabled. */
export const agentTenantSettings = sqliteTable("agent_tenant_settings", {
  tenantId: text("tenant_id")
    .primaryKey()
    .references(() => tenants.id),
  adsEnabled: integer("ads_enabled").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  /** Issue #2481: per-tenant auto-refresh switch. Absent row = OFF. */
  autoRefreshEnabled: integer("auto_refresh_enabled").notNull().default(0),
  /** Issue #2481: auto-refresh cadence in seconds. Absent row = 15. */
  autoRefreshIntervalS: integer("auto_refresh_interval_s").notNull().default(15),
  /** Per-tenant data-provider selection. Absent row = alpaca (adapter default, DEFAULT_TENANT_PROVIDERS, #3990). The column DEFAULT below is a pre-#3990 leftover — reads never see it (the adapter applies the alpaca default); changing it needs a migration slice, not this comment fix. */
  dataProviderId: text("data_provider_id").notNull().default("etrade"),
  /** Per-tenant broker selection. Absent row = alpaca (adapter default, DEFAULT_TENANT_PROVIDERS, #3812/#3937). The column DEFAULT below is a pre-#3937 leftover — see the data-provider note above. */
  brokerId: text("broker_id").notNull().default("etrade"),
  /**
   * Issue #5423 (#3515 S4): per-step timeout for the MAS turn
   * loop, in milliseconds. Nullable: absent row / null =
   * UNCONFIGURED — turns for the tenant refuse (named refusal)
   * instead of running unbounded. No code default lives here
   * (the adapter applies none); migration 0078.
   */
  turnStepTimeoutMs: integer("turn_step_timeout_ms"),
  /**
   * Issue #5425 (#3515 S5): the #3515 SLO thresholds for this
   * tenant. Nullable: absent row / null = UNCONFIGURED — the
   * SLO reports "unconfigured" and claims no compliance instead
   * of evaluating against an invented number. No code default
   * lives here (the adapter applies none); migration 0079.
   */
  sloUptimeTargetRatio: real("slo_uptime_target_ratio"),
  /** Issue #5425 (#3515 S5): P95 API latency max, in milliseconds. Nullable, migration 0079. */
  sloP95LatencyMaxMs: integer("slo_p95_latency_max_ms"),
});

/**
 * Feed-job config (#6799) on D1. One row per feed-job config key; the value
 * is JSON. This schema MAPS the table; it does not create it — DDL authority
 * lives in migration 0099 (src/data/migrationRunner.ts).
 */
export const agentFeedJobConfig = sqliteTable("agent_feed_job_config", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * D1 regularization (#1976 step 4f, issue #2362; ADR 0022
 * D-A consequences). These five tables were self-created at
 * runtime by their modules (step-4 audit R-8); migration 0022
 * is now their DDL authority and this schema MAPS them — it
 * does not create them. A parity pin holds each mapping and
 * the 0022 DDL together on columns, and a shape pin holds
 * both against the shapes the legacy self-create produced.
 * Table names keep their runtime names (no agent_ prefix):
 * the regularization versions the existing tables in place —
 * renaming would orphan live data for zero behaviour gain.
 */
export const quoteSourceSetting = sqliteTable("quote_source_setting", {
  id: integer("id").primaryKey(),
  source: text("source").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/**
 * OTel runtime config overrides (#5086, migration 0070).
 * Append-only and versioned — one row per change, keyed by
 * (config_key, version); value_json NULL is the tombstone
 * that clears an override. Columns are verbatim from the
 * catalogued CREATE DDL (schema.d1.otel_config_overrides.
 * create_table). This schema MAPS the table; it does not
 * create it.
 */
export const otelConfigOverrides = sqliteTable(
  "otel_config_overrides",
  {
    configKey: text("config_key").notNull(),
    valueJson: text("value_json"),
    version: integer("version").notNull(),
    updatedBy: text("updated_by").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    reason: text("reason").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.configKey, table.version],
    }),
  ],
);

export const masSettings = sqliteTable("mas_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/** D1 schema mappings for the tables introduced by migration 0116 (#6116). */

export const kvStore = sqliteTable(
  "kv_store",
  {
    ns: text("ns").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at"),
  },
  (table) => [primaryKey({ columns: [table.ns, table.key] })],
);
