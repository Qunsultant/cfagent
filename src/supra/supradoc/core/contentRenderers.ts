/**
 * SupraDoc content + format registrations (#7152).
 *
 * Content renderers wrap the EXISTING generators — nothing is
 * reimplemented here:
 * - screener/options/research/opportunity-hunt/discovery PDFs via the
 *   pipeline's generateReportPdf dispatch (unifiedReportPipeline.ts) —
 *   the ONE PDF path (#1023); the dispatch dynamic-imports the trading
 *   generators itself, so no renderer calls a generator directly.
 * - goal-screen PDF/CSV/XLSX via goalScreenReports.ts.
 * - json/markdown/csv/pdf/xlsx for the document model via
 *   generateJobs.ts renderReportFormat — reused, not duplicated.
 * - options CSV/XLSX via the trading options generators
 *   (generateOptionsCsv/generateOptionsXlsx).
 *
 * Formats with no renderer yet fail BY NAME with the reason (the
 * engine records them as failed outcomes, never silent):
 * - research xlsx/csv: the workbook seam is DO-resident in the
 *   ResearchExecutor (#2167) — the OODA slice owns moving it to Workers.
 *   No clean import exists; restructuring the agent's files to fake
 *   one is out of this slice.
 * - opportunity-hunt/discovery xlsx/csv/markdown, goal-screen/options
 *   markdown: no generator exists (verified by code search +
 *   file listing 2026-12-03).
 * - ux = serve (verify via the serve seam); chat = id + summary +
 *   link, NO dedicated renderer (owner-decided 2026-12-03).
 *
 * PDF determinism: pdf-lib stamps CreationDate/ModificationDate from
 * the wall clock when a generator does not set them (verified
 * 2026-12-03: two saves 2s apart differ in bytes; with fixed dates
 * they are byte-identical). The bespoke-PDF thunk therefore
 * normalizes dates from config.finishedAtIso (the generateJobs
 * renderPdf precedent, which already sets dates from finishedAt) —
 * same library, no second PDF engine, dates only (title//Lang/
 * DisplayDocTitle stay with pdfConformance.ts). Without a
 * finishedAt the bytes pass through unnormalized.
 *
 * The family CSV generators (generateOptionsCsv, generateGoalScreenCsv)
 * keep their own escaping today — the OWASP-sanitized tabular
 * renderer (tabular.ts) covers the shard-row legs first
 * (generateTabular replacement); wiring the family CSV generators
 * through it is consolidation follow-up, not done here.
 */
import { PDFDocument } from "pdf-lib";
import {
  buildReportDocument,
  renderReportFormat,
  type GenerateReportDocument,
} from "./generateJobs";
import { base64ToBytes } from "../adapters/reportBlobStore";
import {
  SUPRADOC_UNSUPPORTED_FORMAT,
  SupraDocError,
  type SupraDocFormat,
  type SupraDocGenerateRequest,
  type SupraDocReportType,
} from "./types";
import {
  SupraDocRegistries,
  noFamilyResult,
  unsupportedFormat,
  type SupraDocContent,
  type SupraDocFormatRenderer,
  type SupraDocRenderedFormat,
} from "./registry";

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

/** The analyzed-dataset shape buildReportDocument consumes. */
function isAnalyzedDatasetArtifact(value: unknown): value is {
  id: string;
  rows: unknown[];
  summary: Record<string, unknown>;
  run: Record<string, unknown>;
  createdAt: string;
} {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v["id"] === "string" &&
    Array.isArray(v["rows"]) &&
    v["summary"] !== null &&
    typeof v["summary"] === "object" &&
    v["run"] !== null &&
    typeof v["run"] === "object"
  );
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

/** Best-effort timestamp off a family result, for PDF date normalization. */
function artifactTimestamp(result: unknown): string | undefined {
  const r = asRecord(result);
  for (const key of ["timestamp", "createdAt", "scannedAt", "asOf", "completedAt"]) {
    if (typeof r[key] === "string" && (r[key] as string).length > 0) {
      return r[key] as string;
    }
  }
  return undefined;
}

