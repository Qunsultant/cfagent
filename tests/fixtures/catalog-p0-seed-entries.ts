/**
 * Issue #6604 (P0, #6593) — the P0 seed payloads: the 5 catalog
 * entries / 5 distinct rules, exactly as the Stock Hub Patterns
 * view's create-entry form sends them to POST /api/catalog/entries.
 *
 * TEST / VERIFICATION DATA ONLY. This file is not a runtime source
 * (no production code imports it) and not a seed script (it writes
 * nothing to D1): entries are created only through the catalog
 * route, reviewed in the UI as drafts, then activated. Values are
 * pinned against the code sources cited per entry (Step 0).
 *
 * Count note (plan §4 criterion 1, verified in collapsed form):
 * 7 named code ids → 5 catalog entries. The 3 dip-rule ids
 * (mean_reversion, rsi_reversal, breakout) collapse to ONE entry,
 * `mean_reversion` (D5(a)); `rsi_reversal` and `breakout` are
 * retired, not entries — any caller passing them gets the named
 * error (criterion 4). See the reconciliation record.
 */
import type { CatalogEntryInput } from "../../src/data/catalogPorts";

/** The 5 P0 seed entries, in seed order. createdAt/updatedAt are stamped by the route. */
export const P0_SEED_ENTRIES: Array<
  Omit<CatalogEntryInput, "createdAt" | "updatedAt">
