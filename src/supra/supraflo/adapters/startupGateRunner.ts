/**
 * Startup-gate production runner composition (adapter): the
 * D1 migration dialect composed here so core/startupGate stays
 * dialect-free; the pipeline dispatch door is injected by the
 * queue composition root (the one root that already binds the
 * dispatcher), so this adapter stays door-free. The
 * entrypoint/queue composition roots pass the composed runner
 * to runStartupJobsOnce / startupJobsTriggerResponse.
 */
import { resolveStartupGateConfig } from "../../../config/startupGateConfig";
import { createJobPipelineStoresFromD1 } from "../../../data/createJobPipelinePorts";
import { drizzle } from "drizzle-orm/d1";
import { migrateD1Database } from "../../../data/migrationRunner";
import {
  dispatchStartupJobs,
  type StartupGateRunner,
  type StartupJobOutcome,
} from "../core/startupGate";

/** The pipeline dispatch surface the seeding leg consumes. */
export interface StartupPipelineDispatcher {
  runPipelineJob(
    jobId: string,
    opts: { trigger: string },
  ): Promise<Record<string, unknown> & { jobId: string; runId: string; state: string }>;
}

export function createStartupGateRunner(
  getPipelineDispatcher: (env: never) => StartupPipelineDispatcher,
): StartupGateRunner {
  if (typeof getPipelineDispatcher !== "function") {
    throw new Error(
      "startupGateRunner: getPipelineDispatcher port is required — refusing to compose a runner without the pipeline dispatch door",
    );
  }
  return async (env) => {
    const { AGENT_DB: agentDb } = env;
    if (!agentDb) return { state: "skipped-unbound" };
    const cfg = resolveStartupGateConfig(env);
    const stores = createJobPipelineStoresFromD1(agentDb as never);
    const result = await dispatchStartupJobs(async (jobId): Promise<StartupJobOutcome> => {
      if (jobId === "suprapod-migration") {
        const applied = await migrateD1Database(drizzle(agentDb as never) as never);
        return {
          jobId,
          runId: `startup-${jobId}`,
          state: "completed",
          appliedMigrations: applied,
          counts: { appliedMigrations: applied.length },
        };
      }
      // Seeding through the one pipeline dispatch door: the run
      // settles on the ledger with its counts (Workflow Runs).
      const outcome = await getPipelineDispatcher(env as never).runPipelineJob(jobId, {
        trigger: "manual",
      });
      const definitionsTotal = stores.definitions.countDefinitions
        ? await stores.definitions.countDefinitions()
        : (await stores.definitions.listDefinitions()).length;
      return {
        ...outcome,
        definitionsTotal,
        counts: { definitions: definitionsTotal },
      };
    }, cfg.timeoutMs);
    return result;
  };
}
