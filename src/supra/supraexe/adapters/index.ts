/**
 * SupraExe adapters — empty by design (issue #7631 structure). Capability
 * code converges here; until then this module declares the boundary
 * and exports nothing else. Outside code imports SupraExe only through
 * the @supra/exe barrel.
 */
export const SUPRAEXE_ADAPTERS = [] as const;
export * from "./d1LadderStateAdapter";