> = [
  {
    id: "trend_breakout",
    kind: "stock",
    name: "Stock Trend / Breakout",
    status: "draft",
    owner: "cio",
    definition: {
      parameters: [
        { name: "smaPeriod", type: "bars", bounds: { min: 20, max: 200 }, default: 50, version: 1 },
        { name: "volumeAvgDays", type: "bars", bounds: { min: 5, max: 60 }, default: 20, version: 1 },
        { name: "volumeRatioMin", type: "number", bounds: { min: 1, max: 3 }, default: 1.2, version: 1 },
      ],
      dataRequirements: {
        fields: ["close", "volume"],
        barsMinimum: 50,
        timeframe: "1D",
        provider: "yahoo",
        freshness: "daily",
        failClosed: true,
      },
      outputContract: {
        thesis:
          "Price above a rising 50-day SMA with volume above its 20-day average — a momentum breakout setup.",
        outputs: ["bullish_breakout"],
      },
      details: {
        entryKind: "pattern",
        signatureDescription:
          "Price above rising 50-day SMA with volume above its 20-day average.",
        indicators: ["sma50", "volume_ratio", "high_52w_distance"],
        momentum: "bullish_breakout",
        labels: ["bullish_breakout"],
        pairedStrategies: [
          { id: "long_call", status: "active" },
          { id: "call_debit_spread", status: "active" },
          {
            id: "bull_call_spread",
            status: "pending_p2",
            note: "Client-only id in setupCatalog.ts; maps to server call_debit_spread in P2 — do not invent an options id in P0 (D7).",
          },
        ],
        riskNotes: [
          "Breakouts fail — size for the false-breakout case, not the continuation.",
          "Check earnings and catalysts inside the holding window before entry.",
        ],
        source: "src/trading/setupCatalog.ts trend_breakout + src/workflows/stockPatternCatalog.ts",
      },
    },
    gates: { volumeRatioMin: 1.2 },
  },
  {
    id: "pullback_reversion",
    kind: "stock",
    name: "Stock Pullback / Mean Reversion",
    status: "draft",
    owner: "cio",
    definition: {
      parameters: [
        { name: "rsiMax", type: "number", bounds: { min: 10, max: 50 }, default: 30, version: 1 },
      ],
      dataRequirements: {
        fields: ["close", "rsi"],
        barsMinimum: 15,
        timeframe: "1D",
        provider: "yahoo",
        freshness: "daily",
        failClosed: true,
      },
      outputContract: {
        thesis:
          "Price below a falling short-term average but above long-term support; RSI washed out — a possible reversal or rebound after a sharp move.",
        outputs: ["pullback_long"],
      },
      details: {
        entryKind: "pattern",
        signatureDescription:
          "Price below a falling short-term average but above long-term support; RSI washed out.",
        indicators: ["rsi", "sma20_distance", "sma50"],
        pairedStrategies: [
          { id: "cash_secured_put", status: "active" },
          { id: "put_credit_spread", status: "active" },
          { id: "long_call", status: "active" },
        ],
        riskNotes: [
          "Catching a falling knife — the trend is down until it isn't; define the invalidation first.",
          "Mean reversion needs a catalyst or support level, not just an oversold reading.",
        ],
        note: "SMA windows (20/50) are signature-fixed in v1 — only rsiMax is a parameter; they become parameters if P1 promotes them.",
        source: "src/trading/setupCatalog.ts pullback_reversion + src/workflows/stockPatternCatalog.ts",
      },
    },
    gates: { rsiMax: 30 },
  },
  {
    id: "sma_crossover",
    kind: "stock",
    name: "SMA Crossover",
    status: "draft",
    owner: "cio",
    definition: {
      parameters: [
        { name: "fast", type: "bars", bounds: { min: 2, max: 50 }, default: 5, version: 1 },
        { name: "slow", type: "bars", bounds: { min: 5, max: 200 }, default: 20, version: 1 },
      ],
      dataRequirements: {
        fields: ["close"],
        barsMinimum: 20,
        timeframe: "1D",
        provider: "yahoo",
        freshness: "daily",
        failClosed: true,
      },
      outputContract: {
        thesis:
          "Fast SMA crosses above slow SMA (enter long flat); crosses below while holding (exit long). The only distinct sandbox rule.",
        outputs: ["sma_cross_up", "sma_cross_down"],
      },
      details: {
        entryKind: "strategy",
        indicators: ["sma_fast", "sma_slow"],
        source: "src/services/patternSignals.ts smaCrossoverAt (defaults fast 5 / slow 20)",
      },
    },
    gates: {},
  },
  {
    id: "mean_reversion",
    kind: "stock",
    name: "Mean Reversion (dip)",
    status: "draft",
    owner: "cio",
    definition: {
      parameters: [
        { name: "dipPct", type: "percent", bounds: { min: 0, max: 10 }, default: 1.5, version: 1 },
        { name: "exitPct", type: "percent", bounds: { min: 0, max: 10 }, default: 3, version: 1 },
        { name: "minBar", type: "bars", bounds: { min: 1, max: 200 }, default: 14, version: 1 },
      ],
      dataRequirements: {
        fields: ["close"],
        barsMinimum: 15,
        timeframe: "1D",
        provider: "yahoo",
        freshness: "daily",
        failClosed: true,
      },
      outputContract: {
        thesis:
          "Close more than 1.5% below the prior bar (bar ≥ 14) — buy the dip; exit 3% above entry.",
        outputs: ["enter_long", "exit_long"],
      },
      details: {
        entryKind: "strategy",
        indicators: ["close"],
        source: "src/services/patternSignals.ts meanReversionFamilyAt — the shared dip rule; canonical id per D5(a)",
        canonicalFor: ["rsi_reversal", "breakout"],
      },
    },
    gates: {},
  },
  {
    id: "baseBreakout",
    kind: "stock",
    name: "Base Breakout",
    status: "draft",
    owner: "cio",
    definition: {
      parameters: [
        { name: "baseBars", type: "bars", bounds: { min: 5, max: 60 }, default: 20, version: 1 },
        { name: "maxRangePercent", type: "percent", bounds: { min: 0.5, max: 10 }, default: 4, version: 1 },
        { name: "minVolumeRatio", type: "number", bounds: { min: 0.5, max: 3 }, default: 1, version: 1 },
      ],
      dataRequirements: {
        fields: ["close", "volume"],
        barsMinimum: 20,
        timeframe: "1D",
        provider: "yahoo",
        freshness: "daily",
        failClosed: true,
      },
      outputContract: {
        thesis:
          "20-bar coiling base (range ≤ 4% of close); confirmation closes above the window high on volume ≥ 1× the window average.",
        outputs: ["base_breakout"],
      },
      details: {
        entryKind: "pattern",
        indicators: ["close", "volume"],
        source: "src/trading/baseBreakout.ts DEFAULT_BASE_DEFINITION",
        ladderNote:
          "Ladder order-plan caps (maxRungsPerLadder, maxNotionalPerTicker) are config, never literals.",
        unrelatedNote: "Unrelated to the sandbox breakout id and to trend_breakout.",
      },
    },
    gates: { minVolumeRatio: 1 },
  },
];
