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
