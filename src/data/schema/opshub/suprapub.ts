/** suprapub schema — opshub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { desc } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tenants } from "../sechub/suprawho";
import { jobGeneratedDatasets, jobPipelineDefinitions } from "../tekhub/supraflo";
import { agentDataProviders } from "../wishub/supratap";

/**
 * Issue #3169 — per-tenant delivery-channel enablement flags.
 * One row per tenant, one flag per channel. Absent row = every
 * channel enabled (the port's DEFAULT_TENANT_CHANNELS). Flags
 * ONLY: this table never holds a webhook URL, token, or
 * secret — those stay in worker bindings.
 */
export const agentTenantChannels = sqliteTable("agent_tenant_channels", {
  tenantId: text("tenant_id")
    .primaryKey()
    .references(() => tenants.id),
  emailEnabled: integer("email_enabled").notNull().default(1),
  slackEnabled: integer("slack_enabled").notNull().default(1),
  webhookEnabled: integer("webhook_enabled").notNull().default(1),
  copilotEnabled: integer("copilot_enabled").notNull().default(1),
  docsEnabled: integer("docs_enabled").notNull().default(1),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentNotificationPreferences = sqliteTable("agent_notification_preferences", {
  userId: text("user_id").primaryKey(),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => tenants.id),
  digestEnabled: integer("digest_enabled").notNull(),
  welcomeEnabled: integer("welcome_enabled").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentDigestSends = sqliteTable(
  "agent_digest_sends",
  {
    userId: text("user_id").notNull(),
    day: text("day").notNull(),
    sentAtMs: integer("sent_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** Issue #2659: addresses recorded from successful sends (see migration 0035). */
export const agentDigestSubscriberEmails = sqliteTable("agent_digest_subscriber_emails", {
  userId: text("user_id").primaryKey(),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => tenants.id),
  email: text("email").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/** Issue #2659: once-per-UTC-day marker for the scheduled digest pass. */
export const agentDigestPassDays = sqliteTable("agent_digest_pass_days", {
  day: text("day").primaryKey(),
  ranAtMs: integer("ran_at_ms").notNull(),
});

/**
 * Pipeline J6 (#3539) — the delivery-dataset store's table:
 * one row per deliver run, keyed by deliver job id (the
 * delivery product's precise identity). The full artifact
 * rides in artifact_json (the sibling families' pattern);
 * status and the delivered-channel count are denormalized
 * columns so latestUsable can filter without parsing every
 * row (rows_persisted carries the count of channel pairs the
 * run itself delivered), and the consumed generated
 * artifact's id is denormalized (input_artifact_id) so the
 * resume lookup — what was already delivered for this exact
 * input — is an exact query, never a scan. The FK names
 * job_generated_datasets (#6117 corrects the target: the value
 * is a generated-dataset id, never a job_pipeline_artifacts id —
 * the earlier reference named the wrong table). The migration's
 * DDL also carries the (job_id, created_at DESC, id DESC)
 * history index. Timestamps are ISO text — residency parity
 * with the sibling families. DDL authority: migration 0057.
 */
export const jobDeliveryDatasets = sqliteTable(
  "job_delivery_datasets",
  {
    id: text("id").primaryKey(),
    createdAt: text("created_at").notNull(),
    jobId: text("job_id")
      .notNull()
      .references(() => jobPipelineDefinitions.jobId),
    generateJobId: text("generate_job_id")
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
    inputArtifactId: text("input_artifact_id")
      .notNull()
      .references(() => jobGeneratedDatasets.id),
    artifactJson: text("artifact_json").notNull(),
  },
  (table) => [
    index("idx_job_delivery_datasets_job").on(table.jobId, desc(table.createdAt), desc(table.id)),
    index("idx_job_delivery_datasets_job_id").on(table.jobId),
    index("idx_job_delivery_datasets_generate_job_id").on(table.generateJobId),
    index("idx_job_delivery_datasets_source_id").on(table.sourceId),
    index("idx_job_delivery_datasets_input_artifact_id").on(table.inputArtifactId),
  ],
);

/**
 * Issue #6699 (migration 0097) — delivery claims on D1: the
 * first-wins suppression ledger workflow-resident delivery uses
 * instead of the Orchestrator DO claims gateway. Grain: one row per
 * (run_id, destination) claim (#6117 key atomization — the
 * encoded `<runId>::<destination>` key is gone); claimed_at is
 * the claim instant.
 */
export const masDeliveryClaims = sqliteTable(
  "mas_delivery_claims",
  {
    runId: text("run_id").notNull(),
    destination: text("destination").notNull(),
    claimedAt: text("claimed_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.runId, table.destination],
    }),
  ],
);
