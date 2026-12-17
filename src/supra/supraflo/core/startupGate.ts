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
 *  - readiness (/api/v2/health/ready) and the workflow catalogue
 *    are gated: named 503 STARTUP_GATE_FAILED on failure,
 *    STARTUP_GATE_TIMEOUT when the gate does not settle within
 *    the externalized timeout (the gate itself keeps running;
 *    the next readiness request re-checks it);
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

// #7882 single-flight is module-global per isolate: Miniflare
// hands a fresh env object per request, so a WeakMap keyed by env
// reran migration->seeding on every readiness poll (CPU 216%).
let gatePromise: Promise<StartupGateResult> | null = null;

export function ensureStartupGate(
  env: Record<string, unknown> & { AGENT_DB?: unknown },
  runGate: StartupGateRunner = defaultRunner,
): Promise<StartupGateResult> {
  if (gatePromise) return gatePromise;
  const gate = runGate(env);
  gatePromise = gate;
  // A failed gate may retry on the next request (named 503 until then).
  gate.catch(() => {
    if (gatePromise === gate) gatePromise = null;
  });
  return gate;
}

/** Test isolation only: forget the single-flight gate. */
export function resetStartupGateForTests(): void {
  gatePromise = null;
}

/** Liveness is never gated (#7857). */
export function isStartupGateLivenessPath(path: string): boolean {
  return path === FILE_DEFAULTS.livenessPath;
}

/** Paths that must not answer before the gate passes (readiness + catalogue). */
export function isStartupGatePath(path: string): boolean {
  return path === FILE_DEFAULTS.readinessPath || path === "/api/workflow-runs/catalogue";
}

class StartupGateTimeoutError extends Error {}

/**
 * Gate response for a gated path, or null to serve (#7654/#7857).
 * Readiness always answers here: 200 when the gate passes, named
 * 503 otherwise. Catalogue returns null once the gate passes.
 */
export async function startupGateResponse(
  path: string,
  env: Record<string, unknown>,
  runGate: StartupGateRunner = defaultRunner,
): Promise<Response | null> {
  if (!isStartupGatePath(path)) return null;
  const cfg = resolveStartupGateConfig(env);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      ensureStartupGate(env, runGate),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new StartupGateTimeoutError(
                `gate did not settle within ${cfg.timeoutMs}ms (STARTUP_GATE_TIMEOUT_MS)`,
              ),
            ),
          cfg.timeoutMs,
        );
      }),
    ]);
    if (path === cfg.readinessPath) {
      return Response.json({ ok: true, state: result.state }, { status: 200 });
    }
    return null;
  } catch (err) {
    const code =
      err instanceof StartupGateTimeoutError
        ? "STARTUP_GATE_TIMEOUT"
        : "STARTUP_GATE_FAILED";
    return Response.json(
      { ok: false, code, error: `${code}: ${err instanceof Error ? err.message : String(err)}` },
      { status: 503 },
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
