/**
 * Issue #1496 (#940-B): stock criteria UI for the manual stock run form.
 *
 * Built ONLY from src/client/components/ui/ primitives (Card, FieldShell,
 * TextInput, Select, Button) with token styling from primitives.css —
 * no raw HTML controls, no hand-rolled cards.
 *
 * Three jobs:
 *  1. View — the "Last run's criteria" section shows the criteria SENT
 *     with the last run (client-known, labeled as sent), with "Not set —
 *     no constraint" for unset fields. The E*TRADE route does not echo
 *     filterApplied back, so the view does not claim server confirmation;
 *     adding that echo is a follow-up candidate, not a silent assumption.
 *     Unset genuinely means no constraint: evaluateUniverse guards every
 *     field with `!== undefined` (or `!== "any"` for the selects).
 *  2. Modify — numeric thresholds (RSI, volume, market cap, P/E) and
 *     selects (RSI band, momentum). Market cap is entered in $B and
 *     converted to dollars (x1e9) on send, so the engine's
 *     "<1e8 means billions" rule can never misread the value.
 *  3. Toggle — each criterion has an On/Off toggle. Off omits the field
 *     from the next run request WITHOUT clearing its value, so it can be
 *     re-enabled. Off is the default for every criterion, so adding the
 *     panel changes no existing run behavior.
 *
 * Every exposed field genuinely filters on the manual path (verified
 * 2026-10-25): ScreenerAgent.runScreen funnels both providers through
 * screenUniverse -> screenWithQuotes -> evaluateUniverse, where minRsi,
 * maxRsi, rsiFilter, momentum, minVolume, minMarketCap, and maxPeRatio
 * each reject with a reason. The provider flag only changes quote
 * acquisition, so no per-provider gating is needed here.
 */

import React from "react";
import type { StockScreenerFilter } from "../types";
import { Card } from "./components/ui/Card";
import { FieldShell } from "./components/ui/Field";
import { TextInput } from "./components/ui/TextInput";
import { Select } from "./components/ui/Select";
import { Button } from "./components/ui/Button";
import { Flex } from "./components/ui/Flex";
import { Grid } from "./components/ui/Grid";
import { PageSection } from "./components/ui/PageShell";
import { EmptyState } from "./components/ui/EmptyState";
import { CardHeader } from "./components/ui";
import { Stack } from "./components/ui/Stack";

export type RsiBand = "any" | "oversold" | "overbought" | "neutral";
export type MomentumKind =
  | "any"
  | "bullish_breakout"
  | "bearish_pullback"
  | "high_relative_volume";

export interface StockCriterionValue {
  enabled: boolean;
  value: string;
}

export interface StockCriteriaState {
  minRsi: StockCriterionValue;
  maxRsi: StockCriterionValue;
  minVolume: StockCriterionValue;
  minMarketCapB: StockCriterionValue;
  maxPeRatio: StockCriterionValue;
  rsiFilter: { enabled: boolean; value: RsiBand };
  momentum: { enabled: boolean; value: MomentumKind };
  /**
   * Issue #2886 (S2): valid filter keys the seven panel fields do
   * not cover (e.g. minPrice, gainersOnly, requireSqueezeGate).
   * Carried verbatim through load/save so a preset saved on either
   * page loads identically on the other — never silently dropped.
   * The panel never edits these keys; stockCriteriaToFilter emits
   * them unchanged. At run time the New Screen form's own visible
   * fields (universe, sector, price range, trend, limit, search)
   * are spread after the criteria filter and win on a clash, so a
   * carried-over key never silently overrides what the form shows.
   */
  extra: Partial<StockScreenerFilter>;
}

const off = (value: string): StockCriterionValue => ({ enabled: false, value });

export const defaultStockCriteria: StockCriteriaState = {
  minRsi: off(""),
  maxRsi: off(""),
  minVolume: off(""),
  minMarketCapB: off(""),
  maxPeRatio: off(""),
  rsiFilter: { enabled: false, value: "any" },
  momentum: { enabled: false, value: "any" },
  extra: {},
};

