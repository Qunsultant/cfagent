/**
 * Issue #7654 — the startup gate, every target (Docker,
 * Miniflare, SupraFlo R2): migration (DDL-only, SupraPod) ->
 * seeding (empty->insert, SupraReg mechanism) -> serve. Runs
 * once per isolate/env before the health/catalogue surfaces
 * answer; a gate failure refuses serving by name (503), never
 * serves an unseeded database silently. No deploy.yml reliance.
 * Issue #7146: the gate also covers the stock-screen entry
 * surfaces (screen dispatch, latest/history reads, schedule
 * trigger) and the scheduled/queue entry points
 * (ensureStartupGate at handleScheduledEvent/handleQueueBatch) —
 * a screen must never dispatch against an unmigrated/unseeded
 * database because health was never probed first. The WeakMap
 * promise is the once-per-isolate mechanism every entry shares.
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

/**
 * Paths that must not answer before the gate passes: health and
 * catalogue (the original surfaces) plus every stock-screen
 * entry/read surface (#7146). Screen dispatch paths are the ones
 * the screener handlers own; the schedule trigger is the manual
 * scheduled-screen entry.
 */
const STARTUP_GATE_PATHS: ReadonlySet<string> = new Set([
  "/api/v2/health",
  "/api/workflow-runs/catalogue",
  "/api/market-data/screen",
  "/api/broker/screen",
  "/api/foss/screen",
  "/api/yfinance/screen",
  "/api/screener/latest",
  "/api/screener/history",
  "/api/screener/tasks",
  "/api/schedules/trigger-screen",
]);

export function isStartupGatePath(path: string): boolean {
  return STARTUP_GATE_PATHS.has(path);
}

/** Gate response for a gated path, or null to serve (#7654). */
export async function startupGateResponse(path: string, env: Record<string, unknown>): Promise<Response | null> {
  if (!isStartupGatePath(path)) return null;
  try { await ensureStartupGate(env); return null; }
  catch (err) { return Response.json({ error: `STARTUP_GATE_FAILED: ${err instanceof Error ? err.message : String(err)}` }, { status: 503 }); }
}
