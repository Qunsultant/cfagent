/**
 * SupraDoc writer (#7152) — thin seam over the ONE canonical writer.
 *
 * `storeReportAtGeneration` (src/services/scheduledReports.ts:1367)
 * writes one canonical copy, max, idempotent on the generation id —
 * every channel delivers THAT stored copy. This seam adds the
 * per-format blob puts (through the format-asset store,
 * reportBlobStore.createFormatAssetStore) and nothing else: it does
 * not invent a second writer, a second row shape, or a schema
 * migration. The canonical row's body carries the per-format outcome
 * records (key/fileName/sha256/status) — the row has no hash column,
 * so the hash rides the body, per the build log's checked rule.
 *
 * - Status "generated" is only ever recorded with a stored key
 *   (#7146): a rendered outcome that minted no key FAILS BY NAME
 *   (ARTIFACT_KEY_MISSING), never recorded generated for bytes
 *   with nothing to download. No blob store wired but a key
 *   exists (#7800, Docker/local) ⇒ bytes ride inline in the
 *   canonical row under that key, fetchable identically. Serve
 *   outcomes (chat/ux, no body) and pre-stored key records
 *   (recordSupraDocArtifactKey) are not render artifacts and
 *   keep their outcome.
 * - A failing blob put fails only that format (per-format non-fatal);
 *   the row still stores, carrying the failure.
 * - The store itself never throws (storeReportAtGeneration returns
 *   null on bad input / unbound AGENT_DB / store error).
 */
import { scrubFailureMessage } from "../../../trading";
import { createFormatAssetStore } from "./reportBlobStore";
import {
  storeReportAtGeneration,
  type CanonicalStoreResult,
  type ScheduledReportInput,
} from "../../../services/scheduledReports";
import { computeSupraDocSha256 } from "./fetch";
import {
  SUPRADOC_NOT_CONFIGURED,
  SupraDocError,
  type SupraDocFormat,
  type SupraDocFormatOutcome,
  type SupraDocGenerateRequest,
  type SupraDocGenerateResult,
  type SupraDocReportType,
} from "../core/types";

/**
 * The writer env shape (scheduledReports' local ReportWriterEnv, not
 * exported — inferred from storeReportAtGeneration's parameter
 * instead of re-declaring it or touching that file).
 */
type SupraDocWriterEnv = NonNullable<
  Parameters<typeof storeReportAtGeneration>[1]
>;

export interface SupraDocWriterDeps {
  /**
   * Per-format blob put. Defaults to createFormatAssetStore(env)
   * (null when REPORTS_BUCKET is unbound ⇒ no keys recorded).
   * Tests inject a fake; omit it (with no env) to exercise the
   * no-store path.
   */
  putFormat?: (
    key: string,
    bytes: Uint8Array,
    meta: { contentType: string; fileName: string },
  ) => Promise<void>;
  /** Canonical-row store. Defaults to the real storeReportAtGeneration. */
  storeReport?: typeof storeReportAtGeneration;
  env?: SupraDocWriterEnv;
}

export interface SupraDocWriteResult {
  canonical: CanonicalStoreResult | null;
  outcomes: SupraDocFormatOutcome[];
}

function bodyBytes(body: Uint8Array | string): Uint8Array {
  return typeof body === "string" ? new TextEncoder().encode(body) : body;
}

