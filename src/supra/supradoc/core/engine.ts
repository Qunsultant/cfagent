/**
 * SupraDoc engine (#7152): generateReport(request, deps).
 *
 * - Resolve the type's content renderer → the content model (the
 *   persisted analyzed artifact + config, pure — no LLM, no live
 *   fetch, no clock reads inside renderers; J5).
 * - For each requested format resolve the format renderer → bytes/text.
 * - Per-format NON-FATAL outcomes: a failed format never kills the run
 *   (the options-assembler semantics, #2621 P0). Unknown type/format
 *   NAMES are refused up front, with their code (registry.ts); a known
 *   format the type cannot produce is a failed outcome naming the
 *   format and the reason.
 * - SHA-256 per artifact (WebCrypto), recorded on the outcome.
 * - One OTEL span per render, riding the existing `job.stage.step`
 *   journal seam (createOtelJobPipelineTracesStepJournal) via the
 *   injected journal — no second tracing path is built here.
 * - Determinism: identical input + config ⇒ identical bodies. Bespoke
 *   PDF dates are normalized from config.finishedAtIso in the content
 *   renderers; the document-model PDF already sets its dates from
 *   finishedAt.
 */
import { scrubFailureMessage } from "../../../trading";
import { computeSupraDocSha256 } from "../adapters/fetch";
import { createDefaultSupraDocRegistries } from "./contentRenderers";
import {
  assertSupraDocFormat,
  assertSupraDocType,
  type SupraDocRegistries,
} from "./registry";
import {
  SUPRADOC_FORMATS_REQUIRED,
  identitySupraDocJournal,
  SupraDocError,
  type SupraDocFormat,
  type SupraDocFormatOutcome,
  type SupraDocGenerateRequest,
  type SupraDocGenerateResult,
  type SupraDocJournal,
  type SupraDocReportType,
} from "./types";

export interface SupraDocEngineDeps {
  registries?: SupraDocRegistries;
  journal?: SupraDocJournal;
  /** The serve/verify seam the ux renderer verifies through (serve.ts). */
  verifyServe?: (input: {
    canonicalReportId?: string;
    outcomes?: Array<{ key?: string; sha256?: string }>;
  }) => Promise<{ verified: boolean; reason?: string }>;
}

const FORMAT_CONTENT_TYPES: Partial<Record<SupraDocFormat, string>> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  json: "application/json",
  markdown: "text/markdown",
};

function artifactKey(
  format: SupraDocFormat,
  type: SupraDocReportType,
  generationId: string,
): string {
  // The generateReportStage key idiom (report:pdf:<type>:<id>),
  // generalized per format; the generation id keeps the key
  // idempotent per run instead of random per render.
  return `report:${format}:${type}:${generationId}`;
}

export async function generateReport(
  request: SupraDocGenerateRequest,
  deps: SupraDocEngineDeps = {},
): Promise<SupraDocGenerateResult> {
  const type = assertSupraDocType(request.type);
  const formats: SupraDocFormat[] = [];
  for (const format of request.formats ?? []) {
    const valid = assertSupraDocFormat(format);
    if (!formats.includes(valid)) formats.push(valid);
  }
  if (formats.length === 0) {
    throw new SupraDocError(
      SUPRADOC_FORMATS_REQUIRED,
      `SupraDoc generate for type "${type}" requested no formats — at least one format is required.`,
    );
  }

  const registries = deps.registries ?? createDefaultSupraDocRegistries();
  const journal = deps.journal ?? identitySupraDocJournal;
  const content = await registries.contentRendererFor(type)(
    request.analyzedArtifact,
    request,
  );

  const outcomes: SupraDocFormatOutcome[] = [];
  for (const format of formats) {
    // The renderer throw stays INSIDE journal.do so the OTEL seam
    // marks the span ERROR for a failed format (its contract: the
    // span ends OK on success, ERROR on failure, and the error is
    // rethrown); the catch outside converts it into the per-format
    // failed outcome, so a failed format never kills the run.
    let outcome: SupraDocFormatOutcome;
    try {
      outcome = await journal.do(
        `supradoc.render:${type}:${format}`,
        async () => {
          const renderer = registries.formatRendererFor(format);
          const rendered = await renderer(content, request, {
            verifyServe: deps.verifyServe,
          });
          const generated: SupraDocFormatOutcome = {
            format,
            status: "generated",
            ...(rendered.chat ? { chat: rendered.chat } : {}),
            ...(rendered.verified !== undefined
              ? { verified: rendered.verified }
              : {}),
          };
          if (rendered.body !== undefined) {
            generated.body = rendered.body;
            generated.sha256 = await computeSupraDocSha256(rendered.body);
            generated.key = artifactKey(format, type, request.generationId);
            generated.fileName =
              rendered.fileName ??
              `${type}.${format === "markdown" ? "md" : format}`;
            generated.contentType =
              rendered.contentType ?? FORMAT_CONTENT_TYPES[format];
          }
          return generated;
        },
        { runId: request.generationId },
      );
    } catch (err) {
      outcome = {
        format,
        status: "failed",
        error: scrubFailureMessage(
          err instanceof Error ? err.message : String(err),
        ),
      };
    }
    outcomes.push(outcome);
  }

  return {
    generationId: request.generationId,
    type,
    title: content.title,
    summary: content.summary,
    ...(request.canonicalReportId
      ? { canonicalReportId: request.canonicalReportId }
      : {}),
    outcomes,
  };
}
