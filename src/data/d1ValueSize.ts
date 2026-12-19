/**
 * #7523 — D1 refuses a string/blob value over 2,000,000 bytes.
 * Dataset artifacts ride in one artifact_json column; without a
 * guard an oversized artifact failed as a bare D1 error mid-run
 * (or, on best-effort paths, silently never landed). Refuse by
 * name before the write, with the actual size, so the run records
 * a coded, diagnosable failure. This is Cloudflare's limit, not
 * an artificial cap: nothing is truncated or dropped.
 */
export const D1_MAX_VALUE_BYTES = 2_000_000;

export function assertD1ValueSize(label: string, value: string): string {
  const bytes = new TextEncoder().encode(value).length;
  if (bytes > D1_MAX_VALUE_BYTES) {
    throw new Error(
      `d1_value_too_large: ${label} is ${bytes} bytes, over D1's ${D1_MAX_VALUE_BYTES}-byte value limit; refusing rather than truncating`,
    );
  }
  return value;
}

/**
 * #7963 — artifact_json codec: large artifacts (repetitive gaps
 * duplicated across rows) exceeded D1's value limit at only 25
 * rows. Above the threshold the JSON is gzip-compressed and
 * base64-wrapped with a marker prefix; readers decode
 * transparently and plain-JSON rows stored before this change
 * still parse. Summary columns stay in D1; the artifact body
 * compresses instead of truncating or splitting semantics.
 */
const GZIP_PREFIX = "gzip+b64:";
const COMPRESS_ABOVE_BYTES = 256_000;

export async function encodeArtifactJson(label: string, artifact: unknown): Promise<string> {
  const json = JSON.stringify(artifact);
  const bytes = new TextEncoder().encode(json);
  if (bytes.length <= COMPRESS_ABOVE_BYTES) return assertD1ValueSize(label, json);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = "";
  for (let i = 0; i < compressed.length; i += 0x8000) {
    binary += String.fromCharCode(...compressed.subarray(i, i + 0x8000));
  }
  return assertD1ValueSize(label, GZIP_PREFIX + btoa(binary));
}

export async function decodeArtifactJson<T>(value: string): Promise<T> {
  if (!value.startsWith(GZIP_PREFIX)) return JSON.parse(value) as T;
  const binary = atob(value.slice(GZIP_PREFIX.length));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text()) as T;
}

/** Coded store failure without parameter dumps (#7963): driver
 * errors embed bound params (the whole artifact) — never surface
 * them to UI/logs. */
export function datasetStoreError(table: string, err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  const coded = raw.match(/d1_value_too_large:[^;]*/)?.[0];
  const cause = /no such table/i.test(raw) ? "missing_table"
    : /FOREIGN KEY/i.test(raw) ? "foreign_key_parent_missing"
    : /NOT NULL/i.test(raw) ? "not_null_violation"
    : /UNIQUE/i.test(raw) ? "unique_violation" : "driver_error";
  return new Error(coded ?? `dataset_store_failed: insert into ${table} failed (${cause})`);
}
