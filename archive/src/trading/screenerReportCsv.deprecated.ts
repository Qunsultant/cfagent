/** @deprecated superseded by src/supra/supradoc/core/renderers/screenerReportCsv.ts (#7800 SupraDoc singularity); archived path-mirrored, content preserved. */
/**
 * Stock + options CSV report generators (issue #1346, job-truth
 * follow-up to #1335; #1355 job2.4 consumes the stock generator
 * for its generate.csv shard).
 *
 * #1346: stock/options runs stored only PDF + XLSX; CSV was a
 * client-side export from loaded results (src/client/runExport.ts),
 * not a stored artifact, so the Runs list could not link one.
 * These generators mirror the goal-screen CSV in
 * src/services/goalScreenReports.ts — same conventions, not a
 * second format:
 *   - header row + one row per record; headers ONLY at 0 records
 *     (the acceptance: a 0-record stock run and a 0-record options
 *     run each yield a headers-only stored CSV alongside PDF+XLSX);
 *   - SupraDoc (#7152): both generators render through the one
 *     tabular renderer (src/supra/supradoc/core/tabular.ts —
 *     csv-stringify quoting + OWASP formula-injection
 *     sanitization), from the table builders below; the old
 *     hand-rolled escape (quote on comma/quote/newline, doubled
 *     quotes) is retired with it. LF line endings with a trailing
 *     newline, as before;
 *   - columns mirror the run's XLSX tab column-for-column (stock:
 *     "Screened Stocks"; options: "Screened Contracts"), with the
 *     same value mapping — so the three formats describe the same
 *     rows. The one deliberate divergence: the options XLSX writes
 *     a "(no contracts matched)" placeholder row at 0 contracts;
 *     the CSV writes headers only, per #1346's acceptance.
 *   - storage keys are namespaced per format (screener:csv: /
 *     options:csv:), served prefix-validated through the agent
 *     getters, and surfaced as csvUrl on RunSummary + Reports cards.
 * Provenance (shard ids) rides in report metadata, never in the
 * CSV bytes — a comment line would break parsers.
 */

import type { ScreenerRunResult } from "../supra/suprares/ports/screenerPorts";
import type { OptionScreenResult } from "../types";
import {
  renderTabularCsv,
  type TabularCell,
  type TabularTable,
} from "@supra/doc";

/** Stock CSV columns, in "Screened Stocks" tab order. */
export const SCREENER_CSV_COLUMNS: readonly string[] = [
  "Symbol",
  "Company Name",
  "Sector",
  "Price",
  "Chg%",
  "Gap%",
  "Sentiment",
  "Quant Rating",
  "Value Grade",
  "Momentum Grade",
  "RSI-14",
  "MACD Histogram",
  "Score",
  "P/E Ratio",
  "Technical Signal",
  "Data Source",
];

/** Options CSV columns, in "Screened Contracts" tab order. */
export const OPTIONS_CSV_COLUMNS: readonly string[] = [
  "Underlying",
  "Underlying Price",
  "Type",
  "Strike",
  "Expiration",
  "DTE",
  "Moneyness",
  "Bid",
  "Ask",
  "Last",
  "Spread %",
  "Volume",
  "Open Interest",
  "Vol/OI",
  "IV %",
  "Delta",
  "Gamma",
  "Theta",
  "Vega",
  "Quote Freshness",
  "Technical Signal",
  "Highlight",
];

/** Storage-key namespaces for the CSV artifacts (cf. the
 *  screener:xlsx: / options:xlsx: prefixes). */
export const SCREENER_CSV_KEY_PREFIX = "screener:csv:";
export const OPTIONS_CSV_KEY_PREFIX = "options:csv:";

/** Prefix validation, mirroring isGoalScreenArtifactKey: a stock
 *  CSV route/getter serves only screener:csv: keys, an options one
 *  only options:csv: keys — never another family's blob. */
export function isScreenerCsvKey(key: string): boolean {
  return key.startsWith(SCREENER_CSV_KEY_PREFIX);
}

