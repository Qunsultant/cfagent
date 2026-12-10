/**
 * Issue #4171 — the one env-based feed run-settled observer wiring.
 *
 * Both residencies (ScheduledAgent host and JobPipelineWorkflow)
 * build their settle observer here, so a settled feed run writes
 * its Job outcomes row through the same D1 fold and reads its
 * own feed record through the same dataset adapter, whichever
 * residency executed it. Issue #6699: the fold runs directly
 * over the D1 run-ledger adapter — the Orchestrator door was
 * transport only.
 */
import { createFeedDatasetAdapter } from "../ports/createFeedDatasetPorts";
import { createJobRunRecordAdapter } from "../../../../data/createJobRunRecordPorts";
import { resolveIaaaTenant } from "../../../../security/iaaaGithubEndToEnd";
import { resolvePlatformId } from "../../../../security/attributionEnvelope";
import type { Env } from "../../../../types";
import { createFeedRunSettledObserver } from "./feedJobOutcomes";
import { buildFeedJobRegistry, buildFeedStatus } from "./feedJobs";
import { createStructuredLogger } from "../../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../../observability/createObservabilityPorts";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/feedRunSettledObserverWiring",
});

function envStrings(env: Env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env as unknown as Record<string, unknown>)) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

export function feedRunSettledObserverForEnv(env: Env) {
  return createFeedRunSettledObserver({
    readFeedRun: async (jobId, runId) => {
      const datasetStore = createFeedDatasetAdapter(env);
      if (!datasetStore) return null;
      const def = buildFeedJobRegistry(envStrings(env)).get(jobId);
      if (!def) return null;
      const status = await buildFeedStatus(datasetStore, def, Date.now());
      return status.lastRun?.runId === runId ? status.lastRun : null;
    },
    record: async (input) => {
      try {
        const ledgerStore = createJobRunRecordAdapter(env);
        if (!ledgerStore) {
          throw new Error("[run-ledger] D1 run-ledger binding unbound (AGENT_DB) (#6101).");
        }
        await ledgerStore.foldJobOutcome(input, resolveIaaaTenant(env), resolvePlatformId(env.PLATFORM_ID), Date.now());
      } catch (err) {
        structuredLog.warn("feedRunSettledObserverWiring.feed_job_outcome_record_failed", {
          message:
            "Feed job outcome record failed; the feed run stands on its own records.",
          runId: input.id,
          kind: input.kind,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },
  });
}
