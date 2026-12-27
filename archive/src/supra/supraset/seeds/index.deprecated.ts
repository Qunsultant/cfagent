// superseded-by: src/supra/supraset/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraSet seed set (#7827 item 5): the global-scope settings
 * families' recorded defaults, smart-seeded into the one settings
 * table (`agent_mcp_settings`) with per-row provenance.
 * Derived from the one family contract — never a second defaults
 * list. Caller-scope families are per-login values and are not
 * platform-seeded; their defaults resolve at read time.
 */
import { SUPRASET_SETTING_FAMILIES } from "../core/settingsContract";

/** Global-scope default settings the seeding job smart-seeds. */
export const SUPRASET_GLOBAL_SEED_SETTINGS: ReadonlyArray<{
  key: string;
  value: string;
}> = SUPRASET_SETTING_FAMILIES.filter((f) => f.scope === "global").flatMap(
  (f) =>
    Object.entries(f.defaults).map(([key, value]) => ({ key, value })),
);

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supraset-seeds",
  owner: "supraset",
  dependencies: ["suprareg"],
  version: 1,
} as const;