export async function writeSupraDocReport(
  deps: SupraDocWriterDeps,
  input: { request: SupraDocGenerateRequest; result: SupraDocGenerateResult },
): Promise<SupraDocWriteResult> {
  const { request, result } = input;
  const putFormat =
    deps.putFormat !== undefined
      ? deps.putFormat
      : (deps.env
          ? createFormatAssetStore(deps.env)?.put ?? null
          : null);
  const storeReport = deps.storeReport ?? storeReportAtGeneration;

  const outcomes: SupraDocFormatOutcome[] = [];
  for (const outcome of result.outcomes) {
    if (outcome.status !== "generated" || outcome.body === undefined) {
      outcomes.push({ ...outcome });
      continue;
    }
    if (!outcome.key) {
      // #7146 — a renderer that minted no key: the requested
      // format fails by name. Recording "generated" with no key
      // left every download resolving to nothing while the run
      // claimed success.
      outcomes.push({
        ...outcome,
        status: "failed",
        key: undefined,
        error: `ARTIFACT_KEY_MISSING: the ${outcome.format} artifact was rendered but no stored artifact key exists — refusing to record it as generated.`,
      });
      continue;
    }
    if (putFormat === null) {
      // Issue #7800: no blob store (Docker/local) — keep the key and
      // carry bytes inline in the canonical row so generate/get work
      // identically; previously key was cleared and generate failed.
      const bytes = bodyBytes(outcome.body);
      let binary = ""; bytes.forEach((b) => { binary += String.fromCharCode(b); });
      outcomes.push({ ...outcome, inlineBase64: btoa(binary) } as never);
      continue;
    }
    try {
      await putFormat(outcome.key!, bodyBytes(outcome.body), {
        contentType: outcome.contentType ?? "application/octet-stream",
        fileName: outcome.fileName ?? `${request.type}.${outcome.format}`,
      });
      outcomes.push({ ...outcome });
    } catch (err) {
      outcomes.push({
        ...outcome,
        status: "failed",
        error: scrubFailureMessage(
          err instanceof Error ? err.message : String(err),
        ),
        key: undefined,
      });
    }
  }

  const body = {
    generationId: request.generationId,
    type: request.type,
    title: result.title,
    summary: result.summary,
    formats: outcomes.map((o) => ({
      format: o.format,
      status: o.status,
      ...(o.key ? { key: o.key } : {}),
      ...(o.fileName ? { fileName: o.fileName } : {}),
      ...(o.sha256 ? { sha256: o.sha256 } : {}),
      ...(o.error ? { error: o.error } : {}),
      ...((o as {inlineBase64?:string}).inlineBase64 ? { inlineBase64: (o as {inlineBase64?:string}).inlineBase64 } : {}),
      ...(o.chat ? { chat: o.chat } : {}),
      ...(o.verified !== undefined ? { verified: o.verified } : {}),
    })),
  };
  const storeInput: ScheduledReportInput = {
    runId: request.generationId,
    generationId: request.generationId,
    userLogin: request.userLogin,
    title: result.title,
    source: request.type,
    summary: result.summary,
    body,
    ...(request.config?.finishedAtIso
      ? { createdAt: request.config.finishedAtIso }
      : {}),
  };
  const canonical = await storeReport(storeInput, deps.env);
  return { canonical, outcomes };
}

/**
 * Issue #5828 — the single-artifact writer door: store one rendered
 * artifact (options xlsx/csv, strategy pdf/xlsx/csv, …) in R2
 * through the same format-asset store writeSupraDocReport puts
 * through, under the caller's recorded key, with an optional
 * latest-pointer copy. No DO meta is written: the key + fileName
 * ride R2 customMetadata and the caller's D1 run record.
 *
 * Like writeSupraDocReport's per-format leg (#7146), an unbound
 * bucket fails closed by name instead of silently dropping the
 * bytes or recording a keyless "generated".
 */
export interface SupraDocArtifactStoreInput {
  key: string;
  fileName: string;
  bytes: Uint8Array;
  contentType: string;
  /** Latest-pointer key to copy the same bytes under, when the family keeps one. */
  latestKey?: string;
}

export interface SupraDocArtifactStoreResult {
  key: string;
  fileName: string;
  sha256: string;
}

export async function storeSupraDocArtifact(
  deps: SupraDocWriterDeps,
  input: SupraDocArtifactStoreInput,
): Promise<SupraDocArtifactStoreResult> {
  const putFormat =
    deps.putFormat !== undefined
      ? deps.putFormat
      : (deps.env
          ? createFormatAssetStore(deps.env)?.put ?? null
          : null);
  if (putFormat === null) {
    throw new SupraDocError(
      SUPRADOC_NOT_CONFIGURED,
      `cannot store artifact "${input.key}": the REPORTS_BUCKET R2 binding is not bound — refusing to drop the bytes with no R2 home.`,
    );
  }
  const meta = { contentType: input.contentType, fileName: input.fileName };
  await putFormat(input.key, input.bytes, meta);
  if (input.latestKey && input.latestKey !== input.key) {
    await putFormat(input.latestKey, input.bytes, meta);
  }
  return {
    key: input.key,
    fileName: input.fileName,
    sha256: await computeSupraDocSha256(input.bytes),
  };
}

/**
 * Issue #5828 — record an already-stored artifact's key on the
 * canonical D1 row through writeSupraDocReport, when the caller
 * knows the generation identity and owner. The outcome carries no
 * body, so the writer records key/fileName/sha256 on the row
 * without a second blob put; the bytes already live in R2 under
 * that key (storeSupraDocArtifact above).
 */
export async function recordSupraDocArtifactKey(
  deps: SupraDocWriterDeps,
  input: {
    generationId: string;
    userLogin: string;
    type: SupraDocReportType;
    format: SupraDocFormat;
    title: string;
    summary: string;
    key: string;
    fileName: string;
    sha256: string;
    contentType: string;
  },
): Promise<SupraDocWriteResult> {
  return writeSupraDocReport(deps, {
    request: {
      type: input.type,
      formats: [input.format],
      analyzedArtifact: null,
      generationId: input.generationId,
      userLogin: input.userLogin,
    },
    result: {
      generationId: input.generationId,
      type: input.type,
      title: input.title,
      summary: input.summary,
      outcomes: [
        {
          format: input.format,
          status: "generated",
          key: input.key,
          fileName: input.fileName,
          sha256: input.sha256,
          contentType: input.contentType,
        },
      ],
    },
  });
}
