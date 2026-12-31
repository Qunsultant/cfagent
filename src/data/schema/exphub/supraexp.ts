/** supraexp schema — exphub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { desc } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { tenants, users } from "../sechub/suprawho";

/**
 * Saved nav presets (#6151 S3, migration 0085): one row per saved
 * preset. The map is a JSON object over the availability ids
 * (top-level + `<parentId>:<subId>` sub-item keys, normalized by
 * normalizePresetMap in navPresetPorts). Names are unique per user
 * (UNIQUE index in the DDL) — a duplicate name is a 409, never a
 * second row. This schema MAPS the tables; it does not create
 * them — DDL authority lives in migration 0085
 * (src/data/migrationRunner.ts).
 */
export const agentNavPresets = sqliteTable(
  "agent_nav_presets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    mapJson: text("map_json").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [
    uniqueIndex("agent_nav_presets_user_name_idx").on(table.userId, table.name),
    index("agent_nav_presets_user_idx").on(table.userId, desc(table.updatedAtMs)),
  ],
);

/**
 * Current nav selection (#6151 S3, migration 0085): one row per
 * user. activePresetId names the active saved preset (null for a
 * custom selection); mapJson is the current map (the active
 * preset's map, or the custom map from manual toggles). The
 * nav-availability endpoint reads this row as its base — a saved
 * preset overrides the persona default — and gates it by
 * subscription on every call, so filtering is always at read time.
 */
export const agentNavPresetState = sqliteTable("agent_nav_preset_state", {
  userId: text("user_id").primaryKey(),
  activePresetId: text("active_preset_id"),
  mapJson: text("map_json"),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Tenant nav allowance (#6151 S4, migration 0087): one row per
 * tenant — the nav ids the tenant gets at all (top-level ids +
 * `<parentId>:<subId>` sub-item keys, stored as a JSON array).
 * Absent means the tenant gets everything the platform enables
 * (the S1 endpoint rule). This schema MAPS the table; it does
 * not create it — DDL authority lives in migration 0087
 * (src/data/migrationRunner.ts).
 */
export const agentNavTenantAllowances = sqliteTable("agent_nav_tenant_allowances", {
  tenantId: text("tenant_id")
    .primaryKey()
    .references(() => tenants.id),
  allowedIdsJson: text("allowed_ids_json").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  updatedBy: text("updated_by").notNull(),
});

/**
 * Per-user nav allow-list (#6151 S4, migration 0087): one row per
 * user — the nav ids that user may see (JSON array over the
 * availability ids) plus whether saved presets are available to
 * them at all. The row never widens beyond the tenant allowance:
 * the store refuses an exceeding write. tenantId is the tenant
 * the row belongs to (null when the user holds no tenant
 * membership). This schema MAPS the table; DDL authority lives
 * in migration 0087.
 */
export const agentNavUserAllowlists = sqliteTable(
  "agent_nav_user_allowlists",
  {
    userId: text("user_id").primaryKey(),
    tenantId: text("tenant_id").references(() => tenants.id),
    allowedIdsJson: text("allowed_ids_json").notNull(),
    savedPresetsAllowed: integer("saved_presets_allowed").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    updatedBy: text("updated_by").notNull(),
  },
  (table) => [index("agent_nav_user_allowlists_tenant_idx").on(table.tenantId)],
);

/**
 * Persona-default override (#6151 S4, migration 0087): one row
 * per persona — the built-in preset key that persona's fresh
 * users start from. Absent means the shipped config
 * (nav-config.json `personaDefaults`); the endpoint reads the
 * override first, so an edit takes effect on the user's next
 * load with no redeploy. This schema MAPS the table; DDL
 * authority lives in migration 0087.
 */
export const agentNavPersonaDefaults = sqliteTable("agent_nav_persona_defaults", {
  persona: text("persona").primaryKey(),
  presetKey: text("preset_key").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
  updatedBy: text("updated_by").notNull(),
});
