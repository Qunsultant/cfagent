/**
 * SupraRec public surface — the barrel, only importable entry.
 * Consumers import via the @supra/rec alias; no deep imports (SW-45).
 * Identity export is the #7631 directory-structure marker.
 */
export * from "./core/seedingRunRecord";
export { SUPRAREC_IDENTITY } from "./core/identity";
