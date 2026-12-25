/**
 * Report PDF blob storage (issue #605, part of #415).
 *
 * PDF blobs move from base64-in-DO-storage to R2. The migration is designed
 * to be safe to merge BEFORE the bucket exists:
 *
 * - When `env.REPORTS_BUCKET` is bound, blobs go to R2 (under the
 *   bucket layout from `r2KeyForStorageKey`: stocks/ + options/
 *   prefixes) and DO storage keeps only a small metadata pointer
 *   `{ r2Key, fileName, storedAt }`.
 * - When the binding is absent (pre-migration), blobs stay in DO storage as
 *   base64, exactly as before.
 * - Reads try R2 first (via the metadata pointer), then fall back to the
 *   legacy base64 blob — so PDFs stored before the migration stay readable.
 *
 * The PDF is always a delivery artifact rendered from the canonical stored
 * copy in mas_reports (#308 model) — never a second copy of the report.
 *
 * Issue #1777 (Adapter S3): the R2 access here goes through the one
 * BlobStore port (`blobStorePorts.ts` / `blobStoreR2Adapter.ts`) —
 * this module keeps its public surface and its legacy DO-storage
 * fallback exactly, only the access path moves behind the port.
 */

import { BusinessError } from "../../../outcomes/outcomeAspects";
import { createBlobStore } from "../../../services/blobStoreR2Adapter";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/reportBlobStore",
});



/** Bytes → base64 (the generateJobs renderer's idiom, shared). */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}


/**
 * Issue #605: the R2 bucket layout (bucket `screener`, provisioned by
 * the owner) groups blobs by family — DO storage keys are namespaced
 * `screener:` / `options:`, and the bucket key is the matching folder
 * prefix with the remaining key segments as the path:
 * `screener:pdf:<id>` → `stocks/pdf/<id>`, `options:latest.pdf` →
 * `options/latest.pdf`. Keys outside those families pass through
 * unchanged.
 */
export function r2KeyForStorageKey(key: string): string {
  if (key.startsWith("screener:")) {
    return `stocks/${key.slice("screener:".length).replaceAll(":", "/")}`;
  }
  if (key.startsWith("options:")) {
    return `options/${key.slice("options:".length).replaceAll(":", "/")}`;
  }
  // Issue #1335: goal-screen artifacts live under goals/, mirroring
  // the stocks/ + options/ families above.
  if (key.startsWith("goal_screen:")) {
    return `goals/${key.slice("goal_screen:".length).replaceAll(":", "/")}`;
  }
  // Issue #1169 (S1): knowledge-corpus artifacts live under knowledge/,
  // mirroring the families above. The `knowledge:` namespace is the
  // declared key family for the corpus (approved gate G3); corpus keys
  // are never report keys, so they never collide with the stocks/ +
  // options/ + goals/ families.
  if (key.startsWith("knowledge:")) {
    return `knowledge/${key.slice("knowledge:".length).replaceAll(":", "/")}`;
  }
  return key;
}

/**
 * Issue #6087 — the format-asset seam for generate steps:
 * persists a rendered format body in R2 under the serving
 * layout (r2KeyForStorageKey), so getReportPdf's R2 fallback
 * serves it by key with no DO metadata pointer. Null when
 * REPORTS_BUCKET is unbound (no keys recorded).
 */
export function createFormatAssetStore(
  env: { REPORTS_BUCKET?: R2Bucket },
): {
  put(key: string, bytes: Uint8Array, meta: { contentType: string; fileName: string }): Promise<void>;
} | null {
  const store = createBlobStore(env);
  if (!store) return null;
  return {
    put: async (key, bytes, meta) => {
      await store.put(r2KeyForStorageKey(key), bytes, {
        contentType: meta.contentType,
        customMetadata: { fileName: meta.fileName },
      });
    },
  };
}

/**
 * #7530 DO-exit: R2 is the only blob home. Put fails closed by
 * name when REPORTS_BUCKET is unbound. Get reads R2 direct.
 */
export async function putReportPdf(
  env: { REPORTS_BUCKET?: R2Bucket },
  key: string,
  fileName: string,
  bytes: Uint8Array,
  contentType = "application/pdf"
): Promise<void> {
  const store = createBlobStore(env);
  if (!store) {
    throw new BusinessError(
      "Report blob store unavailable: REPORTS_BUCKET is not bound (#7530)",
    );
  }
  await store.put(r2KeyForStorageKey(key), bytes, {
    contentType,
    customMetadata: { fileName },
  });
}

export async function getReportPdf(
  env: { REPORTS_BUCKET?: R2Bucket },
  key: string
): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  const store = createBlobStore(env);
  if (!store) return null;
  try {
    const obj = await store.get(r2KeyForStorageKey(key));
    if (!obj) return null;
    const fileName = obj.customMetadata?.fileName || `${key.split(":").pop() || "report"}.pdf`;
    return { bytes: obj.bytes, fileName };
  } catch (err) {
    structuredLog.warn("report_blob.direct_r2_read_failed", {
      message: "[reportBlobStore] Direct R2 read failed",
      key,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
