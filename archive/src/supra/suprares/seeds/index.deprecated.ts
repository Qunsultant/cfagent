// superseded-by: src/supra/suprares/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraRes seed set (#7827 item 1): 99 file definitions
 * (indicators/patterns/signals/strategies) from assets/ — the one
 * strategy/pattern home. Screener surface untouched: definitions
 * are data, loaded to D1 through the catalog load path.
 */
export * from "./definitions";
export * from "./researchServices";
export * from "./setups";

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprares-seeds",
  owner: "suprares",
  dependencies: ["suprareg"],
  version: 1,
} as const;
