/** supraaud schema — grchub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { desc } from "drizzle-orm";
import { foreignKey, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { agentChainIdentities, tenants } from "../sechub/suprawho";

/**
 * Issue #1688: agent_chain_audit projection table. Grain: one
 * row per lifecycle event (append-only; version is the
 * row-shape version, always 1, not a per-subject counter).
 * chain_id is nullable: tenant-wide events (reconcile, seed)
 * have no single chain subject. Column names match migration
 * 0004 exactly; the test pins the two together.
 */
export const agentChainAudit = sqliteTable(
  "agent_chain_audit",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    chainId: text("chain_id"),
    eventKind: text("event_kind").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    actor: text("actor").notNull(),
    detailJson: text("detail_json").notNull(),
    occurredAtMs: integer("occurred_at_ms").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    version: integer("version").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_chain_audit_chain",
      columns: [table.tenantId, table.chainId],
      foreignColumns: [agentChainIdentities.tenantId, agentChainIdentities.chainId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_chain_audit_tenant_chain_idx").on(
      table.tenantId,
      table.chainId,
      desc(table.occurredAtMs),
    ),
    index("agent_chain_audit_tenant_kind_idx").on(
      table.tenantId,
      table.eventKind,
      desc(table.occurredAtMs),
    ),
  ],
);

/**
 * Q7 audit-policy mechanism (#2183, sub-issue of #2012).
 * This schema MAPS tables; it does not create them — DDL
 * authority lives in migration 0016 (src/data/migrationRunner.ts),
 * and a test pins that this mapping and that DDL agree on
 * columns. Policy rows are global OPERATOR DATA (the proposed
 * blocking set, enforcement mode, retention period — all pending
 * CISO+CDO sign-off); chain rows are tenant-scoped tamper
 * evidence for audit payloads (the payload itself stays in DO
 * mas_events; only its hash is chained here).
 */
export const agentAuditPolicyActions = sqliteTable("agent_audit_policy_actions", {
  action: text("action").primaryKey(),
  blockOnAuditFailure: integer("block_on_audit_failure").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentAuditPolicySettings = sqliteTable("agent_audit_policy_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const agentAuditChain = sqliteTable(
  "agent_audit_chain",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    sequence: integer("sequence").notNull(),
    action: text("action").notNull(),
    payloadHash: text("payload_hash").notNull(),
    prevHash: text("prev_hash").notNull(),
    entryHash: text("entry_hash").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_audit_chain_tenant_seq_idx").on(table.tenantId, table.sequence),
    index("agent_audit_chain_tenant_created_idx").on(table.tenantId, table.createdAtMs),
  ],
);
