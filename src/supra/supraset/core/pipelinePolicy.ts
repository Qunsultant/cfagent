/**
 * SupraSet (#7627, under CAIO #7313) — pipeline policy types,
 * recorded defaults, value parsers, and the resolver. Moved from
 * src/supra/supraflo/config/pipelinePolicy.ts (#1181); settings
 * surface split to core/pipelinePolicySettings.ts, manual
 * delivery to core/manualDelivery.ts.
 *
 * One resolution path per value: settings (pipeline.*) > env
 * (PIPELINE_* / carrier env) > recorded default. Invalid values
 * are ignored with a log line at read time — resolution never
 * throws and never blocks a run; writes refuse by name.
 */
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";

/** Module logger on the structured-logging seam (#3515 S3). */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraset/core/pipelinePolicy",
});

export interface RetryPolicy {
  /** Total attempts including the first try (>= 1). */
  maxAttempts: number;
  /** Delay before the first retry; doubles per retry. */
  baseDelayMs: number;
  /** Backoff cap. */
  maxDelayMs: number;
  /** Symmetric jitter ratio (0..1): delay varies by ±ratio. */
  jitterRatio: number;
}

export type NotificationEvent =
  | "started"
  | "completed"
  | "partial"
  | "failed"
  | "blocked"
  | "held"
  | "delivered";

export interface NotificationPolicy {
  /** Master switch: false silences every pipeline notification. */
  enabled: boolean;
  slack: boolean;
  email: boolean;
  webhook: boolean;
  events: Record<NotificationEvent, boolean>;
}

export interface PipelinePolicy {
  retry: {
    /** Quote/chain/listings acquisition fetches (all providers). */
    acquisition: RetryPolicy;
    /** Email/Slack/webhook delivery attempts. */
    delivery: RetryPolicy;
    /** Report (PDF/XLSX) generation attempts. */
    report: RetryPolicy;
  };
  notifications: NotificationPolicy;
  /**
   * Issue #6761 — manual/panel stock delivery defaults: which
   * channels a manual run delivers on when the request names
   * none, and the default recipients. Channels default ON;
   * recipients have no default (an unconfigured recipient is a
   * named skip at run time, never an invented address).
   */
  delivery: {
    slack: boolean;
    email: boolean;
    emailTo?: string;
    slackChannel?: string;
  };
  /** Per-fetch timeout budget for provider calls. */
  fetchTimeoutMs: number;
  /**
   * Issue #6551 — the bound a `wait.event` stage waits under when the job
   * declares none. A durable wait with no bound inherits the platform's 24h
   * maximum, which is a live instance by default: the cost direction
   * (2026-11-25) forbids that shape, so the default is a configured bound and
   * expiry stays the declared outcome #3955 defined.
   */
  waitDefaultTimeoutMs: number;
  /**
   * Issue #6393 — the longest a `wait.sleep` step may park the run. A park
   * is a live instance, so the ceiling is configuration like the wait bound,
   * not a constant in the engine. A longer declaration REFUSES by name
   * rather than being silently shortened.
   */
  sleepMaxDurationMs: number;
  /**
   * Issue #3954 — how long a RUNNING unit may go without a heartbeat before
   * the stuck sweep reaps it. 30 minutes by default, the same order as the
   * async-jobs alert threshold this capability makes uniform; a hung unit is
   * surfaced and settled instead of holding its run open.
   */
  stuckUnitAfterMs: number;
  /**
   * Issue #6333 (N8) — the global stage per-unit deadline default
   * (the #4775 S1 bound). Resolved here so the settings map can
   * tune it like every other pipeline knob; the env carrier stays
   * STAGE_TIMEOUT_MS, the recorded default stays 600s.
   */
  stageTimeoutMs: number;
  /**
   * Issue #6333 (N8) — the parallel fan-out cap a stage executes
   * under when it declares no maxParallel of its own (the
   * DEFAULT_MAX_PARALLEL_SHARDS bound, now operator-tunable).
   */
  maxParallelShards: number;
}

