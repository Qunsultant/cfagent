/**
 * Issue #7523 — SupraTap seed files (supratap-SW-1): the ONE canonical lists
 * the SupraFlo seeding job reads and the door, the MCP command, and
 * the feed dropdowns read — one list per area, no second shape.
 *
 * - `providers.ts`: the five owner-set data providers.
 * - `capabilityRoutes.ts`: the five capability routes.
 * - `feedJobs.ts`: the 13 feed jobs that exist + the 15 retired
 *   fixed-universe quotes jobs and their alias map.
 */
export * from "./providers";
export * from "./capabilityRoutes";
export * from "./feedJobs";
