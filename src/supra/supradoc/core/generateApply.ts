/**
 * SupraDoc generate.apply stage body (#7152).
 *
 * Params {type, formats} → engine → writer → outcomes, registered on
 * the existing step registry via the registerGenerateStep pattern
 * (generatePipelineJobs.ts) — the same one registry every residency
 * builds; this module does NOT rewrite the step registry, and does
 * NOT touch createPipelineStepRegistry (enrichPipelineJobs.ts, not
 * this slice's file).
 *
 * Registration note: this registers the GENERATE_APPLY_STEP name, the
 * same name registerGenerateStep registers. The composition
 * (createPipelineStepRegistry, enrichPipelineJobs.ts) registers THIS
 * step: a step naming a generateJobId runs the generate-job contract
 * through the engine (runGenerateJobStep below); a type-only step
 * runs the SupraDoc engine directly. registerGenerateStep
 * (src/services/generatePipelineJobs.ts) is deprecated in place,
 * superseded by registerSupraDocGenerateStep
 * (src/supra/supradoc/core/generateApply.ts) — it has no live caller in
 * the composition; the direct-test callers (tests 5825/5885/5886)
 * keep it pinned as deprecated code.
 *
 * The generate-job contract (#7174 — migrated from the legacy
 * runGenerateJob handler, no delegation, no compat path): a step
 * naming a generateJobId resolves its report kinds
 * (params.reports, narrowed by configureJob, else the def's
 * reports), resolves ONE SupraDoc type for those kinds through the
 * recorded mapping (registry.ts
 * GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE — never by silent
 * inference), runs the engine once per kind over the persisted
 * analyzed artifact (shard-partitioned per unit), writes the
 * canonical row + blobs through the writer, and persists the
 * GeneratedDatasetArtifact + generatedStore copy the merged status
 * view reads. The codes are the generate codes:
 * GENERATE_JOB_NOT_FOUND (unknown job), GENERATE_JOB_NOT_CONFIGURED
 * (an unwired store), GENERATE_INPUT_MISSING (no persisted analyzed
 * copy — the failure run is persisted first, then the step throws
 * the same coded error). The step returns the legacy output shape
 * (generateRunId is the pipeline run id; the canonical map is per
 * kind; the screener-report payload + blob keys ride only when
 * present) so the deliver node and the merged status view read it
 * unchanged.
 *
 * Fail-hard (owner rule 2026-12-04, DECIDED — SupraDoc has no
 * fallbacks at all, no DO at all): every error path in the migrated
 * contract throws by name — an unmapped kind, a type that disagrees
 * with the kinds, a malformed reports/formats param, an unwired
 * store, a missing input, a run that rendered nothing. Nothing is
 * silently mapped, substituted, or swallowed: a per-format failure
 * is recorded on the artifact with its code, a missing canonical
 * row is recorded not_wired (seam unwired, or no owner) or failed
 * (the wired seam returned no row) with its named reason (the
 * per-leg discipline — the leg's outcome is recorded, never
 * hidden), and
 * the run still completes only when at least one format rendered.
 * No Durable Object is touched anywhere in this module or its
 * wiring: the stores are the D1 dataset stores, the canonical row
 * is the D1 writer.
 *
 * Param resolution (two shapes, one engine):
 * - Canonical: params.type + params.formats. The generate-job
 *   definition is resolved only when the step also names a
 *   generateJobId (the stockscr chain builder's injected id, the
 *   J1 definitions) — it supplies the document model + the
 *   persisted analyzed artifact. A type-only step (research) has
 *   no generate job: the artifact IS the hand-off (the analyze
 *   stage's output, which for research is the family run result).
 * - Generate-job: params.generateJobId (+ params.reports /
 *   params.formats narrowing). Type is resolved from the kinds
 *   through the recorded mapping; an explicitly passed params.type
 *   must agree with the mapped type (a disagreement is refused by
 *   name — the mapping is the contract, not an override). A
 *   type-only step with no params.type is still refused
 *   (SUPRADOC_TYPE_REQUIRED, pinned by
 *   tests/supradoc_engine.test.ts "refuses a missing type") — the
 *   guard stays; its scope is steps with no type source at all.
 *
 * Research tabular renderers (OODA slice, #7152): the research
 * content renderer is wrapped here with renderTabularCsv /
 * renderTabularXlsx from the workbook seam's move off the
 * ResearchAgent DO (#2167) — see researchContentWithTabular
 * below. The wrapper lives here (not contentRenderers.ts) so the
 * OODA slice owns the move without touching the engine's files.
 *
 * Ordering: chat/ux need the canonical id the writer mints, so they
 * render AFTER the write — a second engine pass over the same
 * artifact with the same config. A run requesting only chat/ux is
 * refused by name: the canonical row is written from rendered
 * formats, so at least one renderable format must be requested
 * alongside them (json, the stored form, is the usual choice).
 */
import {
  GENERATE_APPLY_STEP,
  generateNotConfigured,
} from "../../../services/generatePipelineJobs";

