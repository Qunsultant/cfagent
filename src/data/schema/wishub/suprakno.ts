/** suprakno schema — wishub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { foreignKey, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tenants, users } from "../sechub/suprawho";

export const masMemory = sqliteTable("mas_memory", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const masAgentWorkspaceFiles = sqliteTable(
  "mas_agent_workspace_files",
  {
    userLogin: text("user_login").notNull(),
    path: text("path").notNull(),
    content: text("content").notNull(),
    size: integer("size").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    primaryKey({ columns: [table.userLogin, table.path] }),

    foreignKey({
      name: "fk_mas_agent_workspace_files_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_agent_workspace_files_tenant_id").on(table.tenantId),
    index("idx_mas_agent_workspace_files_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);
