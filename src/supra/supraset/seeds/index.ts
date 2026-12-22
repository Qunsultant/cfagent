/**
 * supraset seed definitions home (standard structure
 * src/supra/<capability>/{core,ports,adapters,doors,seeds,index.ts}).
 * Declarative definitions live here; the one seeding engine is
 * suprareg/seeding/. No seed rows are defined by #7743 — this
 * completes the standard folder so definitions have their home.
 */
export const SEED_DEFINITIONS: readonly never[] = [];

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supraset-seeds",
  owner: "supraset",
  dependencies: ["suprareg"],
  version: 1,
} as const;
