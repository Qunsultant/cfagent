/**
 * Issue #7654 — the startup gate, every target (Docker,
 * Miniflare, SupraFlo R2): migration (DDL-only, SupraPod) ->
 * seeding (empty->insert, SupraReg mechanism) -> serve.
 *
 * Issue #7857 — liveness/readiness split. The gate originally
 * gated /api/v2/health itself with no timeout: a hung
 * migration/seeding wedged the health request (and the Docker
 * entrypoint poll, which had no fetch timeout), the workerd
 * user-worker instance died/wedged internally, and the container
 * stayed up unhealthy (restarts=0, oom=false) with health and
 * __scheduled returning Network connection lost. Now:
 *  - liveness (/api/v2/health) is synchronous and NEVER gated;
 *  - #7882 zero coupling: migration+seeding run ONCE as startup
 *    jobs before serve (entrypoint trigger, token-guarded, never
 *    health); state+counts are recorded in D1; readiness and the
 *    workflow catalogue only READ that state, never trigger a job;
 *  - timeout/backoff values live in environment.config.json
 *    `defaults.startupGate` (one definition, also read by
 *    scripts/docker-entrypoint.mjs) with STARTUP_GATE_* env
 *    overrides. Pre-DB knob: SupraSet/D1 settings cannot manage
 *    a gate that runs before seeding, so config file + env is
 *    the mechanism (named loose end in #7857).
 * Issue #7146: the gate also covers the stock-screen entry
 * surfaces (screen dispatch, latest/history reads, schedule
 * trigger) and the scheduled/queue entry points
 * (ensureStartupGate at handleScheduledEvent/handleQueueBatch) —
 * a screen must never dispatch against an unmigrated/unseeded
 * database because health was never probed first. The WeakMap
 * promise is the once-per-isolate mechanism every entry shares.
 */
import {
  resolveStartupGateConfig,
  startupGatePollDelayMs,
  type StartupGateConfig,
} from "../../../config/startupGateConfig";
import { SEEDING_JOB_ID } from "./seeding/seedingJob";
import {
  createSettingsD1,
  createSettingsD1Db,
} from "../../../data/d1RetentionAdapters";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import {
  createSupraSetSettingsStore,
  parseStartupGateEnabled,
} from "@supra/set";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraflo/core/startupGate",
});

export {
  resolveStartupGateConfig,
  startupGatePollDelayMs,
  type StartupGateConfig,
};

/**
 * Exact coded error only (#8399): raw driver messages embed SQL
 * text + params ("Failed query: -- Baseline squash ... CREATE
 * TABLE ...") and must never reach a response or recorded state.
 * Preserve a known coded prefix; anything else collapses to
 * STARTUP_GATE_FAILED. Raw detail stays in server logs.
 */
export function codedStartupError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const coded =
    /\b(DB_EVOLUTION_[A-Z_]+|STARTUP_[A-Z_]+|FAILURE_[A-Z_]+)\b/.exec(raw);
  if (!coded) structuredLog.error("startup-jobs.failed", { error: raw });
  return coded ? coded[1] : "STARTUP_GATE_FAILED";
}

export interface StartupStageTiming {
  stage: string;
  durationMs: number;
  counts?: Record<string, number>;
}
export interface StartupGateResult {
  state: "ready" | "skipped-unbound" | "disabled";
  appliedMigrations?: number[];
  definitionsTotal?: number;
  areas?: unknown;
  stages?: StartupStageTiming[];
}

/** Stage log line (#7882): which stage, counts, timing — always. */
export function logStartupStage(
  timing: StartupStageTiming & { phase: "start" | "done" },
): void {
  structuredLog.info("startup-jobs.stage", { ...timing });
}

/** Bounded stage (#7882): never-settling stage fails by name. */
export async function withStageTimeout<T>(
  stage: string,
  timeoutMs: number,
  run: () => Promise<T>,
): Promise<T> {
  const started = Date.now();
  logStartupStage({ stage, phase: "start", durationMs: 0 });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                `STARTUP_GATE_TIMEOUT stage=${stage} after ${timeoutMs}ms`,
              ),
            ),
          timeoutMs,
        );
      }),
    ]);
    return result;
  } finally {
    if (timer) clearTimeout(timer);
    logStartupStage({ stage, phase: "done", durationMs: Date.now() - started });
  }
}

const FILE_DEFAULTS = resolveStartupGateConfig({});

export type StartupGateRunner = (
  env: Record<string, unknown> & { AGENT_DB?: unknown },
) => Promise<StartupGateResult>;

/** One dispatched startup job's outcome (the dispatch door's shape). */
export interface StartupJobOutcome {
  jobId: string;
  runId: string;
  state: string;
  error?: string;
  counts?: Record<string, number>;
  appliedMigrations?: number[];
  definitionsTotal?: number;
  areas?: unknown;
}

export type StartupJobDispatch = (jobId: string) => Promise<StartupJobOutcome>;

/** Startup jobs in order: migration (SupraPod) then seeding (SupraFlo). */
export const STARTUP_JOBS = [
  { jobId: "suprapod-migration", stage: "migration" },
  { jobId: SEEDING_JOB_ID, stage: "seeding" },
] as const;

