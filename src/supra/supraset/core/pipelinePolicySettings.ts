/**
 * SupraSet (#7627) — pipeline policy settings surface, moved from
 * src/supra/supraflo/config/pipelinePolicy.ts (#4782 S3): the one
 * key list, the derived defaults record, the settings reader, and
 * write validation by name. The settings reader, settings-route
 * validation, doors, and UI all enumerate this list.
 */
import {
  ATTEMPTS_MAX,
  ATTEMPTS_MIN,
  DEFAULT_PIPELINE_POLICY,
  DELAY_MAX_MS,
  DELAY_MIN_MS,
  JITTER_MAX,
  JITTER_MIN,
  WAIT_TIMEOUT_MAX_MS,
  type NotificationEvent,
  type PipelinePolicy,
} from "./pipelinePolicyDefaults";

/**
 * Issue #4782 S3 — the resolver's defaults as stored-setting
 * strings, for the settings route + UI: a field with no stored
 * value renders this. Derived from
 * {@link DEFAULT_PIPELINE_POLICY} — never a second literal set,
 * so a default change lands in the UI with no edit here. The
 * shared `pipeline.retry.*` keys carry no default of their own
 * (they only override per-bucket values when set), so they are
 * absent from this record by construction.
 */
export const PIPELINE_POLICY_DEFAULTS: Record<string, string> = {
  "pipeline.retry.acquisition.attempts": String(DEFAULT_PIPELINE_POLICY.retry.acquisition.maxAttempts),
  "pipeline.retry.acquisition.baseDelayMs": String(DEFAULT_PIPELINE_POLICY.retry.acquisition.baseDelayMs),
  "pipeline.retry.acquisition.maxDelayMs": String(DEFAULT_PIPELINE_POLICY.retry.acquisition.maxDelayMs),
  "pipeline.retry.acquisition.jitterRatio": String(DEFAULT_PIPELINE_POLICY.retry.acquisition.jitterRatio),
  "pipeline.retry.delivery.attempts": String(DEFAULT_PIPELINE_POLICY.retry.delivery.maxAttempts),
  "pipeline.retry.delivery.baseDelayMs": String(DEFAULT_PIPELINE_POLICY.retry.delivery.baseDelayMs),
  "pipeline.retry.delivery.maxDelayMs": String(DEFAULT_PIPELINE_POLICY.retry.delivery.maxDelayMs),
  "pipeline.retry.delivery.jitterRatio": String(DEFAULT_PIPELINE_POLICY.retry.delivery.jitterRatio),
  "pipeline.retry.report.attempts": String(DEFAULT_PIPELINE_POLICY.retry.report.maxAttempts),
  "pipeline.retry.report.baseDelayMs": String(DEFAULT_PIPELINE_POLICY.retry.report.baseDelayMs),
  "pipeline.retry.report.maxDelayMs": String(DEFAULT_PIPELINE_POLICY.retry.report.maxDelayMs),
  "pipeline.retry.report.jitterRatio": String(DEFAULT_PIPELINE_POLICY.retry.report.jitterRatio),
  "pipeline.notifications.enabled": DEFAULT_PIPELINE_POLICY.notifications.enabled ? "1" : "0",
  "pipeline.notify.slack": DEFAULT_PIPELINE_POLICY.notifications.slack ? "1" : "0",
  "pipeline.notify.email": DEFAULT_PIPELINE_POLICY.notifications.email ? "1" : "0",
  "pipeline.notify.webhook": DEFAULT_PIPELINE_POLICY.notifications.webhook ? "1" : "0",
  "pipeline.notify.events": (Object.keys(DEFAULT_PIPELINE_POLICY.notifications.events) as NotificationEvent[])
    .filter((event) => DEFAULT_PIPELINE_POLICY.notifications.events[event])
    .join(","),
  "pipeline.delivery.slack": DEFAULT_PIPELINE_POLICY.delivery.slack ? "1" : "0",
  "pipeline.delivery.email": DEFAULT_PIPELINE_POLICY.delivery.email ? "1" : "0",
  "pipeline.fetchTimeoutMs": String(DEFAULT_PIPELINE_POLICY.fetchTimeoutMs),
  "pipeline.waitDefaultTimeoutMs": String(DEFAULT_PIPELINE_POLICY.waitDefaultTimeoutMs),
  "pipeline.sleepMaxDurationMs": String(DEFAULT_PIPELINE_POLICY.sleepMaxDurationMs),
  "pipeline.stuckUnitAfterMs": String(DEFAULT_PIPELINE_POLICY.stuckUnitAfterMs),
  "pipeline.stageTimeoutMs": String(DEFAULT_PIPELINE_POLICY.stageTimeoutMs),
  "pipeline.maxParallelShards": String(DEFAULT_PIPELINE_POLICY.maxParallelShards),
};

