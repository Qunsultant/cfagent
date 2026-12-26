/**
 * SupraSet (#7627) — D1 settings store adapter.
 *
 * Binds the settings store port to the D1 settings store Worker
 * routes already use (`agent_mcp_settings` through
 * `createD1McpStore`, scoped to the authenticated user) — the
 * same store the pipeline/quota policy routes write today, so
 * the V2 doors and the panels govern the same stored values.
 * No second store, no data migration.
 *
 * #7827 item 5: smart seeding runs the SupraReg planner/executor
 * (`applySmartSeed`) against this same table's provenance
 * columns; operator writes through `setSetting` are marked
 * operator-modified by the store and preserved.
 */
import type { AnyD1Database } from "drizzle-orm/d1";
// Deep mechanism import: the @supra/reg barrel composes the
// catalogue graph, which cycles back through settings at load.
import { applySmartSeed, seedContentHash } from "@supra/reg/seeding";
import { createD1McpStore } from "../../../data/d1McpStore";
import type { SupraSetSettingsStore } from "../ports/settingsStore";

export function createSupraSetSettingsStore(db: AnyD1Database): SupraSetSettingsStore {
  const store = createD1McpStore(db);
  return {
    listSettings: (scopeId) => store.listSettings(scopeId),
    getSetting: (scopeId, key) => store.getSetting(scopeId, key),
    setSetting: (scopeId, key, value, options) => store.setSetting(scopeId, key, value, options),
    listSettingSeedRows: (scopeId) => store.listSettingSeedRows(scopeId),
    applySeedSettings: (scopeId, desired, seedVersion) =>
      applySmartSeed(
        desired.map((d) => ({ id: d.key, value: d.value })),
        {
          list: async () =>
            (await store.listSettingSeedRows(scopeId)).map((row) => ({
              id: row.key,
              value: row.value,
              hash: seedContentHash(row.value),
              seedHash: row.seedHash,
              operatorModified: row.operatorModified,
            })),
          put: (id, value, hash, version) =>
            store.putSeedSetting(scopeId, id, value, hash, version),
          remove: (id) => store.deleteSetting(scopeId, id),
        },
        seedVersion,
      ),
  };
}
