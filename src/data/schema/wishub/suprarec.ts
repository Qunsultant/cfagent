/** suprarec schema — wishub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { desc, relations } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { researchRuns } from "../invhub/suprares";
import { iaaaSessions } from "../sechub/suprasec";
import { agentReportIdentities, tenants, users } from "../sechub/suprawho";
import { jobPipelineDefinitionVersions, jobPipelineDefinitions } from "../tekhub/supraflo";
import { platforms } from "../tekhub/suprareg";

/**
 * Issue #7385 (#7384 absorbed, #6803) — the last data-lifecycle
 * recreate report per scope. Grain: one row per
 * (scope, tenant_id); platform scope uses tenant_id
 * "platform". Replaces the SessionQuota DO key
 * `data-lifecycle:recreate:last:<scope>:<tenantId>`; zero data
 * migration, the report is rewritten by the next recreate.
 * This is an operator report, not replay-guard state, so it
 * deliberately does not ride iaaa_claims (clean-state excludes
 * claim buckets to preserve replay protection).
 */
export const dataLifecycleRecreateReports = sqliteTable(
  "data_lifecycle_recreate_reports",
  {
    scope: text("scope").notNull(),
    tenantId: text("tenant_id").notNull(),
    reportJson: text("report_json").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.scope, t.tenantId] })],
);

/**
 * Pipeline J1 (#3534, #3548) — terminal job run records, the
 * #2964/#3121 run-record family's table (system column carries
 * "job-pipeline" for pipeline runs). Until this mapping the
 * family lived only in its DO adapter's DDL; the D1 residency
 * the workflow substrate needs is declared here, with the
 * (job_id, started DESC, id DESC) history index in the DDL.
 * Timestamps are ISO text — the record family's own shape.
 * DDL: migration 0047; `kind` + `origin_run_id` (#4767) arrive
 * via D1 migration 0072 and the DO probed additive columns in
 * ensureTable.
 */
/**
 * Issue #6028/#6202 — the D1 mirror of the DO stage rows. One terminal row
 * per executed stage; unique on (run_id, stage_id) so the mirror's upsert has
 * a conflict target. `tenant_id` is the projection stamp (null on an
 * engine-written row, exactly as job_run_records carries it).
 */
export const jobStageEvents = sqliteTable(
  "job_stage_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    eventKey: text("event_key").notNull().unique(),
    claimKey: text("claim_key").notNull(),
    runId: text("run_id").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    stageId: text("stage_id").notNull(),
    unitId: text("unit_id"),
    action: text("action").notNull(),
    at: text("at").notNull(),
    startedAt: text("started_at"),
    endedAt: text("ended_at"),
    detail: text("detail"),
    stageStatus: text("stage_status"),
    durationMs: integer("duration_ms"),
    unitCount: integer("unit_count"),
    failedUnitCount: integer("failed_unit_count"),
    resultRef: text("result_ref"),
    definitionVersion: integer("definition_version"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_job_stage_events_def_version",
      columns: [table.jobId, table.definitionVersion],
      foreignColumns: [jobPipelineDefinitionVersions.jobId, jobPipelineDefinitionVersions.version],
    }),
    uniqueIndex("job_stage_events_run_stage_idx").on(table.runId, table.stageId),
    index("job_stage_events_job_id_fk_idx").on(table.jobId),
    index("idx_job_stage_events_run").on(table.runId),
    index("idx_job_stage_events_tenant_id").on(table.tenantId),
  ],
);

