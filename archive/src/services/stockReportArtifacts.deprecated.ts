/** @deprecated superseded by src/supra/supradoc/core/stockArtifacts.ts (#7800 SupraDoc singularity); archived path-mirrored, content preserved. */
/**
 * Issue #2911 (G4): the ONE generation path for stock report artifacts
 * (PDF + XLSX + CSV).
 *
 * Before this module, PDF went through the unified report pipeline
 * (#914/#680) inside ScreenerGateways.generateRunPdf, while XLSX and CSV
 * were generated inline in ScreenerGateways.persistRun and again (for shard
 * datasets) in the shard executor's tabular leg — three call sites, two
 * status languages, and a detail view with no CSV row at all. Every
 * stock artifact now flows through this module:
 *
 *  - PDF: the unified report pipeline (runReportPipeline), with exactly
 *    the inputs generateRunPdf used — the pipeline remains the only PDF
 *    path (#914, #1023 S4: no direct-generator fallback).
 *  - XLSX/CSV: the trading generators, retried under the R1 report
 *    policy, stored per-run plus the latest pointer, exactly as the
 *    agent legs did (#1278 R5, #2062).
 *
 * The module generates and stores the tabular legs (generate + blob
 * puts + latest pointer) and mutates the run record the way the agent
 * legs did: a successful leg sets key + "generated"; a failed leg sets
 * "failed" + a coded error and leaves no key, and never throws. The
 * PDF latest-pointer copy (fetch stored bytes, per-run + latest puts)
 * stays in ScreenerGateways.generateRunPdf, because it needs the agent's
 * ReportAssetAgent fallback — storage, not generation.
 *
 * A format the caller did not request records "never-attempted" (see
 * stockReportFormatStatus.ts), never "missing" or "failed". "skipped"
 * is not produced here: it is a policy outcome, not a generation
 * outcome, and only a recorded "skipped" passes through the resolver.
 *
 * Out of scope, explicitly: the options tabular legs in the shard
 * executor keep their own options generators — options is a separate
 * domain (#2621), not a second stock path.
 */

import type { ScreenerRunResult } from "../supra/suprares/ports/screenerPorts";

import { codedMessage } from "../outcomes/outcomeAspects";
import { resolvePipelinePolicy } from "@supra/set";
import { getReportPdf, putReportPdf } from "./reportBlobStore";
import { withRetry } from "./resilience";
import * as XLSX from "@e965/xlsx";
// Issue #7213: the report modules are imported directly, not through the
// trading barrel — the barrel no longer re-exports them, so a Node-only
// dependency they carry (csv-stringify via tabular.ts) cannot leak into
// the client bundle through a barrel import.
import {
  buildScreenerTable,
  generateScreenerCsv,
  SCREENER_CSV_KEY_PREFIX,
  screenerCsvFileName,
} from "../trading/screenerReportCsv";
import {
  generateScreenerXlsx,
  SCREENER_FORMULA_DOCUMENTATION,
  screenerXlsxFileName,
} from "../trading";
import { resolveScreenerPdfSectionConfig } from "../trading";
import {
  renderTabularCsv,
  renderTabularXlsx,
} from "@supra/doc";
import { runReportPipeline } from "./unifiedReportPipeline";
import type { StockReportFormatStatus } from "./stockReportFormatStatus";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/stockReportArtifacts",
});

export type StockReportFormat = "pdf" | "xlsx" | "csv";

export interface StockReportArtifactOutcome {
  format: StockReportFormat;
  status: StockReportFormatStatus;
  key?: string;
  fileName?: string;
  error?: string;
}

export type StockReportArtifactsOutcome = Record<StockReportFormat, StockReportArtifactOutcome>;

/** The stock XLSX per-run key family (same family the agent leg used). */
export const STOCK_XLSX_KEY_PREFIX = "screener:xlsx:";
export const STOCK_XLSX_LATEST_KEY = "screener:latest.xlsx";
export const STOCK_CSV_LATEST_KEY = "screener:latest.csv";

export interface GenerateStockReportArtifactsInput {
  env: unknown;
  storage: any;
  result: ScreenerRunResult;
  userLogin: string;
  /**
   * Issue #4782 S3 — the per-tenant settings map (`pipeline.*`
   * values), when the caller has one (settings beat env in the
   * resolver). Absent → env-only, as before.
   */
  settings?: Record<string, string | undefined>;
  /** Formats to generate; default all three. Anything omitted is never-attempted. */
  formats?: StockReportFormat[];
  /** PDF section config; resolved from env (code defaults + overrides, #2088) when omitted. */
  pdfOptions?: { sections: unknown };
  /**
   * Issue #6699 — workflow residency blob storage: when set,
   * the PDF leg generates + stores in-process instead of
   * delegating to the ReportAssetAgent DO.
   */
  residencyStorage?: {
    put: (key: string, value: unknown) => Promise<void>;
    get: (key: string) => Promise<unknown>;
  };
}

