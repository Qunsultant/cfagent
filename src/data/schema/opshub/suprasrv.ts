/** suprasrv schema — opshub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via doors. */
import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { tenants } from "../sechub/suprawho";

export const resourceSqlOps = sqliteTable("resource_sql_ops", {
  tsMs: integer("ts_ms").notNull(),
  ns: text("ns").notNull(),
  op: text("op").notNull(),
  rowsRead: integer("rows_read").notNull(),
  rowsWritten: integer("rows_written").notNull(),
  caller: text("caller"),
  trigger: text("trigger"),
  statement: text("statement"),
  tenantId: text("tenant_id").references(() => tenants.id),
  runId: text("run_id"),
  sessionRef: text("session_ref"),
});

export const resourceDailyRollups = sqliteTable(
  "resource_daily_rollups",
  {
    day: text("day").notNull(),
    ns: text("ns").notNull(),
    op: text("op").notNull(),
    caller: text("caller").notNull(),
    trigger: text("trigger").notNull(),
    ops: integer("ops").notNull(),
    rowsRead: integer("rows_read").notNull(),
    rowsWritten: integer("rows_written").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.ns, table.op, table.caller, table.trigger] }),
  ],
);

export const resourceAlertState = sqliteTable(
  "resource_alert_state",
  {
    budget: text("budget").notNull(),
    day: text("day").notNull(),
    alertedAt: integer("alerted_at").notNull(),
    delivered: integer("delivered").notNull(),
    note: text("note"),
  },
  (table) => [primaryKey({ columns: [table.budget, table.day] })],
);

export const resourceComparisonReports = sqliteTable("resource_comparison_reports", {
  day: text("day").primaryKey(),
  generatedAt: integer("generated_at").notNull(),
  reportJson: text("report_json").notNull(),
});
