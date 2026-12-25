/**
 * Issue #8208 (#7948) — SupraFlo seed definitions home.
 *
 * Seed definitions live in the owning capability's `seeds/` folder and
 * travel with it; SupraReg owns the one seeding engine and the
 * build-time generated seed index, SupraFlo executes seeding (R2) as
 * just another job. `catalogueDefinitions.ts` carries the
 * job-definition seed rows derived from the file-based catalogues —
 * the rows the seeding job writes into D1, verified by count.
 */
export * from "./catalogueDefinitions";

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supraflo-seeds",
  owner: "supraflo",
  dependencies: ["suprareg"],
  version: 1,
} as const;