/**
 * Issue #4781 S2 — the retry-bucket names: the single source for
 * which buckets exist. Derived from the policy's own retry table
 * (whose keys are fixed by the `PipelinePolicy` interface — env
 * and settings only tune the values, never the keys), never a
 * second list. The define route, the binder, the resolver, and
 * the engine all validate against these names.
 */
export const RETRY_BUCKET_NAMES: ReadonlyArray<keyof PipelinePolicy["retry"]> =
  Object.keys(DEFAULT_PIPELINE_POLICY.retry) as Array<keyof PipelinePolicy["retry"]>;

/** Issue #4781 S2 — membership in the policy's retry keys. */
export function isRetryBucketName(value: unknown): value is keyof PipelinePolicy["retry"] {
  return (
    typeof value === "string" &&
    (RETRY_BUCKET_NAMES as ReadonlyArray<string>).includes(value)
  );
}

/**
 * Issue #4782 S3 — every `pipeline.*` key the resolver reads, in
 * one list. The single source for which settings exist: the
 * settings reader, the settings route's validation, and the UI
 * all enumerate these keys — never a second list.
 */
export const PIPELINE_POLICY_SETTING_KEYS: ReadonlyArray<string> = [
  "pipeline.retry.attempts",
  "pipeline.retry.baseDelayMs",
  "pipeline.retry.maxDelayMs",
  "pipeline.retry.jitterRatio",
  "pipeline.retry.acquisition.attempts",
  "pipeline.retry.acquisition.baseDelayMs",
  "pipeline.retry.acquisition.maxDelayMs",
  "pipeline.retry.acquisition.jitterRatio",
  "pipeline.retry.delivery.attempts",
  "pipeline.retry.delivery.baseDelayMs",
  "pipeline.retry.delivery.maxDelayMs",
  "pipeline.retry.delivery.jitterRatio",
  "pipeline.retry.report.attempts",
  "pipeline.retry.report.baseDelayMs",
  "pipeline.retry.report.maxDelayMs",
  "pipeline.retry.report.jitterRatio",
  "pipeline.notifications.enabled",
  "pipeline.notify.slack",
  "pipeline.notify.email",
  "pipeline.notify.webhook",
  "pipeline.notify.events",
  "pipeline.delivery.slack",
  "pipeline.delivery.email",
  "pipeline.delivery.emailTo",
  "pipeline.delivery.slackChannel",
  "pipeline.fetchTimeoutMs",
  "pipeline.waitDefaultTimeoutMs",
  "pipeline.sleepMaxDurationMs",
  "pipeline.stuckUnitAfterMs",
  "pipeline.stageTimeoutMs",
  "pipeline.maxParallelShards",
];

/**
 * Issue #4782 S3 — build the settings map the resolver takes from
 * any per-tenant settings reader (the orchestrator's
 * `readSettingRaw` over mas_settings). Only keys the resolver
 * reads are ever asked for, and only non-null values are carried —
 * an absent key stays env-only, never an empty string.
 */
