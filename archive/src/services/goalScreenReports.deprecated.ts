/** @deprecated superseded by src/supra/supradoc/core/renderers/goalScreenReports.ts (#7800 SupraDoc singularity); archived path-mirrored, content preserved. */
/**
 * Goal-screen report artifacts (issue #1335, job-truth program #1332).
 *
 * A completed goal-screen run produces a real report even with 0
 * records: PDF + CSV + XLSX, generated from the run result and stored
 * through the shared blob store (R2 when bound, DO-storage base64
 * otherwise — the same store the stock/options artifacts use).
 *
 * The 0-record case is the point: an empty report states its counts
 * and carries 0 data rows; it never skips, and a generation failure
 * is recorded per format (FAILURE_REPORT_PDF_GENERATION) without failing the run — the
 * #1278 (R5) failure contract, applied to goal-screen artifacts.
 */
import { createJobRunRecordAdapter } from "../data/createJobRunRecordPorts";
import { resolveIaaaTenant } from "@supra/sec/gateway/iaaaGithubEndToEnd";
import { resolvePlatformId } from "@supra/sec/audit/attributionEnvelope";


import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as XLSX from "@e965/xlsx";
import {
  renderTabularCsv,
  renderTabularXlsx,
  type TabularTable,
} from "@supra/doc";
import type { GoalDrivenScreenResult } from "./goalDrivenScreen";
import type { Env } from "../types";
import type { JobRunTrigger } from "../data/jobRunRecordPorts";
import type { SqlStorage } from "../orm";
import { yahooDataModeLabel } from "../workflows/stockScreenPlanner";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/goalScreenReports",
});

export type GoalScreenArtifactFormat = "pdf" | "xlsx" | "csv";

export const GOAL_SCREEN_CSV_HEADERS = [
  "symbol",
  "asset_class",
  "provider_id",
  "structures",
] as const;

export const GOAL_SCREEN_ARTIFACT_PREFIX = "goal_screen:";

export function goalScreenArtifactKey(
  format: GoalScreenArtifactFormat,
  id: string
): string {
  return `${GOAL_SCREEN_ARTIFACT_PREFIX}${format}:${id}`;
}

export function isGoalScreenArtifactKey(key: string): boolean {
  return key.startsWith(GOAL_SCREEN_ARTIFACT_PREFIX);
}

export function goalScreenFileName(
  format: GoalScreenArtifactFormat,
  result: GoalDrivenScreenResult
): string {
  return `goal-screen-${result.goalKind}-${result.outlook}.${format}`;
}

function hitRows(result: GoalDrivenScreenResult): string[][] {
  return result.hits.map((h) => [
    h.symbol,
    h.assetClass,
    h.providerId,
    (h.structures ?? []).join(";"),
  ]);
}

/**
 * SupraDoc (#7152) — the goal-screen table: GOAL_SCREEN_CSV_HEADERS
 * + one row per hit (headers only at 0 records), for both formats —
 * the CSV and the XLSX "Hits" sheet carry the same string rows, as
 * the old generators did (the CSV joined them; the XLSX wrote them
 * via aoa_to_sheet). Rendered through the one tabular renderer.
 */
export function buildGoalScreenTable(result: GoalDrivenScreenResult): TabularTable {
  return {
    headers: [...GOAL_SCREEN_CSV_HEADERS],
    rows: hitRows(result),
    sheetName: "Hits",
  };
}

/** CSV: header row plus one row per hit; headers only at 0 records.
 *  Rendered through the one tabular renderer (csv-stringify +
 *  OWASP sanitization). */
export function generateGoalScreenCsv(result: GoalDrivenScreenResult): string {
  return renderTabularCsv(buildGoalScreenTable(result));
}

/**
 * XLSX: a Hits sheet (headers + rows) and a Summary sheet (counts).
 * The Hits sheet renders through the one tabular renderer; the
 * renderer writes a single-sheet workbook, so its bytes are read
 * back and the Summary sheet (built below exactly as before) is
 * appended. Every cell value is unchanged, in the same order.
 */
export function generateGoalScreenXlsx(result: GoalDrivenScreenResult): Uint8Array {
  const wb = XLSX.read(renderTabularXlsx(buildGoalScreenTable(result)), {
    type: "array",
  });
  const wsSummary = XLSX.utils.aoa_to_sheet([
    ["field", "value"],
    ["goal", result.goalKind],
    ["outlook", result.outlook],
    ["status", result.status],
    ["stocks_scanned", result.counts.stocksScanned],
    ["stocks_matched", result.counts.stocksMatched],
    ["options_underlyings_scanned", result.counts.optionsUnderlyingsScanned],
    ["options_contracts_matched", result.counts.optionsContractsMatched],
    ["hits", result.counts.hits],
  ]);
  XLSX.utils.book_append_sheet(wb, wsSummary, "Summary");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as unknown as Uint8Array;
}