// The step name, re-exported so hosts and tests resolve the step
// through this module (the registerGenerateStep pattern: tests call
// registry.resolve(GENERATE_APPLY_STEP)).
export { GENERATE_APPLY_STEP };
import {
  GENERATE_FORMAT_CONTENT_TYPES,
  GENERATE_GAP_CODES,
  GENERATE_JOB_CODES,
  buildReportDocument,
  buildScreenerDeliveryPayload,
  generationIdForGenerateJob,
  validateGenerateReportKinds,
  type GenerateFormat,
  type GenerateJobDefinition,
  type GenerateJobRegistry,
} from "./generateJobs";
import { bytesToBase64 } from "../../../services/reportBlobStore";
import type {
  GeneratedCanonicalRecord,
  GeneratedDatasetStore,
  GeneratedDatasetSummary,
  GeneratedFormatRecord,
  GeneratedReportRecord,
} from "../../../data/generatedDatasetPorts";
import { unitPartitionSymbols } from "@supra/tap";
import {
  JobStepRegistry,
  refuseGoalScreenParam,
  type JobStepContext,
  type JobStepHandler,
  type JobStepResult,
} from "../../../services/jobPipelineSteps";
import type { AnalyzedDatasetStore } from "../../../data/analyzedDatasetPorts";
import { scrubFailureMessage } from "../../../trading";
import { type ScreenerPdfOptions } from "../index";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import type { Env } from "../../../types";
import { RESEARCH_CSV_COLUMNS, RESEARCH_IDEA_COLUMNS, RESEARCH_SYMBOL_EVALUATION_COLUMNS, researchIdeaRows, researchReportFileName, researchSymbolEvaluationRows } from "../../../trading";
import { generateResearchReportXlsx } from "../index";
import { generateReport } from "./engine";
import { createDefaultSupraDocRegistries } from "./contentRenderers";
import { renderTabularCsv, type TabularTable } from "./tabular";
import { writeSupraDocReport, type SupraDocWriterDeps } from "../adapters/writer";
import {
  SUPRADOC_FORMATS,
  assertSupraDocFormat,
  assertSupraDocType,
  resolveGenerateJobType,
  type SupraDocContentRenderer,
} from "./registry";
import {
  SUPRADOC_FORMATS_REQUIRED,
  SUPRADOC_TYPE_MISMATCH,
  SUPRADOC_TYPE_REQUIRED,
  SUPRADOC_UNKNOWN_FORMAT,
  SUPRADOC_UNKNOWN_REPORT,
  SupraDocError,
  type SupraDocFormat,
  type SupraDocFormatOutcome,
  type SupraDocGenerateRequest,
  type SupraDocJournal,
  type SupraDocReportType,
} from "./types";

export interface SupraDocGenerateStepDeps {
  /** The generate-job registry (definitions only; the step runs the engine, not runGenerateJob). */
  registry: GenerateJobRegistry;
  analyzedStore: AnalyzedDatasetStore | null;
  /**
   * The generated-dataset store the generate-job branch persists its
   * artifact to (success and failure runs alike). Required for a
   * generate-job step — an unwired store refuses
   * GENERATE_JOB_NOT_CONFIGURED; a type-only step never touches it.
   */
  generatedStore?: GeneratedDatasetStore | null;
  shardsFor?: (jobId: string) => Promise<readonly string[]>;
  journal?: SupraDocJournal;
  /** The serve/verify seam the ux renderer verifies through (serve.ts). */
  verifyServe?: (input: {
    canonicalReportId?: string;
    outcomes?: Array<{ key?: string; sha256?: string }>;
  }) => Promise<{ verified: boolean; reason?: string }>;
  /** Writer deps (blob store + canonical store + env). */
  writer?: SupraDocWriterDeps;
}

const SERVE_FORMATS: readonly SupraDocFormat[] = ["ux", "chat"];

function stringParams(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  if (!value.every((v) => typeof v === "string")) return undefined;
  return value as string[];
}

/* ------------------------------------------------------------------ */
/* Research tabular renderers — the workbook seam, off the DO (#2167) */
/* ------------------------------------------------------------------ */

/**
 * The workbook seam's move, stated once: generateAndStoreResearchArtifacts
 * (ResearchAgent, #2167) generated the run's XLSX + CSV on the agent DO
 * and stored them under the research key family. The seam now lives in
 * the SupraDoc engine's research content renderer, on Workers: the CSV
 * renders through the ONE tabular renderer (renderTabularCsv —
 * csv-stringify + OWASP sanitization), and the workbook keeps its
 * seven tabs (Ideas, Legs, Trade Cards, Watchlist, Rejected, Symbol
 * Evaluations, Run Summary) via the pure family workbook builder
 * generateResearchReportXlsx — the same wrap-the-family-generator
 * precedent the engine uses for options/goal-screen.
 *
 * Why the workbook builder stays: renderTabularXlsx renders ONE
 * table as ONE sheet, and the research workbook is seven tables on
 * seven sheets — the one-table API cannot express it. Single-sheeting
 * the workbook would silently drop six tabs (a behavior loss, never
 * a silent one). If the coordinator wants the XLSX leg literally on
 * renderTabularXlsx, the follow-up is a multi-sheet tabular API in
 * tabular.ts — not a second workbook builder here. The builder is
 * pure (rows + report, no clock, no fetch, no DO), so the seam is
 * off the DO either way: the agent method is deprecated in place,
 * naming this step as successor.
 */
function isResearchReport(value: unknown): value is {
  ideas: unknown[];
  runId: string;
} {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v["runId"] === "string" && Array.isArray(v["ideas"]);
}

function researchTabularError(format: "csv" | "xlsx", value: unknown): Error {
  return new Error(
    `Format "${format}" has no renderer for report type "research": the request carries no ResearchReport run result ` +
      `(the analyze stage's output must be a report with a runId and an ideas array${value === undefined || value === null ? " — the hand-off was empty" : ""}).`,
  );
}