async function generatePdfLeg(
  input: GenerateStockReportArtifactsInput,
): Promise<StockReportArtifactOutcome> {
  const { env, storage, result, userLogin } = input;
  const pdfOptions = input.pdfOptions ?? {
    sections: resolveScreenerPdfSectionConfig(env as unknown as Record<string, string | undefined>),
  };
  const pipelineResult = await runReportPipeline(
    env as { REPORTS_BUCKET?: unknown; REPORT_ASSET_AGENT?: unknown },
    storage,
    {
      type: "screener",
      trigger: result.trigger === "manual" ? "manual" : "scheduled",
      result,
      userLogin,
      title: `Market screen — ${String((result as any).universe ?? (result as any).sector ?? "ALL")}`,
      summary: result.success
        ? `Scanned ${result.totalScanned} symbols, ${result.matchedCount} matched.`
        : `Screen failed: ${(result as any).error ?? "unknown error"}.`,
      timestamp: result.timestamp,
      pdfOptions: pdfOptions as never,
    },
    // Issue #4782 S3 — the settings map rides the PDF leg too.
    input.settings,
    input.residencyStorage,
  );
  if (pipelineResult.pdfStatus === "generated") {
    result.pdfKey = pipelineResult.pdfKey;
    result.pdfStatus = "generated";
    // A regenerated run must not keep its previous failure on record.
    delete (result as any).pdfError;
    return { format: "pdf", status: "generated", key: pipelineResult.pdfKey };
  }
  // Issue #1023 (S4): NO direct-generator fallback — the unified
  // pipeline is the only PDF path (#914/#680). Issue #822: do NOT
  // swallow. Record the failure explicitly so the publisher knows
  // not to fall back to a stale PDF.
  result.pdfStatus = "failed";
  result.pdfError = pipelineResult.pdfError;
  structuredLog.error("stock_report.pdf_generation_failed", {
    message: "[stockReportArtifacts] PDF generation failed",
    error: result.pdfError,
  });
  return { format: "pdf", status: "failed", error: pipelineResult.pdfError };
}

async function generateXlsxLeg(
  input: GenerateStockReportArtifactsInput,
): Promise<StockReportArtifactOutcome> {
  const { env, storage, result } = input;
  // Issue #1278 (#1173 R5): generate+store retries under the R1 report
  // policy — a transient blob-store failure no longer fails the XLSX.
  const reportRetry = resolvePipelinePolicy(env as unknown as Record<string, unknown>, input.settings).retry.report;
  const xlsxKey = `${STOCK_XLSX_KEY_PREFIX}${crypto.randomUUID().slice(0, 8)}`;
  try {
    let fileName = "";
    await withRetry(async () => {
      const xlsxBytes = generateScreenerXlsx(result);
      fileName = screenerXlsxFileName(result);
      await putReportPdf(env as Parameters<typeof putReportPdf>[0], storage, xlsxKey, fileName, xlsxBytes);
      await putReportPdf(env as Parameters<typeof putReportPdf>[0], storage, STOCK_XLSX_LATEST_KEY, fileName, xlsxBytes);
      if (input.residencyStorage) {
        const stored = await getReportPdf(env as Parameters<typeof getReportPdf>[0], storage, xlsxKey);
        if (!stored) {
          throw new Error(
            "STOCK_XLSX_RESIDENCY_STORE_UNVERIFIED: workflow-residency XLSX write was not readable back — refusing to claim it generated",
          );
        }
      }
      result.xlsxKey = xlsxKey;
      result.xlsxStatus = "generated";
    }, reportRetry, { label: "screener-xlsx" });
    return { format: "xlsx", status: "generated", key: xlsxKey, fileName };
  } catch (xlsxErr) {
    result.xlsxStatus = "failed";
    result.xlsxError = codedMessage(
      "FAILURE_REPORT_XLSX_GENERATION",
      xlsxErr instanceof Error ? xlsxErr.message : String(xlsxErr),
    );
    structuredLog.error("stock_report.xlsx_generation_failed", {
      message: "[stockReportArtifacts] XLSX generation failed",
      error: result.xlsxError,
    });
    return { format: "xlsx", status: "failed", error: result.xlsxError };
  }
}

