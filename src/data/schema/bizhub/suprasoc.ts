/** suprasoc schema — bizhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via doors. */
import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

/**
 * Issue #7385 (#7383 absorbed, #6803) — the social brief store
 * on D1. Grain: one row per brief date (YYYY-MM-DD). Replaces
 * the SessionQuota DO `social` namespace key
 * `social-brief:<date>`; zero data migration, briefs are
 * re-provisioned through the brief route / NLQ port.
 */
export const socialBriefs = sqliteTable("social_briefs", {
  date: text("date").notNull().primaryKey(),
  text: text("text").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Issue #7385 (#7383 absorbed, #6803) — the social draft ledger
 * on D1. Grain: one row per (date, channel). `draft_json`
 * carries the full SocialDraft record (the iaaa_sessions
 * session_json precedent); `status` is lifted out so the
 * posted-guard state is queryable without parsing JSON.
 * Replaces DO key `social-draft:<date>:<channel>`.
 */
export const socialDrafts = sqliteTable(
  "social_drafts",
  {
    date: text("date").notNull(),
    channel: text("channel").notNull(),
    status: text("status").notNull(),
    draftJson: text("draft_json").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.date, t.channel] })],
);

/**
 * Issue #7385 (#7383 absorbed, #6803) — pending social
 * approvals on D1. Grain: one row per (date, channel).
 * Replaces DO key `social-pending:<date>:<channel>`.
 */
export const socialPendingApprovals = sqliteTable(
  "social_pending_approvals",
  {
    date: text("date").notNull(),
    channel: text("channel").notNull(),
    draftId: text("draft_id").notNull(),
    requestedAtMs: integer("requested_at_ms").notNull(),
    deliveredDraftId: text("delivered_draft_id"),
  },
  (t) => [primaryKey({ columns: [t.date, t.channel] })],
);

/**
 * Issue #7385 (#7383 absorbed, #6803) — the social pipeline-run
 * ledger on D1. Grain: one row per run key
 * (`<pipelineId>:<date>`). `record_json` carries the full
 * PipelineRunRecord; pipeline_id/date/status are lifted out
 * for queryability. Replaces DO key
 * `social-pipeline-run:<runKey>`.
 */
export const socialPipelineRuns = sqliteTable("social_pipeline_runs", {
  runKey: text("run_key").notNull().primaryKey(),
  pipelineId: text("pipeline_id").notNull(),
  date: text("date").notNull(),
  status: text("status").notNull(),
  recordJson: text("record_json").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});