/**
 * #7827 item 3 — startup dispatches migration+seeding JOBS
 * through the one dispatch door (recorded stages/ledger),
 * never direct function calls bypassing the ledger. A
 * non-completed job refuses by name; seeding never runs
 * against an unmigrated database.
 */
export async function dispatchStartupJobs(
  dispatch: StartupJobDispatch,
  timeoutMs?: number,
): Promise<StartupGateResult> {
  const stages: StartupStageTiming[] = [];
  let appliedMigrations: number[] | undefined;
  let definitionsTotal: number | undefined;
  let areas: unknown;
  for (const { jobId, stage } of STARTUP_JOBS) {
    const started = Date.now();
    const run = () => dispatch(jobId);
    const outcome = timeoutMs
      ? await withStageTimeout(stage, timeoutMs, run)
      : await run();
    const timing: StartupStageTiming = {
      stage,
      durationMs: Date.now() - started,
      ...(outcome.counts ? { counts: outcome.counts } : {}),
    };
    stages.push(timing);
    logStartupStage({ ...timing, phase: "done" });
    if (outcome.state !== "completed") {
      throw new Error(
        `STARTUP_JOB_FAILED job=${jobId} state=${outcome.state}${outcome.error ? ` error=${codedStartupError(outcome.error)}` : ""}`,
      );
    }
    if (outcome.appliedMigrations)
      appliedMigrations = outcome.appliedMigrations;
    if (outcome.definitionsTotal !== undefined)
      definitionsTotal = outcome.definitionsTotal;
    if (outcome.areas !== undefined) areas = outcome.areas;
  }
  return {
    state: "ready",
    ...(appliedMigrations ? { appliedMigrations } : {}),
    ...(definitionsTotal !== undefined ? { definitionsTotal } : {}),
    ...(areas !== undefined ? { areas } : {}),
    stages,
  };
}

// #7882 zero coupling: startup jobs run once (single-flight
// module-global per isolate — Miniflare hands a fresh env per
// request, so a WeakMap keyed by env reran seeding every poll,
// CPU 216%), triggered before serve by the entrypoint, never by
// health/readiness. State+counts recorded in D1 mas_settings;
// readiness/catalogue only read state.
export const STARTUP_STATE_KEY = "startup_gate_state";
export interface StartupGateState {
  state:
    "pending" | "running" | "ready" | "failed" | "skipped-unbound" | "disabled";
  appliedMigrations?: number[];
  definitionsTotal?: number;
  areas?: unknown;
  stages?: StartupStageTiming[];
  error?: string;
  recordedAtIso?: string;
}
let gatePromise: Promise<StartupGateResult> | null = null;
let gateState: StartupGateState = { state: "pending" };

async function recordState(
  env: Record<string, unknown> & { AGENT_DB?: unknown },
  state: StartupGateState,
): Promise<void> {
  gateState = { ...state, recordedAtIso: new Date().toISOString() };
  const { AGENT_DB: agentDb } = env;
  if (!agentDb) return;
  try {
    await createSettingsD1(createSettingsD1Db(agentDb as never)).set(
      STARTUP_STATE_KEY,
      JSON.stringify(gateState),
    );
  } catch {
    /* state record is best-effort; in-memory state stands */
  }
}

async function readRecordedState(
  env: Record<string, unknown> & { AGENT_DB?: unknown },
): Promise<StartupGateState> {
  const { AGENT_DB: agentDb } = env;
  if (gateState.state !== "pending" || !agentDb) return gateState;
  try {
    const raw = await createSettingsD1(
      createSettingsD1Db(agentDb as never),
    ).get(STARTUP_STATE_KEY);
    if (raw) gateState = JSON.parse(raw) as StartupGateState;
  } catch {
    /* unreadable record reads as pending */
  }
  return gateState;
}

/** Operator switch (#7882): SupraSet global setting > env > file default. */
export async function startupGateEnabled(
  env: Record<string, unknown> & { AGENT_DB?: unknown },
): Promise<boolean> {
  const cfg = resolveStartupGateConfig(env);
  const { AGENT_DB: agentDb } = env;
  if (agentDb) {
    try {
      const value = await createSupraSetSettingsStore(
        agentDb as never,
      ).getSetting("global", "startupGate.enabled");
      const fromSettings = parseStartupGateEnabled(value ?? undefined);
      if (fromSettings !== null) return fromSettings;
    } catch {
      /* pre-DB: env/file default stands */
    }
  }
  return cfg.enabled;
}

/** Run migration+seeding once. Triggered before serve, never by health. */
export function runStartupJobsOnce(
  env: Record<string, unknown> & { AGENT_DB?: unknown },
  runGate: StartupGateRunner,
): Promise<StartupGateResult> {
  if (gatePromise) return gatePromise;
  const gate = (async () => {
    if (!(await startupGateEnabled(env))) {
      await recordState(env, { state: "disabled" });
      return { state: "disabled" as const };
    }
    await recordState(env, { state: "running" });
    try {
      const result = await runGate(env);
      await recordState(env, {
        state: result.state,
        appliedMigrations: result.appliedMigrations,
        definitionsTotal: result.definitionsTotal,
        areas: result.areas,
        stages: result.stages,
      });
      return result;
    } catch (err) {
      await recordState(env, {
        state: "failed",
        error: codedStartupError(err),
      });
      throw err;
    }
  })();
  gatePromise = gate;
  gate.catch(() => {
    if (gatePromise === gate) gatePromise = null;
  });
  return gate;
}

