/**
 * SupraWho public surface — the barrel, only importable entry.
 * Consumers import via the @supra/who alias; no deep imports (SW-45).
 * Identity export is the #7631 directory-structure marker.
 */
export * from "./core/seedingAccess";
export { SUPRAWHO_IDENTITY } from "./core/identity";