export const DEFAULT_PIPELINE_POLICY: PipelinePolicy = {
  retry: {
    acquisition: { maxAttempts: 3, baseDelayMs: 250, maxDelayMs: 4_000, jitterRatio: 0.25 },
    delivery: { maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 8_000, jitterRatio: 0.25 },
    report: { maxAttempts: 2, baseDelayMs: 500, maxDelayMs: 4_000, jitterRatio: 0.25 },
  },
  notifications: {
    enabled: true,
    slack: true,
    email: true,
    webhook: true,
    events: {
      started: true,
      completed: true,
      partial: true,
      failed: true,
      blocked: true,
      held: true,
      delivered: true,
    },
  },
  delivery: { slack: true, email: true },
  fetchTimeoutMs: 15_000,
  waitDefaultTimeoutMs: 3_600_000,
  sleepMaxDurationMs: 86_400_000,
  stuckUnitAfterMs: 1_800_000,
  stageTimeoutMs: 600_000,
  maxParallelShards: 4,
};

export const ATTEMPTS_MIN = 1;
export const ATTEMPTS_MAX = 10;
export const DELAY_MIN_MS = 0;
export const DELAY_MAX_MS = 120_000;
/** Issue #6551 — a wait bound is clamped to the platform's own maximum (365d is the API ceiling; 24h is the default a bound replaces). */
export const WAIT_TIMEOUT_MIN_MS = 1_000;
export const WAIT_TIMEOUT_MAX_MS = 86_400_000;
export const JITTER_MIN = 0;
export const JITTER_MAX = 1;

export function parseIntClamped(
  raw: string | undefined,
  min: number,
  max: number,
  label: string
): number | undefined {
  if (raw === undefined || raw === null || String(raw).trim() === "") return undefined;
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n)) {
    structuredLog.warn("pipeline_policy.ignoring_non_numeric", {
      message: `[pipelinePolicy] ignoring non-numeric ${label}: ${String(raw).slice(0, 40)}`,
      label,
      raw: String(raw).slice(0, 40),
    });
    return undefined;
  }
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/**
 * Issue #4782 S3 — the float parser the retry fields were missing:
 * jitterRatio is a 0..1 ratio, not an int. Same contract as
 * parseIntClamped: blank/missing → undefined, non-numeric → warn
 * + undefined, out of range → clamped. Never throws.
 */
export function parseFloatClamped(
  raw: string | undefined,
  min: number,
  max: number,
  label: string
): number | undefined {
  if (raw === undefined || raw === null || String(raw).trim() === "") return undefined;
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n)) {
    structuredLog.warn("pipeline_policy.ignoring_non_numeric", {
      message: `[pipelinePolicy] ignoring non-numeric ${label}: ${String(raw).slice(0, 40)}`,
      label,
      raw: String(raw).slice(0, 40),
    });
    return undefined;
  }
  return Math.min(max, Math.max(min, n));
}

export function parseBool(raw: string | undefined, label: string): boolean | undefined {
  if (raw === undefined || raw === null || String(raw).trim() === "") return undefined;
  const v = String(raw).trim().toLowerCase();
  if (["1", "true", "on", "yes"].includes(v)) return true;
  if (["0", "false", "off", "no"].includes(v)) return false;
  structuredLog.warn("pipeline_policy.ignoring_unrecognized_boolean", {
    message: `[pipelinePolicy] ignoring unrecognized boolean ${label}: ${String(raw).slice(0, 40)}`,
    label,
    raw: String(raw).slice(0, 40),
  });
  return undefined;
}

export function parseEvents(
  raw: string | undefined
): Partial<Record<NotificationEvent, boolean>> | undefined {
  if (raw === undefined || raw === null || String(raw).trim() === "") return undefined;
  const known: NotificationEvent[] = ["started", "completed", "partial", "failed", "blocked", "held", "delivered"];
  const out: Partial<Record<NotificationEvent, boolean>> = {};
  // A list sets exactly the named events ON and all others OFF
  // ("failed,blocked" = only failures and blocks notify). Prefix an
  // event with "-" to turn just it off ("-delivered").
  const tokens = String(raw).split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
  const hasPositive = tokens.some((t) => !t.startsWith("-"));
  if (hasPositive) for (const e of known) out[e] = false;
  for (const t of tokens) {
    const off = t.startsWith("-");
    const name = (off ? t.slice(1) : t) as NotificationEvent;
    if (!known.includes(name)) {
      structuredLog.warn("pipeline_policy.ignoring_unknown_event", {
        message: `[pipelinePolicy] ignoring unknown notification event: ${t.slice(0, 40)}`,
        event: t.slice(0, 40),
      });
      continue;
    }
    out[name] = !off;
  }
  return out;
}

