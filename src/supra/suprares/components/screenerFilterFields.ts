/**
 * Issue #8015 — the ONE client-safe filter field definition for the
 * stock + options screeners (SupraRes home).
 *
 * The server filter vocabulary is defined once as zod field sets
 * (`stockScreenerFilterFields` / `optionScreenerFilterFields` in
 * src/trading/screeningSchemas.ts, 29 + 29 fields) and consumed by
 * the SupraRes doors and preset schemas. That module is server-only,
 * so the client criteria panels cannot import it; before #8015 each
 * panel hand-defined a subset (stock 7/29 editable, the rest riding
 * invisibly in `extra`; options 22/29, the rest silently dropped on
 * preset load).
 *
 * This module is the generated-form schema the panels render from:
 * one descriptor per filter field — label, hint, control kind, enum
 * options, neutral (no-constraint) value, display-unit scale. The
 * descriptor records are `satisfies Record<keyof …Filter, …>`, so a
 * field added to the filter type without a descriptor (or a
 * descriptor for a removed field) fails typecheck; the parity pin
 * (tests/screener_filter_parity_8015.test.ts) additionally proves
 * descriptor keys == server zod field keys, count and names, for
 * both asset classes. Adding a filter field server-side therefore
 * fails the pin until its descriptor lands here — the form can
 * never silently lag the vocabulary again.
 *
 * Vocabulary LISTS (sectors, universes, providers) are SupraReg /
 * stream B (#7954) and are NOT redefined here: sector/universe are
 * free-text criteria rows whose values the server validates against
 * the one vocabulary. Enum options below are the filter fields' own
 * value sets, mirroring the zod enums (pin-checked for the fields
 * whose enums the pin can read).
 *
 * Client-safe: imports only filter TYPES from src/types.ts.
 */
import type { OptionScreenerFilter, StockScreenerFilter } from "../../../types";

export type ScreenerFilterFieldKind =
  | "number"
  | "select"
  | "boolean"
  | "text"
  | "symbols"
  | "bands";

export interface ScreenerFilterFieldDescriptor<K extends string = string> {
  key: K;
  label: string;
  hint: string;
  kind: ScreenerFilterFieldKind;
  /** Select options (kind "select" only). */
  options?: ReadonlyArray<{ value: string; label: string }>;
  /**
   * The no-constraint value for a select (e.g. rsiFilter "any",
   * contractType "BOTH"): enabled-but-neutral is omitted from the
   * filter, and a stored neutral loads as an off row.
   */
  neutralValue?: string;
  /**
   * Display-unit scale for numbers: filter value = display × scale.
   * minMarketCap is entered in $B (scale 1e9, so the engine's
   * "<1e8 means billions" rule can never misread it); implied
   * volatility is entered as a percent (scale 0.01).
   */
  scale?: number;
  /** Number input attributes (min/max/step), as strings for the DOM. */
  input?: { min?: string; max?: string; step?: string };
}

type DescriptorBody = Omit<ScreenerFilterFieldDescriptor, "key">;

function toDescriptors<K extends string>(
  record: Record<K, DescriptorBody>,
): ReadonlyArray<ScreenerFilterFieldDescriptor<K>> {
  return (Object.keys(record) as K[]).map((key) => ({ key, ...record[key] }));
}

const yesNo = [
  { value: "true", label: "Yes" },
  { value: "false", label: "No" },
] as const;

/* ------------------------------------------------------------------ */
/* Stock — 29 fields, server definition order                          */
/* ------------------------------------------------------------------ */

