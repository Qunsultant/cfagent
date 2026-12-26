/**
 * Issue #7523 — SupraTap seed files (supratap-SW-1): the ONE canonical lists
 * the SupraFlo seeding job reads and the door, the MCP command, and
 * the feed dropdowns read — one list per area, no second shape.
 *
 * - `providers.ts`: the nine providers (five selectable seeded to D1).
 * - capability routes: SupraReg registry bindings (@supra/reg, #7654).
 * - `feedJobs.ts`: the 13 feed jobs that exist + the 15 retired
 *   fixed-universe quotes jobs and their alias map.
 */
export * from "./providers";
export * from "./tastytradeConfig";
export * from "./ibkrConfig";
export * from "./feedJobs";
export * from "./universes";

/** #7827 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supratap-seeds",
  owner: "supratap",
  dependencies: ["suprareg"],
  version: 1,
} as const;
