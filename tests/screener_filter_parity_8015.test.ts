/**
 * Issue #8015 — filter vocabulary parity pin.
 *
 * The client criteria panels are generated from one field
 * definition (src/supra/suprares/components/screenerFilterFields.ts);
 * the server vocabulary is the zod field sets in
 * src/trading/screeningSchemas.ts. This pin proves client fields ==
 * server fields — count AND names — for both asset classes, so a
 * field added server-side fails here until its generated-form
 * descriptor lands, and a descriptor for a removed field fails too.
 * It also round-trips a full 29-field filter through panel state
 * for both asset classes (preset load/save identity).
 */
import { describe, it, expect } from "vitest";
import {
  optionScreenerFilterFields,
  stockScreenerFilterFields,
} from "../src/trading";
import {
  OPTION_FILTER_FIELDS,
  STOCK_FILTER_FIELDS,
} from "../src/supra/suprares/components/screenerFilterFields";
import {
  stockCriteriaToFilter,
  stockFilterToCriteria,
} from "../src/client/StockCriteriaPanel";
import {
  optionsCriteriaToFilter,
  optionsFilterToCriteria,
} from "../src/client/OptionsCriteriaPanel";
import type { OptionScreenerFilter, StockScreenerFilter } from "../src/types";

describe("Issue #8015 — client fields == server fields", () => {
  it("stock: descriptor keys equal the server zod field keys (29)", () => {
    const client = STOCK_FILTER_FIELDS.map((f) => f.key).sort();
    const server = Object.keys(stockScreenerFilterFields).sort();
    expect(server).toHaveLength(29);
    expect(client).toEqual(server);
  });

  it("options: descriptor keys equal the server zod field keys (29)", () => {
    const client = OPTION_FILTER_FIELDS.map((f) => f.key).sort();
    const server = Object.keys(optionScreenerFilterFields).sort();
    expect(server).toHaveLength(29);
    expect(client).toEqual(server);
  });

  it("every descriptor carries a label and hint for its generated row", () => {
    for (const field of [...STOCK_FILTER_FIELDS, ...OPTION_FILTER_FIELDS]) {
      expect(field.label.length, field.key).toBeGreaterThan(0);
      expect(field.hint.length, field.key).toBeGreaterThan(0);
      if (field.kind === "select" || field.kind === "boolean") {
        expect(field.options?.length, field.key).toBeGreaterThan(1);
      }
    }
  });
});

describe("Issue #8015 — full-filter preset round-trip through panel state", () => {
  it("stock: all 29 fields survive load -> save", () => {
    const full: StockScreenerFilter = {
      sector: "Technology",
      minPrice: 10,
      maxPrice: 500,
      exchange: "NASDAQ",
      minMarketCap: 10_000_000_000,
      maxPeRatio: 25,
      maxRsi: 70,
      minRsi: 30,
      maxPercentB: 0.9,
      minPercentB: 0.1,
      requireSqueezeGate: true,
      requireAboveAnchoredVwap: true,
      minAtrPct: 1.5,
      maxAtrPct: 6,
      regimeFilter: "UP",
      minCompositeBiasScore: 0.25,
      requireNoRecentDeathCross: true,
      requireOrbBreakout: false,
      minAbsGapPct: 2,
      requirePreMarketMomentumGap: true,
      gainersOnly: true,
      losersOnly: false,
      rsiFilter: "oversold",
      momentum: "bullish_breakout",
      gainersLosers: "gainers",
      minVolume: 100000,
      search: "app",
      limit: 50,
      universe: "NASDAQ100",
    };
    expect(Object.keys(full)).toHaveLength(29);
    expect(stockCriteriaToFilter(stockFilterToCriteria(full))).toEqual(full);
  });

  it("options: all 29 fields survive load -> save", () => {
    const full: OptionScreenerFilter = {
      underlyingSymbols: ["AAPL", "MSFT"],
      maxUnderlyings: 10,
      sector: "Technology",
      contractType: "CALL",
      minVolume: 100,
      minOpenInterest: 500,
      maxSpreadPct: 5,
      maxQuoteAgeSeconds: 900,
      minDelta: 0.2,
      maxDelta: 0.8,
      minGamma: 0.01,
      maxGamma: 0.1,
      minTheta: -0.05,
      maxTheta: -0.01,
      minVega: 0.05,
      maxVega: 0.5,
      minRho: 0.01,
      maxRho: 0.2,
      minPrice: 0.5,
      maxPrice: 5,
      minImpliedVolatility: 0.25,
      maxImpliedVolatility: 0.6,
      minDte: 7,
      maxDte: 45,
      expirationDteBands: [{ minDte: 0, maxDte: 30, maxExpirations: 2 }],
      moneyness: "OTM",
      maxStrikeDistancePct: 10,
      limit: 100,
      sortBy: "iv",
    };
    expect(Object.keys(full)).toHaveLength(29);
    expect(optionsCriteriaToFilter(optionsFilterToCriteria(full))).toEqual(full);
  });
});