function num(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Enabled criteria only, as a StockScreenerFilter for the run request. */
export function stockCriteriaToFilter(criteria: StockCriteriaState): StockScreenerFilter {
  // Issue #2886 (S2): carried-over non-panel keys ride first, so the
  // seven panel fields (which the panel owns) always win on a clash.
  const filter: StockScreenerFilter = { ...criteria.extra };
  const minRsi = criteria.minRsi.enabled ? num(criteria.minRsi.value) : undefined;
  if (minRsi !== undefined) filter.minRsi = minRsi;
  const maxRsi = criteria.maxRsi.enabled ? num(criteria.maxRsi.value) : undefined;
  if (maxRsi !== undefined) filter.maxRsi = maxRsi;
  const minVolume = criteria.minVolume.enabled ? num(criteria.minVolume.value) : undefined;
  if (minVolume !== undefined) filter.minVolume = minVolume;
  const minMarketCapB = criteria.minMarketCapB.enabled
    ? num(criteria.minMarketCapB.value)
    : undefined;
  if (minMarketCapB !== undefined && minMarketCapB > 0) {
    filter.minMarketCap = minMarketCapB * 1e9;
  }
  const maxPeRatio = criteria.maxPeRatio.enabled ? num(criteria.maxPeRatio.value) : undefined;
  if (maxPeRatio !== undefined) filter.maxPeRatio = maxPeRatio;
  if (criteria.rsiFilter.enabled && criteria.rsiFilter.value !== "any") {
    filter.rsiFilter = criteria.rsiFilter.value;
  }
  if (criteria.momentum.enabled && criteria.momentum.value !== "any") {
    filter.momentum = criteria.momentum.value;
  }
  return filter;
}

/**
 * Issue #1497 (#940-C): map a stored preset's filter back onto panel
 * state. A present field becomes an enabled row with its value; an
 * absent field becomes an off row with an empty value — loading a preset
 * fully determines the panel, never merges silently with draft state.
 * Market cap converts back from dollars to the panel's $B unit. A saved
 * "any" band/momentum (possible via direct API writes; the panel never
 * saves "any") maps to off, since "any" means no constraint.
 *
 * Issue #2886 (S2): every other valid filter key rides in `extra`
 * verbatim, so loading a preset never drops keys the panel does not
 * render (minPrice, gainersOnly, requireSqueezeGate, ...). The panel
 * shows only its seven fields; `extra` is invisible there but is
 * emitted again by stockCriteriaToFilter, so a re-save keeps it.
 */
export function stockFilterToCriteria(filter: StockScreenerFilter): StockCriteriaState {
  const numeric = (value: number | undefined): StockCriterionValue =>
    value === undefined ? { enabled: false, value: "" } : { enabled: true, value: String(value) };
  const {
    minRsi,
    maxRsi,
    minVolume,
    minMarketCap,
    maxPeRatio,
    rsiFilter,
    momentum,
    ...extra
  } = filter;
  return {
    minRsi: numeric(minRsi),
    maxRsi: numeric(maxRsi),
    minVolume: numeric(minVolume),
    minMarketCapB:
      minMarketCap === undefined
        ? { enabled: false, value: "" }
        : { enabled: true, value: String(minMarketCap / 1e9) },
    maxPeRatio: numeric(maxPeRatio),
    rsiFilter:
      rsiFilter && rsiFilter !== "any"
        ? { enabled: true, value: rsiFilter }
        : { enabled: false, value: "any" },
    momentum:
      momentum && momentum !== "any"
        ? { enabled: true, value: momentum }
        : { enabled: false, value: "any" },
    extra,
  };
}

export const RSI_BAND_LABELS: Record<RsiBand, string> = {
  any: "Any",
  oversold: "Oversold (RSI < 35)",
  overbought: "Overbought (RSI > 70)",
  neutral: "Neutral (RSI 35–70)",
};

export const MOMENTUM_LABELS: Record<MomentumKind, string> = {
  any: "Any",
  bullish_breakout: "Bullish breakout",
  bearish_pullback: "Bearish pullback",
  high_relative_volume: "High relative volume",
};

const CRITERION_LABELS: Record<string, string> = {
  minRsi: "Min RSI",
  maxRsi: "Max RSI",
  minVolume: "Min daily volume",
  minMarketCap: "Min market cap",
  maxPeRatio: "Max P/E",
  rsiFilter: "RSI band",
  momentum: "Momentum",
  minPrice: "Min price",
  maxPrice: "Max price",
  gainersOnly: "Gainers only",
  requireSqueezeGate: "Squeeze gate",
};

/** Present API criterion keys in a readable form, including carried-over keys. */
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
  if (key === "rsiFilter" && typeof value === "string") {
    return RSI_BAND_LABELS[value as RsiBand] ?? value;
  }
  if (key === "momentum" && typeof value === "string") {
    return MOMENTUM_LABELS[value as MomentumKind] ?? value;
  }
  if (typeof value === "number") return value.toLocaleString();
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    return value.map((item) => formatStockCriterionValue("", item)).join(", ");
  }
  if (typeof value === "object") {
    const entries = Object.entries(value);
    return entries.length > 0
      ? entries
          .map(([field, entry]) => `${formatStockCriterionLabel(field)}: ${formatStockCriterionValue(field, entry)}`)
          .join(", ")
      : "Custom criteria";
  }
  return String(value);
}

function sentDisplay(key: string, sent: Record<string, unknown> | null | undefined): string {
  if (!sent) return "Not set — no constraint";
  const value = sent[key];
  if (value === undefined || value === null || value === "") return "Not set — no constraint";
  return formatStockCriterionValue(key, value);
}

export interface StockCriteriaPanelProps {
  criteria: StockCriteriaState;
  onChange: (next: StockCriteriaState) => void;
  /** Run request object sent with the last run (null before any run). */
  lastSentFilters: Record<string, unknown> | null;
}

