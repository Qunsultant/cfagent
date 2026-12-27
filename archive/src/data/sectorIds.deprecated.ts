// superseded-by: src/data/sectorIds.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * DEPRECATED — superseded by src/supra/suprareg/catalogue/sectors.ts (issue #8016, 2026-12-20).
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
 * #7827 item 1: definitions moved to the SupraTap universe seed
 * (itself a leaf, imports nothing); this file only derives.
 */

import { SECTOR_DEFINITIONS } from "../supra/supratap/seeds/universes";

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
/** #7827 item 1 — derived from the one universe definition list. */
export const SECTOR_IDS: SectorId[] = SECTOR_DEFINITIONS.map(
  (d) => d.id as SectorId,
);

/** Wikipedia GICS Sector cell value per sector key (#2962). */
/** #7827 item 1 — derived from the one universe definition list. */
export const SECTOR_GICS_NAME: Record<SectorId, string> = Object.fromEntries(
  SECTOR_DEFINITIONS.map((d) => [d.id, d.gicsName]),
) as Record<SectorId, string>;
