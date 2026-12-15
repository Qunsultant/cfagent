/**
 * SupraDoc registries (#7152) — THE canonical lists, stated once.
 *
 * - `SUPRADOC_REPORT_TYPES` (6) and `SUPRADOC_FORMATS` (7) are the one
 *   home for the vocabularies (supradoc.md §2). The vocab pin
 *   (tests/supradoc_registry_pin.test.ts) fails CI if supradoc.md,
 *   GENERATE_FORMATS, or ReportAssetKind drift from these lists, or if
 *   a renderer exists without a registration.
 * - Registration only — no rendering logic lives here.
 * - Unknown type/format refused BY NAME with a coded error, never
 *   silently dropped (the validateGenerateReportKinds precedent).
 *
 * Legacy kind mapping (confirmed at build time with grounds — never
 * invented; recorded here so the consolidation slice can retire the
 * names in generateJobs.ts, NOT as aliases in this engine):
 * - "screener-report" → "screener": the same thing. GENERATE_REPORT_KINDS'
 *   screener-report is the generateJobs kind name for the screener
 *   report — "the screener's report shape over the analyzed dataset"
 *   (generateJobs.ts buildScreenerReportDocument, #5825). The SupraDoc
 *   content renderer for "screener" builds exactly that document.
 * - "analysis" → per-analyze-job family type. "analysis" is the
 *   family-agnostic analyzed-dataset report (generateJobs.ts
 *   buildAnalysisReportDocument: title "Analysis — {sourceId}
 *   {dataset} ({universe})", the default report in
 *   GENERATE_DEFAULT_REPORTS). It names a document shape, not a
 *   family: the SupraDoc type of an "analysis" document is the
 *   analyze job's family type — for the generate jobs, which are
 *   one per quotes-feed analyze job (generatePipelineJobs.ts:
 *   QUOTES_FEED_ENTRIES filter dataset === "quotes"), that is
 *   "screener". "analysis" retires as a kind name; it is NOT a
 *   SupraDoc type and this engine refuses it by name.
 * The mapping is the data GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE
 * below (#7174 — the generate-job contract's type resolution, the
 * one place a kind names a type); the step resolves through
 * resolveGenerateJobType, never by a literal in the step.
 * After the vocab consolidation, one name per type and format
 * everywhere — no aliases in code, doc, or tests.
 */
import type { GenerateReportDocument } from "../../../services/generateJobs";
import {
  SUPRADOC_NO_FAMILY_RESULT,
  SUPRADOC_RENDERER_UNREGISTERED,
  SUPRADOC_TYPE_MISMATCH,
  SUPRADOC_TYPE_REQUIRED,
  SUPRADOC_UNKNOWN_FORMAT,
  SUPRADOC_UNKNOWN_TYPE,
  SUPRADOC_UNSUPPORTED_FORMAT,
  SupraDocError,
  type SupraDocFormat,
  type SupraDocGenerateRequest,
  type SupraDocReportType,
} from "./types";

// The refusal codes are part of the registry's vocabulary: callers
// that refuse by name import them from here, not from types.ts.
export {
  SUPRADOC_UNKNOWN_FORMAT,
  SUPRADOC_UNKNOWN_TYPE,
  SupraDocError,
} from "./types";

export const SUPRADOC_REPORT_TYPES = [
  "screener",
  "options",
  "research",
  "opportunity-hunt",
  "goal-screen",
  "discovery",
] as const;

export const SUPRADOC_FORMATS = [
  "pdf",
  "xlsx",
  "csv",
  "json",
  "markdown",
  "ux",
  "chat",
] as const;

/**
 * The generate-job kind → SupraDoc type mapping (#7174) — data, not
 * a literal in the step: the generate-job contract's type resolution.
 * Both generateJobs kinds are the screener family's report over the
 * screener's analyzed dataset (grounds in the header above), so both
 * map to "screener". A kind with no entry here is refused by name by
 * resolveGenerateJobType — never silently inferred, never a second
 * mapping elsewhere.
 */
export const GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE = {
  analysis: "screener",
  "screener-report": "screener",
} as const satisfies Record<string, SupraDocReportType>;

/**
 * Resolve the ONE SupraDoc type for a generate job's report kinds.
 * An empty kind list names no type (refused — a generate job with no
 * report kinds cannot run); kinds mapping to more than one type are
 * refused (one run, one type — the engine renders one type per pass).
 */
export function resolveGenerateJobType(kinds: readonly string[]): SupraDocReportType {
  const types = new Set<SupraDocReportType>();
  for (const kind of kinds) {
    const type = (GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE as Record<string, string>)[kind];
    if (!type) {
      throw new SupraDocError(
        SUPRADOC_UNKNOWN_TYPE,
        `Unknown generate report kind "${kind}" — no SupraDoc type is recorded for it (see GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE). Known kinds: ${Object.keys(GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE).join(", ")}.`,
      );
    }
    types.add(type as SupraDocReportType);
  }
  if (types.size === 0) {
    throw new SupraDocError(
      SUPRADOC_TYPE_REQUIRED,
      `A generate job's report kinds name no SupraDoc type — the job requests no report kinds, so no type can be resolved from the recorded mapping.`,
    );
  }
  if (types.size > 1) {
    throw new SupraDocError(
      SUPRADOC_TYPE_MISMATCH,
      `A generate job's report kinds map to more than one SupraDoc type (${[...types].join(", ")}) — one run renders one type.`,
    );
  }
  return [...types][0]!;
}