async function generateCsvLeg(
  input: GenerateStockReportArtifactsInput,
): Promise<StockReportArtifactOutcome> {
  const { env, storage, result } = input;
  // Issue #2062: every stock run records its full document set. Same
  // contract as the XLSX leg: retried under the R1 report policy, and
  // a real failure is recorded on the run instead of failing the screen.
  const reportRetry = resolvePipelinePolicy(env as unknown as Record<string, unknown>, input.settings).retry.report;
  const csvKey = `${SCREENER_CSV_KEY_PREFIX}${crypto.randomUUID().slice(0, 8)}`;
  try {
    let fileName = "";
    await withRetry(async () => {
      const csvBytes = new TextEncoder().encode(generateScreenerCsv(result));
      fileName = screenerCsvFileName(result);
      await putReportPdf(env as Parameters<typeof putReportPdf>[0], storage, csvKey, fileName, csvBytes, "text/csv");
      await putReportPdf(env as Parameters<typeof putReportPdf>[0], storage, STOCK_CSV_LATEST_KEY, fileName, csvBytes, "text/csv");
      if (input.residencyStorage) {
        const stored = await getReportPdf(env as Parameters<typeof getReportPdf>[0], storage, csvKey);
        if (!stored) {
          throw new Error(
            "STOCK_CSV_RESIDENCY_STORE_UNVERIFIED: workflow-residency CSV write was not readable back — refusing to claim it generated",
          );
        }
      }
      result.csvKey = csvKey;
      result.csvStatus = "generated";
    }, reportRetry, { label: "screener-csv" });
    return { format: "csv", status: "generated", key: csvKey, fileName };
  } catch (csvErr) {
    result.csvStatus = "failed";
    result.csvError = codedMessage(
      "FAILURE_REPORT_CSV_GENERATION",
      csvErr instanceof Error ? csvErr.message : String(csvErr),
    );
    structuredLog.error("stock_report.csv_generation_failed", {
      message: "[stockReportArtifacts] CSV generation failed",
      error: result.csvError,
    });
    return { format: "csv", status: "failed", error: result.csvError };
  }
}

export async function generateStockReportArtifacts(
  input: GenerateStockReportArtifactsInput,
): Promise<StockReportArtifactsOutcome> {
  const requested = new Set(input.formats ?? (["pdf", "xlsx", "csv"] as StockReportFormat[]));
  const pdf = requested.has("pdf")
    ? await generatePdfLeg(input)
    : { format: "pdf" as const, status: "never-attempted" as const };
  const xlsx = requested.has("xlsx")
    ? await generateXlsxLeg(input)
    : { format: "xlsx" as const, status: "never-attempted" as const };
  const csv = requested.has("csv")
    ? await generateCsvLeg(input)
    : { format: "csv" as const, status: "never-attempted" as const };
  return { pdf, xlsx, csv };
}

/**
 * The shard executor's stock tabular leg, through this module: given a
 * shard dataset, produce the workbook/CSV bytes and file name. The
 * caller keeps its own retry policy and blob puts (the shard store leg
 * owns the key), so this helper is pure generation — it throws on
 * failure, and the stock chain keeps its existing throw.
 *
 * SupraDoc (#7152): both formats render through the one tabular
 * renderer (buildScreenerTable + renderTabularCsv/renderTabularXlsx)
 * — the CSV text and the "Screened Stocks" sheet's cell values are
 * the generators' own, byte-identical except the renderer's quoting
 * and the intentional OWASP sanitization on CSV string cells. The
 * XLSX renderer writes a single-sheet workbook, so its bytes are
 * read back and the "Formulas & Methodology" sheet (built below
 * exactly as generateScreenerXlsx built it) is appended; the
 * workbook keeps both tabs in the same order. One deliberate
 * formatting-only difference: the "Screened Stocks" sheet carries
 * no !cols widths (the renderer sets none). At 0 records the
 * workbook is headers-only on Tab 1 (the old json_to_sheet([])
 * wrote an empty sheet with no headers — a quirk no test pins).
 */
export function generateStockTabularBytes(
  format: "xlsx" | "csv",
  dataset: ScreenerRunResult,
): { fileName: string; bytes: Uint8Array } {
  if (format === "xlsx") {
    const wb = XLSX.read(renderTabularXlsx(buildScreenerTable(dataset, "xlsx")), {
      type: "array",
    });
    const formulaRows = SCREENER_FORMULA_DOCUMENTATION.map((item) => ({
      "Column Name": item.columnName,
      "Field Key": item.fieldKey,
      "Data Source / Provenance": item.provenance,
      "Calculation Formula": item.formula,
      "Description & Interpretation": item.description,
    }));
    const wsFormulas = XLSX.utils.json_to_sheet(formulaRows);
    wsFormulas["!cols"] = [
      { wch: 18 }, // Column Name
      { wch: 22 }, // Field Key
      { wch: 32 }, // Data Source / Provenance
      { wch: 55 }, // Calculation Formula
      { wch: 45 }, // Description & Interpretation
    ];
    XLSX.utils.book_append_sheet(wb, wsFormulas, "Formulas & Methodology");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    return {
      fileName: screenerXlsxFileName(dataset),
      bytes: new Uint8Array(buffer),
    };
  }
  return {
    fileName: screenerCsvFileName(dataset),
    bytes: new TextEncoder().encode(
      renderTabularCsv(buildScreenerTable(dataset, "csv")),
    ),
  };
}
