/**
 * Issue #7654 — the startup gate, every target (Docker,
 * Miniflare, SupraFlo R2): migration (DDL-only, SupraPod) ->
 * seeding (empty->insert, SupraReg mechanism) -> serve. Runs
 * once per isolate/env before the health/catalogue surfaces
 * answer; a gate failure refuses serving by name (503), never
 * serves an unseeded database silently. No deploy.yml reliance.
 */
import { runMigrationJob } from "@supra/pod";
import { createJobPipelineStoresFromD1 } from "../../../data/createJobPipelinePorts";
import { runSeedingJob, seedingStepDepsForHost } from "./seeding/seedingJob";

export interface StartupGateResult {
  state: "ready" | "skipped-unbound";
  appliedMigrations?: number[];
  definitionsTotal?: number;
  areas?: unknown;
}

const gateByEnv = new WeakMap<object, Promise<StartupGateResult>>();

export function ensureStartupGate(
  env: Record<string, unknown> & { AGENT_DB?: unknown },
): Promise<StartupGateResult> {
  const existing = gateByEnv.get(env);
  if (existing) return existing;
  const gate = (async (): Promise<StartupGateResult> => {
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
  })();
  gateByEnv.set(env, gate);
  // A failed gate may retry on the next request (named 503 until then).
  gate.catch(() => gateByEnv.delete(env));
  return gate;
}

/** Paths that must not answer before the gate passes. */
export function isStartupGatePath(path: string): boolean {
  return path === "/api/v2/health" || path === "/api/workflow-runs/catalogue";
}

/** Gate response for a gated path, or null to serve (#7654). */
export async function startupGateResponse(path: string, env: Record<string, unknown>): Promise<Response | null> {
  if (!isStartupGatePath(path)) return null;
  try { await ensureStartupGate(env); return null; }
  catch (err) { return Response.json({ error: `STARTUP_GATE_FAILED: ${err instanceof Error ? err.message : String(err)}` }, { status: 503 }); }
}
