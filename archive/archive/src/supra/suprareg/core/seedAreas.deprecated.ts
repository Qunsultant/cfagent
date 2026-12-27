// superseded-by: docs/supra/suprareg.md (#8070 archive absorption, Joint-Successors #8763)
/**
 * @deprecated Superseded by the generated seed index
 * (src/supra/suprareg/seeding/seedIndex.generated.ts, consumed via
 * seedIndex.ts orderSeedSets + seedHandlers.ts CAPABILITY_SEED_HANDLERS);
 * this hand-maintained registry had zero consumers and duplicated the
 * index (#7827 item 4). Archived path-mirrored per gitops §22 /
 * deprecation lifecycle; zero callers both ways. Never a fallback.
 */
/**
 * Issue #7523 — SupraReg seed areas: the seed files are registered
 * here, one logical name per seed area (supratap-SW-1). The seeding job
 * reads the areas from this registry — one list, no second shape —
 * and the inventory doc (`docs/architecture/data/seeding-inventory.md`)
 * enumerates the same areas with their verified tables and rows.
 */
export interface SeedArea {
  /** The logical name SupraReg registers for this area. */
  name: "providers" | "capabilityRoutes" | "feedJobs" | "seedingJob" | "spine";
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
    seedFile: "src/supra/suprareg/core/capabilityRoutes.ts",
    table: "agent_data_provider_routes",
    rows: 5,
  },
  {
    name: "spine",
    seedFile: "src/supra/suprareg/core/seedRows.ts",
    table: "tenants/platforms/products/quotas/schedules",
    rows: 38,
  },
  {
    // #7654: the whole catalogue (specs + feed/family/chain +
    // maintenance + seeding + migration), one definitions area.
    name: "feedJobs",
    seedFile: "src/supra/supraflo/core/catalogueDefinitions.ts",
    table: "job_pipeline_definitions",
    rows: 53,
  },
];

/** The seed areas' logical names, in seeding order. */
export const SEED_AREA_NAMES: readonly SeedArea["name"][] = SEED_AREAS.map(
  (a) => a.name,
);
