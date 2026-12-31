// superseded-by: src/supra/supraflo/core/startupGate.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #7654 — the startup gate, every target (Docker,
 * Miniflare, SupraFlo R2): migration (DDL-only, SupraPod) ->
 * seeding (smart seeding, SupraReg mechanism) -> serve.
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
 */
import { DetailedBusinessError } from "../../../outcomes/outcomeAspects";
import {
  resolveStartupGateConfig,
  startupGatePollDelayMs,
  type StartupGateConfig,
} from "../../../config/startupGateConfig";
import { SEEDING_JOB_ID } from "@supra/reg";
import { MIGRATION_JOB_ID } from "@supra/pod";
import { createSettingsD1, createSettingsD1Db } from "../../../data/d1RetentionAdapters";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createSupraSetSettingsStore, parseStartupGateEnabled } from "@supra/set";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraflo/core/startupGate",
});

export {
  resolveStartupGateConfig,
  startupGatePollDelayMs,
  type StartupGateConfig,
};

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
  /** Ledger run ids of the dispatched migration/seeding jobs. */
  runIds?: Record<string, string>;
}

/** Stage log line (#7882): which stage, counts, timing — always. */
export function logStartupStage(timing: StartupStageTiming & { phase: "start" | "done" }): void {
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
          () => reject(new Error(`STARTUP_GATE_TIMEOUT stage=${stage} after ${timeoutMs}ms`)),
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

/** One dispatched startup job's outcome (the dispatch gateway's shape). */
export interface StartupJobDispatchOutcome {
  jobId: string;
  runId: string;
  state: string;
  error?: string;
}
export type StartupJobDispatch = (
  jobId: string,
) => Promise<StartupJobDispatchOutcome>;

/**
 * #7827 item 3: startup migration+seeding are dispatched as
 * jobs through the one pipeline gateway — SupraFlo executes them
 * on the configured residency (R2 workflow by default) with
 * recorded stages and one ledger row per run. No direct
 * function calls bypassing the ledger. A non-completed run
 * refuses by name; readiness then reports failed, never ready.
 */
export async function dispatchStartupJobs(
  dispatch: StartupJobDispatch,
  timeoutMs: number = FILE_DEFAULTS.timeoutMs,
): Promise<StartupGateResult> {
  const stages: StartupStageTiming[] = [];
  const runIds: Record<string, string> = {};
  for (const [stage, jobId] of [
    ["migration", MIGRATION_JOB_ID],
    ["seeding", SEEDING_JOB_ID],
  ] as const) {
    const started = Date.now();
    const outcome = await withStageTimeout(stage, timeoutMs, () => dispatch(jobId));
    if (outcome.state !== "completed") {
      throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
        `STARTUP_JOB_FAILED job=${jobId} state=${outcome.state} runId=${outcome.runId}${outcome.error ? ` error=${outcome.error}` : ""}`,
      );
    }
    runIds[stage] = outcome.runId;
    const timing = { stage, durationMs: Date.now() - started };
    stages.push(timing);
    logStartupStage({ ...timing, phase: "done" });
  }
  return { state: "ready", stages, runIds };
}

const defaultRunner: StartupGateRunner = async (env) => {
  const { AGENT_DB: agentDb } = env;
  if (!agentDb) return { state: "skipped-unbound" };
  const cfg = resolveStartupGateConfig(env);
  // Lazy import: the dispatcher composes the pipeline host,
  // which imports this capability's barrel — a static import
  // would cycle at load time. Same one dispatch gateway every
  // other trigger uses (runPipelineJob).
  const { getPipelineDispatcher } = await import(
    "../../../agents/pipelineDispatcher"
  );
  const dispatcher = getPipelineDispatcher(env as never);
  return dispatchStartupJobs(
    (jobId) => dispatcher.runPipelineJob(jobId, { trigger: "manual" }),
    cfg.timeoutMs,
  );
};

