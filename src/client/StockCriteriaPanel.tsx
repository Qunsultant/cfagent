/**
 * Issue #1496 (#940-B) stock criteria panel; issue #8015 generated
 * from the one filter definition.
 *
 * The panel is no longer hand-defined: rows, state, and the
 * filter<->state conversion are generated from STOCK_FILTER_FIELDS
 * (src/supra/suprares/components/screenerFilterFields.ts, the
 * SupraRes home), which exposes ALL 29 stock filter fields —
 * before #8015 only 7 were editable and the other 22 rode
 * invisibly in an `extra` carry. This module binds the stock field
 * set, title, and value formatting to the one generated
 * ScreenerCriteriaPanel and keeps the public API its consumers use.
 *
 * Market cap is entered in $B and converted to dollars (x1e9) on
 * send via the descriptor scale, so the engine's "<1e8 means
 * billions" rule can never misread the value. Unset genuinely means
 * no constraint: evaluateUniverse guards every field with
 * `!== undefined` (or `!== "any"` for the selects).
 */

import React from "react";
import { PageSection } from "./components/ui/PageShell";
import type { StockScreenerFilter } from "../types";
import {
  STOCK_FILTER_FIELDS,
  criteriaStateFromFilter,
  defaultCriteriaState,
  filterFromCriteriaState,
  type ScreenerCriteriaState,
  type ScreenerCriterionValue,
} from "../supra/suprares/components/screenerFilterFields";
import { ScreenerCriteriaPanel } from "../supra/suprares/components/ScreenerCriteriaPanel";

export type RsiBand = "any" | "oversold" | "overbought" | "neutral";
export type MomentumKind =
  | "any"
  | "bullish_breakout"
  | "bearish_pullback"
  | "high_relative_volume";

export type StockCriterionValue = ScreenerCriterionValue;

/** One toggleable row per stock filter field (all 29), keyed by field. */
export type StockCriteriaState = ScreenerCriteriaState<keyof StockScreenerFilter>;

export const defaultStockCriteria: StockCriteriaState =
  defaultCriteriaState(STOCK_FILTER_FIELDS);

/** Enabled criteria only, as a StockScreenerFilter for the run request. */
export function stockCriteriaToFilter(criteria: StockCriteriaState): StockScreenerFilter {
  return filterFromCriteriaState(STOCK_FILTER_FIELDS, criteria) as StockScreenerFilter;
}

/**
 * Map a stored preset's filter back onto panel state. Every filter
 * field has a generated row, so loading a preset fully determines
 * the panel and re-saving round-trips the whole filter — nothing
 * carried invisibly, nothing dropped (#8015; supersedes the #2886
 * `extra` carry). A saved neutral select value ("any") maps to off,
 * since it means no constraint.
 */
export function stockFilterToCriteria(filter: StockScreenerFilter): StockCriteriaState {
  return criteriaStateFromFilter(
    STOCK_FILTER_FIELDS,
    filter as Partial<Record<keyof StockScreenerFilter, unknown>>,
  );
}

function optionLabels(key: keyof StockScreenerFilter): Record<string, string> {
  const field = STOCK_FILTER_FIELDS.find((f) => f.key === key);
  return Object.fromEntries((field?.options ?? []).map((o) => [o.value, o.label]));
}

export const RSI_BAND_LABELS: Record<RsiBand, string> = optionLabels(
  "rsiFilter",
) as Record<RsiBand, string>;

export const MOMENTUM_LABELS: Record<MomentumKind, string> = optionLabels(
  "momentum",
) as Record<MomentumKind, string>;

const CRITERION_LABELS: Record<string, string> = Object.fromEntries(
  STOCK_FILTER_FIELDS.map((f) => [f.key, f.label]),
);

/** Present API criterion keys in a readable form. */
export function formatStockCriterionLabel(key: string): string {
  const label = CRITERION_LABELS[key] ?? key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return label.replace(/\bRsi\b/g, "RSI");
}

/** Format criterion values consistently in preset cards and run summaries. */
export function formatStockCriterionValue(key: string, value: unknown): string {
  if (value === undefined || value === null || value === "") return "Not set";
  if (key === "minMarketCap" && typeof value === "number") {
    return `$${(value / 1e9).toLocaleString(undefined, { maximumFractionDigits: 2 })}B`;
  }
  if ((key === "minPrice" || key === "maxPrice") && typeof value === "number") {
    return `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  const field = STOCK_FILTER_FIELDS.find((f) => f.key === key);
  const option = field?.options?.find((o) => o.value === value);
  if (option) return option.label;
  if (typeof value === "number") return value.toLocaleString();
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    return value.map((item) => formatStockCriterionValue("", item)).join(", ");
  }
  if (typeof value === "object") {
    const entries = Object.entries(value);
    return entries.length > 0
      ? entries
          .map(([fieldKey, entry]) => `${formatStockCriterionLabel(fieldKey)}: ${formatStockCriterionValue(fieldKey, entry)}`)
          .join(", ")
      : "Custom criteria";
  }
  return String(value);
}

export interface StockCriteriaPanelProps {
  criteria: StockCriteriaState;
  onChange: (next: StockCriteriaState) => void;
  /** Run request object sent with the last run (null before any run). */
  lastSentFilters: Record<string, unknown> | null;
}

export function StockCriteriaPanel({ criteria, onChange, lastSentFilters }: StockCriteriaPanelProps) {
  return (
    <PageSection title="Stock criteria" description="Choose the thresholds and signals this screen should apply. Turn a criterion off to keep its value without using it.">
    <ScreenerCriteriaPanel
      fields={STOCK_FILTER_FIELDS}
      criteria={criteria}
      onChange={onChange}
      lastSentFilters={lastSentFilters}
      idPrefix="stock-criteria"
      formatValue={formatStockCriterionValue}
    />
    </PageSection>
  );
}