export function StockCriteriaPanel({ criteria, onChange, lastSentFilters }: StockCriteriaPanelProps) {
  const setNumeric = (key: "minRsi" | "maxRsi" | "minVolume" | "minMarketCapB" | "maxPeRatio") => (value: string) =>
    onChange({ ...criteria, [key]: { ...criteria[key], value } });
  const setEnabled = (key: "minRsi" | "maxRsi" | "minVolume" | "minMarketCapB" | "maxPeRatio" | "rsiFilter" | "momentum") => () =>
    onChange({ ...criteria, [key]: { ...criteria[key], enabled: !criteria[key].enabled } });

  const numericRow = (
    key: "minRsi" | "maxRsi" | "minVolume" | "minMarketCapB" | "maxPeRatio",
    label: string,
    hint: string,
    inputProps: Record<string, string>
  ) => {
    const field = criteria[key];
    const id = `stock-criteria-${key}`;
    return (
      <Flex gap="2" align="center" key={key}>
        <Button
          type="button"
          variant={field.enabled ? "primary" : "secondary"}
          aria-pressed={field.enabled}
          aria-label={`Toggle ${label}`}
          onClick={setEnabled(key)}
        >
          {field.enabled ? "On" : "Off"}
        </Button>
        <FieldShell id={id} label={label} hint={hint}>
          <TextInput
            id={id}
            type="number"
            value={field.value}
            disabled={!field.enabled}
            onChange={(event) => setNumeric(key)(event.target.value)}
            {...inputProps}
          />
        </FieldShell>
      </Flex>
    );
  };

  const selectRow = (
    key: "rsiFilter" | "momentum",
    label: string,
    hint: string,
    options: Array<{ value: string; label: string }>
  ) => {
    const field = criteria[key];
    const id = `stock-criteria-${key}`;
    return (
      <Flex gap="2" align="center" key={key}>
        <Button
          type="button"
          variant={field.enabled ? "primary" : "secondary"}
          aria-pressed={field.enabled}
          aria-label={`Toggle ${label}`}
          onClick={setEnabled(key)}
        >
          {field.enabled ? "On" : "Off"}
        </Button>
        <FieldShell id={id} label={label} hint={hint}>
          <Select
            id={id}
            value={field.value}
            disabled={!field.enabled}
            onChange={(event) =>
              onChange({
                ...criteria,
                [key]: {
                  ...field,
                  value: event.target.value as RsiBand & MomentumKind,
                },
              })
            }
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </FieldShell>
      </Flex>
    );
  };

  const viewRows: Array<{ key: string }> = [
    { key: "minRsi" },
    { key: "maxRsi" },
    { key: "minVolume" },
    { key: "minMarketCap" },
    { key: "maxPeRatio" },
    { key: "rsiFilter" },
    { key: "momentum" },
  ];

  return (
    <PageSection
      title="Stock criteria"
      description="Choose the thresholds and signals this screen should apply. Turn a criterion off to keep its value without using it."
    >
    <Card>
      <Grid autoFit minColumnWidth="sm" gap="2">
        {numericRow("minRsi", "Min RSI", "0–100; stocks below this RSI-14 are rejected.", { min: "0", max: "100" })}
        {numericRow("maxRsi", "Max RSI", "0–100; stocks above this RSI-14 are rejected.", { min: "0", max: "100" })}
        {numericRow("minVolume", "Min daily volume", "Shares; stocks below this volume are rejected.", { min: "0" })}
        {numericRow("minMarketCapB", "Min market cap", "Billions of dollars; converted to dollars when sent.", { min: "0", step: "0.5" })}
        {numericRow("maxPeRatio", "Max P/E", "Stocks above this P/E, or with no P/E, are rejected.", { min: "0", step: "0.1" })}
        {selectRow("rsiFilter", "RSI band", "Oversold < 35, overbought > 70, neutral 35–70.", [
          { value: "any", label: "Any" },
          { value: "oversold", label: "Oversold (RSI < 35)" },
          { value: "overbought", label: "Overbought (RSI > 70)" },
          { value: "neutral", label: "Neutral (RSI 35–70)" },
        ])}
        {selectRow("momentum", "Momentum", "Breakout, pullback, or high-relative-volume pattern.", [
          { value: "any", label: "Any" },
          { value: "bullish_breakout", label: "Bullish breakout" },
          { value: "bearish_pullback", label: "Bearish pullback" },
          { value: "high_relative_volume", label: "High relative volume" },
        ])}
      </Grid>
      <CardHeader title="Last run's criteria" />
      {lastSentFilters === null ? (
        <EmptyState title="No run yet — the criteria above apply to the next run." />
      ) : (
        <Grid autoFit minColumnWidth="sm" gap="2">
          {viewRows.map((row) => (
            <Card key={row.key} padding="sm">
              <Stack gap="1">
                <span className="ui-meta">{formatStockCriterionLabel(row.key)}</span>
                <strong>{sentDisplay(row.key, lastSentFilters)}</strong>
              </Stack>
            </Card>
          ))}
        </Grid>
      )}
    </Card>
    </PageSection>
  );
}
