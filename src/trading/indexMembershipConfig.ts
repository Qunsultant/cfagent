/**
 * Issue #8328 — index-membership configuration leaf: pure data split out
 * of indexMembership.ts so config consumers (feedJobConfig) and the
 * browser bundle (via src/trading/client.ts) can read these tables
 * without importing the membership adapters — and through them the
 * trading server barrel / node:async_hooks. indexMembership.ts
 * re-exports everything here, so existing consumers keep their path.
 */
import type { SectorId } from "../supra/suprareg/catalogue/sectors";
import type { NasdaqExchange } from "@supra/tap";

export interface IndexMember {
  symbol: string;
  name?: string;
  sector?: string;
  exchange?: NasdaqExchange;
}

/**
 * Indexes this port serves. `sp100` is the S&P 100 (100 names).
 * #2962 adds `sp400`, `russell3000`, and the 11 `sector-*` keys.
 * #5956 adds `tech`, `etf`, `lev_etf` — the three screener
 * universes with no published component table or holdings file,
 * served by the listings-derived adapter below (selectors over
 * the live listings directory, stored as index lists).
 */
export type IndexId =
  | "dow"
  | "sp500"
  | "sp100"
  | "nasdaq100"
  | "russell2000"
  | "russell1000"
  | "sp400"
  | "russell3000"
  | "tech"
  | "etf"
  | "lev_etf"
  | SectorId;

/** Default freshness budgets: ETF files refresh daily, Wikipedia weekly. */
export const DEFAULT_MAX_AGE_DAYS: Record<"wikipedia" | "holdings", number> = {
  wikipedia: 10,
  holdings: 3,
};

/**
 * Issue #7358 — the per-index minimum member count: a snapshot
 * below this floor is a partial parse, never a full membership,
 * and the producer refuses to store it (see
 * produceIndexListSnapshot). Floors sit at half the index's
 * expected membership: a legitimate membership never halves
 * overnight (indices change members gradually), while a
 * truncated parse — the 25-row Nasdaq-100 snapshot this issue
 * froze on — falls well below. Sectors and listings-derived
 * indices vary too widely for a half-rule, so they carry a
 * low floor (10) that only refuses a plainly broken fetch.
 * File default only: the feed-job config overrides per index
 * (`feedJob:minMembers:<index>`, env > D1 row > this table).
 */
export const INDEX_MIN_MEMBERS: Record<IndexId, number> = {
  dow: 15,
  sp500: 250,
  sp100: 50,
  nasdaq100: 50,
  sp400: 200,
  russell2000: 1000,
  russell1000: 500,
  russell3000: 1500,
  tech: 10,
  etf: 10,
  lev_etf: 10,
  "sector-energy": 10,
  "sector-materials": 10,
  "sector-industrials": 10,
  "sector-consumer-discretionary": 10,
  "sector-consumer-staples": 10,
  "sector-health-care": 10,
  "sector-financials": 10,
  "sector-information-technology": 10,
  "sector-communication-services": 10,
  "sector-utilities": 10,
  "sector-real-estate": 10,
};

export interface WikipediaLayout {
  page: string;
  symbolCol: number;
  nameCol: number;
  sectorCol: number;
  exchangeCol: number | null;
}

/**
 * Verified against the live pages 2026-10-27 (column layouts, not
 * guessed): Dow's table is Company | Exchange | Symbol | ISIN |
 * Sector; S&P 500 is Symbol | Security | GICS Sector | …; S&P 100 is
 * Symbol | Name | Sector; Nasdaq-100 lives on its own list page as
 * Ticker | Company | ISIN | ICB Industry | …. No exchange column
 * exists on the S&P 500 / S&P 100 / Nasdaq-100 tables.
 * #2962, verified 2026-11-03: S&P 400 is Symbol | Security | GICS
 * Sector | GICS Sub-Industry | Headquarters Location | SEC
 * filings — the S&P 500 layout, so it shares its columns.
 */
export const WIKIPEDIA_LAYOUTS: Record<
  "dow" | "sp500" | "sp100" | "nasdaq100" | "sp400",
  WikipediaLayout
> = {
  dow: {
    page: "List_of_Dow_Jones_Industrial_Average_companies",
    symbolCol: 2,
    nameCol: 0,
    sectorCol: 4,
    exchangeCol: 1,
  },
  sp500: {
    page: "List_of_S%26P_500_companies",
    symbolCol: 0,
    nameCol: 1,
    sectorCol: 2,
    exchangeCol: null,
  },
  sp100: {
    page: "S%26P_100",
    symbolCol: 0,
    nameCol: 1,
    sectorCol: 2,
    exchangeCol: null,
  },
  nasdaq100: {
    page: "List_of_NASDAQ-100_companies",
    symbolCol: 0,
    nameCol: 1,
    sectorCol: 3,
    exchangeCol: null,
  },
  sp400: {
    page: "List_of_S%26P_400_companies",
    symbolCol: 0,
    nameCol: 1,
    sectorCol: 2,
    exchangeCol: null,
  },
};

/**
 * ETF ticker per index for the holdings adapter (primary + cross-checks).
 * `russell3000` is deliberately absent: it is not a single fund but
 * the IWB + IWM union (see the adapter below), and mapping it to
 * IWV would mislabel the cross-check as the primary.
 */
export const HOLDINGS_ETF_BY_INDEX: Record<
  Exclude<IndexId, "russell3000" | "tech" | "etf" | "lev_etf">,
  string
> = {
  dow: "DIA",
  sp500: "SPY",
  sp100: "OEF",
  nasdaq100: "QQQ",
  russell2000: "IWM",
  russell1000: "IWB",
  sp400: "MDY",
  "sector-energy": "XLE",
  "sector-materials": "XLB",
  "sector-industrials": "XLI",
  "sector-consumer-discretionary": "XLY",
  "sector-consumer-staples": "XLP",
  "sector-health-care": "XLV",
  "sector-financials": "XLF",
  "sector-information-technology": "XLK",
  "sector-communication-services": "XLC",
  "sector-utilities": "XLU",
  "sector-real-estate": "XLRE",
};
