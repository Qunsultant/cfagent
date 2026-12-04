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
 * step: a step naming a generateJobId delegates to the legacy
 * runGenerateJob handler through deps.legacy (the compat path);
 * a type-only step runs the SupraDoc engine. registerGenerateStep
 * (src/services/generatePipelineJobs.ts) is deprecated in place,
 * superseded by registerSupraDocGenerateStep
 * (src/supra/supradoc/generateApply.ts).
 *
 * Param resolution (two shapes, one engine):
 * - Canonical: params.type + params.formats. The generate-job
 *   definition is resolved only when the step also names a
 *   generateJobId (the stockscr chain builder's injected id, the
 *   J1 definitions) — it supplies the document model + the
 *   persisted analyzed artifact. A type-only step (research) has
 *   no generate job: the artifact IS the hand-off (the analyze
 *   stage's output, which for research is the family run result).
 * - Compatibility adapter (@deprecated, ADD §8.1 alias rule):
 *   a step naming a generateJobId delegates to the legacy
 *   runGenerateJob handler (the generateJobs engine) when the
 *   host wired it as deps.legacy. The delegation preserves the
 *   generated-dataset contract the SupraDoc engine does not yet
 *   own — the GeneratedDatasetArtifact + generatedStore copy,
 *   the GENERATE_INPUT_MISSING / GENERATE_JOB_NOT_CONFIGURED
 *   codes, configureJob format narrowing, sharding, and the
 *   get/list merged status the UX renders (the #3538 suites pin
 *   all of it; composing the engine for generate-job steps
 *   without the delegation broke 10 of those tests). The
 *   generate-job contract's migration to the engine + canonical
 *   row is the follow-up; until then the legacy handler is the
 *   compat implementation behind this one registration, not a
 *   second composed step. A host that composes this step
 *   WITHOUT legacy deps runs generate-job steps through the
 *   engine (the def supplies the analyzed artifact and the
 *   formats default). Type is ALWAYS required — the legacy
 *   params.reports list never maps silently to a type (pinned
 *   by tests/supradoc_engine.test.ts: "refuses a missing type").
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
  registerGenerateStep,
  type GenerateStepDeps,
} from "../../services/generatePipelineJobs";

// The step name, re-exported so hosts and tests resolve the step
// through this module (the registerGenerateStep pattern: tests call
// registry.resolve(GENERATE_APPLY_STEP)).
export { GENERATE_APPLY_STEP };
import {
  GENERATE_JOB_CODES,
  type GenerateJobDefinition,
  type GenerateJobRegistry,
} from "../../services/generateJobs";
import { unitPartitionSymbols } from "../../services/feedPipelineJobs";
import {
  JobStepRegistry,
  refuseGoalScreenParam,
  type JobStepContext,
  type JobStepHandler,
  type JobStepResult,
} from "../../services/jobPipelineSteps";
import type { AnalyzedDatasetStore } from "../../data/analyzedDatasetPorts";
import type { ScreenerPdfOptions } from "../../trading";
import {
  RESEARCH_CSV_COLUMNS,
  RESEARCH_IDEA_COLUMNS,
  RESEARCH_SYMBOL_EVALUATION_COLUMNS,
  generateResearchReportXlsx,
  researchIdeaRows,
  researchReportFileName,
  researchSymbolEvaluationRows,
} from "../../trading";
import { generateReport } from "./engine";
import { createDefaultSupraDocRegistries } from "./contentRenderers";
import { renderTabularCsv, type TabularTable } from "./tabular";
import { writeSupraDocReport, type SupraDocWriterDeps } from "./writer";
import {
  SUPRADOC_FORMATS,
  assertSupraDocFormat,
  assertSupraDocType,
  type SupraDocContentRenderer,
} from "./registry";
import {
  SUPRADOC_FORMATS_REQUIRED,
  SUPRADOC_NOT_CONFIGURED,
  SUPRADOC_NO_ANALYZED_ARTIFACT,
  SUPRADOC_TYPE_REQUIRED,
  SupraDocError,
  type SupraDocFormat,
  type SupraDocGenerateRequest,
  type SupraDocJournal,
  type SupraDocReportType,
} from "./types";

export type { GenerateStepDeps };

