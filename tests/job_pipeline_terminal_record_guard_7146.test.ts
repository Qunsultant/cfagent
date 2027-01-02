// @vitest-environment node
/**
 * Issue #7146 (one fix) — the engine's terminal ledger record is
 * best-effort by contract (ADD.md exception handling, enforced at
 * the composition boundary): the same rule the stage rows (#6028)
 * and the settle observer (#3530 slice B) already follow.
 *
 * Before this fix, `recordTerminal` and `runAsyncUnit` called the
 * ledger recorder unguarded: a D1 write failing against the #6115
 * referential spine (a ledger row naming a spine parent that does
 * not exist) threw, the catch re-entered `recordTerminal`, and the
 * second throw errored the workflow — the Dec 5 live-verification
 * failure (screens errored, the Hub showed only old runs).
 *
 * These pins prove the guard at the engine layer, so they cover
 * every host (Workflow host, DO host, in-process):
 * - a staged run settles completed when the terminal record write
 *   throws, and the settle observer still fires downstream of it;
 * - an async unit returns its own outcome when its record write
 *   throws, and the settle observer still fires.
 *
 * A failure here names the enforcement that regressed; fix the
 * code, never weaken the pin.
 */
import { describe, expect, it, vi } from "vitest";

import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import {
  createJobPipelineControl,
  type JobPipelineDeps,
  type JobRunRecorder,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import { asyncCapabilityJobId } from "../src/services/asyncCapabilitySteps";
import {
  createBuiltinStepRegistry,
  JobStepRegistry,
  type JobStepContext,
} from "../src/supra/supraflo/core/jobPipelineSteps";
import { InMemoryMessagingAdapter } from "../src/messaging/inMemoryMessagingAdapter";
import type { MessagingPorts } from "../src/messaging/messagingPorts";

const TRACK_JOB = {
  jobId: "track-job",
  name: "Track job",
  root: {
    kind: "track",
    steps: [{ step: "track", params: {} }],
    executionMode: { delivery: "sync" },
  },
};

/** A recorder whose writes fail exactly like the Dec 5 spine violation; reads still work. */
function throwingRecorder(runStore: InMemoryJobRunRecordStore): JobRunRecorder {
  return {
    recordRun: async () => {
      throw new Error("FOREIGN KEY constraint failed");
    },
    listRuns: async (jobId, limit) => runStore.listByJob(jobId, limit),
    latestRun: async (jobId) => runStore.latestByJob(jobId),
  };
}

function makeHarness() {
  const stores = createInMemoryJobPipelineStores();
  const runStore = new InMemoryJobRunRecordStore();
  const messaging = new InMemoryMessagingAdapter();
  const ports: MessagingPorts = {
    producer: messaging,
    consumer: messaging,
    publisher: messaging,
    subscriber: messaging,
  };
  const steps = createBuiltinStepRegistry();
  steps.register("track", async (_ctx: JobStepContext) => {
    return { output: { tracked: true } };
  });
  const observer = vi.fn();
  const deps: JobPipelineDeps = {
    stores,
    runRecorder: throwingRecorder(runStore),
    publisher: ports.publisher,
    steps,
    runSettledObserver: observer,
  };
  return { control: createJobPipelineControl(deps), observer };
}

describe("terminal ledger record guard (#7146 one fix)", () => {
  it("a staged run settles completed when the terminal record write throws", async () => {
    const h = makeHarness();
    await h.control.defineJob(TRACK_JOB);
    const result = await h.control.runJob("track-job", { trigger: "manual" });
    expect(result.state).toBe("completed");
    // The settle observer fires downstream of the failed record
    // write: the run settled through the guard, not around it.
    expect(h.observer).toHaveBeenCalledTimes(1);
    expect(h.observer).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: "track-job", state: "completed" }),
    );
  });

  it("an async unit returns its own outcome when its record write throws", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const messaging = new InMemoryMessagingAdapter();
    const observer = vi.fn();
    const capability = "http.request";
    const steps = new JobStepRegistry();
    steps.register(`async.capability.${capability}`, async () => ({
      output: { ok: true },
    }));
    const deps: JobPipelineDeps = {
      stores,
      runRecorder: throwingRecorder(runStore),
      publisher: messaging,
      steps,
      runSettledObserver: observer,
    };
    const control = createJobPipelineControl(deps);
    const outcome = await control.runAsyncUnit({
      capability,
      input: {},
      asyncJobId: "async-job-1",
      trigger: "manual",
    });
    expect(outcome.state).toBe("completed");
    expect(outcome.output).toEqual({ ok: true });
    expect(observer).toHaveBeenCalledTimes(1);
    expect(observer).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: asyncCapabilityJobId(capability), state: "completed" }),
    );
  });
});
