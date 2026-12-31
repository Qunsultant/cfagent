/** suprarsi schema — rsihub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { agentThesisRealizations } from "../invhub/suprares";
import { tenants, users } from "../sechub/suprawho";

/**
 * Issue #1742: agent_calibration_decisions table. Grain: one
 * row per decision id, updated in place through the governed
 * lifecycle (proposed → approved/rejected → applied →
 * superseded/expired). The row IS the audit trail: frozen
 * snapshot JSON + proposer/decider/applier actors + prior
 * note. Column names match migration 0006 exactly; the test
 * pins the two together.
 */
export const agentCalibrationDecisions = sqliteTable(
  "agent_calibration_decisions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    actorKey: text("actor_key").notNull(),
    promptKey: text("prompt_key").notNull(),
    dimension: text("dimension").notNull(),
    sliceKey: text("slice_key").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    calibrationNote: text("calibration_note").notNull(),
    proposedBy: text("proposed_by").notNull(),
    proposedAtMs: integer("proposed_at_ms").notNull(),
    status: text("status").notNull(),
    decidedBy: text("decided_by"),
    decidedAtMs: integer("decided_at_ms"),
    appliedBy: text("applied_by"),
    appliedAtMs: integer("applied_at_ms"),
    priorNote: text("prior_note"),
    supersededBy: text("superseded_by"),
    expiredBy: text("expired_by"),
    expiredAtMs: integer("expired_at_ms"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    index("agent_calibration_decisions_tenant_actor_prompt_idx").on(
      table.tenantId,
      table.actorKey,
      table.promptKey,
      table.status,
    ),
  ],
);

/**
 * S4 (#6118) — the calibration falsifying-outcome join table:
 * one row per falsifying outcome of a calibration decision.
 * Replaces `agent_calibration_decisions.falsifying_outcome_ids_json`
 * (JSON array, dropped — owner-ruled DROP, no backfill; the join
 * table starts empty). The `tenant_id` column is carried solely
 * to complete the composite FK to `agent_thesis_realizations`
 * (whose PK is `(tenant_id, outcome_id)`); `outcome_id` is the
 * projection's encoded `${runId}:${symbol}:${structure}` key,
 * referenced as-is (atomizing it is a future slice, not S4).
 */
export const agentCalibrationFalsifyingOutcomes = sqliteTable(
  "agent_calibration_falsifying_outcomes",
  {
    decisionId: text("decision_id")
      .notNull()
      .references(() => agentCalibrationDecisions.id),
    tenantId: text("tenant_id").notNull(),
    outcomeId: text("outcome_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.decisionId, table.outcomeId] }),
    foreignKey({
      name: "fk_agent_calibration_falsifying_outcomes_realization",
      columns: [table.tenantId, table.outcomeId],
      foreignColumns: [agentThesisRealizations.tenantId, agentThesisRealizations.outcomeId],
    }),
    index("idx_agent_calibration_falsifying_outcomes_outcome").on(table.tenantId, table.outcomeId),
  ],
);

/**
 * Issue #2460 (Agent Mesh S19, G13c) — one row per RSI proposal
 * record drafted by the proposal pipeline. Evidence refs and the
 * evidence-bar verdict are JSON text: scalar evidence only (run
 * ids, trace ids, counts, codes) — never payloads. The proposal
 * text fields are the pipeline's own drafted prose (problem,
 * change, expected effect, falsification criterion), not gateway
 * output. DDL lives in MIGRATION_0025.
 */
export const agentMeshProposals = sqliteTable(
  "agent_mesh_proposals",
  {
    id: text("id").primaryKey(),
    signalKey: text("signal_key").notNull(),
    title: text("title").notNull(),
    problem: text("problem").notNull(),
    proposedChange: text("proposed_change").notNull(),
    expectedEffect: text("expected_effect").notNull(),
    falsificationCriterion: text("falsification_criterion").notNull(),
    evidenceRefsJson: text("evidence_refs_json").notNull(),
    state: text("state").notNull(),
    barVerdictJson: text("bar_verdict_json"),
    filedIssueNumber: integer("filed_issue_number"),
    filedIssueUrl: text("filed_issue_url"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    index("agent_mesh_proposals_signal_idx").on(table.signalKey, table.createdAtMs),
    index("agent_mesh_proposals_state_idx").on(table.state, table.createdAtMs),
  ],
);

export const masAdaptationAudit = sqliteTable(
  "mas_adaptation_audit",
  {
    id: text("id").primaryKey(),
    actor: text("actor").notNull(),
    subject: text("subject").notNull(),
    parameter: text("parameter").notNull(),
    beforeValue: text("before_value").notNull(),
    afterValue: text("after_value").notNull(),
    delta: real("delta"),
    rationale: text("rationale").notNull(),
    dataWindow: text("data_window").notNull(),
    status: text("status").notNull().default("applied"),
    blockReason: text("block_reason"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("idx_adaptation_audit_subject").on(table.subject, table.createdAt)],
);

export const stockCopilotLearnings = sqliteTable(
  "stock_copilot_learnings",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    cycleId: text("cycle_id"),
    timestamp: text("timestamp").notNull(),
    category: text("category").notNull(),
    insight: text("insight").notNull(),
    sourceVerdict: text("source_verdict"),
    suggestedAction: text("suggested_action"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_stock_copilot_learnings_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_stock_copilot_learnings_tenant_id").on(table.tenantId),
    index("idx_stock_copilot_learnings_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);

export const masLearnings = sqliteTable(
  "mas_learnings",
  {
    id: text("id").primaryKey(),
    domain: text("domain").notNull(),
    observation: text("observation").notNull(),
    evidenceRefs: text("evidence_refs").notNull().default("[]"),
    confidence: real("confidence").notNull().default(0.5),
    source: text("source").notNull().default("reflection"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    supersededBy: text("superseded_by").references((): AnySQLiteColumn => masLearnings.id),
  },
  (table) => [
    index("idx_learnings_active").on(table.supersededBy),
    index("idx_learnings_domain").on(table.domain),
  ],
);
