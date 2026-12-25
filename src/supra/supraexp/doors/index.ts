/**
 * SupraExp doors — the experience boundary (#8514).
 * SupraExp owns every experience, including sign-in outcome and
 * return-target vocabulary. SupraSec (server) consumes these doors;
 * browser code imports them without any server barrel, so no
 * node:async_hooks / AsyncLocalStorage can enter the client graph.
 * Outside code imports SupraExp only through @supra/exp or the
 * narrow @supra/exp/doors entry (server-safe, no Fluent seam).
 */
export * from "./authOutcome";
export * from "./returnTarget";
export const SUPRAEXP_DOORS = ["authOutcome", "returnTarget"] as const;
