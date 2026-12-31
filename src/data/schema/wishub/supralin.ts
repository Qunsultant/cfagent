/** supralin schema — wishub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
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
 * Intelligence substrate (#1976 step 0, issue #2288; ADR 0022
 * D-F). This schema MAPS the tables; it does not create them —
 * DDL authority lives in migration 0017
 * (src/data/migrationRunner.ts), and a test pins that this
 * mapping and that DDL agree on columns. All four families are
 * D1-native under the ratified R9 restatement: the trace family
 * and the work-item projection are append/upsert substrate the
 * loop reads; the proposal ledger is a state machine whose
 * transitions carry their gate as data; the registry/matrix is
 * a read model whose production writer is gate G-6 (unbuilt).
 */
export const agentTraceRecords = sqliteTable(
  "agent_trace_records",
  {
    id: text("id").primaryKey(),
    correlationId: text("correlation_id").notNull(),
    causationId: text("causation_id"),
    actingAgent: text("acting_agent").notNull(),
    principal: text("principal").notNull(),
    operation: text("operation").notNull(),
    outcomeCode: text("outcome_code").notNull(),
    latencyMs: integer("latency_ms"),
    costUnits: real("cost_units"),
    costDetailJson: text("cost_detail_json"),
    occurredAtMs: integer("occurred_at_ms").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_trace_records_correlation_idx").on(table.correlationId, table.occurredAtMs),
    index("agent_trace_records_agent_idx").on(table.actingAgent, desc(table.occurredAtMs)),
  ],
);

/**
 * Issue #2428 (Agent Mesh S17, G13a) — one row per recorded
 * mesh trace hop. The (trace_id, span_id) primary key is the
 * recording idempotency rule (durable replay converges).
 * tenant_id is nullable by design: a hop emitted at a boundary
 * with no tenant scope records null, never a fabricated tenant
 * (the #1743 scope rule). DDL lives in MIGRATION_0023.
 */
export const agentMeshTraceHops = sqliteTable(
  "agent_mesh_trace_hops",
  {
    traceId: text("trace_id").notNull(),
    spanId: text("span_id").notNull(),
    parentSpanId: text("parent_span_id"),
    kind: text("kind").notNull(),
    operation: text("operation").notNull(),
    timestampMs: integer("timestamp_ms").notNull(),
    tenantId: text("tenant_id"),
    caller: text("caller"),
    agentName: text("agent_name"),
    jobId: text("job_id"),
    note: text("note"),
  },
  (table) => [
    primaryKey({ columns: [table.traceId, table.spanId] }),

    index("agent_mesh_trace_hops_trace_idx").on(table.traceId, table.timestampMs),
  ],
);

/**
 * Issue #3185 (bridge slice) — the D1 mirror of usage_events: the
 * ONE queryable tenant surface across the split DOs. Same columns
 * as the DO table plus source_instance (which DO instance
 * projected the row) and projected_at (ISO text, when it landed
 * here). Rows are immutable once projected, except the backfill's
 * NULL-tenant stamp (a write-time NULL filled from the paid
 * transaction's login). The DO table stays authoritative.
 */
export const agentUsageEvents = sqliteTable(
  "agent_usage_events",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    runId: text("run_id").notNull(),
    category: text("category").notNull(),
    createdAt: text("created_at").notNull(),
    detailJson: text("detail_json"),
    tenantId: text("tenant_id").references(() => tenants.id),
    sourceInstance: text("source_instance"),
    projectedAt: text("projected_at").notNull(),
  },
  (table) => [
    index("agent_usage_events_tenant_idx").on(table.tenantId, desc(table.createdAt)),
    index("agent_usage_events_user_idx").on(table.userLogin, desc(table.createdAt)),
  ],
);

/**
 * Issue #6699 (migration 0097) — the per-user request quota
 * charge ledger on D1 (#2842 one-pool semantics: screen and
 * goalScreen charges share this one pool). Grain: one row per
 * (tenant, user, window, run) charge. The login is the legacy
 * ledger key and remains tenant-scoped through the users master.
 */
export const userRequestQuotaCharges = sqliteTable(
  "user_request_quota_charges",
  {
    tenantId: text("tenant_id").notNull(),
    userLogin: text("user_login").notNull(),
    windowKind: text("window_kind").notNull(),
    windowKey: text("window_key").notNull(),
    kind: text("kind").notNull(),
    runId: text("run_id").notNull(),
    chargedAt: integer("charged_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.userLogin, t.windowKind, t.windowKey, t.runId] }),
    foreignKey({
      name: "fk_user_request_quota_charges_user",
      columns: [t.tenantId, t.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
  ],
);

/**
 * Issue #6699 (migration 0097) — per-user request quota
 * overrides on D1: extra runs granted for one (tenant, user,
 * window) scope, optionally expiring.
 */
export const userRequestQuotaOverrides = sqliteTable(
  "user_request_quota_overrides",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    userLogin: text("user_login").notNull(),
    windowKind: text("window_kind").notNull(),
    windowKey: text("window_key").notNull(),
    extraRuns: integer("extra_runs").notNull(),
    grantedBy: text("granted_by").notNull(),
    reason: text("reason").notNull(),
    createdMs: integer("created_ms").notNull(),
    expiresMs: integer("expires_ms"),
  },
  (table) => [
    foreignKey({
      name: "fk_user_request_quota_overrides_user",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_user_request_quota_overrides_granted_by",
      columns: [table.tenantId, table.grantedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("user_request_quota_overrides_scope_idx").on(
      table.tenantId,
      table.userLogin,
      table.windowKind,
      table.windowKey,
    ),
    index("idx_user_request_quota_overrides_granted_by").on(table.tenantId, table.grantedBy),
  ],
);

export const usageEvents = sqliteTable(
  "usage_events",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    runId: text("run_id").notNull(),
    category: text("category").notNull(),
    createdAt: text("created_at").notNull(),
    detailJson: text("detail_json"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    index("idx_usage_events_user").on(table.userLogin, desc(table.createdAt)),
    index("idx_usage_events_tenant").on(table.tenantId, desc(table.createdAt)),
  ],
);