/** Back-compat name; same once-only startup-jobs runner. */
export const ensureStartupGate = runStartupJobsOnce;

/** Test isolation only: forget single-flight + recorded state. */
export function resetStartupGateForTests(): void {
  gatePromise = null;
  gateState = { state: "pending" };
}

/**
 * Paths that must not answer before the gate passes: health and
 * catalogue (the original surfaces) plus every stock-screen
 * entry/read surface (#7146). Screen dispatch paths are the ones
 * the screener handlers own.
 */
const STARTUP_GATE_PATHS: ReadonlySet<string> = new Set([
  "/api/workflow-runs/catalogue",
  "/api/broker/screen",
  "/api/foss/screen",
  "/api/yfinance/screen",
  // #7949 conforming screener doors (legacy spellings retired:
  // gating a dead route would mask its 404 with a 503).
  "/api/v2/screener/screens",
  "/api/v2/screener/runs",
  "/api/v2/screener/tasks",
  // NOT /api/schedules/trigger-screen: legacy schedules routes are
  // archived (404) — gating a dead route masks its 404 with a 503.
  // The scheduled entry itself is gated at handleScheduledEvent.
]);

export function isStartupGatePath(path: string): boolean {
  return path === FILE_DEFAULTS.readinessPath || STARTUP_GATE_PATHS.has(path);
}

/** Liveness is never gated (#7857). */
export function isStartupGateLivenessPath(path: string): boolean {
  return path === FILE_DEFAULTS.livenessPath;
}

// (isStartupGatePath defined above: readiness/catalogue + screener paths)

/**
 * Readiness/catalogue response from recorded state ONLY (#7882):
 * never triggers migration/seeding. 200 ready, named 503 otherwise;
 * catalogue falls through (null) once ready.
 */
export async function startupGateResponse(
  path: string,
  env: Record<string, unknown>,
  request?: Request,
): Promise<Response | null> {
  if (!isStartupGatePath(path)) return null;
  const cfg = resolveStartupGateConfig(env);
  // #7146 screener surfaces are authenticated: a request carrying
  // no credentials never dispatches a screen, so the gate must not
  // mask the handler's exact 401 with a 503. Likewise an unbound
  // AGENT_DB is skipped-unbound by definition — there is no
  // migration/seeding to wait for. Readiness/catalogue keep their
  // recorded-state semantics unchanged.
  const isScreenerGatePath =
    path !== cfg.readinessPath && path !== "/api/workflow-runs/catalogue";
  if (isScreenerGatePath) {
    const { AGENT_DB: agentDb } = env;
    if (!agentDb) return null;
    if (
      request &&
      !request.headers.get("cookie") &&
      !request.headers.get("authorization") &&
      !request.headers.get("x-api-key")
    ) {
      return null;
    }
  }
  const state = await readRecordedState(env);
  const ready =
    state.state === "ready" ||
    state.state === "skipped-unbound" ||
    state.state === "disabled";
  if (ready) {
    return path === cfg.readinessPath
      ? Response.json({ ok: true, ...state }, { status: 200 })
      : null;
  }
  const code =
    state.state === "failed" ? "STARTUP_GATE_FAILED" : "STARTUP_GATE_NOT_READY";
  return Response.json(
    {
      ok: false,
      code,
      ...state,
      error:
        code === "STARTUP_GATE_FAILED"
          ? codedStartupError(state.error ?? code)
          : code,
    },
    { status: 503 },
  );
}

/**
 * Entrypoint startup-jobs trigger (#7882): token-guarded, disabled
 * when no token is configured (production seeding stays on the
 * post-deploy trigger). This — never health — runs the jobs.
 */
export async function startupJobsTriggerResponse(
  request: Request,
  env: Record<string, unknown>,
  runGate: StartupGateRunner,
): Promise<Response | null> {
  const cfg = resolveStartupGateConfig(env);
  const url = new URL(request.url);
  if (url.pathname !== cfg.startupJobsPath || request.method !== "POST")
    return null;
  const token = cfg.startupJobsToken;
  if (!token || request.headers.get("x-startup-jobs-token") !== token) {
    return Response.json(
      { ok: false, error: "STARTUP_JOBS_FORBIDDEN" },
      { status: 403 },
    );
  }
  try {
    const result = await runStartupJobsOnce(env, runGate);
    return Response.json(
      {
        ok: true,
        state: result.state,
        definitionsTotal: result.definitionsTotal,
      },
      { status: 200 },
    );
  } catch (err) {
    return Response.json(
      {
        ok: false,
        code: "STARTUP_GATE_FAILED",
        error: codedStartupError(err),
      },
      { status: 503 },
    );
  }
}
