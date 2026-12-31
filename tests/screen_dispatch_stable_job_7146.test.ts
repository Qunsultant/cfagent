// @vitest-environment node
/**
 * Issue #7146 (seed fix) — the workflow dispatches a screen run
 * under the seeded stable definition, not the run-scoped chain id.
 *
 * Before this fix, the workflow called `control.runJob(payload.jobId)`
 * with the chain id (`screener:manual:NASDAQ100:<timestamp>`), so the
 * engine wrote that id as `job_id` — an id no seed can pre-create —
 * and the instance / run-record / stage-event writes failed their
 * definition FKs. The payload job id is the run identity (the chain
 * id / idempotency key) and stays the async-job join key; the engine
 * job is the stable definition (`screener` / `goalScreen`) and the
 * run's shards, mode and step params ride the run inputs.
 *
 * These pins prove, through the real flow and the real engine (no
 * screen tail, so no collation):
 * - a screen run records under `screener` with the chain id as its
 *   async-job join key, and the step executes the run's shard;
 * - a goal screen records under `goalScreen`;
 * - a non-screen job dispatches under its own job id, unchanged.
 *
 * A failure here names the dispatch that regressed; fix the code,
 * never weaken the pin.
 */
import { describe, expect, it, vi } from "vitest";

import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import { createJobPipelineControl } from "../src/supra/supraflo/core/jobPipelineControlFactory";
import {
  createBuiltinStepRegistry,
  type JobStepContext,
} from "../src/supra/supraflo/core/jobPipelineSteps";
import { buildScenario } from "../src/services/goalScenarioEngine";
import { InMemoryMessagingAdapter } from "../src/messaging/inMemoryMessagingAdapter";
import { runJobPipelineWorkflowFlow } from "../src/supra/supraflo/adapters/jobPipelineWorkflowFlow";
import { SCREENER_COMMAND_ARTIFACT_KEY } from "../src/workflows/screenerCollation";
import type { WorkflowJobCommand } from "../src/supra/supraflo/ports/workflowPorts";

const CHAIN_ID = "screener:manual:NASDAQ100:2026-12-10T05:06:17.573Z";

/** A minimal stable definition the engine can run (probe step). */
function probeDefinition(jobId: string) {
  return {
    jobId,
    name: `Probe ${jobId}`,
    root: {
      kind: "probe",
      steps: [{ step: "probe", params: {} }],
      // The definition's own shard (overridden by the run's
      // inputs for a screen run); a sharded shape with no keys
      // refuses rather than running monolith.
      processing: { shards: ["def-a"] },
      executionMode: { delivery: "sync", shape: "sharded" },
    },
  };
}

function makeHarness() {
  const stores = createInMemoryJobPipelineStores();
  const runStore = new InMemoryJobRunRecordStore();
  const messaging = new InMemoryMessagingAdapter();
  const seenShardKeys: Array<string | null> = [];
  const steps = createBuiltinStepRegistry();
  steps.register("probe", async (ctx: JobStepContext) => {
    seenShardKeys.push(ctx.shardKey);
    return { output: { ok: true } };
  });
  // The flow builds its own control from these deps, so the deps
  // (not the control) are the harness: the same stores, recorder,
  // and step registry the assertions read.
  const deps = {
    stores,
    runRecorder: {
      recordRun: async (record: never) => runStore.record(record as never),
      listRuns: async (jobId: string, limit?: number) =>
        runStore.listByJob(jobId, limit),
      latestRun: async (jobId: string) => runStore.latestByJob(jobId),
    },
    publisher: messaging,
    steps,
    runSettledObserver: vi.fn(),
  };
  const control = createJobPipelineControl(deps);
  return { stores, runStore, control, deps, seenShardKeys };
}