/** Refuse an unknown report type by name. */
export function assertSupraDocType(value: unknown): SupraDocReportType {
  if (typeof value === "string" && (SUPRADOC_REPORT_TYPES as readonly string[]).includes(value)) {
    return value as SupraDocReportType;
  }
  throw new SupraDocError(
    SUPRADOC_UNKNOWN_TYPE,
    `Unknown SupraDoc report type "${String(value)}". Known report types: ${SUPRADOC_REPORT_TYPES.join(", ")}.`,
  );
}

/** Refuse an unknown format by name. */
export function assertSupraDocFormat(value: unknown): SupraDocFormat {
  if (typeof value === "string" && (SUPRADOC_FORMATS as readonly string[]).includes(value)) {
    return value as SupraDocFormat;
  }
  throw new SupraDocError(
    SUPRADOC_UNKNOWN_FORMAT,
    `Unknown SupraDoc report format "${String(value)}". Known report formats: ${SUPRADOC_FORMATS.join(", ")}.`,
  );
}

/**
 * What a content renderer produces from the persisted analyzed artifact
 * + config (pure function of those inputs — J5). The format renderers
 * read what they need off this model:
 * - `document`: the generateJobs document model, when the type has one
 *   (screener) — renders json/markdown/csv/pdf/xlsx via renderReportFormat.
 * - `renderPdf`: the family's bespoke PDF (trading PDF generators),
 *   with the family's file name (getReportFileName, which already
 *   covers all six types on main).
 * - `renderTabularCsv`/`renderTabularXlsx`: a type's row-based tabular
 *   renderers (goal-screen, options), when the family has them, with
 *   the family's file names.
 * A format with neither a document nor a type-specific renderer is
 * failed by name with the reason — never silently skipped.
 */
export interface SupraDocContent {
  title: string;
  summary: string;
  document?: GenerateReportDocument;
  /** The family run result the bespoke renderers consume. */
  result: unknown;
  renderPdf: () => Promise<{ bytes: Uint8Array; fileName: string }>;
  renderTabularCsv?: () => Promise<{ text: string; fileName: string }>;
  renderTabularXlsx?: () => Promise<{ bytes: Uint8Array; fileName: string }>;
}

export type SupraDocContentRenderer = (
  artifact: unknown,
  request: SupraDocGenerateRequest,
) => SupraDocContent | Promise<SupraDocContent>;

export interface SupraDocRenderedFormat {
  body?: Uint8Array | string;
  contentType?: string;
  fileName?: string;
  chat?: { canonicalReportId: string; summary: string; link: string };
  verified?: boolean;
}

export interface SupraDocFormatDeps {
  /** The serve/verify seam the ux renderer verifies through (serve.ts). */
  verifyServe?: (input: {
    canonicalReportId?: string;
    outcomes?: Array<{ key?: string; sha256?: string }>;
  }) => Promise<{ verified: boolean; reason?: string }>;
}

export type SupraDocFormatRenderer = (
  content: SupraDocContent,
  request: SupraDocGenerateRequest,
  deps: SupraDocFormatDeps,
) => Promise<SupraDocRenderedFormat>;

/** Throw the per-format "no renderer" failure, naming type + format + reason. */
export function unsupportedFormat(
  type: SupraDocReportType,
  format: SupraDocFormat,
  reason: string,
): never {
  throw new SupraDocError(
    SUPRADOC_UNSUPPORTED_FORMAT,
    `Format "${format}" has no renderer for report type "${type}": ${reason}.`,
  );
}

/** Throw the "no family result" failure for a bespoke PDF render. */
export function noFamilyResult(type: SupraDocReportType, detail?: string): never {
  throw new SupraDocError(
    SUPRADOC_NO_FAMILY_RESULT,
    `Report type "${type}" needs a family run result to render pdf (ScreenerRunResult, ResearchReport, OptionScreenResult, OpportunityHuntResult, GoalDrivenScreenResult, or DiscoveryReportInput); ${detail ?? "the request carries only the analyzed dataset, whose rich per-symbol fields are not in the artifact"}. The document formats still render from the analyzed artifact.`,
  );
}

/** The two registries: type → content renderer, format → format renderer. */
export class SupraDocRegistries {
  private readonly contentRenderers = new Map<SupraDocReportType, SupraDocContentRenderer>();
  private readonly formatRenderers = new Map<SupraDocFormat, SupraDocFormatRenderer>();

  registerContentRenderer(
    type: SupraDocReportType,
    renderer: SupraDocContentRenderer,
  ): this {
    assertSupraDocType(type);
    this.contentRenderers.set(type, renderer);
    return this;
  }

  registerFormatRenderer(format: SupraDocFormat, renderer: SupraDocFormatRenderer): this {
    assertSupraDocFormat(format);
    this.formatRenderers.set(format, renderer);
    return this;
  }

  contentRendererFor(type: SupraDocReportType): SupraDocContentRenderer {
    assertSupraDocType(type);
    const renderer = this.contentRenderers.get(type);
    if (!renderer) {
      throw new SupraDocError(
        SUPRADOC_RENDERER_UNREGISTERED,
        `No content renderer registered for report type "${type}" — a type is not usable until its renderer is registered.`,
      );
    }
    return renderer;
  }

  formatRendererFor(format: SupraDocFormat): SupraDocFormatRenderer {
    assertSupraDocFormat(format);
    const renderer = this.formatRenderers.get(format);
    if (!renderer) {
      throw new SupraDocError(
        SUPRADOC_RENDERER_UNREGISTERED,
        `No format renderer registered for report format "${format}" — a format is not usable until its renderer is registered.`,
      );
    }
    return renderer;
  }
}

export function createSupraDocRegistries(): SupraDocRegistries {
  return new SupraDocRegistries();
}
