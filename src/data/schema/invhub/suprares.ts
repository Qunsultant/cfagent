/** suprares schema — invhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { asc, desc, sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";
import { masScenarios } from "./suprasim";
import { unifiedSchedules } from "../opshub/supratik";
import { agentChainIdentities, agentReportIdentities, tenants, users } from "../sechub/suprawho";
import { agentAsyncJobs } from "../tekhub/supraflo";
import { platforms } from "../tekhub/suprareg";

/**
 * Issue #7221 (#6935 S7 pre-work) — the trade drafts on D1.
 * Column names match migration 0111 exactly; the test pins the two
 * together. The table mirrors the DO `mas_trades` table
 * column-for-column (no rows are copied — D1 starts empty).
 * `price_source` holds the JSON-encoded price provenance
 * (the *Json idiom — the repository binds values directly, so an
 * object field would fail on real SQLite); decode with
 * decodeOrderPriceSource. Tenancy key is `session_id`.
 */
export const masTrades = sqliteTable(
  "mas_trades",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    symbol: text("symbol").notNull(),
    action: text("action").notNull(),
    orderType: text("order_type").notNull(),
    quantity: real("quantity").notNull(),
    price: real("price").notNull(),
    totalValue: real("total_value").notNull(),
    status: text("status").notNull(),
    orderRef: text("order_ref"),
    proposerDid: text("proposer_did").notNull(),
    authorizerDid: text("authorizer_did"),
    proofSignature: text("proof_signature").notNull(),
    previewNotes: text("preview_notes"),
    expirationScheduleId: text("expiration_schedule_id"),
    broker: text("broker"),
    priceSource: text("price_source"),
    mode: text("mode"),
    stopPrice: real("stop_price"),
    timeInForce: text("time_in_force"),
    accountId: text("account_id"),
    accountType: text("account_type"),
    bindingScope: text("binding_scope"),
    bindingSource: text("binding_source"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("mas_trades_created_at_idx").on(desc(table.createdAt)),
    index("mas_trades_status_idx").on(table.status, desc(table.createdAt)),
  ],
);

/**
 * Issue #6604 (P0, #6593) — the stock strategy catalog in D1.
 * One row per canonical catalog entry (kind is the asset class:
 * `equity` / `options`, aligned in #7558; migration 0011). `definition_json` carries the entry's parameters,
 * data-requirements block, output contract, and labels; `gates_json`
 * carries its entry guardrails. `status` is draft / active /
 * disabled / deprecated / retired. A parameter change never mutates
 * this row's history — it creates a new `strategy_versions` row
 * (see below) and updates this row to the new version's content.
 * Column names match migration 0094 exactly; the test pins the two
 * together (slice-1 pattern).
 */
export const strategies = sqliteTable(
  "strategies",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull(),
    definitionJson: text("definition_json").notNull(),
    gatesJson: text("gates_json").notNull(),
    owner: text("owner").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("strategies_kind_status_idx").on(
      table.kind,
      table.status,
      asc(table.createdAt),
      asc(table.id),
    ),
  ],
);

/**
 * Issue #6604 (P0, #6593) — append-only version history for the
 * catalog. A parameter change creates a NEW row (version = previous
 * + 1); history is never mutated. Every result traces to
 * strategy_id + version + the parameter values actually used.
 * Grain: one row per (strategy_id, version).
 */
export const strategyVersions = sqliteTable(
  "strategy_versions",
  {
    strategyId: text("strategy_id").notNull(),
    version: integer("version").notNull(),
    definitionJson: text("definition_json").notNull(),
    gatesJson: text("gates_json").notNull(),
    status: text("status").notNull(),
    changeReason: text("change_reason"),
    createdBy: text("created_by"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.strategyId, t.version] })],
);

/**
 * Issue #6604 (P0, #6593) — append-only usage per run (plan §3 D6,
 * option (a)). One row per (strategy_id, strategy_version, run_ref):
 * every screen, evaluation, backtest, and paper run records the
 * catalog ids it used, so usage-by-id queries and P4's lifecycle
 * blocking ("remove is blocked while usage-by-id shows it in use")
 * read from one place. The runs ledger is NOT reshaped to carry
 * catalog usage. Grain is idempotent by primary key: re-recording
 * the same run is a no-op (INSERT OR IGNORE). Usage starts empty
 * at cutover (plan §3 D1) — no backfill of historical runs.
 * `tenant_id` is the M-4 tenant scope; catalog definitions are
 * platform-wide, per-run usage is tenant-scoped.
 */