export interface SupraDocGenerateStepDeps {
  /** The generate-job registry (definitions only; the step runs the engine, not runGenerateJob). */
  registry: GenerateJobRegistry;
  analyzedStore: AnalyzedDatasetStore | null;
  /**
   * The legacy generate-job handler's deps (@deprecated compat
   * path, ADD §8.1 alias rule). When present, a step naming a
   * generateJobId delegates to the legacy runGenerateJob handler
   * instead of the engine — the delegation preserves the
   * generated-dataset contract (artifactId, generatedStore copy,
   * coded errors, configureJob narrowing, sharding, get/list
   * merged status) until that contract migrates to the engine.
   * Absent ⇒ generate-job steps run through the engine (the def
   * supplies the analyzed artifact and the formats default).
   */
  legacy?: GenerateStepDeps;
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

export function supraDocGenerateStepHandler(
  deps: SupraDocGenerateStepDeps,
): JobStepHandler {
  // The legacy handler, built once at registration (the compat
  // implementation behind this one registration — see the module
  // comment). Built through the legacy registration so the
  // delegation runs the exact legacy code path, not a copy.
  const legacyHandler = deps.legacy
    ? (() => {
        const legacyRegistry = new JobStepRegistry();
        registerGenerateStep(legacyRegistry, deps.legacy);
        return legacyRegistry.resolve(GENERATE_APPLY_STEP);
      })()
    : undefined;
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

    // @deprecated Compatibility adapter (#7152, ADD §8.1 alias rule):
    // a step naming a generateJobId delegates to the legacy
    // runGenerateJob handler when the host wired it (deps.legacy)
    // — the delegation preserves the generated-dataset contract
    // until it migrates to the engine. The def is resolved first
    // so an unknown job is refused by name here, with the same
    // code the legacy handler raises. Type is ALWAYS required on
    // the engine path: the legacy reports list never maps silently
    // to a type (pinned by tests/supradoc_engine.test.ts).
    // Delegation runs BEFORE the type-required refusal below so a
    // legacy step (which names no type — the chain builder injects
    // only the generateJobId) is not refused for missing one. A
    // PRESENT-but-unknown type is still refused by name at the
    // validation above — a caller error, not a legacy shape.
    if (generateJobId && legacyHandler) {
      return legacyHandler(ctx);
    }

    let type: SupraDocReportType;
    if (typeFromParams) {
      type = typeFromParams;
    } else {
      throw new SupraDocError(
        SUPRADOC_TYPE_REQUIRED,
        `step "${GENERATE_APPLY_STEP}" needs params.type (a SupraDoc report type: screener, options, research, opportunity-hunt, goal-screen, discovery). The legacy params.reports list (${JSON.stringify(ctx.params.reports ?? null)}) does not map silently — pass type, not reports.`,
      );
    }

    const rawFormats = stringParams(ctx.params.formats);
    if (ctx.params.formats !== undefined && rawFormats === undefined) {
      throw new SupraDocError(
        "SUPRADOC_UNKNOWN_FORMAT",
        `step "${GENERATE_APPLY_STEP}" params.formats must be a list of format names.`,
      );
    }
    const requested: SupraDocFormat[] = (
      rawFormats ?? (def ? [...def.formats] : [])
    ).map((f) => assertSupraDocFormat(f));
    if (requested.length === 0) {
      throw new SupraDocError(
        SUPRADOC_FORMATS_REQUIRED,
        def
          ? `step "${GENERATE_APPLY_STEP}" for generate job "${def.id}" requested no formats.`
          : `step "${GENERATE_APPLY_STEP}" for report type "${type}" requested no formats — type-based params must name formats.`,
      );
    }

    // The persisted analyzed artifact. The generate-job path loads
    // it from the analyzed store by the job's analyze job id (the
    // registerGenerateStep idiom); the type-only path (research) has
    // no generate job, so the artifact IS the hand-off — the analyze
    // stage's output, which for research is the family run result
    // (the research content renderer consumes request.result).
    let analyzedArtifact: unknown;
    let partitioned = false;
    if (def) {
      if (!deps.analyzedStore) {
        throw new SupraDocError(
          SUPRADOC_NOT_CONFIGURED,
          `step "${GENERATE_APPLY_STEP}" for generate job "${def.id}" needs the analyzed-dataset store.`,
        );
      }
      const artifact = await deps.analyzedStore.latestUsable(def.analyzeJobId);
      if (!artifact) {
        throw new SupraDocError(
          SUPRADOC_NO_ANALYZED_ARTIFACT,
          `step "${GENERATE_APPLY_STEP}" for generate job "${def.id}": no persisted analyzed copy exists for analyze job "${def.analyzeJobId}".`,
        );
      }

      // Sharded shape: this unit generates from its partition of the
      // PERSISTED input's symbols (the analyze step's idiom, mirrored
      // from registerGenerateStep).
      let rows = artifact.rows;
      if (ctx.shardKey) {
        const shards = (await deps.shardsFor?.(def.id)) ?? [];
        const inputSymbols = artifact.rows.map((r) => r.symbol.toUpperCase());
        const symbols = unitPartitionSymbols(ctx, shards, inputSymbols) ?? undefined;
        if (symbols) {
          const wanted = new Set(symbols.map((s) => s.toUpperCase()));
          rows = artifact.rows.filter((r) => wanted.has(r.symbol.toUpperCase()));
          partitioned = true;
        }
      }
      analyzedArtifact = { ...artifact, rows };
    } else {
      analyzedArtifact = ctx.input ?? null;
    }

    const generationId = `${type}:${ctx.trigger}:${ctx.now}`;
    const userLogin =
      (typeof ctx.params.userLogin === "string" ? ctx.params.userLogin : "") ||
      def?.reportOwnerLogin ||
      "";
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
      ...(def ? { generateJob: def } : {}),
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
        `SUPRADOC_GENERATE_FAILED: ${def ? `generate job "${def.id}" ` : ""}run ${generationId} rendered none of ${requested.length} requested format(s) (${reasons})`,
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
        ...(def
          ? {
              generateJobId: def.id,
              analyzeJobId: def.analyzeJobId,
              sourceId: def.sourceId,
              dataset: def.dataset,
            }
          : {}),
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
