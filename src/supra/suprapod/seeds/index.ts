/**
 * SupraPod seed set (#7827 item 1): the migration job definition
 * (structure-only migrations; seeding transforms legacy data).
 */
export { buildMigrationJobDefinition, MIGRATION_JOB_ID } from "../core/migrationJob";

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprapod-seeds",
  owner: "suprapod",
  dependencies: ["suprareg"],
  version: 1,
} as const;