function screenCommand(over: Partial<WorkflowJobCommand> = {}): WorkflowJobCommand {
  return {
    jobId: CHAIN_ID,
    type: "run-screen",
    source: "manual",
    trigger: "manual",
    userLogin: "owner@example.com",
    tenantId: "owner@example.com",
    shards: [
      { shardId: "s0", universe: "nasdaq100", symbols: [{ symbol: "AAPL" }] },
      { shardId: "s1", universe: "nasdaq100", symbols: [{ symbol: "MSFT" }] },
    ],
    role: "parent",
    ...over,
  };
}

function goalCommand(): WorkflowJobCommand {
  return screenCommand({
    goalScreen: {
      scenario: buildScenario({
        goalKind: "directional",
        portfolioRef: { kind: "hypothetical" },
        constraints: {},
      }),
      scenarioSource: "built",
      symbols: ["AAPL"],
    },
  });
}

async function runFlow(
  h: ReturnType<typeof makeHarness>,
  payloadJobId: string,
) {
  // The workflow step adapter, mirroring the production
  // JobPipelineWorkflow.run: `do` takes either (name, fn) or
  // (name, config, fn) — the config form carries the platform
  // step's retry/timeout config.
  const step = {
    do: async (
      _name: string,
      configOrFn: unknown,
      maybeFn?: (ctx: never) => Promise<unknown>,
    ): Promise<unknown> =>
      typeof configOrFn === "function"
        ? (configOrFn as () => Promise<unknown>)()
        : (maybeFn as (ctx: never) => Promise<unknown>)(undefined as never),
  } as unknown as Parameters<typeof runJobPipelineWorkflowFlow>[1];
  return runJobPipelineWorkflowFlow(
    h.deps as unknown as Parameters<typeof runJobPipelineWorkflowFlow>[0],
    step,
    { jobId: payloadJobId, trigger: "manual" },
  );
}

describe("screen dispatch under the stable definition (#7146 seed fix)", () => {
  it("a screen run records under `screener` with the chain id as the join key", async () => {
    const h = makeHarness();
    await h.control.defineJob(probeDefinition("screener"));
    await h.stores.artifacts.putArtifact(
      CHAIN_ID,
      SCREENER_COMMAND_ARTIFACT_KEY,
      screenCommand(),
    );
    const outcome = await runFlow(h, CHAIN_ID);
    expect(outcome.state).toBe("completed");
    expect(outcome.jobId).toBe("screener");
    // The step ran the run's two shards, not the definition's one.
    expect(h.seenShardKeys.sort()).toEqual(["s0", "s1"]);
    // The run record is under the stable id, joined to the chain id.
    const latest = await h.runStore.latestByJob("screener");
    expect(latest).toBeDefined();
    expect(latest?.outcome).toBe("success");
    expect(latest?.asyncJobId).toBe(CHAIN_ID);
    // No run was ever recorded under the chain id.
    expect(await h.runStore.latestByJob(CHAIN_ID)).toBeUndefined();
  });

  it("a goal screen records under `goalScreen`", async () => {
    const h = makeHarness();
    await h.control.defineJob(probeDefinition("goalScreen"));
    await h.stores.artifacts.putArtifact(
      CHAIN_ID,
      SCREENER_COMMAND_ARTIFACT_KEY,
      goalCommand(),
    );
    const outcome = await runFlow(h, CHAIN_ID);
    expect(outcome.state).toBe("completed");
    expect(outcome.jobId).toBe("goalScreen");
    const latest = await h.runStore.latestByJob("goalScreen");
    expect(latest).toBeDefined();
    expect(latest?.asyncJobId).toBe(CHAIN_ID);
  });

  it("a non-screen job dispatches under its own job id, unchanged", async () => {
    const h = makeHarness();
    await h.control.defineJob(probeDefinition("feed-job-1"));
    const outcome = await runFlow(h, "feed-job-1");
    expect(outcome.state).toBe("completed");
    expect(outcome.jobId).toBe("feed-job-1");
    const latest = await h.runStore.latestByJob("feed-job-1");
    expect(latest).toBeDefined();
    expect(latest?.asyncJobId).toBeNull(); // #7523: jobId fallback never laundered into asyncJobId
  });
});
