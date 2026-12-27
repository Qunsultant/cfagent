// superseded-by: src/supra/supramkt/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraMkt seed set (#7951): marketplace reference seed rows —
 * marketplaceSeedData (`src/data/marketplacePorts.ts`): 5
 * categories + 4 external ads + 2 ads, seed-if-empty into the
 * mas_* tables by the D1/DO/in-memory adapters. One definition;
 * this module registers and count-verifies, never copies.
 */
import { marketplaceSeedData } from "../../../data/marketplacePorts";

export { marketplaceSeedData } from "../../../data/marketplacePorts";

export interface SeedAreaCount { name: string; table: string; expected: number; }

const seed = marketplaceSeedData("1970-01-01T00:00:00.000Z");
export const SEED_AREAS: readonly SeedAreaCount[] = [
  { name: "marketplaceCategories", table: "mas_categories", expected: seed.categories.length },
  { name: "marketplaceExternalAds", table: "mas_external_ads", expected: seed.externalAds.length },
  { name: "marketplaceAds", table: "mas_ads", expected: seed.ads.length },
];

/** #7951 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supramkt-seeds",
  owner: "supramkt",
  dependencies: ["suprareg"],
  version: 1,
} as const;
