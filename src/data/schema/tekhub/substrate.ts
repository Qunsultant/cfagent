/** substrate schema — tekhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via doors. */
import { desc } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { tenants, users } from "../sechub/suprawho";

/**
 * Profile idempotency keys (#3261, standards §7.2 Idempotent
 * Receiver). One row per save attempt, keyed globally by the
 * client-supplied key: a replayed key is a duplicate, for any
 * login. This schema MAPS the table; DDL authority lives in
 * migration 0050 (src/data/migrationRunner.ts). Keys carry
 * createdAtMs but have no expiry/cleanup in this slice — a
 * cleanup window is a follow-up on #3261.
 */
export const agentProfileIdempotencyKeys = sqliteTable("agent_profile_idempotency_keys", {
  idempotencyKey: text("idempotency_key").primaryKey(),
  userLogin: text("user_login").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
});

export const agentWorkItemEvents = sqliteTable(
  "agent_work_item_events",
  {
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    kind: text("kind").notNull(),
    state: text("state").notNull(),
    actor: text("actor"),
    occurredAtMs: integer("occurred_at_ms").notNull(),
    payloadDigest: text("payload_digest").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.source, t.externalId] }),
    index("agent_work_item_events_kind_idx").on(t.kind, desc(t.occurredAtMs)),
  ],
);

/** D1 schema mappings for the tables introduced by migration 0116 (#6116). */

export const kvStore = sqliteTable("kv_store", {
  ns: text("ns").notNull(),
  key: text("key").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at"),
}, (table) => [
  primaryKey({ columns: [table.ns, table.key] }),
]);

export const masAgentWorkspaceFiles = sqliteTable("mas_agent_workspace_files", {
  userLogin: text("user_login").notNull(),
  path: text("path").notNull(),
  content: text("content").notNull(),
  size: integer("size").notNull(),
  updatedAt: text("updated_at").notNull(),
  tenantId: text("tenant_id").references(() => tenants.id),
}, (table) => [
  primaryKey({ columns: [table.userLogin, table.path] }),

    foreignKey({
      name: "fk_mas_agent_workspace_files_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_agent_workspace_files_tenant_id").on(table.tenantId),
    index("idx_mas_agent_workspace_files_tenant_user_login").on(table.tenantId, table.userLogin),
  ]);

export const masDoSchemaMarker = sqliteTable("mas_do_schema_marker", {
  id: integer("id").primaryKey(),
  version: integer("version").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const masSchemaMigrations = sqliteTable("mas_schema_migrations", {
  store: text("store").notNull(),
  version: integer("version").notNull(),
  name: text("name").notNull(),
  appliedAtMs: integer("applied_at_ms").notNull(),
}, (table) => [
  primaryKey({ columns: [table.store, table.version] }),
]);

export const masMessages = sqliteTable("mas_messages", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  role: text("role").notNull(),
  content: text("content").notNull(),
  agent: text("agent").notNull(),
  createdAt: text("created_at").notNull(),
},
  (table) => [
    index("idx_mas_messages_created").on(table.createdAt, table.id),
  ],
);