/** PDF: title, outcome, counts, and the hit list (or the 0-record note). */
export async function generateGoalScreenPdf(
  result: GoalDrivenScreenResult
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([612, 792]);
  let y = 752;
  const draw = (text: string, size: number, useBold = false, color = rgb(0, 0, 0)) => {
    if (y < 56) {
      page = doc.addPage([612, 792]);
      y = 752;
    }
    page.drawText(text, { x: 48, y, size, font: useBold ? bold : font, color });
    y -= size + 9;
  };
  draw(`Goal screen — ${result.goalKind} (${result.outlook})`, 16, true);
  draw(`Status: ${result.status}  ·  Completed: ${result.completedAt}`, 10);
  // Issue #4436: a Yahoo-mode run's PDF provenance names the mode
  // — the market-screen wording verbatim — never as a broker's live
  // run and never as plain Yahoo. Plain runs carry no such line.
  if (result.yahooDataMode) {
    draw(`Quotes: ${yahooDataModeLabel(result.yahooDataMode)}`, 10);
  }
  draw(
    `Stocks scanned: ${result.counts.stocksScanned}  ·  Stocks matched: ${result.counts.stocksMatched}`,
    10
  );
  draw(
    `Options underlyings scanned: ${result.counts.optionsUnderlyingsScanned}  ·  Contracts matched: ${result.counts.optionsContractsMatched}`,
    10
  );
  draw(`Records: ${result.counts.hits}`, 12, true);
  if (result.hits.length === 0) {
    draw("No records matched this goal screen.", 10, false, rgb(0.4, 0.4, 0.4));
  } else {
    draw("Hits:", 12, true);
    const shown = result.hits.slice(0, 100);
    for (const h of shown) {
      draw(
        `${h.symbol} — ${h.assetClass}${h.structures?.length ? ` (${h.structures.join(", ")})` : ""}`,
        10
      );
    }
    if (result.hits.length > shown.length) {
      draw(`... and ${result.hits.length - shown.length} more`, 10);
    }
  }
  return doc.save();
}

/**
 * Record one goal-screen run in the job-outcome sink (multi-tenant
 * run ledger). Goal runs have no async-job tree, so without this row
 * they never appear in Workflow Runs even though their artifacts and
 * canonical report exist. Keyed by the run id, so a re-record (direct
 * + workflow path on the same run) converges on one row.
 * Never throws — a sink failure must not fail the run.
 */
export interface GoalRunOutcomeRecord {
  id: string;
  trigger: JobRunTrigger;
  status: "completed" | "failed" | "partial";
  scanned?: number;
  matched?: number;
  error?: string;
  pdfKey?: string;
  xlsxKey?: string;
  csvKey?: string;
  reportUrl?: string;
  origin?: string;
  createdAt?: string;
}

