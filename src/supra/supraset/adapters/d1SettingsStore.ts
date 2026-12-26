/**
 * SupraSet (#7627) — D1 settings store adapter.
 *
 * Binds the settings store port to the D1 settings store Worker
 * routes already use (`agent_mcp_settings` through
 * `createD1McpStore`, scoped to the authenticated user) — the
 * same store the pipeline/quota policy routes write today, so
 * the V2 doors and the panels govern the same stored values.
 * No second store, no data migration.
 */
import type { AnyD1Database } from "drizzle-orm/d1";
import { createD1McpStore } from "../../../data/d1McpStore";
import type { SupraSetSettingsStore } from "../ports/settingsStore";

export function createSupraSetSettingsStore(
  db: AnyD1Database,
): SupraSetSettingsStore {
  const store = createD1McpStore(db);
  return {
    listSettings: (scopeId) => store.listSettings(scopeId),
    getSetting: (scopeId, key) => store.getSetting(scopeId, key),
    setSetting: (scopeId, key, value, options) =>
      store.setSetting(scopeId, key, value, options),
  };
}