/** The CSV table: the research row model's idea + symbol-evaluation rows, in RESEARCH_CSV_COLUMNS order. */
function researchCsvTable(report: unknown): TabularTable {
  if (!isResearchReport(report)) throw researchTabularError("csv", report);
  const empty = Object.fromEntries(
    [...RESEARCH_IDEA_COLUMNS, ...RESEARCH_SYMBOL_EVALUATION_COLUMNS].map((column) => [column, null]),
  ) as Record<string, string | number | boolean | null>;
  const records: Array<Record<string, string | number | boolean | null>> = [
    ...researchIdeaRows(report as never).map((row) => ({ ...empty, record_type: "idea", ...row })),
    ...researchSymbolEvaluationRows(report as never).map((row) => ({
      ...empty,
      record_type: "symbol_evaluation",
      ...row,
    })),
  ];
  return {
    headers: [...RESEARCH_CSV_COLUMNS],
    rows: records.map((row) =>
      RESEARCH_CSV_COLUMNS.map((column) => row[column] ?? null),
    ),
    sheetName: "Ideas",
  };
}

/**
 * The research content renderer with its tabular legs attached: the
 * default renderer (bespoke research PDF, title/summary) plus
 * renderTabularCsv (the one tabular renderer) and renderTabularXlsx
 * (the seven-tab workbook — see the note above). A hand-off that is
 * not a ResearchReport fails each tabular leg by name with the reason.
 */
function researchContentWithTabular(
  base: SupraDocContentRenderer,
): SupraDocContentRenderer {
  return async (artifact, request) => {
    const content = await base(artifact, request);
    const result = request.result ?? artifact;
    return {
      ...content,
      renderTabularCsv: async () => {
        if (!isResearchReport(result)) throw researchTabularError("csv", result);
        return {
          text: renderTabularCsv(researchCsvTable(result)),
          fileName: researchReportFileName(result as never, "csv"),
        };
      },
      renderTabularXlsx: async () => {
        if (!isResearchReport(result)) throw researchTabularError("xlsx", result);
        return {
          bytes: generateResearchReportXlsx(result as never),
          fileName: researchReportFileName(result as never, "xlsx"),
        };
      },
    };
  };
}

/** Default registries with the research content renderer carrying its tabular legs. */
function supraDocRegistriesWithResearchTabular() {
  const registries = createDefaultSupraDocRegistries();
  registries.registerContentRenderer(
    "research",
    researchContentWithTabular(registries.contentRendererFor("research")),
  );
  return registries;
}

/* ------------------------------------------------------------------ */
/* The generate-job contract (#7174) — the engine owns it now         */
/* ------------------------------------------------------------------ */

/**
 * One engine outcome → one generated format record (the
 * GeneratedDatasetArtifact's vocabulary). A generated outcome
 * carries its body inline (text) or base64 (binary); a failed
 * outcome carries its code — read off the engine error's leading
 * code (SupraDocError messages are `${code}: detail`), falling back
 * to the generic render-failed code only when the message carries
 * no code at all (never invented per-format, never a fabricated
 * body).
 */
function toGeneratedFormatRecord(
  outcome: SupraDocFormatOutcome,
): GeneratedFormatRecord {
  const contentType =
    outcome.contentType ??
    GENERATE_FORMAT_CONTENT_TYPES[outcome.format as GenerateFormat] ??
    "application/octet-stream";
  if (outcome.status === "generated" && outcome.body !== undefined) {
    if (typeof outcome.body === "string") {
      return {
        format: outcome.format,
        status: "generated",
        contentType,
        bodyText: outcome.body,
        bodyBase64: null,
        sizeBytes: new TextEncoder().encode(outcome.body).length,
        codedError: null,
        errorMessage: null,
      };
    }
    return {
      format: outcome.format,
      status: "generated",
      contentType,
      bodyText: null,
      bodyBase64: bytesToBase64(outcome.body),
      sizeBytes: outcome.body.length,
      codedError: null,
      errorMessage: null,
    };
  }
  if (outcome.status === "generated") {
    // A generated outcome with no body has nothing to persist — a
    // serve outcome (chat/ux) carries a payload, not a render, so it
    // never reaches this mapping (only render outcomes are recorded);
    // reaching it means a renderer is broken, so the format is
    // recorded failed rather than dressed up as generated.
    return {
      format: outcome.format,
      status: "failed",
      contentType,
      bodyText: null,
      bodyBase64: null,
      sizeBytes: 0,
      codedError: GENERATE_GAP_CODES.formatRenderFailed,
      errorMessage: `Format "${outcome.format}" rendered no body to persist.`,
    };
  }
  const errorMessage = outcome.error ?? "no detail";
  const codeMatch = /^([A-Z][A-Z0-9_]+): /.exec(errorMessage);
  return {
    format: outcome.format,
    status: "failed",
    contentType,
    bodyText: null,
    bodyBase64: null,
    sizeBytes: 0,
    codedError: codeMatch?.[1] ?? GENERATE_GAP_CODES.formatRenderFailed,
    errorMessage: scrubFailureMessage(errorMessage),
  };
}

/**
 * A generate-job step through the engine (#7174) — the migrated
 * contract, no delegation: kinds → the recorded type mapping → one
 * engine run per kind over the persisted analyzed artifact → the
 * writer (canonical row + blobs) → the GeneratedDatasetArtifact
 * persisted to the generated store. Every error path throws by
 * name (owner rule 2026-12-04: no fallbacks, fail hard); the one
 * recorded non-fatal leg is the canonical leg, whose outcome is
 * recorded on the artifact (stored/deduped/not_wired/failed) — never
 * hidden, never a silent skip.
 */