/**
 * Issue #6278 — the one resolution of the per-fetch timeout
 * budget: the operator setting wins, then the Worker env knob,
 * then the recorded default. The market-data provider reads the
 * same value (env-only — it carries no tenant settings) for the
 * per-request AbortSignal.timeout in throttledFetch, so the
 * provider and the policy can never disagree about the bound.
 * Never a second literal set: the clamp and the default live
 * here and in DEFAULT_PIPELINE_POLICY only.
 */
export function resolveFetchTimeoutMs(
  envValue: string | undefined,
  settingsValue?: string | undefined,
): number {
  return (
    parseIntClamped(
      settingsValue ?? envValue,
      1_000,
      120_000,
      "PIPELINE_FETCH_TIMEOUT_MS",
    ) ?? DEFAULT_PIPELINE_POLICY.fetchTimeoutMs
  );
}

/**
 * Resolve the effective policy. `env` is any string-valued record
 * (Worker env bindings read as strings); `settings` is the
 * operator-settings map (mas_settings values under `pipeline.*`).
 */
export function resolvePipelinePolicy(
  env?: Record<string, unknown>,
  settings?: Record<string, string | undefined>
): PipelinePolicy {
  const e = (key: string): string | undefined => {
    const v = env?.[key];
    return v === undefined || v === null ? undefined : String(v);
  };
  const s = (key: string): string | undefined => settings?.[key];

  const retryFor = (
    base: RetryPolicy,
    envPrefix: string,
    settingsPrefix: string,
    sharedAttempts: string | undefined,
    sharedBase: string | undefined,
    sharedMax: string | undefined,
    sharedJitter: string | undefined
  ): RetryPolicy => {
    const attempts =
      parseIntClamped(s(`${settingsPrefix}.attempts`) ?? e(`${envPrefix}_ATTEMPTS`) ?? sharedAttempts, ATTEMPTS_MIN, ATTEMPTS_MAX, `${envPrefix}_ATTEMPTS`) ??
      base.maxAttempts;
    const baseDelay =
      parseIntClamped(s(`${settingsPrefix}.baseDelayMs`) ?? e(`${envPrefix}_BASE_DELAY_MS`) ?? sharedBase, DELAY_MIN_MS, DELAY_MAX_MS, `${envPrefix}_BASE_DELAY_MS`) ??
      base.baseDelayMs;
    const maxDelay =
      parseIntClamped(s(`${settingsPrefix}.maxDelayMs`) ?? e(`${envPrefix}_MAX_DELAY_MS`) ?? sharedMax, DELAY_MIN_MS, DELAY_MAX_MS, `${envPrefix}_MAX_DELAY_MS`) ??
      base.maxDelayMs;
    // Issue #4782 S3 — jitterRatio is overridable like the other
    // retry values (per-bucket, then shared), float clamped 0..1.
    const jitterRatio =
      parseFloatClamped(s(`${settingsPrefix}.jitterRatio`) ?? e(`${envPrefix}_JITTER_RATIO`) ?? sharedJitter, JITTER_MIN, JITTER_MAX, `${envPrefix}_JITTER_RATIO`) ??
      base.jitterRatio;
    return {
      maxAttempts: attempts,
      baseDelayMs: baseDelay,
      maxDelayMs: Math.max(maxDelay, baseDelay),
      jitterRatio,
    };
  };

  const d = DEFAULT_PIPELINE_POLICY;
  const retry = {
    acquisition: retryFor(
      d.retry.acquisition,
      "PIPELINE_ACQUISITION_RETRY",
      "pipeline.retry.acquisition",
      s("pipeline.retry.attempts") ?? e("PIPELINE_RETRY_ATTEMPTS"),
      s("pipeline.retry.baseDelayMs") ?? e("PIPELINE_RETRY_BASE_DELAY_MS"),
      s("pipeline.retry.maxDelayMs") ?? e("PIPELINE_RETRY_MAX_DELAY_MS"),
      s("pipeline.retry.jitterRatio") ?? e("PIPELINE_RETRY_JITTER_RATIO")
    ),
    delivery: retryFor(
      d.retry.delivery,
      "PIPELINE_DELIVERY_RETRY",
      "pipeline.retry.delivery",
      s("pipeline.retry.attempts") ?? e("PIPELINE_RETRY_ATTEMPTS"),
      s("pipeline.retry.baseDelayMs") ?? e("PIPELINE_RETRY_BASE_DELAY_MS"),
      s("pipeline.retry.maxDelayMs") ?? e("PIPELINE_RETRY_MAX_DELAY_MS"),
      s("pipeline.retry.jitterRatio") ?? e("PIPELINE_RETRY_JITTER_RATIO")
    ),
    report: retryFor(
      d.retry.report,
      "PIPELINE_REPORT_RETRY",
      "pipeline.retry.report",
      s("pipeline.retry.attempts") ?? e("PIPELINE_RETRY_ATTEMPTS"),
      s("pipeline.retry.baseDelayMs") ?? e("PIPELINE_RETRY_BASE_DELAY_MS"),
      s("pipeline.retry.maxDelayMs") ?? e("PIPELINE_RETRY_MAX_DELAY_MS"),
      s("pipeline.retry.jitterRatio") ?? e("PIPELINE_RETRY_JITTER_RATIO")
    ),
  };

  const eventsOverride =
    parseEvents(s("pipeline.notify.events") ?? e("PIPELINE_NOTIFY_EVENTS")) ?? {};
  const notifications: NotificationPolicy = {
    enabled:
      parseBool(s("pipeline.notifications.enabled") ?? e("PIPELINE_NOTIFICATIONS"), "PIPELINE_NOTIFICATIONS") ??
      d.notifications.enabled,
    slack:
      parseBool(s("pipeline.notify.slack") ?? e("PIPELINE_NOTIFY_SLACK"), "PIPELINE_NOTIFY_SLACK") ??
      d.notifications.slack,
    email:
      parseBool(s("pipeline.notify.email") ?? e("PIPELINE_NOTIFY_EMAIL"), "PIPELINE_NOTIFY_EMAIL") ??
      d.notifications.email,
    webhook:
      parseBool(s("pipeline.notify.webhook") ?? e("PIPELINE_NOTIFY_WEBHOOK"), "PIPELINE_NOTIFY_WEBHOOK") ??
      d.notifications.webhook,
    events: { ...d.notifications.events, ...eventsOverride },
  };

  const fetchTimeoutMs = resolveFetchTimeoutMs(
    e("PIPELINE_FETCH_TIMEOUT_MS"),
    s("pipeline.fetchTimeoutMs"),
  );

  // Issue #6551 — the durable-wait bound, resolved here with every other
  // pipeline knob (settings beat env, both beat the default) so a host never
  // invents its own. Clamped to the platform's own wait ceiling.
  const waitDefaultTimeoutMs =
    parseIntClamped(
      s("pipeline.waitDefaultTimeoutMs") ?? e("PIPELINE_WAIT_DEFAULT_TIMEOUT_MS"),
      WAIT_TIMEOUT_MIN_MS,
      WAIT_TIMEOUT_MAX_MS,
      "PIPELINE_WAIT_DEFAULT_TIMEOUT_MS",
    ) ?? DEFAULT_PIPELINE_POLICY.waitDefaultTimeoutMs;

  // Issue #6393 — the park bound, resolved with every other pipeline knob
  // (settings beat env, both beat the default) and clamped to the same
  // ceiling the wait bound uses.
  const sleepMaxDurationMs =
    parseIntClamped(
      s("pipeline.sleepMaxDurationMs") ?? e("PIPELINE_SLEEP_MAX_DURATION_MS"),
      WAIT_TIMEOUT_MIN_MS,
      WAIT_TIMEOUT_MAX_MS,
      "PIPELINE_SLEEP_MAX_DURATION_MS",
    ) ?? DEFAULT_PIPELINE_POLICY.sleepMaxDurationMs;

  // Issue #3954 — the stuck-unit bound, resolved with the rest of the policy.
  // Clamped to [1s, 24h]: shorter is meaningless, longer is a hung run.
  const stuckUnitAfterMs =
    parseIntClamped(
      s("pipeline.stuckUnitAfterMs") ?? e("PIPELINE_STUCK_UNIT_MS"),
      1_000,
      WAIT_TIMEOUT_MAX_MS,
      "PIPELINE_STUCK_UNIT_MS",
    ) ?? DEFAULT_PIPELINE_POLICY.stuckUnitAfterMs;

  // Issue #6333 (N8) — the engine knobs resolve with the rest of
  // the policy (settings beat env, both beat the recorded
  // default). The stage deadline keeps its STAGE_TIMEOUT_MS env
  // carrier (#4775 S1); the fan-out cap clamps to [1, 64] — a
  // wider fan-out is a definition decision, not an operator knob.
  const stageTimeoutMs =
    parseIntClamped(
      s("pipeline.stageTimeoutMs") ?? e("STAGE_TIMEOUT_MS"),
      1_000,
      WAIT_TIMEOUT_MAX_MS,
      "STAGE_TIMEOUT_MS",
    ) ?? DEFAULT_PIPELINE_POLICY.stageTimeoutMs;
  const maxParallelShards =
    parseIntClamped(
      s("pipeline.maxParallelShards") ?? e("PIPELINE_MAX_PARALLEL_SHARDS"),
      1,
      64,
      "PIPELINE_MAX_PARALLEL_SHARDS",
    ) ?? DEFAULT_PIPELINE_POLICY.maxParallelShards;

  // Issue #6761 — manual delivery defaults resolve with the
  // rest of the policy (settings beat env, both beat the
  // recorded default). Recipients reuse the screener env
  // carriers the follow-up config already reads, so the spec
  // resolver and the delivery planner can never disagree
  // about the default address/channel.
  const deliveryEmailTo =
    s("pipeline.delivery.emailTo") ?? e("SCREENER_EMAIL_TO") ?? e("OPTIONS_EMAIL_TO");
  const deliverySlackChannel =
    s("pipeline.delivery.slackChannel") ?? e("SCREENER_SLACK_CHANNEL") ?? e("SLACK_CHANNEL");
  const delivery: PipelinePolicy["delivery"] = {
    slack:
      parseBool(s("pipeline.delivery.slack") ?? e("PIPELINE_DELIVERY_SLACK"), "PIPELINE_DELIVERY_SLACK") ??
      d.delivery.slack,
    email:
      parseBool(s("pipeline.delivery.email") ?? e("PIPELINE_DELIVERY_EMAIL"), "PIPELINE_DELIVERY_EMAIL") ??
      d.delivery.email,
    ...(deliveryEmailTo && deliveryEmailTo.trim() !== "" ? { emailTo: deliveryEmailTo.trim() } : {}),
    ...(deliverySlackChannel && deliverySlackChannel.trim() !== ""
      ? { slackChannel: deliverySlackChannel.trim() }
      : {}),
  };

  return {
    retry,
    notifications,
    delivery,
    fetchTimeoutMs,
    waitDefaultTimeoutMs,
    sleepMaxDurationMs,
    stuckUnitAfterMs,
    stageTimeoutMs,
    maxParallelShards,
  };
}

/** Should a notification for `event` go out on `channel` at all? */
export function shouldNotify(
  policy: PipelinePolicy,
  event: NotificationEvent,
  channel: "slack" | "email" | "webhook"
): boolean {
  const n = policy.notifications;
  return n.enabled && n[channel] && n.events[event];
}