const stockFieldBodies = {
  sector: {
    label: "Sector",
    hint: "Sector name from the registry vocabulary; blank means all sectors.",
    kind: "text",
  },
  minPrice: {
    label: "Min price",
    hint: "Dollars; stocks below this last price are rejected.",
    kind: "number",
    input: { min: "0", step: "0.01" },
  },
  maxPrice: {
    label: "Max price",
    hint: "Dollars; stocks above this last price are rejected.",
    kind: "number",
    input: { min: "0", step: "0.01" },
  },
  exchange: {
    label: "Exchange",
    hint: "Listing exchange scope; All means no exchange constraint.",
    kind: "select",
    neutralValue: "ALL",
    options: [
      { value: "ALL", label: "All" },
      { value: "NASDAQ", label: "NASDAQ" },
      { value: "NYSE", label: "NYSE" },
      { value: "AMEX", label: "AMEX" },
    ],
  },
  minMarketCap: {
    label: "Min market cap",
    hint: "Billions of dollars; converted to dollars when sent.",
    kind: "number",
    scale: 1e9,
    input: { min: "0", step: "0.5" },
  },
  maxPeRatio: {
    label: "Max P/E",
    hint: "Stocks above this P/E, or with no P/E, are rejected.",
    kind: "number",
    input: { min: "0", step: "0.1" },
  },
  maxRsi: {
    label: "Max RSI",
    hint: "0–100; stocks above this RSI-14 are rejected.",
    kind: "number",
    input: { min: "0", max: "100" },
  },
  minRsi: {
    label: "Min RSI",
    hint: "0–100; stocks below this RSI-14 are rejected.",
    kind: "number",
    input: { min: "0", max: "100" },
  },
  maxPercentB: {
    label: "Max %B",
    hint: "Bollinger %B cap; more extended stocks are rejected.",
    kind: "number",
    input: { step: "0.05" },
  },
  minPercentB: {
    label: "Min %B",
    hint: "Bollinger %B floor; stocks below it are rejected.",
    kind: "number",
    input: { step: "0.05" },
  },
  requireSqueezeGate: {
    label: "Squeeze gate",
    hint: "Require Bollinger bandwidth at its lookback minimum.",
    kind: "boolean",
    options: yesNo,
  },
  requireAboveAnchoredVwap: {
    label: "Above anchored VWAP",
    hint: "Reject candidates whose spot price is below the anchored VWAP.",
    kind: "boolean",
    options: yesNo,
  },
  minAtrPct: {
    label: "Min ATR %",
    hint: "ATR percent floor of the volatility gate.",
    kind: "number",
    input: { min: "0", step: "0.1" },
  },
  maxAtrPct: {
    label: "Max ATR %",
    hint: "ATR percent cap of the volatility gate.",
    kind: "number",
    input: { min: "0", step: "0.1" },
  },
  regimeFilter: {
    label: "Price regime",
    hint: "Attached price-action regime the candidate must match.",
    kind: "select",
    options: [
      { value: "UP", label: "Up" },
      { value: "DN", label: "Down" },
      { value: "RNG", label: "Range" },
    ],
  },
  minCompositeBiasScore: {
    label: "Min composite bias",
    hint: "Candidates below this composite bias score are rejected.",
    kind: "number",
    input: { step: "0.01" },
  },
  requireNoRecentDeathCross: {
    label: "No recent death cross",
    hint: "Hard-reject an SMA50/SMA200 death cross within the last 20 sessions.",
    kind: "boolean",
    options: yesNo,
  },
  requireOrbBreakout: {
    label: "ORB breakout",
    hint: "Require a confirmed intraday opening-range breakout.",
    kind: "boolean",
    options: yesNo,
  },
  minAbsGapPct: {
    label: "Min |gap| %",
    hint: "Pre-market gap threshold, percent.",
    kind: "number",
    input: { min: "0", step: "0.1" },
  },
  requirePreMarketMomentumGap: {
    label: "Pre-market momentum gap",
    hint: "Activate the pre-market gap gate at its default threshold.",
    kind: "boolean",
    options: yesNo,
  },
  gainersOnly: {
    label: "Gainers only",
    hint: "Only stocks up on the day.",
    kind: "boolean",
    options: yesNo,
  },
  losersOnly: {
    label: "Losers only",
    hint: "Only stocks down on the day.",
    kind: "boolean",
    options: yesNo,
  },
  rsiFilter: {
    label: "RSI band",
    hint: "Oversold < 35, overbought > 70, neutral 35–70.",
    kind: "select",
    neutralValue: "any",
    options: [
      { value: "any", label: "Any" },
      { value: "oversold", label: "Oversold (RSI < 35)" },
      { value: "overbought", label: "Overbought (RSI > 70)" },
      { value: "neutral", label: "Neutral (RSI 35–70)" },
    ],
  },
  momentum: {
    label: "Momentum",
    hint: "Breakout, pullback, or high-relative-volume pattern.",
    kind: "select",
    neutralValue: "any",
    options: [
      { value: "any", label: "Any" },
      { value: "bullish_breakout", label: "Bullish breakout" },
      { value: "bearish_pullback", label: "Bearish pullback" },
      { value: "high_relative_volume", label: "High relative volume" },
    ],
  },
  gainersLosers: {
    label: "Movers list",
    hint: "Gainers/losers/active/movers feed scope; All means no constraint.",
    kind: "select",
    neutralValue: "all",
    options: [
      { value: "all", label: "All" },
      { value: "gainers", label: "Gainers" },
      { value: "losers", label: "Losers" },
      { value: "active", label: "Most active" },
      { value: "movers", label: "Movers" },
    ],
  },
  minVolume: {
    label: "Min daily volume",
    hint: "Shares; stocks below this volume are rejected.",
    kind: "number",
    input: { min: "0" },
  },
  search: {
    label: "Search",
    hint: "Symbol or company-name search text.",
    kind: "text",
  },
  limit: {
    label: "Limit",
    hint: "Maximum rows the screen returns.",
    kind: "number",
    input: { min: "1", step: "1" },
  },
  universe: {
    label: "Universe",
    hint: "Universe id from the registry vocabulary (e.g. NASDAQ100, ALL).",
    kind: "text",
  },
} satisfies Record<keyof StockScreenerFilter, DescriptorBody>;