export async function recordGoalRunOutcome(
  sql: SqlStorage | null | undefined,
  run: GoalRunOutcomeRecord,
  project?: { env: Partial<Env>; userLogin?: string | null },
): Promise<void> {
  // Issue #6101 — `sql` is kept for call compatibility only; the
  // outcome no longer touches the DO. The fold runs when the
  // caller passes `project` (its env).
  void sql;
  try {
    // Issue #6101 — when the caller passes `project` (its env),
    // the outcome folds directly onto D1 (no DO row, no
    // projection); best-effort, never fails the run. Without a
    // project env there is no D1 gateway, and the outcome is not
    // recorded anywhere — the DO sink is gone.
    if (project?.env) {
      const ledgerStore = createJobRunRecordAdapter(project.env);
      if (!ledgerStore) {
        throw new Error("[run-ledger] D1 run-ledger binding unbound (AGENT_DB) (#6101).");
      }
      await ledgerStore.foldJobOutcome(
        {
          id: run.id,
          kind: "goal",
          trigger: run.trigger,
          status: run.status,
          scanned: run.scanned,
          matched: run.matched,
          codedError: run.error,
          reportUrl: run.reportUrl,
          pdfKey: run.pdfKey,
          xlsxKey: run.xlsxKey,
          csvKey: run.csvKey,
          origin: run.origin ?? "goal-screen",
          createdAt: run.createdAt,
        },
        resolveIaaaTenant(project.env),
        resolvePlatformId(project.env.PLATFORM_ID),
        Date.now(),
      );
    }
  } catch (err) {
    structuredLog.warn("goal_screen.outcome_write_failed", {
      message: `[GoalScreenReports] outcome write failed for run ${run.id}: ${err instanceof Error ? err.message : String(err)}`,
      runId: run.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export interface GoalScreenArtifactOutcome {
  pdfKey?: string;
  pdfStatus: "generated" | "failed";
  pdfError?: string;
  xlsxKey?: string;
  xlsxStatus: "generated" | "failed";
  xlsxError?: string;
  csvKey?: string;
  csvStatus: "generated" | "failed";
  csvError?: string;
}

interface BlobStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

/**
 * SupraDoc content registration (#7152): the goal-screen
 * content model is the goal-screen run result itself
 * (GoalDrivenScreenResult) — the persisted analyzed artifact
 * + config the engine's content renderer resolves for type
 * "goal-screen". The PDF/CSV/XLSX generators above are the
 * type's FORMAT renderers (wrapped by the engine's
 * contentRenderers.ts); this function is the registration
 * call site the engine calls with its content registry.
 *
 * Contract note: the design note (supradoc-build-log
 * 2026-12-03) states the registry as "type → content
 * renderer" but names no method; this helper binds to a
 * registerContentRenderer(type, renderer) method structurally.
 * src/supra/supradoc/core/registry.ts does not exist yet in this
 * branch (only pdfConformance.ts has landed) — the engine
 * subagent confirms or adjusts this one call when wiring
 * contentRenderers.ts. No second registry is created here:
 * the registry object is a parameter, never constructed.
 */
export function registerGoalScreenContentRenderer(
  registry: {
    registerContentRenderer: (
      type: string,
      renderer: (input: unknown) => unknown,
    ) => void;
  },
): void {
  registry.registerContentRenderer("goal-screen", (input) =>
    toGoalScreenContentModel(input),
  );
}

/**
 * Validate an engine input into the goal-screen content
 * model. A shape that is not a goal-screen run result is
 * refused by name — never cast blindly into the renderers.
 */
export function toGoalScreenContentModel(input: unknown): GoalDrivenScreenResult {
  const result = (input ?? {}) as Partial<GoalDrivenScreenResult>;
  if (
    !result ||
    typeof result !== "object" ||
    typeof result.goalKind !== "string" ||
    typeof result.outlook !== "string" ||
    !Array.isArray(result.hits) ||
    !result.counts ||
    typeof result.counts !== "object"
  ) {
    throw new Error(
      "SUPRADOC_GOAL_SCREEN_CONTENT_INVALID: the goal-screen content renderer needs a GoalDrivenScreenResult (goalKind, outlook, hits, counts) — refusing to render another shape as a goal-screen report.",
    );
  }
  return result as GoalDrivenScreenResult;
}
export async function generateAndStoreGoalScreenArtifacts(
  env: { REPORTS_BUCKET?: unknown },
  storage: BlobStorage,
  result: GoalDrivenScreenResult,
  // Issue #4782 S3 — the per-tenant settings map, when the
  // caller has one (settings beat env in the resolver). Absent
  // → env-only, as before.
  settings?: Record<string, string | undefined>
): Promise<GoalScreenArtifactOutcome> {
  const { putReportPdf } = await import("./reportBlobStore");
  const { resolvePipelinePolicy } = await import("@supra/set");
  const { withRetry } = await import("./resilience");
  const { codedMessage, hasOutcomeCodePrefix } = await import("../outcomes/outcomeAspects");
  const policy = resolvePipelinePolicy(env as Record<string, unknown>, settings);
  const contentTypes: Record<GoalScreenArtifactFormat, string> = {
    pdf: "application/pdf",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv",
  };
  const outcome: GoalScreenArtifactOutcome = {
    pdfStatus: "failed",
    xlsxStatus: "failed",
    csvStatus: "failed",
  };
  const formats: GoalScreenArtifactFormat[] = ["pdf", "xlsx", "csv"];
  for (const format of formats) {
    const statusKey = `${format}Status` as "pdfStatus" | "xlsxStatus" | "csvStatus";
    const keyKey = `${format}Key` as "pdfKey" | "xlsxKey" | "csvKey";
    const errorKey = `${format}Error` as "pdfError" | "xlsxError" | "csvError";
    try {
      const key = goalScreenArtifactKey(format, crypto.randomUUID().slice(0, 8));
      const bytes =
        format === "pdf"
          ? await generateGoalScreenPdf(result)
          : format === "xlsx"
            ? generateGoalScreenXlsx(result)
            : new TextEncoder().encode(generateGoalScreenCsv(result));
      await withRetry(
        async () => {
          await putReportPdf(
            env as { REPORTS_BUCKET?: R2Bucket },
            storage,
            key,
            goalScreenFileName(format, result),
            bytes,
            contentTypes[format]
          );
        },
        policy.retry.report,
        { label: `goal-screen-artifact:${format}` }
      );
      outcome[keyKey] = key;
      outcome[statusKey] = "generated";
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      outcome[statusKey] = "failed";
      outcome[errorKey] = hasOutcomeCodePrefix(message)
        ? message
        : codedMessage("FAILURE_REPORT_PDF_GENERATION", message);
      structuredLog.error("goal_screen.artifact_failed", {
        message: `[GoalScreenReports] ${format} artifact failed: ${outcome[errorKey]}`,
        format,
        error: outcome[errorKey],
      });
    }
  }
  return outcome;
}