/**
 * Normalize a bespoke PDF's dates from the configured finishedAt so
 * identical input + config renders identical bytes. The document-model
 * PDF already sets its dates in renderPdf and is NOT passed through here.
 *
 * pdf-lib note: PDFDocument.load defaults updateMetadata:true, which
 * sets ModDate=now in memory at load time — the saved bytes still
 * carry the dates set here, so date assertions must load with
 * { updateMetadata: false }.
 */
async function normalizePdfBytes(
  bytes: Uint8Array,
  finishedAtIso: string | undefined,
): Promise<Uint8Array> {
  if (!finishedAtIso) return bytes;
  const doc = await PDFDocument.load(bytes);
  const at = new Date(finishedAtIso);
  doc.setCreationDate(at);
  doc.setModificationDate(at);
  return doc.save();
}

/** The document-model PDF file name fallback (generateJobs line 1533 idiom). */
function documentFileName(
  type: SupraDocReportType,
  format: SupraDocFormat,
  generationId: string,
): string {
  const ext = format === "markdown" ? "md" : format;
  return `${type}-${generationId}.${ext}`;
}

/** Stable JSON: recursively sorted keys, so key order never changes the body. */
export function stableJsonStringify(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableJsonStringify(v)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableJsonStringify(record[k])}`)
    .join(",")}}`;
}