export const STOCK_FILTER_FIELDS: ReadonlyArray<
  ScreenerFilterFieldDescriptor<keyof StockScreenerFilter>
> = toDescriptors(stockFieldBodies);

/* ------------------------------------------------------------------ */
/* Options — 29 fields, server definition order                        */
/* ------------------------------------------------------------------ */

const optionFieldBodies = {
  underlyingSymbols: {
    label: "Underlying symbols",
    hint: "Comma-separated tickers to screen; blank discovers underlyings.",
    kind: "symbols",
  },
  maxUnderlyings: {
    label: "Max underlyings",
    hint: "Cap on dynamically discovered underlyings.",
    kind: "number",
    input: { min: "1", step: "1" },
  },
  sector: {
    label: "Sector",
    hint: "Sector name from the registry vocabulary; blank means all sectors.",
    kind: "text",
  },
  contractType: {
    label: "Contract type",
    hint: "Calls, puts, or both. Both means no type constraint.",
    kind: "select",
    neutralValue: "BOTH",
    options: [
      { value: "BOTH", label: "Both" },
      { value: "CALL", label: "Calls" },
      { value: "PUT", label: "Puts" },
    ],
  },
  minVolume: {
    label: "Min volume",
    hint: "Contracts; below this volume are rejected.",
    kind: "number",
    input: { min: "0", step: "1" },
  },
  minOpenInterest: {
    label: "Min open interest",
    hint: "Contracts; below this open interest are rejected.",
    kind: "number",
    input: { min: "0", step: "1" },
  },
  maxSpreadPct: {
    label: "Max spread",
    hint: "Percent; wider spreads are rejected.",
    kind: "number",
    input: { min: "0", step: "0.5" },
  },
  maxQuoteAgeSeconds: {
    label: "Max quote age (s)",
    hint: "Quote-age reference for FRESH/STALE labeling; stale rows are labeled, never discarded.",
    kind: "number",
    input: { min: "0", step: "1" },
  },
  minDelta: {
    label: "Min delta",
    hint: "Absolute delta floor (0–1).",
    kind: "number",
    input: { step: "0.05" },
  },
  maxDelta: {
    label: "Max delta",
    hint: "Absolute delta cap (0–1).",
    kind: "number",
    input: { step: "0.05" },
  },
  minGamma: {
    label: "Min gamma",
    hint: "Below this gamma are rejected.",
    kind: "number",
    input: { step: "0.001" },
  },
  maxGamma: {
    label: "Max gamma",
    hint: "Above this gamma are rejected.",
    kind: "number",
    input: { step: "0.001" },
  },
  minTheta: {
    label: "Min theta",
    hint: "Below this theta are rejected.",
    kind: "number",
    input: { step: "0.001" },
  },
  maxTheta: {
    label: "Max theta",
    hint: "Above this theta are rejected.",
    kind: "number",
    input: { step: "0.001" },
  },
  minVega: {
    label: "Min vega",
    hint: "Below this vega are rejected.",
    kind: "number",
    input: { step: "0.001" },
  },
  maxVega: {
    label: "Max vega",
    hint: "Above this vega are rejected.",
    kind: "number",
    input: { step: "0.001" },
  },
  minRho: {
    label: "Min rho",
    hint: "Below this rho are rejected.",
    kind: "number",
    input: { step: "0.001" },
  },
  maxRho: {
    label: "Max rho",
    hint: "Above this rho are rejected.",
    kind: "number",
    input: { step: "0.001" },
  },
  minPrice: {
    label: "Min premium",
    hint: "Dollars of midpoint premium; below this are rejected.",
    kind: "number",
    input: { min: "0", step: "0.05" },
  },
  maxPrice: {
    label: "Max premium",
    hint: "Dollars of midpoint premium; above this are rejected.",
    kind: "number",
    input: { min: "0", step: "0.05" },
  },
  minImpliedVolatility: {
    label: "Min IV",
    hint: "Percent; below this implied volatility are rejected.",
    kind: "number",
    scale: 0.01,
    input: { min: "0", step: "1" },
  },
  maxImpliedVolatility: {
    label: "Max IV",
    hint: "Percent; above this implied volatility are rejected.",
    kind: "number",
    scale: 0.01,
    input: { min: "0", step: "1" },
  },
  minDte: {
    label: "Min DTE",
    hint: "Days to expiration; nearer expirations are rejected.",
    kind: "number",
    input: { min: "0", step: "1" },
  },
  maxDte: {
    label: "Max DTE",
    hint: "Days to expiration; farther expirations are rejected.",
    kind: "number",
    input: { min: "0", step: "1" },
  },
  expirationDteBands: {
    label: "Expiration DTE bands",
    hint: 'JSON array of bands, e.g. [{"minDte":0,"maxDte":30}].',
    kind: "bands",
  },
  moneyness: {
    label: "Moneyness",
    hint: "In, out of, or at the money. All means no constraint.",
    kind: "select",
    neutralValue: "ALL",
    options: [
      { value: "ALL", label: "All" },
      { value: "ITM", label: "In the money" },
      { value: "OTM", label: "Out of the money" },
      { value: "ATM", label: "At the money" },
    ],
  },
  maxStrikeDistancePct: {
    label: "Max strike distance",
    hint: "Percent from spot; farther strikes are rejected.",
    kind: "number",
    input: { min: "0", step: "0.5" },
  },
  limit: {
    label: "Limit",
    hint: "Maximum contracts returned.",
    kind: "number",
    input: { min: "1", step: "1" },
  },
  sortBy: {
    label: "Sort by",
    hint: "Result ordering.",
    kind: "select",
    options: [
      { value: "volume", label: "Volume" },
      { value: "spreadPct", label: "Spread %" },
      { value: "iv", label: "IV" },
      { value: "volumeOiRatio", label: "Volume/OI" },
      { value: "dte", label: "DTE" },
      { value: "strikeDistance", label: "Strike distance" },
    ],
  },
} satisfies Record<keyof OptionScreenerFilter, DescriptorBody>;

