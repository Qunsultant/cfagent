// superseded-by: src/supra/suprapay/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraPay seed set (#7951): the price-gate seed prices —
 * PROPOSED_SEED_PRICES, 7 catalogue families
 * (`src/data/priceCataloguePorts.ts`, ensure-seeded into
 * `agent_price_catalogue` by the D1 price adapter; proposed,
 * never chargeable until approved). One definition; this module
 * registers and count-verifies, never copies.
 */
import { PROPOSED_SEED_PRICES } from "../../../data/priceCataloguePorts";

export { PROPOSED_SEED_PRICES } from "../../../data/priceCataloguePorts";

export interface SeedAreaCount { name: string; table: string; expected: number; }

export const SEED_AREAS: readonly SeedAreaCount[] = [
  { name: "seedPrices", table: "agent_price_catalogue", expected: Object.keys(PROPOSED_SEED_PRICES).length },
];

/** #7951 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprapay-seeds",
  owner: "suprapay",
  dependencies: ["suprareg"],
  version: 1,
} as const;
