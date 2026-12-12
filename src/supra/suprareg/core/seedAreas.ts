/**
 * Issue #7523 — SupraReg seed areas: the seed files are registered
 * here, one logical name per seed area (supratap-SW-1). The seeding job
 * reads the areas from this registry — one list, no second shape —
 * and the inventory doc (`docs/architecture/data/seeding-inventory.md`)
 * enumerates the same areas with their verified tables and rows.
 */
export interface SeedArea {
  /** The logical name SupraReg registers for this area. */
  name: "providers" | "capabilityRoutes" | "feedJobs" | "seedingJob";
  /** The seed file that lists the area's rows. */
  seedFile: string;
  /** The D1 table the area's rows land in. */
  table: string;
  /** The rows the area seeds (verified at build; the inventory doc carries the actuals). */
  rows: number;
}

export const SEED_AREAS: readonly SeedArea[] = [
  {
    name: "providers",
    seedFile: "src/supra/supratap/seeds/providers.ts",
    table: "agent_data_providers",
    rows: 5,
  },
  {
    name: "capabilityRoutes",
    seedFile: "src/supra/supratap/seeds/capabilityRoutes.ts",
    table: "agent_data_provider_routes",
    rows: 5,
  },
  {
    name: "feedJobs",
    seedFile: "src/supra/supratap/seeds/feedJobs.ts",
    table: "job_pipeline_definitions",
    rows: 13,
  },
  {
    name: "seedingJob",
    seedFile: "src/supra/supraflo/core/seeding/seedingJob.ts",
    table: "job_pipeline_definitions",
    rows: 1,
  },
];

/** The seed areas' logical names, in seeding order. */
export const SEED_AREA_NAMES: readonly SeedArea["name"][] = SEED_AREAS.map(
  (a) => a.name,
);
