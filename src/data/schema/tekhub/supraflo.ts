/** supraflo schema — tekhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { desc } from "drizzle-orm";
import { foreignKey, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { unifiedSchedules } from "../opshub/supratik";
import { agentChainIdentities, tenants } from "../sechub/suprawho";
import { agentDataProviders } from "../wishub/supratap";

/** Projection of a compiled chain (slice 1, issue #1651). */
export const agentChains = sqliteTable(
  "agent_chains",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    chainId: text("chain_id").notNull(),
    version: integer("version").notNull(),
    status: text("status").notNull(),
    goal: text("goal").notNull(),
    stepsJson: text("steps_json").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_chains_chain",
      columns: [table.tenantId, table.chainId],
      foreignColumns: [agentChainIdentities.tenantId, agentChainIdentities.chainId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_chains_tenant_chain_idx").on(table.tenantId, table.chainId, desc(table.version)),
  ],
);

/** Projection of a synthesized schedule (slice 1, issue #1651). */
/**
 * Issue #1676: agent_shard_jobs projection table. Grain: one
 * row per (tenant, chain, job, version). Column names match
 * migration 0003 exactly; the test pins the two together.
 */
export const agentShardJobs = sqliteTable(
  "agent_shard_jobs",
  {
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    chainId: text("chain_id").notNull(),
    jobKey: text("job_key").notNull(),
    version: integer("version").notNull(),
    status: text("status").notNull(),
    stage: text("stage").notNull(),
    capabilityId: text("capability_id").notNull(),
    detail: text("detail").notNull(),
    resultJson: text("result_json").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
    workflowRunId: text("workflow_run_id"),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.chainId, table.jobKey, table.version],
    }),
  ],
);

/**
 * Pipeline J1 (#3534, ORM conformance #3548) — the job pipeline's
 * contribution to the foundation: job definitions, one row per
 * job id. The definition persists as whole JSON (it is a
 * configuration value, resolved by the config layer); name and
 * version ride as columns for listing. DDL authority:
 * migration 0046. Timestamps are ISO text — residency parity
 * with the authoritative DO table (the pipeline's records are
 * ISO-timestamped end to end), not the epoch-ms projection
 * convention.
 */
export const jobPipelineDefinitions = sqliteTable("job_pipeline_definitions", {
  // #7827 item 5: SupraSet smart-seeding provenance columns lead
  // (migration 20261225235900_supraset_seed_provenance_7827), one table.
  seedHash: text("seed_hash"),
  seedVersion: integer("seed_version"),
  operatorModified: integer("operator_modified").default(0).notNull(),
  jobId: text("job_id").primaryKey(),
  name: text("name").notNull(),
  definitionJson: text("definition_json").notNull(),
  version: integer("version").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/**
 * Pipeline J1 (#3534, #3548) — live job instance state, one row
 * per job id: management state, the resume-cursor view, and the
 * stage-runner checkpoint ledger (#3549). DDL: migration 0046;
 * `run_schedule_id` (#3310) arrives via D1 migration 0059 and
 * the DO probed additive column in ensureSchema; `run_kind` +
 * `run_origin_id` (#4767) arrive via D1 migration 0071 and the
 * DO probed additive columns in ensureSchema.
 */
/**
 * Issue #5865 — the append-only definition history that historical replay
 * (#4467) needs. `job_pipeline_definitions` keeps ONE row per job (its
 * current definition); this table keeps every version ever saved, so a past
 * run's configuration can be resolved after a reconfigure. `id` is the
 * surrogate `${jobId}:${version}` key the ORM Repository core addresses.
 */
export const jobPipelineDefinitionVersions = sqliteTable(
  "job_pipeline_definition_versions",
  {
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    version: integer("version").notNull(),
    definitionJson: text("definition_json").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.jobId, table.version],
    }),
  ],
);

export const jobPipelineInstances = sqliteTable(
  "job_pipeline_instances",
  {
    jobId: text("job_id").notNull(),
    /** Issue #6117 (S3 key atomization) — the run key for run-per-row mode; "" (empty string) is the defined domain value for management rows (a management row has no run key). Part of the composite PK (job_id, run_key). */
    runKey: text("run_key").notNull().default(""),
    state: text("state").notNull(),
    desiredState: text("desired_state").notNull(),
    currentRunId: text("current_run_id"),
    runStartedAt: text("run_started_at"),
    runTrigger: text("run_trigger"),
    runKind: text("run_kind"),
    runOriginId: text("run_origin_id"),
    runScheduleId: text("run_schedule_id").references(() => unifiedSchedules.id),
    runAsyncJobId: text("run_async_job_id").references(() => agentAsyncJobs.jobId),
    runWorkflowInstanceId: text("run_workflow_instance_id"),
    /** Issue #5887 — the definition version this run was dispatched with. */
    runDefinitionVersion: integer("run_definition_version"),
    /** Issue #6557 — the broker/provider/mode provenance the firing schedule
     *  payload carried (JSON; null = no payload provenance, never inferred). */
    runProvenanceJson: text("run_provenance_json"),
    checkpointJson: text("checkpoint_json"),
    stageCheckpointJson: text("stage_checkpoint_json"),
    stageDesiredJson: text("stage_desired_json"),
    lastError: text("last_error"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.jobId, table.runKey],
    }),
    foreignKey({
      name: "fk_job_pipeline_instances_def_version",
      columns: [table.jobId, table.runDefinitionVersion],
      foreignColumns: [jobPipelineDefinitionVersions.jobId, jobPipelineDefinitionVersions.version],
    }),
    index("idx_job_pipeline_instances_run_async_job_id").on(table.runAsyncJobId),
    index("idx_job_pipeline_instances_run_schedule_id").on(table.runScheduleId),
  ],
);