export const jobRunRecords = sqliteTable(
  "job_run_records",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    system: text("system").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    operation: text("operation").notNull(),
    started: text("started").notNull(),
    finished: text("finished").notNull(),
    outcome: text("outcome").notNull(),
    triggeredBy: text("triggered_by").notNull(),
    triggerText: text("trigger_text"),
    scheduleId: text("schedule_id"),
    asyncJobId: text("async_job_id"),
    workflowId: text("workflow_id"),
    kind: text("kind"),
    originRunId: text("origin_run_id"),
    /** Issue #5887 — the definition version the run executed (null = pre-retention row). */
    definitionVersion: integer("definition_version"),
    /** Issue #6557 — the #3655 provenance fields, now on D1 too (null = no
     *  firing-payload provenance; the DO table has carried them since #3655). */
    brokerId: text("broker_id"),
    dataProviderId: text("data_provider_id"),
    mode: text("mode"),
    modeSource: text("mode_source"),
    /** Issue #6099 — the owning tenant of a projected row (null = engine-written, never projected).
     *  S1 FK-spine column (#6115): REFERENCES tenants(id); NOT NULL from migration 0109. */
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    /** Issue #6101 — the platform the run executed on (Q7; null =
     *  pre-cutover row, never backfilled). S1 FK-spine column (#6115):
     *  REFERENCES platforms(id); NOT NULL from migration 0109. */
    platformId: text("platform_id")
      .notNull()
      .references(() => platforms.id),
    /** Issue #6101 — the user the run executed for (Q7; null =
     *  pre-cutover row, never backfilled). S1 FK-spine column (#6115):
     *  (tenant_id, user_id) REFERENCES users(tenant_id, user_login). */
    userId: text("user_id"),
    /** Issue #6101 — the session the run executed in (Q7; null =
     *  pre-cutover row, never backfilled). S1 FK-spine column (#6115):
     *  REFERENCES iaaa_sessions(id) (the session master, migration 0096). */
    sessionId: text("session_id").references(() => iaaaSessions.id),
    /** Issue #6101 — the correlation id carried with the run (Q8;
     *  plain column, stamped nowhere else; null = no correlation). */
    correlationId: text("correlation_id"),
    /** Issue #6101 — the trace id carried with the run (Q8; plain
     *  column, stamped nowhere else; null = no trace). */
    traceId: text("trace_id"),
    /** Issue #6099 — when the row landed via the projector (null = engine-written). */
    projectedAtMs: integer("projected_at_ms"),
    /** Issue #5102 (F5 of #5094) — the binding tuple the run executed against (null = pre-F5 row, never backfilled). */
    accountType: text("account_type"),
    accountId: text("account_id"),
    bindingScope: text("binding_scope"),
    bindingSource: text("binding_source"),
    /** Issue #6006 — the outcome facts a folded mas_job_outcomes row
     *  carries (null = the row predates the fold or is not an outcome
     *  fold). coded_error is the coded error, distinct from the
     *  free-text error_text; origin is the outcome's origin label,
     *  distinct from origin_run_id (the #4767 retry lineage). */
    codedError: text("coded_error"),
    origin: text("origin"),
    scanned: integer("scanned"),
    matched: integer("matched"),
    deliveryStatesJson: text("delivery_states_json"),
    pdfKey: text("pdf_key"),
    xlsxKey: text("xlsx_key"),
    csvKey: text("csv_key"),
    reportUrl: text("report_url"),
    /** Issue #6734 — the rule references the run executed (JSON array
     * of { ruleId, ruleVersion, parameters }; null = the run recorded
     * before the catalog named its rules) and the bars it read: the
     * artifact's asOf + whether it was stale at read time. */
    rulesJson: text("rules_json"),
    barsAsOf: text("bars_as_of"),
    barsStale: integer("bars_stale"),
    errorText: text("error_text"),
    detail: text("detail"),
    descriptor: text("descriptor"),
    artifactRefsJson: text("artifact_refs_json"),
  },
  (table) => [
    foreignKey({
      name: "fk_job_run_records_user",
      columns: [table.tenantId, table.userId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("job_run_records_job_idx").on(table.jobId, desc(table.started), desc(table.id)),
    index("job_run_records_recent_idx").on(desc(table.started), desc(table.id)),
    uniqueIndex("job_run_records_identity_idx").on(table.jobId, table.started, table.finished),
    index("job_run_records_binding_idx").on(table.accountId, desc(table.started), desc(table.id)),
    index("job_run_records_platform_id_fk_idx").on(table.platformId),
    index("job_run_records_tenant_id_user_id_fk_idx").on(table.tenantId, table.userId),
    index("job_run_records_session_id_fk_idx").on(table.sessionId),
  ],
);

/**
 * Issue #7146 (Gap 4b, migration 0110) — the D1 home of the
 * report-confirmation holds (`mas_report_confirmations`, same
 * columns as the DO table). The DO table is frozen and unread;
 * new holds write here natively via the D1 adapter.
 */
export const agentReportConfirmations = sqliteTable(
  "mas_report_confirmations",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    payloadJson: text("payload_json").notNull(),
    status: text("status").notNull(),
    createdAt: text("created_at").notNull(),
    decidedAt: text("decided_at"),
    decidedBy: text("decided_by"),
    reportId: text("report_id"),
    createdBy: text("created_by"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_report_confirmations_created_by",
      columns: [table.tenantId, table.createdBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_mas_report_confirmations_decided_by",
      columns: [table.tenantId, table.decidedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_mas_report_confirmations_report",
      columns: [table.tenantId, table.reportId],
      foreignColumns: [agentReportIdentities.tenantId, agentReportIdentities.reportId],
    }),
    index("mas_report_confirmations_created_at_idx").on(desc(table.createdAt)),
    index("mas_report_confirmations_report_id_idx").on(table.reportId, desc(table.createdAt)),
    index("idx_mas_report_confirmations_tenant_id").on(table.tenantId),
    index("idx_mas_report_confirmations_tenant_created_by").on(table.tenantId, table.createdBy),
    index("idx_mas_report_confirmations_tenant_decided_by").on(table.tenantId, table.decidedBy),
    index("idx_mas_report_confirmations_tenant_report").on(table.tenantId, table.reportId),
  ],
);

export const researchTaskStore = sqliteTable("research_task_store", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/**
 * Issue #7895 — the research task ledger's D1 home (SupraRec
 * run-ledger contract; suprarec-SW-3 data layer). One row per
 * delegated research run: lifecycle state, idempotency slot,
 * heartbeat, outcome facts, deterministic evaluation, and the
 * transition history (JSON, the ledger's audit trail). Supersedes
 * the DO-held `research_task_store` KV: per suprarec-SW-3 there
 * is no DO→D1 data migration — this table starts empty and the
 * DO rows remain frozen history.
 */
export const researchTasks = sqliteTable(
  "research_tasks",
  {
    id: text("id").primaryKey(),
    idempotencyKey: text("idempotency_key").notNull(),
    trigger: text("trigger").notNull(),
    userLogin: text("user_login").notNull(),
    status: text("status").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    heartbeatAt: text("heartbeat_at").notNull(),
    path: text("path"),
    reportRunId: text("report_run_id"),
    error: text("error"),
    evaluationJson: text("evaluation_json"),
  },
  (table) => [
    index("research_tasks_idempotency_idx").on(table.idempotencyKey),
    index("research_tasks_status_heartbeat_idx").on(table.status, table.heartbeatAt),
    index("research_tasks_user_created_idx").on(table.userLogin, table.createdAt),
  ],
);

/**
 * Issue #7895 — one row per ledger transition (the task's history).
 * Child of research_tasks; the adapter assembles the ledger record
 * relationally (db.query with `with: { history }`).
 */
export const researchTaskHistory = sqliteTable(
  "research_task_history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    taskId: text("task_id")
      .notNull()
      .references(() => researchTasks.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    at: text("at").notNull(),
    note: text("note"),
  },
  (table) => [index("research_task_history_task_idx").on(table.taskId, table.id)],
);

export const researchTasksRelations = relations(researchTasks, ({ many, one }) => ({
  history: many(researchTaskHistory),
  // report_run_id names the published research run; declared as a
  // relation without a DB-level FK so ledger completion never
  // depends on run-row write ordering (the run row is persisted by
  // the publish flow, the ledger by the coordinator).
  reportRun: one(researchRuns, {
    fields: [researchTasks.reportRunId],
    references: [researchRuns.runId],
  }),
}));

export const researchTaskHistoryRelations = relations(researchTaskHistory, ({ one }) => ({
  task: one(researchTasks, {
    fields: [researchTaskHistory.taskId],
    references: [researchTasks.id],
  }),
}));

export const agentWorkItemEvents = sqliteTable(
  "agent_work_item_events",
  {
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    kind: text("kind").notNull(),
    state: text("state").notNull(),
    actor: text("actor"),
    occurredAtMs: integer("occurred_at_ms").notNull(),
    payloadDigest: text("payload_digest").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.source, t.externalId] }),
    index("agent_work_item_events_kind_idx").on(t.kind, desc(t.occurredAtMs)),
  ],
);

export const masMessages = sqliteTable(
  "mas_messages",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    role: text("role").notNull(),
    content: text("content").notNull(),
    agent: text("agent").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_mas_messages_created").on(table.createdAt, table.id)],
);

export const masDoSchemaMarker = sqliteTable("mas_do_schema_marker", {
  id: integer("id").primaryKey(),
  version: integer("version").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const masSchemaMigrations = sqliteTable(
  "mas_schema_migrations",
  {
    store: text("store").notNull(),
    version: integer("version").notNull(),
    name: text("name").notNull(),
    appliedAtMs: integer("applied_at_ms").notNull(),
  },
  (table) => [primaryKey({ columns: [table.store, table.version] })],
);
