/**
 * SupraRes core — the screener artifact plan (#8007): the pure
 * naming and outcome-shaping decisions behind the doors' report
 * generation. Key families, latest-pointer keys, the strategy
 * report's three legs, and the regenerated-PDF outcome are data
 * here; the doors render, store, and record through their ports.
 */

/** Latest-pointer keys, the families the old getters served. */
export const SCREENER_LATEST_KEYS = {
  screenerPdf: "screener:latest.pdf",
  screenerXlsx: "screener:latest.xlsx",
  screenerCsv: "screener:latest.csv",
  optionsPdf: "options:latest.pdf",
  optionsXlsx: "options:latest.xlsx",
  optionsCsv: "options:latest.csv",
} as const;

export const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const CSV_CONTENT_TYPE = "text/csv";
export const PDF_CONTENT_TYPE = "application/pdf";

/** The 8-character artifact id suffix the doors mint from a UUID. */
export function artifactIdSuffix(uuid: string): string {
  return uuid.slice(0, 8);
}

export function optionsArtifactKey(format: "xlsx" | "csv", id: string): string {
  return `options:${format}:${id}`;
}

export function strategyArtifactKey(
  format: "pdf" | "xlsx" | "csv",
  id: string,
): string {
  return `options:${format}:strategy:${id}`;
}

export function screenerPdfArtifactKey(id: string): string {
  return `screener:pdf:${id}`;
}

/** The canonical generation id of a screener run at a timestamp. */
export function screenerGenerationId(timestamp: string): string {
  return `screener:${timestamp}`;
}

export interface StrategyReportLegPlan {
  format: "pdf" | "xlsx" | "csv";
  key: string;
  contentType: string;
  /** Coded failure wrapper for the leg; null = the raw message. */
  errorCode: string | null;
  /** Canonical-record title for the stored artifact. */
  title: string;
}

/**
 * The strategy report's three legs for one generation id: keys,
 * content types, failure codes, and record titles. The PDF leg
 * carries no error code (its failures surface raw, as shipped);
 * the tabular legs wrap theirs.
 */
export function strategyReportLegPlan(id: string): StrategyReportLegPlan[] {
  return [
    {
      format: "pdf",
      key: strategyArtifactKey("pdf", id),
      contentType: PDF_CONTENT_TYPE,
      errorCode: null,
      title: "Strategy report (PDF)",
    },
    {
      format: "xlsx",
      key: strategyArtifactKey("xlsx", id),
      contentType: XLSX_CONTENT_TYPE,
      errorCode: "FAILURE_REPORT_XLSX_GENERATION",
      title: "Strategy report (XLSX)",
    },
    {
      format: "csv",
      key: strategyArtifactKey("csv", id),
      contentType: CSV_CONTENT_TYPE,
      errorCode: "FAILURE_REPORT_CSV_GENERATION",
      title: "Strategy report (CSV)",
    },
  ];
}

/** One format outcome of a SupraDoc generateReport call, as read here. */
export interface GeneratedFormatOutcomeLike {
  format: string;
  status: string;
  body?: string | Uint8Array;
  error?: string;
  fileName?: string;
}

export type RegeneratedPdfOutcome =
  | { ok: true; bytes: Uint8Array; fileName: string }
  | { ok: false; error?: string };

/**
 * The regenerated PDF from a generateReport outcome set: the pdf
 * leg's bytes and file name when it generated, else the leg's
 * error (absent when the engine produced no pdf leg at all — the
 * caller names that failure).
 */
export function pdfOutcomeFromGenerated(
  outcomes: ReadonlyArray<GeneratedFormatOutcomeLike>,
): RegeneratedPdfOutcome {
  const pdf = outcomes.find((o) => o.format === "pdf");
  if (!pdf || pdf.status !== "generated" || pdf.body === undefined) {
    return { ok: false, error: pdf?.error };
  }
  return {
    ok: true,
    bytes:
      typeof pdf.body === "string"
        ? new TextEncoder().encode(pdf.body)
        : pdf.body,
    fileName: pdf.fileName ?? "screener-report.pdf",
  };
}