export const strategyUsage = sqliteTable(
  "strategy_usage",
  {
    strategyId: text("strategy_id").notNull(),
    strategyVersion: integer("strategy_version").notNull(),
    runRef: text("run_ref").notNull(),
    tenantId: text("tenant_id"),
    usedAt: text("used_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.strategyId, t.strategyVersion, t.runRef] }),

    index("strategy_usage_run_ref_idx").on(t.runRef, t.strategyId),
    index("strategy_usage_strategy_used_idx").on(t.strategyId, asc(t.usedAt)),
  ],
);

/**
 * Issue #1740: agent_market_nodes projection table. Grain: one
 * row per (tenant, node type, node key). Column names match
 * migration 0005 exactly; the test pins the two together.
 */
export const agentMarketNodes = sqliteTable(
  "agent_market_nodes",
  {
    tenantId: text("tenant_id").notNull(),
    nodeType: text("node_type").notNull(),
    nodeKey: text("node_key").notNull(),
    label: text("label").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.nodeType, table.nodeKey],
    }),

    index("agent_market_nodes_tenant_type_idx").on(table.tenantId, table.nodeType, table.nodeKey),
  ],
);

/**
 * Issue #1740: agent_market_edges projection table. Grain: one
 * row per (tenant, from, relation, to). Column names match
 * migration 0005 exactly; the test pins the two together.
 */
export const agentMarketEdges = sqliteTable(
  "agent_market_edges",
  {
    tenantId: text("tenant_id").notNull(),
    fromType: text("from_type").notNull(),
    fromKey: text("from_key").notNull(),
    relation: text("relation").notNull(),
    toType: text("to_type").notNull(),
    toKey: text("to_key").notNull(),
    weight: real("weight").notNull(),
    provenance: text("provenance").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [
        table.tenantId,
        table.fromType,
        table.fromKey,
        table.relation,
        table.toType,
        table.toKey,
      ],
    }),

    index("agent_market_edges_tenant_from_idx").on(
      table.tenantId,
      table.fromType,
      table.fromKey,
      table.relation,
    ),
  ],
);

/**
 * Issue #1742: agent_thesis_realizations projection table.
 * Grain: one row per (tenant, outcome). Booleans are INTEGER
 * 0/1 (portable subset); the adapter converts at the boundary.
 * Column names match migration 0006 exactly; the test pins the
 * two together.
 */
export const agentThesisRealizations = sqliteTable(
  "agent_thesis_realizations",
  {
    tenantId: text("tenant_id").notNull(),
    outcomeId: text("outcome_id").notNull(),
    thesis: text("thesis").notNull(),
    agentKey: text("agent_key").notNull(),
    structure: text("structure").notNull(),
    regime: text("regime").notNull(),
    symbol: text("symbol").notNull(),
    runId: text("run_id").notNull(),
    reportId: text("report_id"),
    chainId: text("chain_id"),
    predictedDirection: text("predicted_direction").notNull(),
    realizedDirection: text("realized_direction").notNull(),
    directionCorrect: integer("direction_correct").notNull(),
    falsified: integer("falsified").notNull(),
    invalidated: integer("invalidated").notNull(),
    pnlEstimatePerUnit: real("pnl_estimate_per_unit"),
    rMultiple: real("r_multiple"),
    evaluatedAtMs: integer("evaluated_at_ms").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.outcomeId],
    }),
    foreignKey({
      name: "fk_agent_thesis_realizations_chain",
      columns: [table.tenantId, table.chainId],
      foreignColumns: [agentChainIdentities.tenantId, agentChainIdentities.chainId],
    })
      .onDelete("no action")
      .onUpdate("no action"),
    foreignKey({
      name: "fk_agent_thesis_realizations_report",
      columns: [table.tenantId, table.reportId],
      foreignColumns: [agentReportIdentities.tenantId, agentReportIdentities.reportId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_thesis_realizations_tenant_evaluated_idx").on(
      table.tenantId,
      desc(table.evaluatedAtMs),
    ),
    index("agent_thesis_realizations_tenant_thesis_idx").on(table.tenantId, table.thesis),
    index("agent_thesis_realizations_tenant_id_chain_id_fk_idx").on(table.tenantId, table.chainId),
    index("agent_thesis_realizations_tenant_id_report_id_fk_idx").on(
      table.tenantId,
      table.reportId,
    ),
  ],
);

