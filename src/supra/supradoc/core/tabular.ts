/**
 * SupraDoc tabular renderer (#7152) — the ONE tabular renderer.
 *
 * csv-stringify/sync + OWASP formula-injection sanitization +
 * @e965/xlsx. It replaces the hand-rolled `generateTabular` (a private
 * function in src/services/shardExecutors.ts:975); the consolidation
 * slice rewires that function's call sites to this renderer. No
 * hand-rolled format engine lives here: CSV quoting is
 * csv-stringify's, the workbook is @e965/xlsx's.
 *
 * Pure functions of (rows + config): no clock reads, no live fetch.
 * CSV uses LF record endings and no BOM, so identical input renders
 * identical text on every run.
 */
import { stringify } from "csv-stringify/sync";
import * as XLSX from "@e965/xlsx";

export const TABULAR_CSV_CONTENT_TYPE = "text/csv";
export const TABULAR_XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export type TabularCell = string | number | boolean | null | undefined;

export interface TabularTable {
  headers: string[];
  rows: TabularCell[][];
  /** Sheet name for the workbook; defaults to "Report". */
  sheetName?: string;
}

/**
 * OWASP CSV Injection: a cell that can be interpreted as a formula
 * must not reach the sheet as one. The dangerous leading characters
 * are =, +, -, @, |, % (and tab / carriage return, which some
 * parsers treat as formula starters), checked after leading spaces
 * and tabs — a leading space does not make "=cmd" safe. The cell is
 * neutralized by prefixing a single quote, which marks the whole cell
 * as text in spreadsheet applications; the original content is
 * preserved verbatim after the quote.
 *
 * Genuine numbers stay numeric: a numeric -5 is a number, not a
 * formula, and must not gain a quote. Only string cells are
 * sanitized.
 */
const FORMULA_LEADERS = new Set(["=", "+", "-", "@", "|", "%", "\t", "\r"]);

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const text = String(value);
  const stripped = text.replace(/^[ \t]+/, "");
  if (stripped.length > 0 && FORMULA_LEADERS.has(stripped[0])) {
    return `'${text}`;
  }
  return text;
}

/** Render one table as CSV text (headers + rows, LF endings). */
export function renderTabularCsv(table: TabularTable): string {
  const records = [
    table.headers.map((h) => sanitizeCsvCell(h)),
    ...table.rows.map((row) => row.map((cell) => sanitizeCsvCell(cell))),
  ];
  return stringify(records, { record_delimiter: "\n" });
}

/** Render one table as an XLSX workbook (one sheet, headers + rows). */
export function renderTabularXlsx(table: TabularTable): Uint8Array {
  const wb = XLSX.utils.book_new();
  const sheetName = table.sheetName ?? "Report";
  const aoa: unknown[][] = [
    table.headers,
    ...table.rows.map((row) =>
      row.map((cell) => (cell === undefined ? null : cell)),
    ),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as unknown as Uint8Array;
}
