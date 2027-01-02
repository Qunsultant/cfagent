/**
 * SupraRev public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprarev/).
 *
 * Owner: FinHub (CFO). Structure created 2026-12-15 so every
 * capability has its folder defined (owner directive);
 * implementation lands with the owning lane's slices.
 * Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export { registerSupraRevCommercialRoutes } from "./doors/commercialRoutes"; // #7388 Phase B batch 1
export { SUPRAREV_IDENTITY } from "./core/identity";

// FinHub residency (#7665 slice 2): owned finance logic resident
// here; consumers import the barrel only.
export * from "./config/adsRevenueModes";
export * from "./core/cfpayMonetization";
export * from "./core/nativeMonetization";
