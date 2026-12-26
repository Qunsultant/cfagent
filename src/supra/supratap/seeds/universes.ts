/**
 * #7827 item 1 / #7956 — the ONE universe definition list (SupraTap
 * seeds): indices + sectors together in one picker, kind/source in
 * metadata. Census from code (IndexId, 2026-12-18): 22 universes =
 * 8 indices + 3 listings-derived + 11 GICS sectors. A universe is a
 * run input, never baked into a job name/definition. Derived
 * projections (never copies): INDEX_MIN_MEMBERS, SECTOR_IDS/GICS/SPDR,
 * INDEX_DISPLAY_LABELS, SupraReg catalogue universe/index/sector
 * pickers, vocabulary universe/sector axes, trading screener
 * universes (the `screener` subset + the ALL shard plan, which is
 * not a universe), copilot index presets (alias → id).
 * This module imports nothing (leaf) so sectorIds can re-export it
 * without the #6793 cycle.
 */
export type UniverseKind = "index" | "sector" | "listings-derived";
export type UniverseSource = "wikipedia" | "holdings" | "listings";

export interface UniverseDefinition {
  id: string;
  /** Feed display label; absent = honest raw-id fallback (never invented). */
  label?: string;
  /** Picker/vocabulary label (every universe is named in a picker). */
  pickerLabel: string;
  kind: UniverseKind;
  source: UniverseSource;
  /** Partial-parse floor (#7358). */
  minMembers: number;
  /** Historical submitted spelling (`NASDAQ100`); absent for sectors. */
  alias?: string;
  /** Screener family: resolvable by a single screener run. */
  screener?: boolean;
  /** Screener family only: what the selector selects. */
  description?: string;
  /** Sector only: GICS name + Select Sector SPDR cross-check ticker. */
  gicsName?: string;
  spdrEtf?: string;
}

const idx = (
  id: string,
  label: string | undefined,
  pickerLabel: string,
  alias: string,
  source: UniverseSource,
  minMembers: number,
  screener?: { description: string },
): UniverseDefinition => ({
  id,
  label,
  pickerLabel,
  alias,
  kind: source === "listings" ? "listings-derived" : "index",
  source,
  minMembers,
  ...(screener ? { screener: true, description: screener.description } : {}),
});
const sector = (slug: string, gicsName: string, spdrEtf: string): UniverseDefinition => ({
  id: `sector-${slug}`,
  label: gicsName,
  pickerLabel: gicsName,
  kind: "sector",
  source: "wikipedia",
  minMembers: 10,
  gicsName,
  spdrEtf,
});

export const UNIVERSE_DEFINITIONS: readonly UniverseDefinition[] = [
  idx("nasdaq100", "Nasdaq-100", "Nasdaq-100", "NASDAQ100", "wikipedia", 50, {
    description: "Top 100 Nasdaq listings by market cap",
  }),
  idx("sp100", "S&P 100", "S&P 100", "SP100", "wikipedia", 50, {
    description: "Top 100 US listings by market cap (mega-cap)",
  }),
  idx("sp500", "S&P 500", "S&P 500", "SP500", "wikipedia", 250, {
    description: "Top 500 US listings by market cap",
  }),
  idx("russell2000", undefined, "Russell 2000", "RUSSELL2000", "holdings", 1000, {
    description: "US small-caps: market-cap ranks 1001–3000",
  }),
  idx("russell1000", undefined, "Russell 1000", "RUSSELL1000", "holdings", 500),
  idx("russell3000", undefined, "Russell 3000", "RUSSELL3000", "holdings", 1500),
  idx("etf", undefined, "ETFs", "ETF", "listings", 10, { description: "Exchange traded funds" }),
  idx("lev_etf", undefined, "Leveraged ETFs", "LEV_ETF", "listings", 10, {
    description: "2x/3x leveraged index, sector, and vol products",
  }),
  idx("dow", "Dow Jones Industrial Average", "Dow Jones", "DOW", "wikipedia", 15),
  idx("sp400", "S&P MidCap 400", "S&P 400", "SP400", "wikipedia", 200),
  idx("tech", undefined, "Technology (listings)", "TECH_LIST", "listings", 10),
  sector("energy", "Energy", "XLE"),
  sector("materials", "Materials", "XLB"),
  sector("industrials", "Industrials", "XLI"),
  sector("consumer-discretionary", "Consumer Discretionary", "XLY"),
  sector("consumer-staples", "Consumer Staples", "XLP"),
  sector("health-care", "Health Care", "XLV"),
  sector("financials", "Financials", "XLF"),
  sector("information-technology", "Information Technology", "XLK"),
  sector("communication-services", "Communication Services", "XLC"),
  sector("utilities", "Utilities", "XLU"),
  sector("real-estate", "Real Estate", "XLRE"),
];

export const SECTOR_DEFINITIONS: readonly UniverseDefinition[] = UNIVERSE_DEFINITIONS.filter(
  (d) => d.kind === "sector",
);

/** Screener-resolvable universes, canonical order. */
export const SCREENER_UNIVERSE_DEFINITIONS: readonly UniverseDefinition[] =
  UNIVERSE_DEFINITIONS.filter((d) => d.screener);

/** Screener-resolvable universe slugs + the ALL shard plan (#7827). */
export type ScreenerUniverseSlug =
  "nasdaq100" | "sp100" | "sp500" | "russell2000" | "etf" | "lev_etf" | "all";
/** GICS sector slugs, GICS code order (#7827). */
export type SectorSlug =
  | "energy"
  | "materials"
  | "industrials"
  | "consumer-discretionary"
  | "consumer-staples"
  | "health-care"
  | "financials"
  | "information-technology"
  | "communication-services"
  | "utilities"
  | "real-estate";

/** The ALL shard-plan spelling — a plan over universes, not a universe. */
export const ALL_UNIVERSES_SHARD_PLAN = "ALL" as const;
