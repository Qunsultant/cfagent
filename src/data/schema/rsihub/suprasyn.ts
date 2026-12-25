/** suprasyn schema — rsihub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via doors. */
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

/**
 * Issue #7167 (#6935 S6 pre-work, D7 source home) — the D1 home for
 * synthesized records as SOURCE. Grain: one row per record (the record
 * id is the id). Column names match migration 0107 exactly; the test
 * pins the two together. Independent of agent_synthesized_schedules,
 * which is the projection TARGET — the source home holds the full
 * record JSON, not a versioned projection row.
 */
export const agentSynthesizedSource = sqliteTable(
  "agent_synthesized_source",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    status: text("status").notNull(),
    kind: text("kind").notNull(),
    cron: text("cron"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
    recordJson: text("record_json").notNull(),
  },
  (table) => [
    index("agent_synthesized_source_tenant_id_idx").on(table.tenantId),
    index("agent_synthesized_source_tenant_status_idx").on(table.tenantId, table.status),
  ],
);