export function isOptionsCsvKey(key: string): boolean {
  return key.startsWith(OPTIONS_CSV_KEY_PREFIX);
}

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  return String(value);
}

/** Round like the XLSX num() helper; non-finite → empty. */
function num2(value: unknown, digits = 2): string {
  return typeof value === "number" && Number.isFinite(value)
    ? String(Number(value.toFixed(digits)))
    : "";
}

function num1(value: unknown): string {
  return num2(value, 1);
}

function num3(value: unknown): string {
  return num2(value, 3);
}

type Row = Record<string, any>;

/**
 * The source label shown when a screened stock carries no source —
 * one spelling, shared by the CSV and XLSX row builders (the
 * provider label is data; the two builders must not mint a second
 * copy of it).
 */
const LIVE_SOURCE_LABEL = "E*TRADE live";

/** One CSV row per screened stock, mirroring the XLSX row builder
 *  (same fallbacks, same rounding). */
function stockToRow(stock: Row): string[] {
  const t = (stock.technicals ?? {}) as Row;
  const grades = (stock.factorGrades ?? {}) as Row;
  const indicators = (stock.indicators ?? {}) as Row;
  const rsiVal = t.rsi14 ?? stock.rsi14;
  const gapVal = t.gapPercent != null ? Number(t.gapPercent.toFixed(2)) : null;
  const macdVal = t.macdHistogram != null ? Number(t.macdHistogram.toFixed(2)) : null;
  return [
    cell(stock.symbol),
    cell(stock.companyName || stock.symbol),
    cell(stock.sector || "Unknown"),
    num2(stock.lastPrice),
    num2(stock.changePercent),
    cell(gapVal),
    // #3932: sourced news sentiment or "-" — never the
    // price-derived day action, and never a "neutral" default.
    cell(indicators.sentiment != null ? String(indicators.sentiment).replace(/_/g, " ") : "-"),
    cell(grades.quantRating || "-"),
    cell(grades.value || "-"),
    cell(grades.momentum || "-"),
    cell(rsiVal != null ? Number(rsiVal.toFixed(1)) : null),
    cell(macdVal),
    cell(indicators.screenScore ?? null),
    cell(stock.peRatio != null ? Number(stock.peRatio.toFixed(1)) : null),
    cell(stock.signal || "-"),
    cell(stock.source || LIVE_SOURCE_LABEL),
  ];
}

/** One CSV row per matched contract, mirroring the XLSX row builder. */
function contractToRow(c: Row): string[] {
  return [
    cell(c.underlyingSymbol || c.symbol || ""),
    num2(c.underlyingPrice),
    cell(c.optionType || ""),
    num2(c.strikePrice),
    cell(c.expirationDate || ""),
    cell(c.daysToExpiration ?? null),
    cell(c.moneyness || ""),
    num2(c.bid),
    num2(c.ask),
    num2(c.lastPrice),
    num1(c.spreadPct),
    cell(c.volume ?? null),
    cell(c.openInterest ?? null),
    num2(c.volumeOiRatio),
    cell(
      typeof c.impliedVolatility === "number"
        ? Number((c.impliedVolatility * 100).toFixed(1))
        : null
    ),
    num3(c.delta),
    num3(c.gamma),
    num3(c.theta),
    num3(c.vega),
    cell(c.quoteFreshness || ""),
    cell(c.technicalSignal || ""),
    cell(c.highlightReason || ""),
  ];
}