async function runGenerateJobStep(
  ctx: JobStepContext,
  deps: SupraDocGenerateStepDeps,
  def: GenerateJobDefinition,
  typeFromParams: SupraDocReportType | undefined,
): Promise<JobStepResult> {
  // Kinds: params.reports narrows the def's kinds (the configureJob
  // narrowing — AOP, not code); a malformed reports param is refused
  // by name (never silently ignored for the def's kinds), and an
  // unknown kind is refused by name by the validator.
  const rawReports = stringParams(ctx.params.reports);
  if (ctx.params.reports !== undefined && rawReports === undefined) {
    throw new SupraDocError(
      SUPRADOC_UNKNOWN_REPORT,
      `step "${GENERATE_APPLY_STEP}" params.reports must be a list of report kind names.`,
    );
  }
  const kinds = validateGenerateReportKinds(rawReports ?? def.reports);
  // Type: the recorded mapping resolves ONE type for the kinds. An
  // explicitly passed params.type must agree with it — a
  // disagreement is a caller bug, refused by name (the mapping is
  // the contract, not an override).
  const type = resolveGenerateJobType(kinds);
  if (typeFromParams !== undefined && typeFromParams !== type) {
    throw new SupraDocError(
      SUPRADOC_TYPE_MISMATCH,
      `step "${GENERATE_APPLY_STEP}" params.type "${typeFromParams}" disagrees with generate job "${def.id}" report kinds ${JSON.stringify(kinds)} (the recorded mapping resolves "${type}"). Pass the mapped type, or omit type and let the kinds resolve it.`,
    );
  }

  // Formats: params.formats narrows the def's formats (the same
  // configureJob narrowing); a malformed param is refused by name.
  const rawFormats = stringParams(ctx.params.formats);
  if (ctx.params.formats !== undefined && rawFormats === undefined) {
    throw new SupraDocError(
      SUPRADOC_UNKNOWN_FORMAT,
      `step "${GENERATE_APPLY_STEP}" params.formats must be a list of format names.`,
    );
  }
  const requestedFormats: SupraDocFormat[] = [];
  for (const format of rawFormats ?? def.formats) {
    const valid = assertSupraDocFormat(format);
    if (!requestedFormats.includes(valid)) requestedFormats.push(valid);
  }
  if (requestedFormats.length === 0) {
    throw new SupraDocError(
      SUPRADOC_FORMATS_REQUIRED,
      `step "${GENERATE_APPLY_STEP}" for generate job "${def.id}" requested no formats.`,
    );
  }

  // Stores: the contract needs both. An unwired store refuses by
  // the generate code (the #3538 suites pin
  // GENERATE_JOB_NOT_CONFIGURED, not the SupraDoc code).
  if (!deps.analyzedStore) {
    throw generateNotConfigured(def.id, "the analyzed-dataset store");
  }
  if (!deps.generatedStore) {
    throw generateNotConfigured(def.id, "the generated-dataset store");
  }
  const analyzedStore = deps.analyzedStore;
  const generatedStore = deps.generatedStore;

  // The run's clock: the pipeline run's own timestamp, never a
  // wall-clock read inside the run.
  const startedAt = ctx.now;
  const finishedAt = ctx.now;

  // The input: the analyze job's newest USABLE persisted artifact,
  // by its exact job id — reads never fetch.
  const inputArtifact = await analyzedStore.latestUsable(def.analyzeJobId);
  if (!inputArtifact) {
    // The failure run is recorded in the generated store FIRST;
    // the step then throws the same coded error so the job's run
    // record and the dataset record agree (the legacy handler's
    // throw — the failure is persisted, then the run fails hard).
    const errorMessage = scrubFailureMessage(
      `No usable persisted analyzed dataset for analyze job "${def.analyzeJobId}": the generate run was refused rather than fetching live or generating from another job's copy.`,
    );
    await generatedStore.store({
      jobId: def.id,
      analyzeJobId: def.analyzeJobId,
      enrichJobId: def.enrichJobId,
      feedJobId: def.feedJobId,
      sourceId: def.sourceId,
      dataset: def.dataset,
      universe: {
        kind: "index",
        index: def.universe.index,
        label: def.universe.label,
        snapshotDate: null,
        sourceLabel: null,
        size: 0,
      },
      inputArtifactId: "",
      inputRunId: "",
      inputAsOf: "",
      reportsRequested: kinds,
      formatsRequested: requestedFormats,
      reports: [],
      summary: {
        reportsGenerated: 0,
        formatsGenerated: 0,
        formatsFailed: 0,
        canonicalStored: 0,
        canonicalNotWired: 0,
      },
      run: {
        runId: ctx.runId,
        trigger: ctx.trigger,
        kind: ctx.runKind,
        startedAt,
        finishedAt,
        status: "failed",
        requested: 0,
        received: 0,
        failed: 0,
        codedError: GENERATE_JOB_CODES.inputMissing,
        errorMessage,
      },
      nowIso: finishedAt,
    });
    throw new Error(
      `${GENERATE_JOB_CODES.inputMissing}: generate job "${def.id}" run ${ctx.runId} failed (${errorMessage})`,
    );
  }

  // Sharded shape: this unit generates from its partition of the
  // PERSISTED input's symbols (the analyze step's idiom, mirrored
  // from registerGenerateStep).
  let effectiveRows = inputArtifact.rows;
  let partitioned = false;
  if (ctx.shardKey) {
    const shards = (await deps.shardsFor?.(def.id)) ?? [];
    const inputSymbols = inputArtifact.rows.map((r) => r.symbol.toUpperCase());
    const symbols = unitPartitionSymbols(ctx, shards, inputSymbols) ?? undefined;
    if (symbols) {
      const wanted = new Set(symbols.map((s) => s.toUpperCase()));
      effectiveRows = inputArtifact.rows.filter((r) =>
        wanted.has(r.symbol.toUpperCase()),
      );
      partitioned = true;
    }
  }
  const partitionedArtifact = { ...inputArtifact, rows: effectiveRows };

  // The generation id: the one `pipeline-generate:` mint
  // (generationIdForGenerateJob, generateJobs.ts) — one canonical
  // row per (generate job, analyzed artifact), so a retry over the
  // same input dedupes to the same row.
  const generationId = generationIdForGenerateJob(def.id, inputArtifact.id);
  // The owner resolves exactly as the legacy runCanonicalLeg did:
  // the step's userLogin param first, the job's configured
  // reportOwnerLogin second, the service identity third — the bound
  // owner the production seam carried (getServiceUserLogin of the
  // writer's env, the same env the production sites build the
  // seam's ownerLogin from). No owner anywhere is "".
  const userLogin =
    (typeof ctx.params.userLogin === "string" ? ctx.params.userLogin : "") ||
    def.reportOwnerLogin ||
    (deps.writer?.env ? (getServiceUserLogin(deps.writer.env as Env) ?? "") : "") ||
    "";

  // The canonical leg (#3940): the row needs an owning tenant, and
  // the writer is always called as given — never skipped for a
  // missing owner. A stub writer that returns a canonical id
  // regardless of owner stores the row (the row exists, so the leg
  // is stored); the real D1 writer refuses owner-less writes
  // itself, so an owner-less attempt returns null and is recorded
  // not_wired with canonicalOwnerUnconfigured — no row is ever
  // written without an owner. Whether a null canonical reads
  // not_wired for an unwired seam, not_wired for a missing owner,
  // or failed for a wired seam that returned no row follows the
  // legacy runCanonicalLeg's order: the seam first, the owner
  // second, the store's answer third.
  const seamWired =
    deps.writer?.storeReport !== undefined || deps.writer?.env !== undefined;
  const writerDeps: SupraDocWriterDeps = deps.writer ?? {};

  // Chat/ux render after the write (they need the canonical id), so
  // the first pass renders the rest. A run requesting only chat/ux
  // has nothing to write the row from — refused by name.
  const renderFormats = requestedFormats.filter(
    (f) => !SERVE_FORMATS.includes(f),
  );
  const serveFormats = requestedFormats.filter((f) =>
    SERVE_FORMATS.includes(f),
  );
  if (renderFormats.length === 0) {
    throw new SupraDocError(
      SUPRADOC_FORMATS_REQUIRED,
      `step "${GENERATE_APPLY_STEP}" for generate job "${def.id}" requested only ${serveFormats.join(", ")} — chat/ux need a canonical report id, and the row is written from rendered formats, so request at least one renderable format (json, the stored form, is the usual choice) alongside them.`,
    );
  }

  const registries = supraDocRegistriesWithResearchTabular();
  const generatedReports: GeneratedReportRecord[] = [];
  let serveReceived = 0;
  let reportId: string | null = null;
  let deliveryPayload: Record<string, unknown> | null = null;
  const formatKeys: { pdf?: string; csv?: string; xlsx?: string } = {};
  for (const kind of kinds) {
    const baseRequest: SupraDocGenerateRequest = {
      type,
      formats: renderFormats,
      analyzedArtifact: partitionedArtifact,
      result: ctx.input ?? undefined,
      config: {
        finishedAtIso: finishedAt,
        partitioned,
        ...(ctx.params.pdfOptions &&
        typeof ctx.params.pdfOptions === "object"
          ? { pdfOptions: ctx.params.pdfOptions as ScreenerPdfOptions }
          : {}),
        ...(ctx.params.filters && typeof ctx.params.filters === "object"
          ? { criteria: ctx.params.filters as Record<string, unknown> }
          : {}),
      },
      generationId,
      userLogin,
      generateJob: def,
    };
    const result = await generateReport(baseRequest, {
      registries,
      journal: deps.journal,
      verifyServe: deps.verifyServe,
    });
    // Shard the blob keys: the shard units share one generation id
    // (the canonical row is per input, not per shard), so the
    // format-asset keys need the shard suffix — the legacy
    // assetKeySuffix idiom — or the second unit's put overwrites
    // the first unit's blob.
    const outcomes = ctx.shardKey
      ? result.outcomes.map((o) =>
          o.status === "generated" && o.key
            ? { ...o, key: `${o.key}:${ctx.shardKey}` }
            : o,
        )
      : result.outcomes;
    const written = await writeSupraDocReport(writerDeps, {
      request: baseRequest,
      result: { ...result, outcomes },
    });
    // The serve pass, per kind (the canonical id rides the write).
    // With no canonical id the serve formats fail: they are counted
    // in the run's failed tally (requested − received), never
    // silently skipped.
    if (serveFormats.length > 0 && written.canonical?.reportId) {
      const serveResult = await generateReport(
        {
          ...baseRequest,
          formats: serveFormats,
          canonicalReportId: written.canonical.reportId,
        },
        { registries, journal: deps.journal, verifyServe: deps.verifyServe },
      );
      serveReceived += serveResult.outcomes.filter(
        (o) => o.status === "generated",
      ).length;
    }
    // The canonical leg for this report: the writer's row IS the
    // leg (one row per generation id, deduped across kinds). A null
    // row is not_wired (seam unwired, or no owner) or failed (the
    // wired seam returned no row) with its named reason — the
    // legacy runCanonicalLeg's four branches, recorded, never
    // hidden, never a silent skip.
    const canonical: GeneratedCanonicalRecord = written.canonical
      ? {
          status: written.canonical.created ? "stored" : "deduped",
          reportId: written.canonical.reportId,
          // The writer's stub seams (tests) carry no fanout; the
          // real store always does.
          fanoutCode: written.canonical.fanout?.code ?? null,
          reason: null,
        }
      : {
          status: !seamWired || !userLogin ? "not_wired" : "failed",
          reportId: null,
          fanoutCode: null,
          reason: !seamWired
            ? GENERATE_GAP_CODES.canonicalNotWired
            : !userLogin
              ? GENERATE_GAP_CODES.canonicalOwnerUnconfigured
              : GENERATE_GAP_CODES.canonicalStoreRefused,
        };
    if (reportId === null) reportId = canonical.reportId;
    const formatRecords = written.outcomes.map(toGeneratedFormatRecord);
    if (kind === "screener-report") {
      // The delivery payload is built from the report document —
      // the one pure builder (buildReportDocument), called here
      // only for the payload; the engine builds the same document
      // for its content from the same inputs.
      const document = buildReportDocument({
        kind,
        def,
        inputArtifact,
        rows: effectiveRows,
        partitioned,
        ...(baseRequest.config?.criteria
          ? { criteria: baseRequest.config.criteria }
          : {}),
      });
      deliveryPayload = buildScreenerDeliveryPayload({
        document,
        canonicalReportId: canonical.reportId,
        trigger: ctx.trigger,
        finishedAt,
      });
      for (const format of ["pdf", "csv", "xlsx"] as const) {
        const outcome = written.outcomes.find((o) => o.format === format);
        if (outcome?.status === "generated" && outcome.key) {
          formatKeys[format] = outcome.key;
        }
      }
    }
    generatedReports.push({
      kind,
      title: result.title,
      formats: formatRecords,
      canonical,
    });
  }

  const requested = kinds.length * requestedFormats.length;
  const renderReceived = generatedReports.reduce(
    (sum, r) => sum + r.formats.filter((f) => f.status === "generated").length,
    0,
  );
  const received = renderReceived + serveReceived;
  const failed = requested - received;
  const status = failed > 0 ? "partial" : "completed";
  const summary: GeneratedDatasetSummary = {
    reportsGenerated: generatedReports.filter((r) =>
      r.formats.some((f) => f.status === "generated"),
    ).length,
    formatsGenerated: renderReceived,
    formatsFailed: generatedReports.reduce(
      (sum, r) => sum + r.formats.filter((f) => f.status === "failed").length,
      0,
    ),
    canonicalStored: generatedReports.filter(
      (r) => r.canonical.status === "stored" || r.canonical.status === "deduped",
    ).length,
    canonicalNotWired: generatedReports.filter(
      (r) => r.canonical.status === "not_wired",
    ).length,
  };
  const artifact = await generatedStore.store({
    jobId: def.id,
    analyzeJobId: def.analyzeJobId,
    enrichJobId: def.enrichJobId,
    feedJobId: def.feedJobId,
    sourceId: def.sourceId,
    dataset: def.dataset,
    universe: inputArtifact.universe,
    inputArtifactId: inputArtifact.id,
    inputRunId: inputArtifact.run.runId,
    inputAsOf: inputArtifact.createdAt,
    reportsRequested: kinds,
    formatsRequested: requestedFormats,
    reports: generatedReports,
    summary,
    run: {
      runId: ctx.runId,
      trigger: ctx.trigger,
      kind: ctx.runKind,
      startedAt,
      finishedAt,
      status,
      requested,
      received,
      failed,
      codedError: null,
      errorMessage: null,
    },
    nowIso: finishedAt,
  });

  // A run that rendered nothing fails hard (owner rule 2026-12-04):
  // the artifact above records every format's failure, and the step
  // throws naming them — the pipeline run fails rather than
  // completing with no usable copy. (The legacy returned "partial"
  // without throwing; the migrated contract fails hard instead.)
  if (received === 0) {
    const reasons = generatedReports
      .flatMap((r) =>
        r.formats
          .filter((f) => f.status === "failed")
          .map((f) => `${f.format}: ${f.errorMessage ?? "no detail"}`),
      )
      .join("; ");
    throw new Error(
      `SUPRADOC_GENERATE_FAILED: generate job "${def.id}" run ${ctx.runId} rendered none of ${requested} requested format(s) (${reasons})`,
    );
  }

  // The legacy output shape: generateRunId is the PIPELINE run id,
  // the canonical map is per kind, the payload + blob keys ride
  // only when present.
  const reportsGenerated = generatedReports
    .filter((r) => r.formats.some((f) => f.status === "generated"))
    .map((r) => r.kind);
  const formatsGenerated = [
    ...new Set(
      generatedReports.flatMap((r) =>
        r.formats
          .filter((f) => f.status === "generated")
          .map((f) => f.format),
      ),
    ),
  ];
  return {
    output: {
      generateJobId: def.id,
      analyzeJobId: def.analyzeJobId,
      sourceId: def.sourceId,
      dataset: def.dataset,
      generateRunId: ctx.runId,
      artifactId: artifact.id,
      status,
      requested,
      received,
      failed,
      inputArtifactId: inputArtifact.id,
      inputRunId: inputArtifact.run.runId,
      reportsGenerated,
      formatsGenerated,
      canonical: Object.fromEntries(
        generatedReports.map((r) => [r.kind, r.canonical.status]),
      ) as Record<string, GeneratedCanonicalRecord["status"]>,
      ...(reportId ? { reportId } : {}),
      ...(formatKeys.pdf ? { pdfKey: formatKeys.pdf } : {}),
      ...(formatKeys.csv ? { csvKey: formatKeys.csv } : {}),
      ...(formatKeys.xlsx ? { xlsxKey: formatKeys.xlsx } : {}),
      ...(deliveryPayload ? { payload: deliveryPayload } : {}),
    },
    descriptor: `generate ${def.sourceId}/${def.dataset}: ${received}/${requested} report formats persisted (artifact ${artifact.id}, input run ${inputArtifact.run.runId})`,
    counts: {
      requested,
      received,
      failed,
      reportsGenerated: reportsGenerated.length,
      formatsGenerated: formatsGenerated.length,
    },
    refs: {
      ...(artifact.id ? { artifactIds: [artifact.id] } : {}),
      ...(reportId ? { reportId } : {}),
      ...(formatKeys.pdf || formatKeys.csv || formatKeys.xlsx
        ? {
            formatKeys: {
              ...(formatKeys.pdf ? { pdf: formatKeys.pdf } : {}),
              ...(formatKeys.csv ? { csv: formatKeys.csv } : {}),
              ...(formatKeys.xlsx ? { xlsx: formatKeys.xlsx } : {}),
            },
          }
        : {}),
    },
  };
}

