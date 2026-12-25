/**
 * #7857 — startup gate configuration, resolved the one way
 * (STARTUP_GATE_* env > environment.config.json
 * `defaults.startupGate` file defaults; the same block is read by
 * scripts/docker/docker-entrypoint.mjs). Pre-DB knob: SupraSet/D1
 * settings cannot manage a gate that runs before seeding, so
 * config file + env is the mechanism (named loose end in #7857).
 * Lives in src/config/ per the AOP env-read rule (#2363).
 */
import environmentConfig from "./environment.config.json";

export interface StartupGateConfig {
  enabled: boolean;
  livenessPath: string;
  readinessPath: string;
  startupJobsPath: string;
  startupJobsToken: string;
  timeoutMs: number;
  pollFetchTimeoutMs: number;
  pollFetchTimeoutMarginMs: number;
  pollInitialDelayMs: number;
  pollMaxDelayMs: number;
  pollBackoffMultiplier: number;
  cronFetchTimeoutMs: number;
  bootTriggerEnabled: boolean;
  bootTriggerMaxAttempts: number;
}

const FILE_DEFAULTS = (
  environmentConfig as {
    defaults: { startupGate: Omit<StartupGateConfig, "startupJobsToken"> };
  }
).defaults.startupGate;

function booleanFlag(raw: unknown, fallback: boolean): boolean {
  if (typeof raw !== "string") return fallback;
  const v = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(v)) return true;
  if (["0", "false", "no", "off"].includes(v)) return false;
  return fallback;
}

function positiveInt(raw: unknown, fallback: number): number {
  const num = typeof raw === "string" ? Number(raw) : NaN;
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback;
}

/** Resolve gate config: STARTUP_GATE_* env > file defaults. */
export function resolveStartupGateConfig(
  env: Record<string, unknown> = {},
): StartupGateConfig {
  const timeoutMs = positiveInt(env.STARTUP_GATE_TIMEOUT_MS, FILE_DEFAULTS.timeoutMs);
  const pollFetchTimeoutMarginMs = positiveInt(
    env.STARTUP_GATE_POLL_FETCH_TIMEOUT_MARGIN_MS,
    FILE_DEFAULTS.pollFetchTimeoutMarginMs,
  );
  return {
    enabled: booleanFlag(env.STARTUP_GATE_ENABLED, FILE_DEFAULTS.enabled),
    livenessPath: FILE_DEFAULTS.livenessPath,
    readinessPath: FILE_DEFAULTS.readinessPath,
    startupJobsPath: FILE_DEFAULTS.startupJobsPath,
    startupJobsToken:
      typeof env.STARTUP_JOBS_TOKEN === "string" ? env.STARTUP_JOBS_TOKEN : "",
    timeoutMs,
    // #7882 invariant: the entrypoint poll must outlive the gate
    // it waits on, or it aborts before readiness can answer.
    pollFetchTimeoutMs: Math.max(
      positiveInt(
        env.STARTUP_GATE_POLL_FETCH_TIMEOUT_MS,
        FILE_DEFAULTS.pollFetchTimeoutMs,
      ),
      timeoutMs + pollFetchTimeoutMarginMs,
    ),
    pollFetchTimeoutMarginMs,
    pollInitialDelayMs: positiveInt(
      env.STARTUP_GATE_POLL_INITIAL_DELAY_MS,
      FILE_DEFAULTS.pollInitialDelayMs,
    ),
    pollMaxDelayMs: positiveInt(
      env.STARTUP_GATE_POLL_MAX_DELAY_MS,
      FILE_DEFAULTS.pollMaxDelayMs,
    ),
    pollBackoffMultiplier: positiveInt(
      env.STARTUP_GATE_POLL_BACKOFF_MULTIPLIER,
      FILE_DEFAULTS.pollBackoffMultiplier,
    ),
    cronFetchTimeoutMs: positiveInt(
      env.STARTUP_GATE_CRON_FETCH_TIMEOUT_MS,
      FILE_DEFAULTS.cronFetchTimeoutMs,
    ),
    bootTriggerEnabled: booleanFlag(
      env.STARTUP_GATE_BOOT_TRIGGER_ENABLED,
      FILE_DEFAULTS.bootTriggerEnabled,
    ),
    bootTriggerMaxAttempts: positiveInt(
      env.STARTUP_GATE_BOOT_TRIGGER_MAX_ATTEMPTS,
      FILE_DEFAULTS.bootTriggerMaxAttempts,
    ),
  };
}

/** Entrypoint readiness-poll delay for a 1-based attempt (backoff, capped). */
export function startupGatePollDelayMs(
  attempt: number,
  cfg: Pick<
    StartupGateConfig,
    "pollInitialDelayMs" | "pollMaxDelayMs" | "pollBackoffMultiplier"
  >,
): number {
  const grown =
    cfg.pollInitialDelayMs * cfg.pollBackoffMultiplier ** Math.max(0, attempt - 1);
  return Math.min(grown, cfg.pollMaxDelayMs);
}