/**
 * SupraDoc (#7152) — the stock + options table builders: one
 * TabularTable per family per format, rendered through the one
 * tabular renderer (src/supra/supradoc/core/tabular.ts).
 *
 * The csv and xlsx tables differ ONLY in cell typing, mirroring
 * the two generators they replace:
 * - csv: pre-formatted strings, exactly as stockToRow /
 *   contractToRow produced them ("110.00", "-0.50") — so the
 *   rendered text is byte-identical except the renderer's
 *   quoting and the intentional OWASP sanitization (a
 *   formula-like string cell gains a "'" prefix; see
 *   tabular.ts sanitizeCsvCell). A numeric cell stays numeric
 *   in the xlsx table, so it is never prefixed there.
 * - xlsx: typed values (numbers as numbers, nulls as null),
 *   mirroring generateScreenerXlsx's "Screened Stocks" row
 *   mapping (src/trading/screenerReportXlsx.ts) and
 *   generateOptionsXlsx's "Screened Contracts" row mapping
 *   (src/trading/optionsReportXlsx.ts) cell for cell —
 *   including the .toFixed throws on a missing lastPrice /
 *   changePercent, which the old generators had too.
 *
 * Stock selection is shared: allStocks when present, else
 * opportunities — the XLSX tab's own fallback, which both old
 * generators used.
 */
function screenedStocks(result: ScreenerRunResult): Row[] {
  return result.allStocks && result.allStocks.length > 0
    ? (result.allStocks as Row[])
    : ((result.opportunities as unknown as Row[]) || []);
}

function screenedContracts(result: OptionScreenResult): Row[] {
  return Array.isArray(result.contracts) ? (result.contracts as Row[]) : [];
}

/** Round like the XLSX num() helper; non-finite → null. */
function xlsxNum(value: unknown, digits = 2): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? Number(value.toFixed(digits))
    : null;
}

/** One XLSX row per screened stock, mirroring generateScreenerXlsx's
 *  "Screened Stocks" row object exactly (same fallbacks, same
 *  rounding, same .toFixed throws). Lives here — not in
 *  screenerReportXlsx.ts — because that file is outside this
 *  slice; if generateScreenerXlsx's mapping ever changes, this
 *  mirror must change with it. */
function stockToXlsxRow(stock: Row): TabularCell[] {
  const t = (stock.technicals ?? {}) as Row;
  const rsiVal = t.rsi14 ?? stock.rsi14;
  const gapVal = t.gapPercent != null ? Number(t.gapPercent.toFixed(2)) : null;
  const macdVal = t.macdHistogram != null ? Number(t.macdHistogram.toFixed(2)) : null;
  return [
    stock.symbol,
    stock.companyName || stock.symbol,
    stock.sector || "Unknown",
    Number(stock.lastPrice.toFixed(2)),
    Number(stock.changePercent.toFixed(2)),
    gapVal,
    // #3932: sourced news sentiment or "-" — never the
    // price-derived day action, and never a "neutral" default.
    stock.indicators?.sentiment != null
      ? String(stock.indicators.sentiment).replace(/_/g, " ")
      : "-",
    stock.factorGrades?.quantRating || "-",
    stock.factorGrades?.value || "-",
    stock.factorGrades?.momentum || "-",
    rsiVal != null ? Number(rsiVal.toFixed(1)) : null,
    macdVal,
    stock.indicators?.screenScore ?? null,
    stock.peRatio != null ? Number(stock.peRatio.toFixed(1)) : null,
    stock.signal || "-",
    stock.source || LIVE_SOURCE_LABEL,
  ];
}

/** One XLSX row per matched contract, mirroring
 *  generateOptionsXlsx's "Screened Contracts" row object exactly
 *  (same fallbacks, same rounding). */
function contractToXlsxRow(c: Row): TabularCell[] {
  return [
    c.underlyingSymbol || c.symbol || "",
    xlsxNum(c.underlyingPrice),
    c.optionType || "",
    xlsxNum(c.strikePrice),
    c.expirationDate || "",
    c.daysToExpiration ?? null,
    c.moneyness || "",
    xlsxNum(c.bid),
    xlsxNum(c.ask),
    xlsxNum(c.lastPrice),
    xlsxNum(c.spreadPct, 1),
    c.volume ?? null,
    c.openInterest ?? null,
    xlsxNum(c.volumeOiRatio, 2),
    typeof c.impliedVolatility === "number"
      ? Number((c.impliedVolatility * 100).toFixed(1))
      : null,
    xlsxNum(c.delta, 3),
    xlsxNum(c.gamma, 3),
    xlsxNum(c.theta, 3),
    xlsxNum(c.vega, 3),
    c.quoteFreshness || "",
    c.technicalSignal || "",
    c.highlightReason || "",
  ];
}

