/** Pipeline policy types + recorded defaults — client-safe leaf (no logger/sink imports). */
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
  "started" | "completed" | "partial" | "failed" | "blocked" | "held" | "delivered";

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