/**
 * Issue #6926 (migration 0099) — the options-discovery scan runs
 * on D1. Column-for-column mirror of the DO table
 * (mas_opportunity_scans) so the D1 adapter carries the same row
 * shape as the DO adapter; the DDL authority is migration 0099.
 * The table starts EMPTY: no backfill from the DO store — new
 * runs write here natively, old DO rows stay where they are.
 */
export const opportunityScans = sqliteTable(
  "mas_opportunity_scans",
  {
    id: text("id").primaryKey(),
    generatedAt: text("generated_at").notNull(),
    mode: text("mode").notNull(),
    modelVersion: text("model_version").notNull(),
    userLogin: text("user_login"),
    scheduleId: text("schedule_id").references(() => unifiedSchedules.id),
    asyncJobId: text("async_job_id").references(() => agentAsyncJobs.jobId),
    workflowId: text("workflow_id"),
    summaryJson: text("summary_json").notNull(),
    resultJson: text("result_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_opportunity_scans_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_opportunity_scans_generated_at").on(desc(table.generatedAt)),
    index("idx_mas_opportunity_scans_schedule_id").on(table.scheduleId),
    index("idx_mas_opportunity_scans_async_job_id").on(table.asyncJobId),
    index("idx_mas_opportunity_scans_tenant_id").on(table.tenantId),
    index("idx_mas_opportunity_scans_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

/**
 * Issue #6926 (migration 0100) — the options-discovery scheduled
 * runs on D1. Column-for-column mirror of the DO table
 * (mas_discovery_runs) so the D1 adapter carries the same row
 * shape as the DO adapter; the DDL authority is migration 0100.
 * The table starts EMPTY: no backfill from the DO store — new
 * runs write here natively, old DO rows stay where they are.
 * This is the table the Discovery panel's Refresh reads
 * (GET /api/etrade/options/discovery-runs): the live
 * "Cannot read properties of undefined (reading 'exec')" crash
 * was the DO adapter running with an undefined sql handle.
 */
export const discoveryRuns = sqliteTable(
  "mas_discovery_runs",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    status: text("status").notNull(),
    userLogin: text("user_login"),
    summaryJson: text("summary_json").notNull(),
    runJson: text("run_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_discovery_runs_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_discovery_runs_created_at").on(desc(table.createdAt)),
    index("idx_mas_discovery_runs_tenant_id").on(table.tenantId),
    index("idx_mas_discovery_runs_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

/**
 * Issue #7223 (#6935 S7 pre-work, migration 0112) — the D1 home of
 * the autopilot envelope (`mas_autopilot`, same columns as the DO
 * table). One server-owned KV row: the envelope (running, kill
 * switch, limits, daily order budget, peak equity) as a JSON blob.
 * The table starts EMPTY: no backfill — on first D1 cutover the live
 * envelope resets to defaults until the operator re-applies it.
 */
export const agentAutopilotState = sqliteTable("mas_autopilot", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const masIndexLists = sqliteTable(
  "mas_index_lists",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    indexId: text("index_id").notNull(),
    snapshotDate: text("snapshot_date").notNull(),
    source: text("source").notNull(),
    sourceLabel: text("source_label").notNull(),
    derivedFromHoldings: integer("derived_from_holdings").notNull(),
  },
  (table) => [index("idx_mas_index_lists_lookup").on(table.indexId, desc(table.createdAt))],
);

export const masIndexMembers = sqliteTable(
  "mas_index_members",
  {
    listId: text("list_id")
      .notNull()
      .references(() => masIndexLists.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    symbol: text("symbol").notNull(),
    name: text("name"),
    sector: text("sector"),
    exchange: text("exchange"),
  },
  (table) => [
    primaryKey({ columns: [table.listId, table.position] }),
    index("idx_mas_index_members_symbol").on(table.symbol),
  ],
);

/**
 * Issue #6072 (#4437 slice 6d-a) — the D1-resident screener task ledger's
 * entries: the key/value store behind `ScreenerTaskStore` (the ledger's
 * port), the D1 half of the DO-storage implementation (screener-agent
 * `taskStore()`, keys `screener:task:<id>` / `screener:idem:<key>`,
 * values = JSON task records / task ids). One row per entry; `set`
 * upserts (the ledger overwrites a record on every transition).
 * DDL authority: migration 0080. This schema MAPS the table; it does
 * not create it.
 */
export const agentScreenerTaskEntries = sqliteTable("agent_screener_task_entries", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/**
 * Issue #6102 (migration 0089) — the D1 mas_events table: the
 * audit event log after the DO data layer is replaced by D1.
 * The D1 row IS the record (no projection); `payload` is the
 * JSON text of the event payload, `previous_event_hash` /
 * `event_hash` carry the G-5 hash chain. Columns are verbatim
 * from the catalogued CREATE DDL (schema.d1.mas_events.
 * create_table). This schema MAPS the table; it does not
 * create it.
 */
export const masEvents = sqliteTable(
  "mas_events",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    type: text("type").notNull(),
    agent: text("agent").notNull(),
    payload: text("payload").notNull(),
    createdAt: text("created_at").notNull(),
    previousEventHash: text("previous_event_hash"),
    eventHash: text("event_hash"),
    platformId: text("platform_id").references(() => platforms.id),
    tenantId: text("tenant_id").references(() => tenants.id),
    principalId: text("principal_id"),
    correlationId: text("correlation_id"),
    traceId: text("trace_id"),
  },
  (table) => [
    index("idx_mas_events_created").on(table.createdAt, table.id),
    index("idx_mas_events_session_type").on(table.sessionId, table.type, desc(table.createdAt)),
    index("idx_mas_events_tenant_created").on(table.tenantId, desc(table.createdAt)),
    index("idx_mas_events_principal_created").on(table.principalId, desc(table.createdAt)),
    index("idx_mas_events_type_created").on(table.type, desc(table.createdAt)),
    index("idx_mas_events_correlation").on(table.correlationId),
    index("idx_mas_events_platform_id").on(table.platformId),
    index("idx_mas_events_tenant_id").on(table.tenantId),
  ],
);

export const masChallengerApprovals = sqliteTable(
  "mas_challenger_approvals",
  {
    id: text("id").primaryKey(),
    challengerId: text("challenger_id")
      .notNull()
      .references(() => masChallengers.id),
    userLogin: text("user_login").notNull(),
    approver: text("approver").notNull(),
    decision: text("decision").notNull(),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_challenger_approvals_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_challenger_approvals_challenger_id").on(table.challengerId),
    index("idx_mas_challenger_approvals_tenant_id").on(table.tenantId),
    index("idx_mas_challenger_approvals_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masChallengerPromotions = sqliteTable(
  "mas_challenger_promotions",
  {
    id: text("id").primaryKey(),
    challengerId: text("challenger_id")
      .notNull()
      .references(() => masChallengers.id),
    userLogin: text("user_login").notNull(),
    action: text("action").notNull(),
    priorJson: text("prior_json").notNull(),
    appliedJson: text("applied_json").notNull(),
    weightsVersion: integer("weights_version"),
    actor: text("actor").notNull(),
    reason: text("reason"),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_challenger_promotions_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_challenger_promotions_challenger_id").on(table.challengerId),
    index("idx_mas_challenger_promotions_tenant_id").on(table.tenantId),
    index("idx_mas_challenger_promotions_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masChallengers = sqliteTable(
  "mas_challengers",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    regime: text("regime"),
    specJson: text("spec_json").notNull(),
    criteriaJson: text("criteria_json").notNull(),
    evalSetVersion: text("eval_set_version").notNull(),
    sourceProposalId: text("source_proposal_id").references(() => masStrategyBankProposals.id),
    status: text("status").notNull(),
    evaluationJson: text("evaluation_json"),
    createdBy: text("created_by").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_challengers_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_challengers_source_proposal_id").on(table.sourceProposalId),
    index("idx_mas_challengers_tenant_id").on(table.tenantId),
    index("idx_mas_challengers_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masDiscoveryAlerts = sqliteTable(
  "mas_discovery_alerts",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    scopeKey: text("scope_key").notNull(),
    symbol: text("symbol").notNull(),
    thesis: text("thesis").notNull(),
    score: real("score").notNull(),
    day: text("day").notNull(),
    evidence: text("evidence").notNull(),
    firedSignals: text("fired_signals").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    unique("mas_discovery_alerts_scope_symbol_thesis_day_uq").on(
      table.scopeKey,
      table.symbol,
      table.thesis,
      table.day,
    ),
  ],
);

export const masDiscoverySetupRuns = sqliteTable(
  "mas_discovery_setup_runs",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    scopeKey: text("scope_key").notNull(),
    userLogin: text("user_login"),
    runJson: text("run_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_discovery_setup_runs_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_discovery_setup_runs_created_at").on(desc(table.createdAt)),
    index("idx_mas_discovery_setup_runs_tenant_id").on(table.tenantId),
    index("idx_mas_discovery_setup_runs_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masGoals = sqliteTable(
  "mas_goals",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    status: text("status").notNull(),
    source: text("source").notNull(),
    payloadJson: text("payload_json").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_goals_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_goals_user_status").on(table.userLogin, table.status),
    index("idx_mas_goals_tenant_id").on(table.tenantId),
    index("idx_mas_goals_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masJobOutcomes = sqliteTable(
  "mas_job_outcomes",
  {
    id: text("id").primaryKey(),
    kind: text("kind"),
    trigger: text("trigger"),
    status: text("status"),
    scanned: integer("scanned"),
    matched: integer("matched"),
    codedError: text("coded_error"),
    reportUrl: text("report_url"),
    pdfKey: text("pdf_key"),
    xlsxKey: text("xlsx_key"),
    csvKey: text("csv_key"),
    deliveryJson: text("delivery_json"),
    origin: text("origin"),
    createdAt: text("created_at"),
  },
  (table) => [index("idx_mas_job_outcomes_created").on(desc(table.createdAt))],
);

export const masJobOutcomesMeta = sqliteTable("mas_job_outcomes_meta", {
  k: text("k").primaryKey(),
  v: text("v"),
});

export const masOutcomeTracking = sqliteTable(
  "mas_outcome_tracking",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    recommendationRef: text("recommendation_ref").notNull(),
    seq: integer("seq").notNull(),
    eventKind: text("event_kind").notNull(),
    eventJson: text("event_json").notNull(),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_outcome_tracking_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_outcome_tracking_tenant_id").on(table.tenantId),
    index("idx_mas_outcome_tracking_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masOutcomes = sqliteTable(
  "mas_outcomes",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    goalId: text("goal_id").references(() => masGoals.id),
    scenarioId: text("scenario_id").references(() => masScenarios.id),
    recommendationRef: text("recommendation_ref"),
    screenRunRef: text("screen_run_ref"),
    kind: text("kind").notNull(),
    metricsJson: text("metrics_json").notNull(),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_outcomes_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_outcomes_user_scenario").on(table.userLogin, table.scenarioId),
    index("idx_mas_outcomes_goal_id").on(table.goalId),
    index("idx_mas_outcomes_scenario_id").on(table.scenarioId),
    index("idx_mas_outcomes_tenant_id").on(table.tenantId),
    index("idx_mas_outcomes_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masRunAliases = sqliteTable(
  "mas_run_aliases",
  {
    alias: text("alias").primaryKey(),
    runId: text("run_id").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("idx_mas_run_aliases_run_id").on(table.runId)],
);

export const masRuns = sqliteTable("mas_runs", {
  runId: text("run_id").primaryKey(),
  family: text("family"),
  jobKind: text("job_kind"),
  trigger: text("trigger"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const masScreenerPresets = sqliteTable(
  "mas_screener_presets",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    name: text("name").notNull(),
    assetClass: text("asset_class").notNull(),
    criteriaJson: text("criteria_json").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
    // Issue #8015: 'system' = catalogue-seeded default, 'user' = own/clone.
    // Declared after tenant_id: the preset-scope migration appends them
    // by ALTER TABLE, so this is their physical column order.
    scope: text("scope").notNull().default("user"),
    clonedFrom: text("cloned_from"),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_screener_presets_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_screener_presets_tenant_id").on(table.tenantId),
    index("idx_mas_screener_presets_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masScreeningActivity = sqliteTable(
  "mas_screening_activity",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    kind: text("kind").notNull(),
    summary: text("summary").notNull(),
    detailJson: text("detail_json"),
    refId: text("ref_id"),
    actor: text("actor"),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_screening_activity_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_screening_activity_user").on(table.userLogin, desc(table.createdAt)),
    index("idx_mas_screening_activity_tenant_id").on(table.tenantId),
    index("idx_mas_screening_activity_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masStrategyBankActive = sqliteTable(
  "mas_strategy_bank_active",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    version: integer("version").notNull(),
    strategiesJson: text("strategies_json").notNull(),
    challengerId: text("challenger_id").references(() => masChallengers.id),
    createdAt: text("created_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_strategy_bank_active_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_strategy_bank_active_challenger_id").on(table.challengerId),
    index("idx_mas_strategy_bank_active_tenant_id").on(table.tenantId),
    index("idx_mas_strategy_bank_active_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masStrategyBankProposals = sqliteTable(
  "mas_strategy_bank_proposals",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    regime: text("regime").notNull(),
    proposalJson: text("proposal_json").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_strategy_bank_proposals_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_strategy_bank_proposals_tenant_id").on(table.tenantId),
    index("idx_mas_strategy_bank_proposals_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masStrategyGates = sqliteTable("mas_strategy_gates", {
  strategy: text("strategy").primaryKey(),
  gatedOff: integer("gated_off").notNull().default(0),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const masStrategyProfiles = sqliteTable(
  "mas_strategy_profiles",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    name: text("name").notNull(),
    version: integer("version").notNull(),
    specJson: text("spec_json").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
    /** Issue #7402 (S3): broker provenance — the tenant's selected broker at write time. Added by migration 0008 (ADD COLUMN appends it last — the physical column order the D-12 pin checks). */
    broker: text("broker").notNull().default("etrade"),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_strategy_profiles_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_strategy_profiles_user_name").on(table.userLogin, table.name),
    index("idx_mas_strategy_profiles_tenant_id").on(table.tenantId),
    index("idx_mas_strategy_profiles_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masStrategyReviews = sqliteTable(
  "mas_strategy_reviews",
  {
    id: text("id").primaryKey(),
    symbol: text("symbol").notNull(),
    candidateId: text("candidate_id").notNull(),
    label: text("label").notNull(),
    rank: integer("rank").notNull(),
    rationale: text("rationale").notNull(),
    quantStatus: text("quant_status").notNull().default("unverified"),
    decision: text("decision").notNull().default("pending"),
    decidedAt: text("decided_at"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("idx_strategy_reviews_decision").on(table.decision),
    index("idx_strategy_reviews_symbol").on(table.symbol),
  ],
);

export const masStrategyWeightCaps = sqliteTable("mas_strategy_weight_caps", {
  strategy: text("strategy").primaryKey(),
  cap: real("cap").notNull(),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const masStrategyWeightVersions = sqliteTable("mas_strategy_weight_versions", {
  id: text("id").primaryKey(),
  version: integer("version").notNull(),
  strategy: text("strategy").notNull(),
  regime: text("regime").notNull(),
  beforeWeight: real("before_weight"),
  afterWeight: real("after_weight").notNull(),
  signal: real("signal"),
  evaluated: integer("evaluated").notNull().default(0),
  winRateAfterCost: real("win_rate_after_cost"),
  avgRAfterCost: real("avg_r_after_cost"),
  actor: text("actor").notNull(),
  rationale: text("rationale").notNull(),
  createdAt: text("created_at").notNull(),
});

export const masStrategyWeightsV2 = sqliteTable(
  "mas_strategy_weights_v2",
  {
    strategy: text("strategy").notNull(),
    regime: text("regime").notNull(),
    weight: real("weight").notNull(),
    version: integer("version").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.strategy, table.regime] })],
);

export const researchEvaluations = sqliteTable(
  "research_evaluations",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => researchRuns.runId),
    evaluatedAt: text("evaluated_at").notNull(),
    evaluationJson: text("evaluation_json").notNull(),
  },
  (table) => [index("idx_research_evaluations_run_id").on(table.runId)],
);

export const researchRuns = sqliteTable(
  "research_runs",
  {
    runId: text("run_id").primaryKey(),
    trigger: text("trigger").notNull(),
    userLogin: text("user_login").notNull(),
    createdAt: text("created_at").notNull(),
    rulesVersion: text("rules_version").notNull(),
    status: text("status").notNull(),
    reportJson: text("report_json").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_research_runs_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_research_runs_tenant_id").on(table.tenantId),
    index("idx_research_runs_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const researchSettings = sqliteTable("research_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const stockCopilotActivity = sqliteTable(
  "stock_copilot_activity",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    cycleAt: text("cycle_at").notNull(),
    outcome: text("outcome").notNull(),
    entriesJson: text("entries_json").notNull(),
    exitsJson: text("exits_json").notNull(),
    detail: text("detail"),
    session: text("session"),
    tenantId: text("tenant_id").references(() => tenants.id),
    // #7530: dual-mode execution mode + critic verdict, appended by
    // ALTER TABLE migration 20261223040147_stock_copilot_activity_mode_7530,
    // so declared after tenant_id (physical column order, #8015 pin fix).
    mode: text("mode"),
    criticVerdictJson: text("critic_verdict_json"),
  },
  (table) => [
    foreignKey({
      name: "fk_stock_copilot_activity_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_stock_copilot_activity_tenant_id").on(table.tenantId),
    index("idx_stock_copilot_activity_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const stockCopilotControl = sqliteTable(
  "stock_copilot_control",
  {
    userLogin: text("user_login").primaryKey(),
    paused: integer("paused").notNull(),
    updatedAt: text("updated_at").notNull(),
    updatedBy: text("updated_by").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_stock_copilot_control_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_stock_copilot_control_updated_by",
      columns: [table.tenantId, table.updatedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_stock_copilot_control_tenant_id").on(table.tenantId),
    index("idx_stock_copilot_control_tenant_user_login").on(table.tenantId, table.userLogin),
    index("idx_stock_copilot_control_tenant_updated_by").on(table.tenantId, table.updatedBy),
  ],
);

export const stockCopilotPositions = sqliteTable(
  "stock_copilot_positions",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    symbol: text("symbol").notNull(),
    strategy: text("strategy").notNull(),
    quantity: real("quantity").notNull(),
    entryPrice: real("entry_price").notNull(),
    stopPrice: real("stop_price").notNull(),
    targetPrice: real("target_price").notNull(),
    brokerOrderRef: text("broker_order_ref").notNull(),
    status: text("status").notNull(),
    openedAt: text("opened_at").notNull(),
    closedAt: text("closed_at"),
    exitBrokerOrderRef: text("exit_broker_order_ref"),
    exitPrice: real("exit_price"),
    exitReason: text("exit_reason"),
    entrySession: text("entry_session"),
    entryOrderType: text("entry_order_type"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_stock_copilot_positions_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_stock_copilot_positions_tenant_id").on(table.tenantId),
    index("idx_stock_copilot_positions_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masWatchlists = sqliteTable(
  "mas_watchlists",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    userLogin: text("user_login").notNull(),
    symbolsJson: text("symbols_json").notNull(),
    itemsJson: text("items_json"),
    source: text("source").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_watchlists_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_watchlists_tenant_id").on(table.tenantId),
    index("idx_mas_watchlists_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masTransactions = sqliteTable(
  "mas_transactions",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    action: text("action").notNull(),
    amount: real("amount").notNull(),
    currency: text("currency").notNull(),
    customer: text("customer").notNull(),
    gateway: text("gateway").notNull(),
    gatewayRef: text("gateway_ref"),
    status: text("status").notNull(),
    checkoutUrl: text("checkout_url"),
    proposerDid: text("proposer_did").notNull(),
    authorizerDid: text("authorizer_did"),
    proofSignature: text("proof_signature"),
    note: text("note"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [index("idx_mas_transactions_tenant_id").on(table.tenantId)],
);

export const masCancelPreviews = sqliteTable("mas_cancel_previews", {
  token: text("token").primaryKey(),
  idsJson: text("ids_json"),
  createdAt: text("created_at"),
  expiresAt: text("expires_at"),
  usedAt: text("used_at"),
});

export const masLadderStates = sqliteTable("mas_ladder_states", {
  ladderId: text("ladder_id").primaryKey(),
  symbol: text("symbol"),
  entryMode: text("entry_mode"),
  specJson: text("spec_json"),
  planJson: text("plan_json"),
  placedJson: text("placed_json"),
  committedNotional: real("committed_notional"),
  stoppedBy: text("stopped_by"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});
