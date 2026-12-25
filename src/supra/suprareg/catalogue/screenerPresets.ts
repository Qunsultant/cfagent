/**
 * Issue #8015 — default screener preset set, declared ONCE here in
 * the SupraReg catalogue (Venus preset design, 2026-12-20). These
 * definitions are seeded into the ONE D1 preset ledger
 * (mas_screener_presets) as scope='system' rows; users run them
 * as-is or clone them into scope='user' rows (cloned_from = the
 * system id) and customize the clone. Criteria use the same filter
 * definition as user presets and runs (the strict parsers in
 * src/trading/screeningSchemas.ts) — no parallel vocabulary.
 *
 * Ids are stable (`system:<slug>`): reseeding upserts by id, so
 * editing a definition here updates the system row in place and
 * never touches user clones.
 */
export interface DefaultScreenerPreset {
  id: string;
  name: string;
  assetClass: "stocks" | "options";
  criteria: Record<string, unknown>;
}

export const DEFAULT_SCREENER_PRESETS: readonly DefaultScreenerPreset[] = [
  {
    id: "system:stocks-liquid-momentum",
    name: "Liquid momentum (default)",
    assetClass: "stocks",
    criteria: {
      minPrice: 10,
      minVolume: 1000000,
      minMarketCap: 2000000000,
      momentum: "bullish_breakout",
      limit: 50,
    },
  },
  {
    id: "system:stocks-oversold-reversal",
    name: "Oversold reversal (default)",
    assetClass: "stocks",
    criteria: {
      minPrice: 5,
      minVolume: 500000,
      rsiFilter: "oversold",
      maxRsi: 35,
      requireNoRecentDeathCross: true,
      limit: 50,
    },
  },
  {
    id: "system:stocks-quality-value",
    name: "Quality value (default)",
    assetClass: "stocks",
    criteria: {
      minPrice: 10,
      minVolume: 500000,
      minMarketCap: 10000000000,
      maxPeRatio: 20,
      limit: 50,
    },
  },
  {
    id: "system:options-liquid-calls",
    name: "Liquid calls (default)",
    assetClass: "options",
    criteria: {
      contractType: "CALL",
      minVolume: 100,
      minOpenInterest: 500,
      maxSpreadPct: 10,
      minDte: 14,
      maxDte: 60,
      moneyness: "ATM",
    },
  },
  {
    id: "system:options-liquid-puts",
    name: "Liquid puts (default)",
    assetClass: "options",
    criteria: {
      contractType: "PUT",
      minVolume: 100,
      minOpenInterest: 500,
      maxSpreadPct: 10,
      minDte: 14,
      maxDte: 60,
      moneyness: "ATM",
    },
  },
  {
    id: "system:options-high-iv-premium",
    name: "High IV premium (default)",
    assetClass: "options",
    criteria: {
      contractType: "BOTH",
      minVolume: 50,
      minOpenInterest: 250,
      minImpliedVolatility: 0.5,
      minDte: 21,
      maxDte: 45,
    },
  },
];
