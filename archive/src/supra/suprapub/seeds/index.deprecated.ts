// superseded-by: src/supra/suprapub/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraPub seed set (#7827 item 1): deliver-family job definitions
 * (built in ../jobs.ts, seeded as part of the definitions area).
 */
export * from "../jobs";

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprapub-seeds",
  owner: "suprapub",
  dependencies: ["suprareg"],
  version: 1,
} as const;
