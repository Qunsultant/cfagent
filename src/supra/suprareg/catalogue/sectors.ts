/**
 * Issue #7743 — catalogue: sector picker. Issue #8016: the one sector
 * definition — the 11 GICS sectors in GICS code order (10, 15, 20, 25,
 * 30, 35, 40, 45, 50, 55, 60) with their real GICS labels. The sector
 * leaf (src/data/sectorIds.ts), the server vocabulary sector axis and
 * the client pickers all derive from this list; the `sector-<slug>`
 * stored spelling is derived from the id, never restated.
 */
import { picker } from "./types";

export const SECTORS = [
  picker("sector", "energy", "Energy", "GICS sector Energy.", "sector", 1),
  picker("sector", "materials", "Materials", "GICS sector Materials.", "sector", 2),
  picker("sector", "industrials", "Industrials", "GICS sector Industrials.", "sector", 3),
  picker("sector", "consumer-discretionary", "Consumer Discretionary", "GICS sector Consumer Discretionary.", "sector", 4),
  picker("sector", "consumer-staples", "Consumer Staples", "GICS sector Consumer Staples.", "sector", 5),
  picker("sector", "health-care", "Health Care", "GICS sector Health Care.", "sector", 6),
  picker("sector", "financials", "Financials", "GICS sector Financials.", "sector", 7),
  picker("sector", "information-technology", "Information Technology", "GICS sector Information Technology.", "sector", 8),
  picker("sector", "communication-services", "Communication Services", "GICS sector Communication Services.", "sector", 9),
  picker("sector", "utilities", "Utilities", "GICS sector Utilities.", "sector", 10),
  picker("sector", "real-estate", "Real Estate", "GICS sector Real Estate.", "sector", 11),
] as const;

export type SectorSlug = (typeof SECTORS)[number]["id"];

/** Stored sector-list spelling (`sector-<slug>`), derived from the id. */
export type SectorId = `sector-${SectorSlug}`;

/** All sector keys, in GICS code order. */
export const SECTOR_IDS: SectorId[] = SECTORS.map(
  (sector) => `sector-${sector.id}` as SectorId,
);

/** Wikipedia GICS Sector cell value per sector key. */
export const SECTOR_GICS_NAME: Record<SectorId, string> = Object.fromEntries(
  SECTORS.map((sector) => [`sector-${sector.id}`, sector.shortName]),
) as Record<SectorId, string>;
