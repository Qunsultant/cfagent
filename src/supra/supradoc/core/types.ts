/**
 * SupraDoc engine types (#7152).
 *
 * The canonical vocabularies — 6 report types, 7 formats — are stated
 * once, in `registry.ts`. This module holds the shapes only, never the
 * lists, so no second vocabulary can drift in here.
 *
 * Zero DO dependency (owner rule 2026-11-29, DECIDED): nothing in this
 * module — or in the engine it types — calls, reads, or runs on a
 * Durable Object, and no agent is involved in generation.
 */
import type { GenerateJobDefinition } from "../../../services/generateJobs";
import type { ScreenerPdfOptions } from "../../../trading";

/** The six report types (supradoc.md §2; registry.ts states them once). */
export type SupraDocReportType =
  | "screener"
  | "options"
  | "research"
  | "opportunity-hunt"
  | "goal-screen"
  | "discovery";

/** The seven report formats (supradoc.md §2; registry.ts states them once). */
export type SupraDocFormat =
  | "pdf"
  | "xlsx"
  | "csv"
  | "json"
  | "markdown"
  | "ux"
  | "chat";

/** Per-format outcome status — the options-assembler vocabulary (#2621 P0). */
export type SupraDocFormatStatus = "generated" | "failed" | "skipped";

export interface SupraDocFormatOutcome {
  format: SupraDocFormat;
  status: SupraDocFormatStatus;
  /** Blob key the artifact was (or will be) persisted under. */
  key?: string;
  fileName?: string;
  /** SHA-256 hex of the rendered body, recorded at write, verified at serve. */
  sha256?: string;
  /** Present only when status is "failed" — the reason, naming the format. */
  error?: string;
  /** Rendered body, present only when generated. Text for text formats, bytes for binary. */
  body?: Uint8Array | string;
  contentType?: string;
  /** Chat payload (id + summary + link), present only on a generated chat outcome. */
  chat?: { canonicalReportId: string; summary: string; link: string };
  /** Serve-verification result, present only on a ux outcome. */
  verified?: boolean;
}

/** Configuration threaded as stage inputs — never read from a DO at stage time. */
export interface SupraDocGenerateConfig {
  title?: string;
  summary?: string;
  /** Section config for the screener PDF generator (issue #2088). */
  pdfOptions?: ScreenerPdfOptions;
  /**
   * Deterministic timestamp for renders (J5). Bespoke PDF dates are set
   * from this value; without it a bespoke PDF carries pdf-lib's
   * wall-clock stamp and is not byte-deterministic. The generateJobs
   * document PDF already sets its dates from finishedAt.
   */
  finishedAtIso?: string;
  /** Link prefix for the chat outcome; defaults to "" (relative /api/reports/<id>). */
  reportLinkBase?: string;
  /** True when the artifact renders a shard partition of the input. */
  partitioned?: boolean;
  /** The run's validated criteria, when the run screened on filters. */
  criteria?: Record<string, unknown>;
}

export interface SupraDocGenerateRequest {
  type: SupraDocReportType;
  formats: readonly SupraDocFormat[];
  /**
   * The persisted stage output the content renderer consumes: the
   * analyzed dataset artifact for the document-model path
   * (AnalyzedDatasetArtifact), or the family's run result for the
   * bespoke PDF path (ScreenerRunResult, ResearchReport,
   * OptionScreenResult, OpportunityHuntResult, GoalDrivenScreenResult,
   * DiscoveryReportInput). The two inputs are distinct on purpose:
   * the rich per-symbol fields the bespoke screener report carries
   * are not in the analyzed artifact (generateJobs.ts #5825), so one
   * field cannot serve both paths.
   */
  analyzedArtifact: unknown;
  /**
   * The family run result for the bespoke PDF generators, when the
   * caller has one (route/door call sites do; the generate.apply step
   * hand-off does not — the analyze step's output is ids + counts, so
   * on the step path the bespoke PDF refuses by name
   * (SUPRADOC_NO_FAMILY_RESULT) and the pdf format renders the
   * document PDF when a document model exists (the pdf dispatch,
   * #7174 — the input shape selects the renderer up front, not a
   * fallback); with no document the pdf outcome fails by name and
   * the document formats still ship). Absent ⇒ the PDF thunk
   * falls back to `analyzedArtifact`, except when that is an
   * analyzed dataset, where it fails by name
   * (SUPRADOC_NO_FAMILY_RESULT) instead of misrendering a dataset
   * as a run result.
   */
  result?: unknown;
  config?: SupraDocGenerateConfig;
  /** Generation identity — idempotency key for the canonical write. */
  generationId: string;
  userLogin: string;
  /**
   * The generate-job definition, when the caller resolved one. Needed
   * only by the document-model path (buildReportDocument).
   */
  generateJob?: GenerateJobDefinition;
  /** The canonical report id, when the row already exists (ux/chat need it). */
  canonicalReportId?: string;
}

export interface SupraDocGenerateResult {
  generationId: string;
  type: SupraDocReportType;
  title: string;
  summary: string;
  canonicalReportId?: string;
  outcomes: SupraDocFormatOutcome[];
}

/**
 * The OTEL journal shape the engine rides: structurally identical to
 * JobStepJournal (jobPipelineEngine.ts), so the existing
 * `job.stage.step` journal (createOtelJobPipelineTracesStepJournal,
 * otelJobPipelineTraces.ts) can be passed straight in. The engine
 * builds no second tracing path; without a journal it runs the
 * identity (no-op) journal.
 */
export interface SupraDocJournal {
  do<T>(
    name: string,
    fn: () => Promise<T>,
    meta?: { runId?: string; jobId?: string },
  ): Promise<T>;
}

export const identitySupraDocJournal: SupraDocJournal = {
  do: async (_name, fn) => fn(),
};

/** Coded SupraDoc errors — every refusal names what it refused. */
export const SUPRADOC_UNKNOWN_TYPE = "SUPRADOC_UNKNOWN_TYPE";
export const SUPRADOC_UNKNOWN_FORMAT = "SUPRADOC_UNKNOWN_FORMAT";
export const SUPRADOC_UNKNOWN_REPORT = "SUPRADOC_UNKNOWN_REPORT";
export const SUPRADOC_FORMATS_REQUIRED = "SUPRADOC_FORMATS_REQUIRED";
export const SUPRADOC_RENDERER_UNREGISTERED = "SUPRADOC_RENDERER_UNREGISTERED";
export const SUPRADOC_UNSUPPORTED_FORMAT = "SUPRADOC_UNSUPPORTED_FORMAT";
export const SUPRADOC_NO_FAMILY_RESULT = "SUPRADOC_NO_FAMILY_RESULT";
export const SUPRADOC_TYPE_REQUIRED = "SUPRADOC_TYPE_REQUIRED";
export const SUPRADOC_TYPE_MISMATCH = "SUPRADOC_TYPE_MISMATCH";
export const SUPRADOC_NOT_CONFIGURED = "SUPRADOC_NOT_CONFIGURED";
export const SUPRADOC_NO_ANALYZED_ARTIFACT = "SUPRADOC_NO_ANALYZED_ARTIFACT";

export class SupraDocError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = "SupraDocError";
    this.code = code;
  }
}