export async function readPipelineSettings(
  read: (key: string) => string | null | Promise<string | null>,
): Promise<Record<string, string | undefined>> {
  const out: Record<string, string | undefined> = {};
  for (const key of PIPELINE_POLICY_SETTING_KEYS) {
    const value = await read(key);
    if (value !== null && value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Issue #4782 S3 — validate one settings write by name, for the
 * settings route (and any other writer). Returns an error message
 * or null when the value is acceptable. Refused by name, never
 * clamped: a write that reads back differently from what the
 * operator asked for is a lie, so out-of-range values are errors
 * here even though the resolver clamps them at read time.
 */
export function validatePipelinePolicySetting(key: string, value: string): string | null {
  if (!PIPELINE_POLICY_SETTING_KEYS.includes(key)) return `unknown pipeline setting: ${key}`;
  const v = String(value).trim();
  if (v === "") return `${key} must not be empty`;
  if (key.endsWith(".attempts")) {
    const n = Number(v);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return `${key} must be a whole number`;
    if (n < ATTEMPTS_MIN || n > ATTEMPTS_MAX) return `${key} must be ${ATTEMPTS_MIN}..${ATTEMPTS_MAX}`;
    return null;
  }
  if (key.endsWith(".baseDelayMs") || key.endsWith(".maxDelayMs")) {
    const n = Number(v);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return `${key} must be a whole number of milliseconds`;
    if (n < DELAY_MIN_MS || n > DELAY_MAX_MS) return `${key} must be ${DELAY_MIN_MS}..${DELAY_MAX_MS}`;
    return null;
  }
  if (key.endsWith(".jitterRatio")) {
    const n = Number(v);
    if (!Number.isFinite(n)) return `${key} must be a number`;
    if (n < JITTER_MIN || n > JITTER_MAX) return `${key} must be ${JITTER_MIN}..${JITTER_MAX}`;
    return null;
  }
  if (key === "pipeline.maxParallelShards") {
    const n = Number(v);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return `${key} must be a whole number`;
    if (n < 1 || n > 64) return `${key} must be 1..64`;
    return null;
  }
  if (
    key === "pipeline.stageTimeoutMs" ||
    key === "pipeline.waitDefaultTimeoutMs" ||
    key === "pipeline.sleepMaxDurationMs" ||
    key === "pipeline.stuckUnitAfterMs"
  ) {
    const n = Number(v);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return `${key} must be a whole number of milliseconds`;
    if (n < 1_000 || n > WAIT_TIMEOUT_MAX_MS) return `${key} must be 1000..${WAIT_TIMEOUT_MAX_MS}`;
    return null;
  }
  if (key === "pipeline.fetchTimeoutMs") {
    const n = Number(v);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return `${key} must be a whole number of milliseconds`;
    if (n < 1_000 || n > 120_000) return `${key} must be 1000..120000`;
    return null;
  }
  if (key === "pipeline.notify.events") {
    const known: NotificationEvent[] = ["started", "completed", "partial", "failed", "blocked", "held", "delivered"];
    for (const token of v.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)) {
      const name = token.startsWith("-") ? token.slice(1) : token;
      if (!known.includes(name as NotificationEvent)) return `${key} has unknown event: ${token}`;
    }
    return null;
  }
  // Issue #6761 — delivery recipients: any non-empty string is
  // acceptable at write time; allowlist/tenant verification
  // still gates the actual send at delivery time.
  if (key === "pipeline.delivery.emailTo" || key === "pipeline.delivery.slackChannel") {
    return null;
  }
  // The boolean toggles: notifications.enabled, notify.slack/email/webhook,
  // delivery.slack/email.
  if (!["1", "true", "on", "yes", "0", "false", "off", "no"].includes(v.toLowerCase())) {
    return `${key} must be true or false`;
  }
  return null;
}