/**
 * Stock table: SCREENER_CSV_COLUMNS headers ("Screened Stocks" tab
 * order), one row per screened stock. The csv table carries the
 * pre-formatted strings; the xlsx table carries the typed values.
 * At 0 records the table is headers-only — the renderer writes the
 * header row, matching the #1346 CSV acceptance; the old XLSX
 * (json_to_sheet([])) wrote an empty sheet with no headers, a quirk
 * no test pins, not a contract.
 */
export function buildScreenerTable(
  result: ScreenerRunResult,
  format: "csv" | "xlsx",
): TabularTable {
  const stocks = screenedStocks(result);
  return {
    headers: [...SCREENER_CSV_COLUMNS],
    rows:
      format === "csv"
        ? stocks.map(stockToRow)
        : stocks.map(stockToXlsxRow),
    sheetName: "Screened Stocks",
  };
}

/**
 * Options table: OPTIONS_CSV_COLUMNS headers ("Screened Contracts"
 * tab order), one row per matched contract. The csv table carries
 * the pre-formatted strings; the xlsx table carries the typed
 * values. At 0 contracts the csv table is headers-only (per
 * #1346's acceptance); the xlsx table keeps the old generator's
 * "(no contracts matched)" placeholder row with its single
 * "Underlying" header, exactly as json_to_sheet rendered it.
 */
export function buildOptionsTable(
  result: OptionScreenResult,
  format: "csv" | "xlsx",
): TabularTable {
  const contracts = screenedContracts(result);
  if (format === "xlsx" && contracts.length === 0) {
    return {
      headers: ["Underlying"],
      rows: [["(no contracts matched)"]],
      sheetName: "Screened Contracts",
    };
  }
  return {
    headers: [...OPTIONS_CSV_COLUMNS],
    rows:
      format === "csv"
        ? contracts.map(contractToRow)
        : contracts.map(contractToXlsxRow),
    sheetName: "Screened Contracts",
  };
}

/**
 * Stock CSV: one row per screened stock (allStocks when present,
 * else opportunities — the XLSX tab's own fallback), header row
 * first, headers only at 0 records. Rendered through the one
 * tabular renderer (csv-stringify + OWASP sanitization).
 */
export function generateScreenerCsv(result: ScreenerRunResult): string {
  return renderTabularCsv(buildScreenerTable(result, "csv"));
}

/**
 * Options CSV: one row per matched contract, header row first,
 * headers only at 0 contracts (per #1346's acceptance — unlike
 * the XLSX placeholder row). Rendered through the one tabular
 * renderer (csv-stringify + OWASP sanitization).
 */
export function generateOptionsCsv(result: OptionScreenResult): string {
  return renderTabularCsv(buildOptionsTable(result, "csv"));
}

/** Mirrors screenerXlsxFileName, with a .csv extension. */
export function screenerCsvFileName(result: { universe?: string; timestamp?: string }): string {
  const ts = (result.timestamp || new Date().toISOString()).slice(0, 10);
  const u = (result.universe || "tech").toLowerCase();
  return `screener-report-${u}-${ts}.csv`;
}

/** Mirrors optionsXlsxFileName, with a .csv extension. */
export function optionsCsvFileName(result: { scannedAt?: string }): string {
  const ts = (result.scannedAt || new Date().toISOString()).slice(0, 10);
  return `options-report-${ts}.csv`;
}

/** Minimal RFC-4180 parser for tests/verification (handles quoted
 *  fields, doubled quotes, and LF endings). */
export function parseScreenerCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else if (ch === "\r") {
      // Tolerate CRLF input; generated output is LF-only.
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}
