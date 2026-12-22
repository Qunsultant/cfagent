/**
 * SupraReg seeding — legacy data transforms (#7827 item 2).
 * The executor's SQL lives in the data foundation adapter home
 * (`src/data/legacySeedTransforms.ts`, the seedRowStores
 * precedent: suprareg carries no inline SQL); this module is
 * the seeding home's one re-export, never a copy.
 */
export * from "../../../data/legacySeedTransforms";
