/**
 * Issue #1498 (#940-D) options criteria panel; issue #8015
 * generated from the one filter definition.
 *
 * The panel is no longer hand-defined: rows, state, and the
 * filter<->state conversion are generated from OPTION_FILTER_FIELDS
 * (src/supra/suprares/components/screenerFilterFields.ts, the
 * SupraRes home), which exposes ALL 29 options filter fields —
 * before #8015 only 22 were editable and underlyingSymbols,
 * maxUnderlyings, sector, maxQuoteAgeSeconds, expirationDteBands,
 * limit, and sortBy were silently dropped on preset load. This
 * module binds the options field set, title, and value formatting
 * to the one generated ScreenerCriteriaPanel and keeps the public
 * API its consumers use.
 *
 * IV is entered as a percent and converted to the engine's decimal
 * via the descriptor scale (÷100) on send, back to percent on load.
 * maxQuoteAgeSeconds only sets the FRESH/STALE label (never
 * rejects) — its hint says so on the row.
 */

import React from "react";
import { PageSection } from "./components/ui/PageShell";
import type { OptionScreenerFilter } from "../types";
import {
  OPTION_FILTER_FIELDS,
  criteriaStateFromFilter,
  defaultCriteriaState,
  filterFromCriteriaState,
  type ScreenerCriteriaState,
  type ScreenerCriterionValue,
} from "../supra/suprares/components/screenerFilterFields";
import { ScreenerCriteriaPanel } from "../supra/suprares/components/ScreenerCriteriaPanel";

export type OptionsContractType = "BOTH" | "CALL" | "PUT";
export type OptionsMoneyness = "ALL" | "ITM" | "OTM" | "ATM";

export type OptionsCriterionValue = ScreenerCriterionValue;

/** One toggleable row per options filter field (all 29), keyed by field. */
export type OptionsCriteriaState = ScreenerCriteriaState<keyof OptionScreenerFilter>;

export const defaultOptionsCriteria: OptionsCriteriaState =
  defaultCriteriaState(OPTION_FILTER_FIELDS);

/** Enabled criteria only, as an OptionScreenerFilter for the run request. */
export function optionsCriteriaToFilter(criteria: OptionsCriteriaState): OptionScreenerFilter {
  return filterFromCriteriaState(OPTION_FILTER_FIELDS, criteria) as OptionScreenerFilter;
}

/**
 * Map a stored preset's filter back onto panel state. Every filter
 * field has a generated row, so loading a preset fully determines
 * the panel and re-saving round-trips the whole filter — nothing
 * dropped (#8015). A saved "BOTH" contract type or "ALL" moneyness
 * maps to off, since both mean no constraint.
 */
export function optionsFilterToCriteria(filter: OptionScreenerFilter): OptionsCriteriaState {
  return criteriaStateFromFilter(
    OPTION_FILTER_FIELDS,
    filter as Partial<Record<keyof OptionScreenerFilter, unknown>>,
  );
}

function formatOptionsCriterionValue(key: string, value: unknown): string {
  if ((key === "minImpliedVolatility" || key === "maxImpliedVolatility") && typeof value === "number") {
    return `${Number((value * 100).toFixed(2))}%`;
  }
  const field = OPTION_FILTER_FIELDS.find((f) => f.key === key);
  const option = field?.options?.find((o) => o.value === value);
  if (option) return option.label;
  if (typeof value === "number") return value.toLocaleString();
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map((item) => String(item)).join(", ");
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return String(value);
}

export interface OptionsCriteriaPanelProps {
  criteria: OptionsCriteriaState;
  onChange: (next: OptionsCriteriaState) => void;
  /** Run request object sent with the last run (null before any run). */
  lastSentFilters: Record<string, unknown> | null;
}

export function OptionsCriteriaPanel({ criteria, onChange, lastSentFilters }: OptionsCriteriaPanelProps) {
  return (
    <PageSection title="Options criteria" description="Thresholds the next run filters on. A criterion left Off is omitted from the run request without clearing its value.">
    <ScreenerCriteriaPanel
      fields={OPTION_FILTER_FIELDS}
      criteria={criteria}
      onChange={onChange}
      lastSentFilters={lastSentFilters}
      idPrefix="options-criteria"
      formatValue={formatOptionsCriterionValue}
    />
    </PageSection>
  );
}