export const OPTION_FILTER_FIELDS: ReadonlyArray<
  ScreenerFilterFieldDescriptor<keyof OptionScreenerFilter>
> = toDescriptors(optionFieldBodies);

/* ------------------------------------------------------------------ */
/* Generated criteria state <-> filter conversion                      */
/* ------------------------------------------------------------------ */

export interface ScreenerCriterionValue {
  enabled: boolean;
  value: string;
}

/** Panel state: one toggleable row per filter field, keyed by field. */
export type ScreenerCriteriaState<K extends string> = Record<
  K,
  ScreenerCriterionValue
>;

function defaultValue(field: ScreenerFilterFieldDescriptor): string {
  if (field.kind === "boolean") return "true";
  if (field.kind === "select") {
    return field.neutralValue ?? field.options?.[0]?.value ?? "";
  }
  return "";
}

export function defaultCriteriaState<K extends string>(
  fields: ReadonlyArray<ScreenerFilterFieldDescriptor<K>>,
): ScreenerCriteriaState<K> {
  const state = {} as ScreenerCriteriaState<K>;
  for (const field of fields) {
    state[field.key] = { enabled: false, value: defaultValue(field) };
  }
  return state;
}

function displayNumber(value: number, scale: number | undefined): string {
  const display = scale ? value / scale : value;
  // Trim float noise from the unit conversion (0.35 / 0.01).
  return String(Number(display.toFixed(6)));
}

