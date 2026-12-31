/** supravia schema — tekhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { desc } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tenants } from "../sechub/suprawho";

/**
 * Issue #6768 (Epic #6765, migration 0095) — Worker-hosted MCP runtime
 * settings on D1 (`AGENT_DB`). Replaces MCP mode keys previously stored
 * in OrchestratorAgent DO `mas_settings` (`mcp_enabled`, `paper_mode`,
 * `live_trading_enabled`, `kill_switch_enabled`) with clean-slate cutover
 * (zero historical data migration; defaults resolve from `environment.config.json`).
 * DDL authority lives in migration 0095 (`src/data/migrationRunner.ts`).
 */
export const agentMcpSettings = sqliteTable(
  "agent_mcp_settings",
  {
    // #7827 item 5: SupraSet smart-seeding provenance columns lead
    // (migration 20261225235900_supraset_seed_provenance_7827), one table.
    seedHash: text("seed_hash"),
    seedVersion: integer("seed_version"),
    operatorModified: integer("operator_modified").default(0).notNull(),
    scopeId: text("scope_id").notNull(),
    settingKey: text("setting_key").notNull(),
    settingValue: text("setting_value").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    updatedBy: text("updated_by"),
  },
  (table) => [
    primaryKey({
      columns: [table.scopeId, table.settingKey],
    }),
  ],
);

/**
 * Issue #6768 (Epic #6765, migration 0095) — Worker-hosted MCP async tool
 * and paid `/mcp/scanner` job records on D1 (`AGENT_DB`). Replaces queued
 * `mcp.tool` rows in OrchestratorAgent DO `mas_jobs` and scanner job state
 * in `OptionsScannerMCP` DO with owner-scoped and receipt-hash-scoped D1
 * records (zero historical data migration).
 * DDL authority lives in migration 0095 (`src/data/migrationRunner.ts`).
 */
export const agentMcpJobs = sqliteTable(
  "agent_mcp_jobs",
  {
    id: text("id").primaryKey(),
    ownerLogin: text("owner_login").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
    receiptHash: text("receipt_hash"),
    capability: text("capability").notNull(),
    toolName: text("tool_name").notNull(),
    status: text("status").notNull(),
    payloadJson: text("payload_json").notNull(),
    resultJson: text("result_json"),
    errorText: text("error_text"),
    traceparent: text("traceparent"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    index("agent_mcp_jobs_owner_created_idx").on(table.ownerLogin, desc(table.createdAtMs)),
    index("agent_mcp_jobs_receipt_created_idx").on(table.receiptHash, desc(table.createdAtMs)),
  ],
);
