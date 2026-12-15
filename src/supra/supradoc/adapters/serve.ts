/**
 * SupraDoc serve/verify seam (#7152) — thin seam over serveReportStage.
 *
 * Reuse, don't rewrite: existence (the canonical row exists, every
 * named artifact key resolves) is serveReportStage's job
 * (src/services/unifiedReportPipeline.ts:331). This seam adds the one
 * thing serveReportStage does not do: SHA-256 verification — every
 * generated artifact's bytes are re-hashed and compared to the hash
 * recorded at write. A mismatch fails serve explicitly, naming the
 * key. A stage that cannot verify does not serve.
 */
import { serveReportStage } from "../../../services/unifiedReportPipeline";
import { computeSupraDocSha256 } from "./fetch";
import type { SupraDocFormatOutcome } from "../core/types";

export interface SupraDocServeDeps {
  findCanonicalReport?: (id: string) => unknown | null | Promise<unknown | null>;
  /** Artifact bytes by key; null when the key resolves to nothing. */
  resolveArtifact?: (
    key: string,
  ) => Uint8Array | string | null | Promise<Uint8Array | string | null>;
}

export interface SupraDocServeVerdict {
  verified: boolean;
  reason?: string;
  mismatches?: string[];
}

export async function verifySupraDocServe(
  deps: SupraDocServeDeps,
  input: {
    canonicalReportId?: string;
    outcomes?: SupraDocFormatOutcome[];
  },
): Promise<SupraDocServeVerdict> {
  const generated = (input.outcomes ?? []).filter(
    (o) => o.status === "generated" && o.key,
  );
  const pdfKey = generated.find((o) => o.format === "pdf")?.key;

  // Existence first, through the existing seam. serveReportStage
  // needs a resolver per key it is asked to check; with no canonical
  // id and no key there is nothing to verify, and it says so.
  const existence = await serveReportStage({
    ...(input.canonicalReportId ? { canonicalReportId: input.canonicalReportId } : {}),
    ...(pdfKey ? { pdfKey } : {}),
    ...(input.canonicalReportId && deps.findCanonicalReport
      ? { findCanonicalReport: deps.findCanonicalReport }
      : {}),
    ...(pdfKey && deps.resolveArtifact
      ? {
          resolvePdfKey: async (key: string) => deps.resolveArtifact!(key),
        }
      : {}),
  });
  if (!existence.verified) {
    return { verified: false, reason: existence.reason };
  }

  // Hash verification for every generated artifact that carries a hash.
  const mismatches: string[] = [];
  for (const outcome of generated) {
    if (!outcome.sha256) continue;
    if (typeof deps.resolveArtifact !== "function") {
      return {
        verified: false,
        reason: `No artifact resolver supplied for serve verification of ${outcome.key}.`,
      };
    }
    const bytes = await deps.resolveArtifact(outcome.key!);
    if (bytes === null || bytes === undefined) {
      return {
        verified: false,
        reason: `Report artifact key ${outcome.key} does not resolve; serve cannot publish a missing artifact.`,
      };
    }
    const actual = await computeSupraDocSha256(bytes);
    if (actual !== outcome.sha256) {
      mismatches.push(outcome.key!);
    }
  }
  if (mismatches.length > 0) {
    return {
      verified: false,
      reason: `SHA-256 mismatch for artifact key(s): ${mismatches.join(", ")} — the stored bytes are not the bytes the engine rendered.`,
      mismatches,
    };
  }
  return { verified: true };
}
