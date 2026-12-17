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
 */
import {
  resolveStartupGateConfig,
  startupGatePollDelayMs,
  type StartupGateConfig,
} from "../../../config/startupGateConfig";
import { runMigrationJob } from "@supra/pod";
import { createJobPipelineStoresFromD1 } from "../../../data/createJobPipelinePorts";
import { runSeedingJob, seedingStepDepsForHost } from "./seeding/seedingJob";
import { createSettingsD1, createSettingsD1Db } from "../../../data/d1RetentionAdapters";

export {
  resolveStartupGateConfig,
  startupGatePollDelayMs,
  type StartupGateConfig,
};

export interface StartupGateResult {
  state: "ready" | "skipped-unbound";
  appliedMigrations?: number[];
  definitionsTotal?: number;
  areas?: unknown;
}

const FILE_DEFAULTS = resolveStartupGateConfig({});

export type StartupGateRunner = (
  env: Record<string, unknown> & { AGENT_DB?: unknown },
) => Promise<StartupGateResult>;

const defaultRunner: StartupGateRunner = async (env) => {
  const { AGENT_DB: agentDb } = env;
  if (!agentDb) return { state: "skipped-unbound" };
  const migration = await runMigrationJob(env);
  const stores = createJobPipelineStoresFromD1(agentDb as never);
  const envStrings = Object.fromEntries(
    Object.entries(env).filter(([, v]) => typeof v === "string"),
  ) as Record<string, string | undefined>;
  const seeding = await runSeedingJob(
    seedingStepDepsForHost(env, stores.definitions, envStrings),
  );
  return {
    state: "ready",
    appliedMigrations: migration.applied,
    definitionsTotal: seeding.definitionsTotal,
    areas: seeding.areas,
  };
};

// #7882 zero coupling: startup jobs run once (single-flight
// module-global per isolate — Miniflare hands a fresh env per
// request, so a WeakMap keyed by env reran seeding every poll,
// CPU 216%), triggered before serve by the entrypoint, never by
// health/readiness. State+counts recorded in D1 mas_settings;
// readiness/catalogue only read state.
export const STARTUP_STATE_KEY = "startup_gate_state";
export interface StartupGateState {
  state: "pending" | "running" | "ready" | "failed" | "skipped-unbound";
  appliedMigrations?: number[];
  definitionsTotal?: number;
  areas?: unknown;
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

/** Run migration+seeding once. Triggered before serve, never by health. */
export function runStartupJobsOnce(
  env: Record<string, unknown> & { AGENT_DB?: unknown },
  runGate: StartupGateRunner = defaultRunner,
): Promise<StartupGateResult> {
  if (gatePromise) return gatePromise;
  const gate = (async () => {
    await recordState(env, { state: "running" });
    try {
      const result = await runGate(env);
      await recordState(env, {
        state: result.state,
        appliedMigrations: result.appliedMigrations,
        definitionsTotal: result.definitionsTotal,
        areas: result.areas,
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
  const ready = state.state === "ready" || state.state === "skipped-unbound";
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