/** The canonical payload form for json when the type has no document model. */
function canonicalPayload(
  type: SupraDocReportType,
  request: SupraDocGenerateRequest,
  content: SupraDocContent,
): Record<string, unknown> {
  return {
    type,
    generationId: request.generationId,
    title: content.title,
    summary: content.summary,
    artifact: content.result ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* Content renderers (one per type)                                    */
/* ------------------------------------------------------------------ */

function defaultTitle(type: SupraDocReportType, result: unknown): string {
  const r = asRecord(result);
  switch (type) {
    case "screener":
      return "Market screen";
    case "options":
      return "Options screen";
    case "research":
      return "Research report";
    case "opportunity-hunt":
      return "Opportunity hunt";
    case "goal-screen":
      return `Goal screen — ${String(r["goalKind"] ?? "")} (${String(r["outlook"] ?? "")})`;
    case "discovery":
      return "Discovery report";
  }
}

function buildDocument(
  request: SupraDocGenerateRequest,
): GenerateReportDocument | undefined {
  // Only the screener has a generate-job definition behind it, so only
  // the screener has a document model. The document kind is
  // "screener-report" — the generateJobs kind name for the screener
  // report (see registry.ts legacy mapping).
  if (request.type !== "screener") return undefined;
  if (!request.generateJob) return undefined;
  if (!isAnalyzedDatasetArtifact(request.analyzedArtifact)) return undefined;
  const artifact = request.analyzedArtifact;
  return buildReportDocument({
    kind: "screener-report",
    def: request.generateJob,
    inputArtifact: artifact as never,
    rows: artifact.rows as never,
    partitioned: request.config?.partitioned ?? false,
    ...(request.config?.criteria ? { criteria: request.config.criteria } : {}),
  });
}

function baseContent(
  type: SupraDocReportType,
  request: SupraDocGenerateRequest,
  renderPdf: SupraDocContent["renderPdf"],
  extra: Partial<
    Pick<SupraDocContent, "renderTabularCsv" | "renderTabularXlsx">
  > = {},
): SupraDocContent {
  const result = request.result ?? request.analyzedArtifact;
  const document = buildDocument(request);
  const summaryRecord = asRecord(result);
  const title =
    request.config?.title ??
    (typeof summaryRecord["title"] === "string" && summaryRecord["title"]
      ? (summaryRecord["title"] as string)
      : undefined) ??
    document?.title ??
    defaultTitle(type, result);
  const summary =
    request.config?.summary ??
    document?.summary ??
    (typeof summaryRecord["summary"] === "string"
      ? (summaryRecord["summary"] as string)
      : title);
  return {
    title,
    summary,
    ...(document ? { document } : {}),
    result,
    renderPdf,
    ...extra,
  };
}

/**
 * Minimal shape guards for the bespoke PDF generators, each grounded
 * in the generator's first unconditional read — so a non-result input
 * fails BY NAME instead of surfacing a bare TypeError from inside
 * the generator:
 * - screener: generateScreenerPdf reads result.opportunities.length.
 * - options: generateOptionsPdf reads opportunistically (scannedAt ||
 *   generatedAt || timestamp; contracts/opportunities guarded) — any
 *   of those shapes renders.
 * - research: the cover reads runId; the body reads ideas.
 * - opportunity-hunt: buildOpportunityHuntReportModel reads
 *   result.setups.filter; the file name reads result.asOf.
 * - goal-screen: generateGoalScreenPdf reads goalKind, hits.map,
 *   counts.*.
 * - discovery: the PDF reads symbols/outcomes.
 * The analyze step's output (ids + counts) and the analyzed dataset
 * fail every guard — correctly: neither is a family run result.
 */
const FAMILY_RESULT_GUARDS: Record<
  SupraDocReportType,
  (input: unknown) => boolean
> = {
  screener: (v) => Array.isArray(asRecord(v)["opportunities"]),
  options: (v) => {
    const r = asRecord(v);
    return (
      typeof r["scannedAt"] === "string" ||
      typeof r["generatedAt"] === "string" ||
      Array.isArray(r["contracts"]) ||
      Array.isArray(r["opportunities"])
    );
  },
  research: (v) => {
    const r = asRecord(v);
    return typeof r["runId"] === "string" && Array.isArray(r["ideas"]);
  },
  "opportunity-hunt": (v) => {
    const r = asRecord(v);
    return Array.isArray(r["setups"]) && typeof r["asOf"] === "string";
  },
  "goal-screen": (v) => {
    const r = asRecord(v);
    return (
      typeof r["goalKind"] === "string" &&
      Array.isArray(r["hits"]) &&
      r["counts"] !== null &&
      typeof r["counts"] === "object"
    );
  },
  discovery: (v) => {
    const r = asRecord(v);
    return Array.isArray(r["symbols"]) && Array.isArray(r["outcomes"]);
  },
};

/** The bespoke PDF thunk shared by every type: guard, generate, normalize. */
function pdfThunk(
  type: SupraDocReportType,
  request: SupraDocGenerateRequest,
  generate: (result: unknown) => Promise<Uint8Array>,
): SupraDocContent["renderPdf"] {
  return async () => {
    const result = request.result ?? request.analyzedArtifact;
    if (!FAMILY_RESULT_GUARDS[type](result)) {
      noFamilyResult(
        type,
        request.result === undefined
          ? "the request carries no family run result (the step hand-off is the analyze step's output — ids + counts — not a run result, and the analyzed dataset is not one either)"
          : "the supplied input is not a usable family run result for this type",
      );
    }
    const bytes = await generate(result);
    const finishedAtIso =
      request.config?.finishedAtIso ?? artifactTimestamp(result);
    const normalized = await normalizePdfBytes(bytes, finishedAtIso);
    // getReportFileName's parameter type is still the 4-type
    // ReportAssetKind, but its body already handles all six types
    // (goal-screen + discovery branches, issue #7152, on main) — the
    // cast bridges the stale parameter type, not the behavior. The
    // consolidation slice owns widening that parameter to the
    // registry type.
    const { getReportFileName } = await import(
      "./reportPipeline"
    );
    return {
      bytes: normalized,
      fileName: await getReportFileName(
        type as unknown as "screener" | "options" | "research" | "opportunity-hunt",
        result,
      ),
    };
  };
}

async function screenerContent(
  artifact: unknown,
  request: SupraDocGenerateRequest,
): Promise<SupraDocContent> {
  void artifact;
  return baseContent(request.type, request, pdfThunk(request.type, request, async (result) => {
    const { generateReportPdf } = await import("./reportPipeline");
    return generateReportPdf("screener", result, request.config?.pdfOptions);
  }));
}

async function optionsContent(
  artifact: unknown,
  request: SupraDocGenerateRequest,
): Promise<SupraDocContent> {
  void artifact;
  const result = request.result ?? request.analyzedArtifact;
  return baseContent(request.type, request, pdfThunk(request.type, request, async (r) => {
    const { generateReportPdf } = await import("./reportPipeline");
    return generateReportPdf("options", r);
  }), {
    renderTabularCsv: async () => {
      const { generateOptionsCsv, optionsCsvFileName } = await import("./renderers/screenerReportCsv");
      return {
        text: generateOptionsCsv(result as never),
        fileName: optionsCsvFileName(result as never),
      };
    },
    renderTabularXlsx: async () => {
      const { generateOptionsXlsx, optionsXlsxFileName } = await import("./renderers/optionsReportXlsx");
      return {
        bytes: generateOptionsXlsx(result as never),
        fileName: optionsXlsxFileName(result as never),
      };
    },
  });
}

async function researchContent(
  artifact: unknown,
  request: SupraDocGenerateRequest,
): Promise<SupraDocContent> {
  void artifact;
  return baseContent(request.type, request, pdfThunk(request.type, request, async (r) => {
    const { generateReportPdf } = await import("./reportPipeline");
    return generateReportPdf("research", r);
  }));
}

async function opportunityHuntContent(
  artifact: unknown,
  request: SupraDocGenerateRequest,
): Promise<SupraDocContent> {
  void artifact;
  return baseContent(request.type, request, pdfThunk(request.type, request, async (r) => {
    const { generateReportPdf } = await import("./reportPipeline");
    return generateReportPdf("opportunity-hunt", r);
  }));
}

async function goalScreenContent(
  artifact: unknown,
  request: SupraDocGenerateRequest,
): Promise<SupraDocContent> {
  void artifact;
  const result = request.result ?? request.analyzedArtifact;
  return baseContent(request.type, request, pdfThunk(request.type, request, async (r) => {
    const { generateReportPdf } = await import("./reportPipeline");
    return generateReportPdf("goal-screen", r);
  }), {
    renderTabularCsv: async () => {
      const { generateGoalScreenCsv, goalScreenFileName } = await import(
        "./renderers/goalScreenReports"
      );
      return {
        text: generateGoalScreenCsv(result as never),
        fileName: goalScreenFileName("csv", result as never),
      };
    },
    renderTabularXlsx: async () => {
      const { generateGoalScreenXlsx, goalScreenFileName } = await import(
        "./renderers/goalScreenReports"
      );
      return {
        bytes: generateGoalScreenXlsx(result as never),
        fileName: goalScreenFileName("xlsx", result as never),
      };
    },
  });
}

async function discoveryContent(
  artifact: unknown,
  request: SupraDocGenerateRequest,
): Promise<SupraDocContent> {
  void artifact;
  return baseContent(request.type, request, pdfThunk(request.type, request, async (r) => {
    const { generateReportPdf } = await import("./reportPipeline");
    return generateReportPdf("discovery", r);
  }));
}

const CONTENT_RENDERERS: Record<
  SupraDocReportType,
  (
    artifact: unknown,
    request: SupraDocGenerateRequest,
  ) => SupraDocContent | Promise<SupraDocContent>
> = {
  screener: screenerContent,
  options: optionsContent,
  research: researchContent,
  "opportunity-hunt": opportunityHuntContent,
  "goal-screen": goalScreenContent,
  discovery: discoveryContent,
};

/* ------------------------------------------------------------------ */
/* Format renderers (one per format)                                   */
/* ------------------------------------------------------------------ */

/**
 * The document-model path for json/markdown/csv/pdf/xlsx. A renderer
 * failure is a thrown error the engine records as a failed outcome —
 * renderReportFormat's own failed records surface the same way
 * (codedError + message), never as a fabricated body.
 */
async function renderDocumentFormat(
  content: SupraDocContent,
  request: SupraDocGenerateRequest,
  format: "json" | "markdown" | "csv" | "pdf" | "xlsx",
): Promise<SupraDocRenderedFormat> {
  if (!content.document) {
    return documentMissing(content, request, format);
  }
  const finishedAtIso =
    request.config?.finishedAtIso ?? content.document.inputAsOf;
  const record = await renderReportFormat({
    document: content.document,
    format,
    finishedAtIso,
  });
  if (record.status === "failed") {
    throw new SupraDocError(
      SUPRADOC_UNSUPPORTED_FORMAT,
      `Format "${format}" failed for report type "${request.type}": ${record.codedError ?? "format_render_failed"} — ${record.errorMessage ?? "no detail"}.`,
    );
  }
  if (record.bodyText !== null) {
    return {
      body: record.bodyText,
      contentType: record.contentType,
      fileName: documentFileName(request.type, format, request.generationId),
    };
  }
  if (record.bodyBase64 !== null) {
    return {
      body: base64ToBytes(record.bodyBase64),
      contentType: record.contentType,
      fileName: documentFileName(request.type, format, request.generationId),
    };
  }
  throw new SupraDocError(
    SUPRADOC_UNSUPPORTED_FORMAT,
    `Format "${format}" rendered no body for report type "${request.type}".`,
  );
}

function documentMissing(
  content: SupraDocContent,
  request: SupraDocGenerateRequest,
  format: SupraDocFormat,
): never {
  void content;
  return unsupportedFormat(
    request.type,
    format,
    `no document model exists for this input (the document model needs the analyzed dataset artifact plus its generate-job definition)`,
  );
}

const pdfRenderer: SupraDocFormatRenderer = async (content, request) => {
  // #7174 — the pdf dispatch (NOT a fallback): the input shape
  // determines the renderer up front. A family run result renders
  // the bespoke PDF; a document model (the generate-job path, which
  // carries no family result) renders the document PDF via
  // renderReportFormat (the content model's stated contract: the
  // document renders json/markdown/csv/pdf/xlsx). No render is
  // attempted and then substituted — when neither input is present
  // the bespoke thunk refuses by name (SUPRADOC_NO_FAMILY_RESULT)
  // and that refusal stands; the engine records the pdf outcome
  // failed, never a silent substitute. Owner rule 2026-12-04
  // (DECIDED): SupraDoc has no fallbacks — this is the one renderer
  // selection, not a fallback.
  const result = request.result ?? request.analyzedArtifact;
  if (FAMILY_RESULT_GUARDS[request.type](result)) {
    const { bytes, fileName } = await content.renderPdf();
    return { body: bytes, contentType: "application/pdf", fileName };
  }
  if (content.document) return renderDocumentFormat(content, request, "pdf");
  // Neither input: let the bespoke thunk refuse by name — its guard
  // names the missing family result.
  const { bytes, fileName } = await content.renderPdf();
  return { body: bytes, contentType: "application/pdf", fileName };
};

const xlsxRenderer: SupraDocFormatRenderer = async (content, request) => {
  if (content.renderTabularXlsx) {
    const { bytes, fileName } = await content.renderTabularXlsx();
    return {
      body: bytes,
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      fileName,
    };
  }
  if (content.document) return renderDocumentFormat(content, request, "xlsx");
  if (request.type === "research") {
    return unsupportedFormat(
      request.type,
      "xlsx",
      `the research workbook seam is DO-resident in the ResearchExecutor (#2167) — the OODA slice owns moving it to Workers; no clean import exists`,
    );
  }
  return unsupportedFormat(
    request.type,
    "xlsx",
    `no xlsx renderer exists for this type`,
  );
};

const csvRenderer: SupraDocFormatRenderer = async (content, request) => {
  if (content.renderTabularCsv) {
    const { text, fileName } = await content.renderTabularCsv();
    return { body: text, contentType: "text/csv", fileName };
  }
  if (content.document) return renderDocumentFormat(content, request, "csv");
  if (request.type === "research") {
    return unsupportedFormat(
      request.type,
      "csv",
      `the research workbook seam is DO-resident in the ResearchExecutor (#2167) — the OODA slice owns moving it to Workers; no clean import exists`,
    );
  }
  return unsupportedFormat(
    request.type,
    "csv",
    `no csv renderer exists for this type`,
  );
};

const jsonRenderer: SupraDocFormatRenderer = async (content, request) => {
  if (content.document) return renderDocumentFormat(content, request, "json");
  // JSON is the stored form, not a renderer: the canonical payload
  // (the D1 row's body), stable-keyed so identical input renders
  // identical text.
  return {
    body: stableJsonStringify(canonicalPayload(request.type, request, content)),
    contentType: "application/json",
    fileName: documentFileName(request.type, "json", request.generationId),
  };
};

const markdownRenderer: SupraDocFormatRenderer = async (content, request) => {
  if (content.document) return renderDocumentFormat(content, request, "markdown");
  // Issue #7800 live fix: markdown is an advertised selectable format
  // for every type, so the canonical payload renders as markdown
  // (title + summary + the one canonical artifact) instead of failing
  // SUPRADOC_UNSUPPORTED_FORMAT after the door accepted the format.
  const body = [
    `# ${content.title}`,
    "",
    content.summary,
    "",
    "```json",
    stableJsonStringify(canonicalPayload(request.type, request, content)),
    "```",
    "",
  ].join("\n");
  return {
    body,
    contentType: "text/markdown",
    fileName: documentFileName(request.type, "markdown", request.generationId),
  };
};

const uxRenderer: SupraDocFormatRenderer = async (content, request, deps) => {
  void content;
  if (typeof deps.verifyServe !== "function") {
    return unsupportedFormat(
      request.type,
      "ux",
      `ux is serve — it verifies through the serve seam, and no serve seam is wired for this run`,
    );
  }
  const verdict = await deps.verifyServe({
    canonicalReportId: request.canonicalReportId,
  });
  if (!verdict.verified) {
    throw new SupraDocError(
      SUPRADOC_UNSUPPORTED_FORMAT,
      `Format "ux" failed for report type "${request.type}": serve verification failed — ${verdict.reason ?? "no reason"}.`,
    );
  }
  return { verified: true };
};

const chatRenderer: SupraDocFormatRenderer = async (content, request) => {
  // Owner-decided 2026-12-03: id + summary + link is enough; no
  // dedicated renderer. The link is the report resource path the UX
  // itself fetches (ResearchRunDetail.tsx, GoalScreenPanel.tsx:
  // GET /api/reports/:reportId).
  const canonicalReportId = request.canonicalReportId;
  if (!canonicalReportId) {
    return unsupportedFormat(
      request.type,
      "chat",
      `chat needs a canonical report id (the row is written before the chat outcome renders)`,
    );
  }
  const base = request.config?.reportLinkBase ?? "";
  return {
    chat: {
      canonicalReportId,
      summary: content.summary,
      link: `${base}/api/reports/${encodeURIComponent(canonicalReportId)}`,
    },
  };
};

const FORMAT_RENDERERS: Record<SupraDocFormat, SupraDocFormatRenderer> = {
  pdf: pdfRenderer,
  xlsx: xlsxRenderer,
  csv: csvRenderer,
  json: jsonRenderer,
  markdown: markdownRenderer,
  ux: uxRenderer,
  chat: chatRenderer,
};

/* ------------------------------------------------------------------ */
/* Default registries                                                  */
/* ------------------------------------------------------------------ */

/** Build the registries with every content + format renderer registered. */
export function createDefaultSupraDocRegistries(): SupraDocRegistries {
  const registries = new SupraDocRegistries();
  for (const type of Object.keys(CONTENT_RENDERERS) as SupraDocReportType[]) {
    registries.registerContentRenderer(type, CONTENT_RENDERERS[type]);
  }
  for (const format of Object.keys(FORMAT_RENDERERS) as SupraDocFormat[]) {
    registries.registerFormatRenderer(format, FORMAT_RENDERERS[format]);
  }
  return registries;
}
