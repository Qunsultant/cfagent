// @vitest-environment node
/**
 * Issue #7146 (seed fix) — run inputs: the per-run shards, mode and
 * step params ride the dispatch, not the stored definition.
 *
 * Before this fix, every per-run value had to be baked into a new
 * stored definition at dispatch time (`defineJob` of a per-run job),
 * so the engine wrote run-scoped chain ids as `job_id` — ids no
 * seed can pre-create — and the instance / run-record / stage-event
 * writes failed their definition FKs. The stable definition now
 * carries only structure; the run's own values arrive as
 * `JobRunInputs` and are applied at execution time.
 *
 * These pins prove the precedence, exactly once:
 * run input wins over the node's own value, which wins over the
 * job-level resolved config; absent, the stored definition governs
 * exactly as before.
 *
 * A failure here names the precedence that regressed; fix the code,
 * never weaken the pin.
 */
import { describe, expect, it, vi } from "vitest";

import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import {
  createJobPipelineControl,
  type JobPipelineDeps,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import {
  createBuiltinStepRegistry,
  type JobStepContext,
} from "../src/supra/supraflo/core/jobPipelineSteps";
import { InMemoryMessagingAdapter } from "../src/messaging/inMemoryMessagingAdapter";

function makeHarness() {
  const stores = createInMemoryJobPipelineStores();
  const runStore = new InMemoryJobRunRecordStore();
  const messaging = new InMemoryMessagingAdapter();
  const seen: Array<{
    step: string;
    params: Record<string, unknown>;
    shardKey?: string | null;
  }> = [];
  const steps = createBuiltinStepRegistry();
  steps.register("probe", async (ctx: JobStepContext) => {
    seen.push({
      step: "probe",
      params: { ...(ctx.params as Record<string, unknown>) },
      // A sharded node fans out to one unit per shard; each unit
      // carries its own shard key on the context.
      shardKey: ctx.shardKey,
    });
    return { output: { ok: true } };
  });
  const deps: JobPipelineDeps = {
    stores,
    runRecorder: {
      recordRun: async (record) => runStore.record(record),
      listRuns: async (jobId, limit) => runStore.listByJob(jobId, limit),
      latestRun: async (jobId) => runStore.latestByJob(jobId),
    },
    publisher: messaging,
    steps,
    runSettledObserver: vi.fn(),
  };
  return { control: createJobPipelineControl(deps), seen };
}

/** A job whose definition carries shards, a mode, and step params. */
const PROBE_JOB = {
  jobId: "probe-job",
  name: "Probe job",
  root: {
    kind: "probe",
    steps: [{ step: "probe", params: { source: "definition", level: 1 } }],
    processing: { shards: ["def-a", "def-b"] },
    executionMode: { delivery: "sync", shape: "sharded" },
  },
};

describe("run inputs (#7146 seed fix)", () => {
  it("absent run inputs, the stored definition governs exactly as before", async () => {
    const h = makeHarness();
    await h.control.defineJob(PROBE_JOB);
    const result = await h.control.runJob("probe-job", { trigger: "manual" });
    expect(result.state).toBe("completed");
    // The definition's two shards fan out to two units.
    expect(h.seen).toHaveLength(2);
    expect(h.seen.map((s) => s.shardKey).sort()).toEqual(["def-a", "def-b"]);
    expect(h.seen[0].params).toMatchObject({ source: "definition", level: 1 });
  });

  it("a run's shards override the definition's shards", async () => {
    const h = makeHarness();
    await h.control.defineJob(PROBE_JOB);
    const result = await h.control.runJob("probe-job", {
      trigger: "manual",
      runInputs: { shards: ["run-x"] },
    });
    expect(result.state).toBe("completed");
    // One unit, owning the run's shard — not the definition's two.
    expect(h.seen).toHaveLength(1);
    expect(h.seen[0].shardKey).toBe("run-x");
    // The definition's other values are untouched.
    expect(h.seen[0].params).toMatchObject({ source: "definition" });
  });

  it("a run's mode override decides sync vs async", async () => {
    const h = makeHarness();
    await h.control.defineJob(PROBE_JOB);
    const result = await h.control.runJob("probe-job", {
      trigger: "manual",
      runInputs: { executionMode: { delivery: "async" } },
    });
    // Async delivery returns a queued dispatch, not a completion.
    expect(result.state).toBe("queued");
    expect(h.seen).toHaveLength(0);
  });

  it("a run's common params merge over the definition's step params", async () => {
    const h = makeHarness();
    await h.control.defineJob(PROBE_JOB);
    const result = await h.control.runJob("probe-job", {
      trigger: "manual",
      runInputs: { params: { level: 2, extra: "run" } },
    });
    expect(result.state).toBe("completed");
    // Both shard units carry the merged params.
    expect(h.seen).toHaveLength(2);
    for (const unit of h.seen) {
      expect(unit.params).toMatchObject({
        source: "definition",
        level: 2,
        extra: "run",
      });
    }
  });

  it("a run's per-kind params merge over the common params", async () => {
    const h = makeHarness();
    await h.control.defineJob(PROBE_JOB);
    const result = await h.control.runJob("probe-job", {
      trigger: "manual",
      runInputs: {
        params: { level: 2 },
        stageParams: { probe: { level: 3 } },
      },
    });
    expect(result.state).toBe("completed");
    expect(h.seen).toHaveLength(2);
    for (const unit of h.seen) {
      expect(unit.params).toMatchObject({ source: "definition", level: 3 });
    }
  });
});