export function supraDocGenerateStepHandler(
  deps: SupraDocGenerateStepDeps,
): JobStepHandler {
  return async (ctx: JobStepContext): Promise<JobStepResult> => {
    // Issue #5886 (6d): the market chain refuses a goalScreen param
    // by name — a goal run belongs on the goalScreen definition.
    refuseGoalScreenParam(ctx.params, GENERATE_APPLY_STEP);

    const rawType = ctx.params.type;
    const typeFromParams =
      typeof rawType === "string" && rawType.length > 0
        ? assertSupraDocType(rawType)
        : undefined;

    // The generate-job definition, when the step names one. The
    // registry IS the one buildGenerateJobRegistry builds (the host
    // wires it in as deps.registry); the lookup below is that
    // resolution, not a second registry.
    const generateJobId =
      typeof ctx.params.generateJobId === "string" ? ctx.params.generateJobId : "";
    const def: GenerateJobDefinition | undefined = generateJobId
      ? deps.registry.get(generateJobId)
      : undefined;
    if (generateJobId && !def) {
      throw new Error(
        `${GENERATE_JOB_CODES.jobNotFound}: step "${GENERATE_APPLY_STEP}" names generate job "${generateJobId}", which is not in the generate registry.`,
      );
    }

    // A generate-job step runs the migrated contract through the
    // engine (runGenerateJobStep above) — no delegation, no legacy
    // handler. The rest of this handler is the type-only path.
    if (def) {
      return runGenerateJobStep(ctx, deps, def, typeFromParams);
    }

    // Type is ALWAYS required on the type-only path: a step with no
    // generate job has nothing to resolve a type from (pinned by
    // tests/supradoc_engine.test.ts "refuses a missing type").
    // A generate-job step resolves its type from its report kinds
    // through the one recorded mapping — never by silent inference.
    let type: SupraDocReportType;
    if (typeFromParams) {
      type = typeFromParams;
    } else {
      throw new SupraDocError(
        SUPRADOC_TYPE_REQUIRED,
        `step "${GENERATE_APPLY_STEP}" needs params.type (a SupraDoc report type: screener, options, research, opportunity-hunt, goal-screen, discovery) — this step names no generate job, so no type can be resolved from report kinds. Pass type, not reports.`,
      );
    }

    const rawFormats = stringParams(ctx.params.formats);
    if (ctx.params.formats !== undefined && rawFormats === undefined) {
      throw new SupraDocError(
        "SUPRADOC_UNKNOWN_FORMAT",
        `step "${GENERATE_APPLY_STEP}" params.formats must be a list of format names.`,
      );
    }
    const requested: SupraDocFormat[] = (rawFormats ?? []).map((f) =>
      assertSupraDocFormat(f),
    );
    if (requested.length === 0) {
      throw new SupraDocError(
        SUPRADOC_FORMATS_REQUIRED,
        `step "${GENERATE_APPLY_STEP}" for report type "${type}" requested no formats — type-based params must name formats.`,
      );
    }

    // The persisted analyzed artifact. The type-only path (research)
    // has no generate job, so the artifact IS the hand-off — the
    // analyze stage's output, which for research is the family run
    // result (the research content renderer consumes
    // request.result).
    const analyzedArtifact: unknown = ctx.input ?? null;
    const partitioned = false;

    const generationId = `${type}:${ctx.trigger}:${ctx.now}`;
    const userLogin =
      typeof ctx.params.userLogin === "string" ? ctx.params.userLogin : "";
    const baseRequest: SupraDocGenerateRequest = {
      type,
      formats: requested,
      analyzedArtifact,
      result: ctx.input ?? undefined,
      config: {
        finishedAtIso: ctx.now,
        partitioned,
        ...(ctx.params.pdfOptions &&
        typeof ctx.params.pdfOptions === "object"
          ? { pdfOptions: ctx.params.pdfOptions as ScreenerPdfOptions }
          : {}),
        ...(ctx.params.filters && typeof ctx.params.filters === "object"
          ? { criteria: ctx.params.filters as Record<string, unknown> }
          : {}),
      },
      generationId,
      userLogin,
    };

    // Chat/ux render after the write (they need the canonical id),
    // so the first pass renders the rest. A run requesting only
    // chat/ux has nothing to write the row from — refuse by name.
    const renderFormats = requested.filter((f) => !SERVE_FORMATS.includes(f));
    const serveFormats = requested.filter((f) => SERVE_FORMATS.includes(f));
    if (renderFormats.length === 0) {
      throw new SupraDocError(
        SUPRADOC_FORMATS_REQUIRED,
        `step "${GENERATE_APPLY_STEP}" requested only ${serveFormats.join(", ")} — chat/ux need a canonical report id, and the row is written from rendered formats, so request at least one renderable format (json, the stored form, is the usual choice) alongside them.`,
      );
    }

    // The research content renderer carries its tabular legs (the
    // workbook seam's move) — every other type renders from the
    // default registries.
    const registries = supraDocRegistriesWithResearchTabular();

    const result = await generateReport(
      { ...baseRequest, formats: renderFormats },
      { registries, journal: deps.journal, verifyServe: deps.verifyServe },
    );
    const written = await writeSupraDocReport(deps.writer ?? {}, {
      request: baseRequest,
      result,
    });

    let outcomes = written.outcomes;
    if (serveFormats.length > 0) {
      const canonicalReportId = written.canonical?.reportId;
      if (!canonicalReportId) {
        outcomes = [
          ...outcomes,
          ...serveFormats.map((format) => ({
            format,
            status: "failed" as const,
            error: `Format "${format}" needs a canonical report id, and no canonical report was stored for generation "${generationId}".`,
          })),
        ];
      } else {
        const serveResult = await generateReport(
          {
            ...baseRequest,
            formats: serveFormats,
            canonicalReportId,
          },
          { registries, journal: deps.journal, verifyServe: deps.verifyServe },
        );
        outcomes = [...outcomes, ...serveResult.outcomes];
      }
    }

    const byFormat = new Map(outcomes.map((o) => [o.format, o]));
    const received = requested.filter(
      (f) => byFormat.get(f)?.status === "generated",
    ).length;
    const failed = requested.filter(
      (f) => byFormat.get(f)?.status === "failed",
    ).length;
    if (received === 0) {
      const reasons = requested
        .map((f) => `${f}: ${byFormat.get(f)?.error ?? "no detail"}`)
        .join("; ");
      throw new Error(
        `SUPRADOC_GENERATE_FAILED: run ${generationId} rendered none of ${requested.length} requested format(s) (${reasons})`,
      );
    }

    const generated = (format: SupraDocFormat) =>
      byFormat.get(format)?.status === "generated" ? byFormat.get(format) : undefined;
    const fullMatrix: Record<string, { status: string; error?: string }> = {};
    for (const format of SUPRADOC_FORMATS) {
      const outcome = byFormat.get(format);
      fullMatrix[format] = outcome
        ? {
            status: outcome.status,
            ...(outcome.error ? { error: outcome.error } : {}),
          }
        : { status: "skipped" };
    }

    return {
      output: {
        generateRunId: generationId,
        status: "completed",
        requested: requested.length,
        received,
        failed,
        formats: fullMatrix,
        ...(written.canonical?.reportId
          ? { reportId: written.canonical.reportId }
          : {}),
        // The canonical row's created flag rides the output so the
        // publish leg can build the publication shape without
        // re-reading the row.
        created: written.canonical?.created ?? false,
        ...(generated("pdf")?.key ? { pdfKey: generated("pdf")!.key } : {}),
        ...(generated("csv")?.key ? { csvKey: generated("csv")!.key } : {}),
        ...(generated("xlsx")?.key ? { xlsxKey: generated("xlsx")!.key } : {}),
      },
      descriptor: `generate ${type}: ${received}/${requested.length} formats rendered (generation ${generationId})`,
      counts: {
        requested: requested.length,
        received,
        failed,
      },
      refs: {
        ...(written.canonical?.reportId
          ? { reportId: written.canonical.reportId }
          : {}),
        ...((generated("pdf")?.key || generated("csv")?.key || generated("xlsx")?.key)
          ? {
              formatKeys: {
                ...(generated("pdf")?.key ? { pdf: generated("pdf")!.key } : {}),
                ...(generated("csv")?.key ? { csv: generated("csv")!.key } : {}),
                ...(generated("xlsx")?.key ? { xlsx: generated("xlsx")!.key } : {}),
              },
            }
          : {}),
      },
    };
  };
}

/**
 * Register the SupraDoc generate step on a registry. Hosts compose the
 * FULL registry through createPipelineStepRegistry (in
 * enrichPipelineJobs.ts); this function exists so a registry built for
 * tests can add the SupraDoc generate step alone — the
 * registerGenerateStep / registerAnalyzeStep pattern.
 */
export function registerSupraDocGenerateStep(
  registry: JobStepRegistry,
  deps: SupraDocGenerateStepDeps,
): void {
  registry.register(GENERATE_APPLY_STEP, supraDocGenerateStepHandler(deps));
}
