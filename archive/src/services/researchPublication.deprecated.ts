/**
 * @deprecated Superseded by src/supra/suprapub/core/researchPublication.ts (SupraPub slice 5, #7579).
 * Archived path-mirrored per gitops §22; zero callers.
 */
/**
 * Issue #6892 — the research publication shape and its mapping, as
 * pure service-layer functions. Moved verbatim from
 * `src/agents/orchestrator/researchPublish.ts` so the workflow-
 * resident generate stage (`researchWorkflowStageServices`) and
 * the publish leg share one home for the mapping instead of a
 * second copy: the generate stage returns the mapped publication,
 * the deliver stage consumes it, and the publish leg keeps calling
 * the same functions through this module.
 */
import type { ResearchReportArtifactOutcome } from "../trading";

/** The publication shape the publish/deliver legs consume. */
export interface ResearchPublication {
  reportId: string | null;
  created: boolean;
  artifacts: ResearchReportArtifactOutcome;
}

/**
 * Map a generate stage's output into the publication shape. Accepts
 * both shapes the leg can receive: the generate.apply step's raw
 * output (formats matrix + per-format keys) and an already-mapped
 * publication (a caller that ran the stage first). Unknown/missing
 * fields read as failed, never as generated.
 */
export function publicationFromGenerateStageOutput(output: unknown): ResearchPublication {
  const out = (output !== null && typeof output === "object" ? output : {}) as Record<
    string,
    unknown
  >;
  const existing = out.artifacts;
  if (
    existing !== null &&
    typeof existing === "object" &&
    typeof (existing as Record<string, unknown>).pdfStatus === "string" &&
    typeof (existing as Record<string, unknown>).xlsxStatus === "string" &&
    typeof (existing as Record<string, unknown>).csvStatus === "string"
  ) {
    return {
      reportId: typeof out.reportId === "string" ? out.reportId : null,
      created: out.created === true,
      artifacts: existing as ResearchReportArtifactOutcome,
    };
  }
  const formats = (out.formats !== null && typeof out.formats === "object" ? out.formats : {}) as Record<
    string,
    { status?: unknown; error?: unknown }
  >;
  const statusOf = (format: string): "generated" | "failed" =>
    formats[format]?.status === "generated" ? "generated" : "failed";
  const pdfKey = typeof out.pdfKey === "string" && out.pdfKey.length > 0 ? out.pdfKey : undefined;
  const xlsxKey =
    typeof out.xlsxKey === "string" && out.xlsxKey.length > 0 ? out.xlsxKey : undefined;
  const csvKey = typeof out.csvKey === "string" && out.csvKey.length > 0 ? out.csvKey : undefined;
  const errorOf = (format: string): string | undefined => {
    const error = formats[format]?.error;
    return typeof error === "string" && error.length > 0 ? error : undefined;
  };
  const pdfError = errorOf("pdf");
  const xlsxError = errorOf("xlsx");
  const csvError = errorOf("csv");
  return {
    reportId: typeof out.reportId === "string" ? out.reportId : null,
    created: out.created === true,
    artifacts: {
      pdfStatus: statusOf("pdf"),
      xlsxStatus: statusOf("xlsx"),
      csvStatus: statusOf("csv"),
      ...(pdfKey ? { pdfKey } : {}),
      ...(xlsxKey ? { xlsxKey } : {}),
      ...(csvKey ? { csvKey } : {}),
      ...(pdfError ? { pdfError } : {}),
      ...(xlsxError ? { xlsxError } : {}),
      ...(csvError ? { csvError } : {}),
    },
  };
}

/** The all-failed publication for a generate stage that refused outright. */
export function failedPublication(error: unknown): ResearchPublication {
  const message = error instanceof Error ? error.message : String(error);
  return {
    reportId: null,
    created: false,
    artifacts: {
      pdfStatus: "failed",
      pdfError: message,
      xlsxStatus: "failed",
      xlsxError: message,
      csvStatus: "failed",
      csvError: message,
    },
  };
}