/**
 * Pipeline J1 (#3534, #3548) — persisted step hand-off artifacts,
 * one row per (run, artifact key); the PRIMARY KEY is the composite
 * (run_id, artifact_key) (#6117 key atomization — the encoded
 * `runId<separator>artifactKey` id is gone). DDL: migration 0046.
 */
export const jobPipelineArtifacts = sqliteTable(
  "job_pipeline_artifacts",
  {
    runId: text("run_id").notNull(),
    artifactKey: text("artifact_key").notNull(),
    valueJson: text("value_json").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.runId, table.artifactKey],
    }),
  ],
);

/**
 * Issue #4116 — the D1 projection of the DO mas_async_jobs ledger.
 * One row per async job (natural key job_id), mirroring the DO
 * columns the Workflow Runs read consumes, plus the tenant that
 * owns the projection and the twin link. The DO row stays
 * authoritative; this table is the projection — a failed
 * projection never fails the DO write, and a stale projection
 * write never overwrites a newer row (the adapter's conditional
 * upsert compares updated_at). Timestamps stay ISO text, the
 * async-job family's own shape; projectedAtMs is when this D1
 * row was last written by the projector.
 */
export const agentAsyncJobs = sqliteTable(
  "agent_async_jobs",
  {
    jobId: text("job_id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    sessionId: text("session_id").notNull(),
    capability: text("capability").notNull(),
    displayName: text("display_name").notNull(),
    status: text("status").notNull(),
    payloadJson: text("payload_json").notNull(),
    resultJson: text("result_json"),
    responseStatus: text("response_status"),
    error: text("error"),
    errorCode: text("error_code"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    startedAt: text("started_at"),
    completedAt: text("completed_at"),
    parentJobId: text("parent_job_id"),
    jobKind: text("job_kind"),
    channel: text("channel"),
    notBefore: text("not_before"),
    stage: text("stage"),
    /** S1 (#6115, item 5) — a per-submission correlation UUID minted by
     *  the queue, NOT a chain identity: no FK is declared on this column. */
    chainId: text("chain_id"),
    stuckAlertedAt: text("stuck_alerted_at"),
    trigger: text("trigger"),
    triggeredBy: text("triggered_by"),
    scheduleId: text("schedule_id"),
    lastActivityAt: text("last_activity_at"),
    projectedAtMs: integer("projected_at_ms").notNull(),
  },
  (table) => [
    // S1 (#6115, row 28) — the self-FK is table-level, not a column
    // `.references()`: the column form references the table variable
    // inside its own initializer and tsc rejects it (TS7022); the
    // callback's `table` parameter names the same columns without
    // the self-reference. The emitted DDL is the same named
    // CONSTRAINT the 0109 migration declares.
    foreignKey({
      name: "fk_agent_async_jobs_parent_job_id",
      columns: [table.parentJobId],
      foreignColumns: [table.jobId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_async_jobs_tenant_idx").on(table.tenantId, desc(table.createdAt)),
    index("agent_async_jobs_parent_job_id_fk_idx").on(table.parentJobId),
  ],
);

/**
 * Pipeline J3 (#3536) — the enriched-dataset store's table: one
 * row per enrich run, keyed by enrich job id (the derived
 * product's precise identity — no (source, dataset) bucket
 * sharing). The full artifact rides in artifact_json (the
 * feed-dataset family's pattern); status and row count are
 * denormalized columns so latestUsable can filter without
 * parsing every row. The migration's DDL also carries the
 * (job_id, created_at DESC, id DESC) history index.
 * Timestamps are ISO text — residency parity with the feed
 * family's records. DDL authority: migration 0051.
 */
export const jobEnrichedDatasets = sqliteTable(
  "job_enriched_datasets",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    feedJobId: text("feed_job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    sourceId: text("source_id")
      .notNull()
      .references(() => agentDataProviders.id),
    dataset: text("dataset").notNull(),
    runId: text("run_id").notNull(),
    status: text("status").notNull(),
    asOf: text("as_of").notNull(),
    rowsPersisted: integer("rows_persisted").notNull(),
    artifactJson: text("artifact_json").notNull(),
  },
  (table) => [
    index("idx_job_enriched_datasets_job").on(table.jobId, desc(table.createdAt), desc(table.id)),
    index("idx_job_enriched_datasets_job_id").on(table.jobId),
    index("idx_job_enriched_datasets_feed_job_id").on(table.feedJobId),
    index("idx_job_enriched_datasets_source_id").on(table.sourceId),
  ],
);

/**
 * Pipeline J4 (#3537) — the analyzed-dataset store's table: one
 * row per analyze run, keyed by analyze job id (the analysis
 * product's precise identity — no (source, dataset) bucket
 * sharing). The full artifact rides in artifact_json (the
 * feed/enriched families' pattern); status and row count are
 * denormalized columns so latestUsable can filter without
 * parsing every row. The migration's DDL also carries the
 * (job_id, created_at DESC, id DESC) history index.
 * Timestamps are ISO text — residency parity with the feed
 * family's records. DDL authority: migration 0052.
 */
export const jobAnalyzedDatasets = sqliteTable(
  "job_analyzed_datasets",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    enrichJobId: text("enrich_job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    sourceId: text("source_id")
      .notNull()
      .references(() => agentDataProviders.id),
    dataset: text("dataset").notNull(),
    runId: text("run_id").notNull(),
    status: text("status").notNull(),
    asOf: text("as_of").notNull(),
    rowsPersisted: integer("rows_persisted").notNull(),
    artifactJson: text("artifact_json").notNull(),
  },
  (table) => [
    index("idx_job_analyzed_datasets_job").on(table.jobId, desc(table.createdAt), desc(table.id)),
    index("idx_job_analyzed_datasets_job_id").on(table.jobId),
    index("idx_job_analyzed_datasets_enrich_job_id").on(table.enrichJobId),
    index("idx_job_analyzed_datasets_source_id").on(table.sourceId),
  ],
);

/**
 * Pipeline J5 (#3538) — the generated-dataset store's table:
 * one row per generate run, keyed by generate job id (the
 * generation product's precise identity). The full artifact
 * rides in artifact_json (the feed/enriched/analyzed families'
 * pattern); status and the generated-format count are
 * denormalized columns so latestUsable can filter without
 * parsing every row (rows_persisted carries the count of
 * format bodies the run generated). The migration's DDL also
 * carries the (job_id, created_at DESC, id DESC) history
 * index. Timestamps are ISO text — residency parity with the
 * sibling families. DDL authority: migration 0056.
 */
export const jobGeneratedDatasets = sqliteTable(
  "job_generated_datasets",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    analyzeJobId: text("analyze_job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    sourceId: text("source_id")
      .notNull()
      .references(() => agentDataProviders.id),
    dataset: text("dataset").notNull(),
    runId: text("run_id").notNull(),
    status: text("status").notNull(),
    asOf: text("as_of").notNull(),
    rowsPersisted: integer("rows_persisted").notNull(),
    artifactJson: text("artifact_json").notNull(),
  },
  (table) => [
    index("idx_job_generated_datasets_job").on(table.jobId, desc(table.createdAt), desc(table.id)),
    index("idx_job_generated_datasets_job_id").on(table.jobId),
    index("idx_job_generated_datasets_analyze_job_id").on(table.analyzeJobId),
    index("idx_job_generated_datasets_source_id").on(table.sourceId),
  ],
);

export const masAsyncJobs = sqliteTable(
  "mas_async_jobs",
  {
    jobId: text("job_id").primaryKey(),
    sessionId: text("session_id").notNull(),
    capability: text("capability").notNull(),
    displayName: text("display_name").notNull(),
    status: text("status").notNull(),
    payloadJson: text("payload_json").notNull(),
    resultJson: text("result_json"),
    responseStatus: integer("response_status"),
    error: text("error"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    startedAt: text("started_at"),
    completedAt: text("completed_at"),
    tenantId: text("tenant_id").references(() => tenants.id),
    parentJobId: text("parent_job_id"),
    jobKind: text("job_kind"),
    channel: text("channel"),
    notBefore: text("not_before"),
    stage: text("stage"),
    chainId: text("chain_id"),
    stuckAlertedAt: text("stuck_alerted_at"),
    trigger: text("trigger"),
    attemptsJson: text("attempts_json"),
    triggeredBy: text("triggered_by"),
    scheduleId: text("schedule_id"),
    lastActivityAt: text("last_activity_at"),
    errorCode: text("error_code"),
    hostVersion: text("host_version"),
  },
  (table) => [
    index("idx_mas_async_jobs_session_created").on(table.sessionId, desc(table.createdAt)),
    index("idx_mas_async_jobs_status_created").on(table.status, table.createdAt),
  ],
);

export const masEnrichmentRuns = sqliteTable(
  "mas_enrichment_runs",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id").notNull(),
    stage: text("stage").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [
    index("idx_mas_enrichment_runs_job").on(table.jobId, table.stage, desc(table.createdAt)),
  ],
);

export const screenRunLocks = sqliteTable(
  "screen_run_locks",
  {
    userLogin: text("user_login").notNull(),
    universe: text("universe").notNull(),
    token: text("token").notNull(),
    startedAt: integer("started_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userLogin, table.universe] })],
);

export const masStageClaims = sqliteTable("mas_stage_claims", {
  key: text("key").primaryKey(),
  claimedAt: text("claimed_at").notNull(),
});
