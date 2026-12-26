/**
 * SupraPod seed set (#7827 item 1): the migration job definition
 * (structure-only migrations; seeding transforms legacy data).
 */
// migrationJob archived on main (deprecated); registration only.

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprapod-seeds",
  owner: "suprapod",
  dependencies: ["suprareg"],
  version: 1,
} as const;
