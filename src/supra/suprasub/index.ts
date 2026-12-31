/**
 * SupraSub public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprasub/).
 *
 * Owner: FinHub (CFO). Structure created 2026-12-15 so every
 * capability has its folder defined (owner directive);
 * implementation lands with the owning lane's slices.
 * Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export { registerSupraSubCommercialRoutes } from "./doors/commercialRoutes"; // #7388 Phase B batch 1
export { SUPRASUB_COMMERCIAL_ROUTE_IDS } from "./doors/commercialRoutes";
export { SUPRASUB_IDENTITY } from "./core/identity";
/** Seed areas (#7951): SupraReg seeding consumes through the barrel only. */
export { SEED_AREAS as SUPRASUB_SEED_AREAS } from "./seeds/index";
/** Tier-plan seed definitions (#7954): SupraReg picker derives through the barrel only. */
export { TIER_PLAN_DEFINITIONS, type TierPlanSeedDefinition } from "./seeds/tierPlans";
