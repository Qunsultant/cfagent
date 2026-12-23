/**
 * SupraSet (#7890 slice C, under SupraPub #7579; refs #7859)
 * — the `pub` settings family's failed-send retry policy
 * values, in the pipeline/quota family pattern: one key list,
 * one recorded-defaults record, one write validator that
 * refuses by name, one settings reader + resolver.
 *
 * Sequence note: B1 (#7885) adds the same `pub` family with
 * the deliver-job keys (pubDeliverJobSettings.ts) in
 * settingsContract.ts. Whichever slice merges second unions
 * the two key lists/defaults/validators into the one `pub`
 * family entry — there is never a second family or a second
 * contract.
 *
 * Policy semantics (both values are consumed, neither is
 * decorative):
 *  - `pub.retry.enabled` — a failed send publishes a
 *    claim-check retry envelope only when enabled.
 *  - `pub.retry.maxAttempts` — total attempts including the
 *    original send; the consumer refuses (dead-letters) a
 *    retry beyond it. Platform queue redelivery
 *    (max_retries → screener-events-dlq) is separate and
 *    unchanged.
 */

/** Every `pub.retry.*` key the retry path reads, in one list. */
export const PUB_RETRY_SETTING_KEYS: ReadonlyArray<string> = [
  "pub.retry.enabled",
  "pub.retry.maxAttempts",
];

/** Recorded defaults as stored-setting strings. */
export const PUB_RETRY_SETTING_DEFAULTS: Record<string, string> = {
  "pub.retry.enabled": "true",
  "pub.retry.maxAttempts": "3",
};

/** The resolved retry policy the send/consumer paths consume. */
export interface PubRetryPolicy {
  enabled: boolean;
  maxAttempts: number;
}

export const PUB_RETRY_POLICY_DEFAULT: PubRetryPolicy = {
  enabled: true,
  maxAttempts: 3,
};

/**
 * Build the settings map from any settings reader. Only keys
 * the retry path reads are asked for; absent stays default.
 */
export function readPubRetrySettings(
  read: (key: string) => string | null,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const key of PUB_RETRY_SETTING_KEYS) {
    const value = read(key);
    if (value !== null && value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Resolve the policy from stored settings over the recorded
 * defaults. A stored value that does not parse resolves to
 * the recorded default for that key — writes are validated
 * by name, so an unparseable stored value is corruption, and
 * the safe direction is the recorded policy, never an
 * unbounded retry.
 */
export function resolvePubRetryPolicy(
  settings: Record<string, string | undefined>,
): PubRetryPolicy {
  const enabledRaw = settings["pub.retry.enabled"]?.trim().toLowerCase();
  const enabled =
    enabledRaw === "true"
      ? true
      : enabledRaw === "false"
        ? false
        : PUB_RETRY_POLICY_DEFAULT.enabled;
  const maxRaw = settings["pub.retry.maxAttempts"]?.trim();
  const max = maxRaw ? Number(maxRaw) : NaN;
  const maxAttempts =
    Number.isInteger(max) && max >= 1
      ? max
      : PUB_RETRY_POLICY_DEFAULT.maxAttempts;
  return { enabled, maxAttempts };
}

/**
 * Validate one `pub.retry.*` settings write by name. Returns
 * an error message or null. Refused by name, never clamped.
 */
export function validatePubRetrySetting(
  key: string,
  value: string,
): string | null {
  if (!PUB_RETRY_SETTING_KEYS.includes(key)) {
    return `unknown pub setting: ${key}`;
  }
  const v = String(value).trim();
  if (v === "") return `${key} must not be empty`;
  if (key === "pub.retry.enabled") {
    if (v !== "true" && v !== "false") {
      return `${key} must be "true" or "false"`;
    }
    return null;
  }
  const n = Number(v);
  if (!Number.isInteger(n)) return `${key} must be a whole number`;
  if (n < 1) return `${key} must be 1 or more`;
  return null;
}
