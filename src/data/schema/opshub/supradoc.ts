/** supradoc schema — opshub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { desc } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { agentReportIdentities, users } from "../sechub/suprawho";

export const agentReports = sqliteTable(
  "agent_reports",
  {
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    reportId: text("report_id").notNull(),
    runId: text("run_id").notNull(),
    generationId: text("generation_id"),
    title: text("title").notNull(),
    source: text("source").notNull(),
    summary: text("summary").notNull(),
    body: text("body").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    version: integer("version").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
    /**
     * Issue #4116 — the D1 job run record this projected report is
     * the twin of (the #3946 twin-rows link, resolved at projection
     * time by generation_id + run window, only when unambiguous).
     * Null when no job record links to this report — the twin
     * survives as its own row, never merged by guesswork.
     */
    linkedJobRunId: text("linked_job_run_id"),
    /**
     * Issue #4116 — the projected report's owning login (the
     * DO row's user_login). The D1-only reads filter by it
     * exactly like the DO read filters by userLogin, so the
     * cutover preserves owner scoping. Null for rows projected
     * before this column landed (the seed backfills it).
     */
    userLogin: text("user_login"),
    /**
     * Issue #4116 (migration 0060) — the R2 pointer for
     * pointer rows (the DO row's body_r2_key). Null when the
     * body is inline. The D1-only read resolves it from R2,
     * read-only, so a projected pointer row stays readable
     * from D1 alone.
     */
    bodyR2Key: text("body_r2_key"),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.reportId, table.version],
    }),
    foreignKey({
      name: "fk_agent_reports_user",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),
    foreignKey({
      name: "fk_agent_reports_report",
      columns: [table.tenantId, table.reportId],
      foreignColumns: [agentReportIdentities.tenantId, agentReportIdentities.reportId],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    index("agent_reports_tenant_report_idx").on(
      table.tenantId,
      table.reportId,
      desc(table.version),
    ),
    index("agent_reports_tenant_user_idx").on(
      table.tenantId,
      table.userLogin,
      desc(table.createdAtMs),
    ),
  ],
);

export const masReports = sqliteTable(
  "mas_reports",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    title: text("title").notNull(),
    source: text("source").notNull(),
    summary: text("summary").notNull(),
    body: text("body").notNull(),
    createdAt: text("created_at").notNull(),
    generationId: text("generation_id"),
    userLogin: text("user_login"),
    bodyR2Key: text("body_r2_key"),
    fanoutOutcome: text("fanout_outcome"),
  },
  (table) => [
    index("idx_mas_reports_created").on(desc(table.createdAt)),
    index("idx_mas_reports_user").on(table.userLogin),
    uniqueIndex("idx_mas_reports_generation").on(table.userLogin, table.generationId),
  ],
);