// #7882 zero coupling: startup jobs run once (single-flight
// module-global per isolate — Miniflare hands a fresh env per
// request, so a WeakMap keyed by env reran seeding every poll,
// CPU 216%), triggered before serve by the entrypoint, never by
// health/readiness. State+counts recorded in D1 mas_settings;
// readiness/catalogue only read state.
export const STARTUP_STATE_KEY = "startup_gate_state";
export interface StartupGateState {
  state: "pending" | "running" | "ready" | "failed" | "skipped-unbound" | "disabled";
  appliedMigrations?: number[];
  definitionsTotal?: number;
  areas?: unknown;
  stages?: StartupStageTiming[];
  runIds?: Record<string, string>;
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
  } catch { /* state record is best-effort; in-memory state stands */ }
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
  } catch { /* unreadable record reads as pending */ }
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
      const all = await createSupraSetSettingsStore(agentDb as never).listSettings("global");
      const fromSettings = parseStartupGateEnabled(all["startupGate.enabled"]);
      if (fromSettings !== null) return fromSettings;
    } catch { /* pre-DB: env/file default stands */ }
  }
  return cfg.enabled;
}

/** Run migration+seeding once. Triggered before serve, never by health. */
export function runStartupJobsOnce(
  env: Record<string, unknown> & { AGENT_DB?: unknown },
  runGate: StartupGateRunner = defaultRunner,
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
        runIds: result.runIds,
      });
      return result;
    } catch (err) {
      await recordState(env, {
        state: "failed",
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  })();
  gatePromise = gate;
  gate.catch(() => { if (gatePromise === gate) gatePromise = null; });
  return gate;
}

/** Back-compat name; same once-only startup-jobs runner. */
export const ensureStartupGate = runStartupJobsOnce;

/** Test isolation only: forget single-flight + recorded state. */
export function resetStartupGateForTests(): void {
  gatePromise = null;
  gateState = { state: "pending" };
}

/** Liveness is never gated (#7857). */
export function isStartupGateLivenessPath(path: string): boolean {
  return path === FILE_DEFAULTS.livenessPath;
}

/** Paths that read startup state before answering (readiness + catalogue). */
export function isStartupGatePath(path: string): boolean {
  return path === FILE_DEFAULTS.readinessPath || path === "/api/workflow-runs/catalogue";
}

/**
 * Readiness/catalogue response from recorded state ONLY (#7882):
 * never triggers migration/seeding. 200 ready, named 503 otherwise;
 * catalogue falls through (null) once ready.
 */
export async function startupGateResponse(
  path: string,
  env: Record<string, unknown>,
): Promise<Response | null> {
  if (!isStartupGatePath(path)) return null;
  const cfg = resolveStartupGateConfig(env);
  const state = await readRecordedState(env);
  const ready = state.state === "ready" || state.state === "skipped-unbound" || state.state === "disabled";
  if (ready) {
    return path === cfg.readinessPath
      ? Response.json({ ok: true, ...state }, { status: 200 })
      : null;
  }
  const code = state.state === "failed" ? "STARTUP_GATE_FAILED" : "STARTUP_GATE_NOT_READY";
  return Response.json(
    { ok: false, code, ...state, error: `${code}: ${state.error ?? state.state}` },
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
  runGate: StartupGateRunner = defaultRunner,
): Promise<Response | null> {
  const cfg = resolveStartupGateConfig(env);
  const url = new URL(request.url);
  if (url.pathname !== cfg.startupJobsPath || request.method !== "POST") return null;
  const token = cfg.startupJobsToken;
  if (!token || request.headers.get("x-startup-jobs-token") !== token) {
    return Response.json({ ok: false, error: "STARTUP_JOBS_FORBIDDEN" }, { status: 403 });
  }
  try {
    const result = await runStartupJobsOnce(env, runGate);
    return Response.json({ ok: true, state: result.state, definitionsTotal: result.definitionsTotal }, { status: 200 });
  } catch (err) {
    return Response.json(
      { ok: false, code: "STARTUP_GATE_FAILED", error: err instanceof Error ? err.message : String(err) },
      { status: 503 },
    );
  }
}