/**
 * Map a stored preset's filter onto generated panel state. A present
 * field becomes an enabled row with its value; an absent field (or a
 * stored neutral select value, which means no constraint) becomes an
 * off row — loading a preset fully determines the panel. Every
 * filter field has a row, so nothing is carried invisibly or dropped.
 */
export function criteriaStateFromFilter<K extends string>(
  fields: ReadonlyArray<ScreenerFilterFieldDescriptor<K>>,
  filter: Partial<Record<K, unknown>>,
): ScreenerCriteriaState<K> {
  const state = defaultCriteriaState(fields);
  for (const field of fields) {
    const raw = filter[field.key];
    if (raw === undefined || raw === null) continue;
    if (field.kind === "select" && raw === field.neutralValue) continue;
    const value =
      field.kind === "number" && typeof raw === "number"
        ? displayNumber(raw, field.scale)
        : field.kind === "symbols" && Array.isArray(raw)
          ? raw.join(", ")
          : field.kind === "bands"
            ? JSON.stringify(raw)
            : String(raw);
    state[field.key] = { enabled: true, value };
  }
  return state;
}

/**
 * Enabled criteria only, as a filter object for the run request /
 * preset save. Off rows, empty values, non-numeric numbers, invalid
 * band JSON, and enabled-but-neutral selects are omitted — never
 * sent as NaN or a silent no-constraint value.
 */
export function filterFromCriteriaState<K extends string>(
  fields: ReadonlyArray<ScreenerFilterFieldDescriptor<K>>,
  criteria: ScreenerCriteriaState<K>,
): Partial<Record<K, unknown>> {
  const filter: Partial<Record<K, unknown>> = {};
  for (const field of fields) {
    const row = criteria[field.key];
    if (!row?.enabled) continue;
    const text = row.value.trim();
    switch (field.kind) {
      case "number": {
        if (text === "") break;
        const parsed = Number(text);
        if (!Number.isFinite(parsed)) break;
        const scaled = field.scale ? parsed * field.scale : parsed;
        // Market cap: a non-positive $B entry is no constraint
        // (preserves the pre-#8015 panel rule).
        if (field.scale === 1e9 && scaled <= 0) break;
        filter[field.key] = scaled;
        break;
      }
      case "select": {
        if (text === "" || text === field.neutralValue) break;
        filter[field.key] = text;
        break;
      }
      case "boolean": {
        filter[field.key] = text === "true";
        break;
      }
      case "text": {
        if (text !== "") filter[field.key] = text;
        break;
      }
      case "symbols": {
        const symbols = text
          .split(/[\s,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (symbols.length > 0) filter[field.key] = symbols;
        break;
      }
      case "bands": {
        if (text === "") break;
        try {
          const parsed: unknown = JSON.parse(text);
          if (Array.isArray(parsed) && parsed.length > 0) {
            filter[field.key] = parsed;
          }
        } catch {
          // Invalid band JSON is omitted; the server strict parser
          // remains the authority for anything that is sent.
        }
        break;
      }
    }
  }
  return filter;
}
