// @deprecated superseded-by: src/data/sectorIds.ts (archive census marker, #8290)
/* DEPRECATED — superseded by src/supra/suprareg/catalogue/sectors.ts (issue #8016, 2026-12-20). Redundant duplicate sector vocabulary; surviving home is the SupraReg catalogue. Archived path-mirrored; never import from archive/. */
/**
 * Issue #6733 — the sector vocabulary as a LEAF module: this file
 * imports nothing, so `indexListJob` and `feedJobs` can import the
 * sector keys without pulling in the `../trading` barrel — and,
 * through it, the module cycle that made `SECTOR_IDS` read as
 * undefined at module scope.
 *
 * The cycle (PR #6793, shards 1–3, `TypeError: SECTOR_IDS is not
 * iterable`): the hunt service imports `feedJobs`, which imports
 * `indexListJob`, which spread `SECTOR_IDS` at module scope; the
 * sector keys lived in `indexMembership`, which is reached through
 * the barrel (`indexMembership` → `types` → the barrel → the
 * hunt-report PDF → the hunt view → the hunt service), so the
 * barrel was re-entered mid-evaluation and the keys were still
 * undefined when `indexListJob` (and `feedJobs`) evaluated.
 * (The #4060/#4068 pattern: move the seam to a leaf, re-export
 * from the old home — `indexMembership` re-exports these names,
 * so every existing importer keeps its path.)
 *
 * Home: `src/data/`, not `src/trading/`. The leaf first landed at
 * `src/trading/sectorIds.ts`, but the #290 trading boundary
 * (`tests/trading-boundary.test.ts`) forbids any module outside
 * `src/trading/` from importing a trading-internal path — and the
 * services that need these keys live outside it. The sector keys
 * are vocabulary data (the GICS list, mirrored by the #5515
 * sector axis in `config/vocabulary.json`), so they live with the
 * other data modules in `src/data/`, which the services already
 * import from. `indexMembership` still re-exports them, so the
 * barrel surface is unchanged.
 *
 * This file must stay a leaf: no imports, only the sector
 * vocabulary literals. Do not add an import here.
 */

/** The 11 GICS sectors, keyed `sector-<slug>` (#2962). */
export type SectorId =
  | "sector-energy"
  | "sector-materials"
  | "sector-industrials"
  | "sector-consumer-discretionary"
  | "sector-consumer-staples"
  | "sector-health-care"
  | "sector-financials"
  | "sector-information-technology"
  | "sector-communication-services"
  | "sector-utilities"
  | "sector-real-estate";

/** All sector keys, in GICS code order (10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60). */
export const SECTOR_IDS: SectorId[] = [
  "sector-energy",
  "sector-materials",
  "sector-industrials",
  "sector-consumer-discretionary",
  "sector-consumer-staples",
  "sector-health-care",
  "sector-financials",
  "sector-information-technology",
  "sector-communication-services",
  "sector-utilities",
  "sector-real-estate",
];

/** Wikipedia GICS Sector cell value per sector key (#2962). */
export const SECTOR_GICS_NAME: Record<SectorId, string> = {
  "sector-energy": "Energy",
  "sector-materials": "Materials",
  "sector-industrials": "Industrials",
  "sector-consumer-discretionary": "Consumer Discretionary",
  "sector-consumer-staples": "Consumer Staples",
  "sector-health-care": "Health Care",
  "sector-financials": "Financials",
  "sector-information-technology": "Information Technology",
  "sector-communication-services": "Communication Services",
  "sector-utilities": "Utilities",
  "sector-real-estate": "Real Estate",
};
