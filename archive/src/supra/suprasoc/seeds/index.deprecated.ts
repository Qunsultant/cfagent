// superseded-by: src/supra/suprasoc/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraSoc (referral program) seed set (#7951): 1 referral rule + 4 referral code rules.
 * Row data lives once in the spine seed areas
 * (`src/supra/suprareg/core/seedRows.ts`, smart-seeded by the
 * suprareg-seeds handler); this module is the capability
 * registration + derived slice, never a second copy. Moving the
 * rows physically into this folder is the seedRows owner"s slice
 * (contested file, outside this scope).
 */
import { SPINE_SEED_AREAS } from "@supra/reg/seeding";

export interface SeedAreaCount { name: string; table: string; expected: number; }

const AREA_NAMES: readonly string[] = ["referralRules", "referralCodeRules"];
export const SEED_AREAS: readonly SeedAreaCount[] = SPINE_SEED_AREAS
  .filter((a) => AREA_NAMES.includes(a.name))
  .map((a) => ({ name: a.name, table: a.table, expected: a.rows.length }));
export const SEED_ROWS = SPINE_SEED_AREAS.filter((a) => AREA_NAMES.includes(a.name));

/** #7951 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprasoc-seeds",
  owner: "suprasoc",
  dependencies: ["suprareg"],
  version: 1,
} as const;
