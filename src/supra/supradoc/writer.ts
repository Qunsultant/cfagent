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
 * - No blob store wired ⇒ no keys are recorded; the inline bodies
 *   remain the only copy (the generateJobs format-asset precedent).
 *   The outcome keeps status "generated" with its key cleared.
 * - A failing blob put fails only that format (per-format non-fatal);
 *   the row still stores, carrying the failure.
 * - The store itself never throws (storeReportAtGeneration returns
 *   null on bad input / unbound AGENT_DB / store error).
 */
import { scrubFailureMessage } from "../../trading";
import { createFormatAssetStore } from "../../services/reportBlobStore";
import {
  storeReportAtGeneration,
  type CanonicalStoreResult,
  type ScheduledReportInput,
} from "../../services/scheduledReports";
import type {
  SupraDocFormatOutcome,
  SupraDocGenerateRequest,
  SupraDocGenerateResult,
} from "./types";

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
    if (putFormat === null) {
      // No blob store: no key is recorded; the inline body in the
      // canonical row remains the only copy.
      const { key: _key, ...rest } = outcome;
      void _key;
      outcomes.push(rest);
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
