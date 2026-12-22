/**
 * SupraReg seed set (#7827): spine rows + capability-route
 * registry bindings, registered in the generated seed index and
 * provisioned first (every other seed set depends on suprareg).
 * Row data lives in `core/seedRows.ts` / `core/capabilityRoutes.ts`
 * (one home each); this module is the registration, not a copy.
 */
export { SPINE_SEED_AREAS, type SpineSeedArea, type SeedRowStore } from "../core/seedRows";

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprareg-seeds",
  owner: "suprareg",
  dependencies: [],
  version: 1,
} as const;
