/**
 * @deprecated (gitops section 22) — superseded-by: src/supra/suprares/doors/screenerA2aDoors.ts
 * Retired in #8721 first slice: this file was a 2-line re-export shell;
 * production callers already import the SupraRes doors directly
 * (src/agents/screenerAgent.ts), remaining test imports repointed in
 * the same PR. Zero callers both ways; retained path-mirrored for
 * audit only. Do not import.
 */
/** Thin screener agent shell (#5828): delegates only. All logic lives in SupraRes doors. */
export * from "../supra/suprares/doors/screenerA2aDoors";
