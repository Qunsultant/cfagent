// @vitest-environment node
/**
 * Issue #6796 (SupraFlo R2 parity, slice A1) — the dispatch widening.
 *
 * All pipeline families dispatch to R2 by default: a scheduled non-feed
 * firing (enrich / analyze / generate / deliver / chains) starts a
 * JobPipelineWorkflow instance exactly like a feed firing, with the host
 * control as the PIPELINE_JOB_RESIDENCY=host opt-out. The four completion
 * hand-offs ride the same widened dispatch. Feed behaviour is unchanged
 * (same workflow start, same null return). A Worker-side context — env
 * only, no agentCtx — dispatches: the control plane no longer needs the
 * ScheduledAgent DO.
 */
import { describe, expect, it } from "vitest";
import {
  dispatchEnrichAfterFeedCompletion,
  dispatchPipelineJob,
  dispatchScheduledPipelineJob,
  type ScheduledTasksPipelineDeps,
} from "../src/agents/scheduledTasksPipeline";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

const FEED_ID = "yahoo-nasdaq100-quotes";
const ENRICH_ID = "yahoo-nasdaq100-quotes-enrich";
const CHAIN_ID = "pipe:yahoo-nasdaq100-quotes";

function makeCtx(env: Partial<Env> = {}) {
  const d1 = new MockD1Database();
  const starts: Array<{ jobId: string; opts: unknown }> = [];
  const ctx = {
    env: { AGENT_DB: d1 as unknown as Env["AGENT_DB"], ...env } as Env,
    startWorkflow: async (jobId: string, opts: unknown) => {
      starts.push({ jobId, opts });
      return { instanceId: `wf-${starts.length}` };
    },
    workflowStatus: async () => ({
      status: "complete",
      output: { runId: "run-1", state: "completed" },
    }),
  } as unknown as ScheduledTasksPipelineDeps;
  return { ctx, starts, d1 };
}

describe("scheduled-pipeline dispatch widening (#6796)", () => {
  it("a scheduled chain firing starts a workflow instance and returns null (R2 default)", async () => {
    const { ctx, starts } = makeCtx();
    const result = await dispatchScheduledPipelineJob(undefined, undefined, ctx, CHAIN_ID, "");
    expect(result).toBeNull();
    expect(starts).toHaveLength(1);
    expect(starts[0]?.jobId).toBe(CHAIN_ID);
    expect(starts[0]?.opts).toMatchObject({ trigger: "scheduled" });
  });

  it("a scheduled enrich firing starts a workflow instance (R2 default)", async () => {
    const { ctx, starts } = makeCtx();
    const result = await dispatchScheduledPipelineJob(undefined, undefined, ctx, ENRICH_ID, "");
    expect(result).toBeNull();
    expect(starts).toHaveLength(1);
    expect(starts[0]?.jobId).toBe(ENRICH_ID);
  });

  it("a scheduled feed firing is unchanged (workflow start, null)", async () => {
    const { ctx, starts } = makeCtx();
    const result = await dispatchScheduledPipelineJob(undefined, undefined, ctx, FEED_ID, "");
    expect(result).toBeNull();
    expect(starts).toHaveLength(1);
    expect(starts[0]?.jobId).toBe(FEED_ID);
  });

  it("PIPELINE_JOB_RESIDENCY=host keeps the host dispatch (dispatch object, no workflow start)", async () => {
    const { ctx, starts } = makeCtx({ PIPELINE_JOB_RESIDENCY: "host" } as Partial<Env>);
    const dispatch = await dispatchScheduledPipelineJob(undefined, undefined, ctx, CHAIN_ID, "");
    expect(dispatch?.jobId).toBe(CHAIN_ID);
    expect(starts).toHaveLength(0);
  });

  it("PIPELINE_JOB_RESIDENCY=in-memory without a composed control refuses by name", async () => {
    const { ctx } = makeCtx({ PIPELINE_JOB_RESIDENCY: "in-memory" } as Partial<Env>);
    await expect(dispatchScheduledPipelineJob(undefined, undefined, ctx, CHAIN_ID, "")).rejects.toThrow(
      /pipeline_job_in_memory_residency_unavailable/,
    );
  });

  it("dispatchPipelineJob awaits a non-feed workflow instance's outcome", async () => {
    const { ctx, starts } = makeCtx();
    const outcome = await dispatchPipelineJob(undefined, undefined, ctx, CHAIN_ID, { trigger: "scheduled" });
    expect(outcome).toMatchObject({ jobId: CHAIN_ID, runId: "run-1", state: "completed" });
    expect(starts).toHaveLength(1);
    expect(starts[0]?.jobId).toBe(CHAIN_ID);
  });

  it("dispatchPipelineJob routes a feed job through the feed dispatch (unchanged)", async () => {
    const { ctx, starts } = makeCtx();
    const outcome = await dispatchPipelineJob(undefined, undefined, ctx, FEED_ID, { trigger: "scheduled" });
    expect(outcome).toMatchObject({ jobId: FEED_ID, runId: "run-1", state: "completed" });
    expect(starts).toHaveLength(1);
  });

  it("dispatchPipelineJob on host residency awaits the host run", async () => {
    const { ctx, starts } = makeCtx({ PIPELINE_JOB_RESIDENCY: "host" } as Partial<Env>);
    const outcome = await dispatchPipelineJob(undefined, undefined, ctx, CHAIN_ID, { trigger: "scheduled" });
    // D1 is bound but no R2 capture bucket is, so the chain's feed stage
    // refuses BY NAME — the host run still settles with that outcome.
    expect(outcome.jobId).toBe(CHAIN_ID);
    expect(outcome.state).toBe("failed");
    expect(outcome.error ?? "").toContain("FEED_JOB_NOT_CONFIGURED");
    expect(starts).toHaveLength(0);
  });

  it("the feed → enrich hand-off dispatches the enrich job on R2", async () => {
    const { ctx, starts } = makeCtx();
    await dispatchEnrichAfterFeedCompletion(undefined, undefined, ctx, {
      jobId: FEED_ID,
      runId: "run-feed",
      state: "completed",
      artifactKeys: [],
      at: new Date().toISOString(),
    });
    expect(starts).toHaveLength(1);
    expect(starts[0]?.jobId).toBe(ENRICH_ID);
  });

  it("a Worker-side context (env only, no agentCtx) dispatches", async () => {
    const { ctx, starts } = makeCtx();
    const workerCtx = { env: ctx.env, startWorkflow: ctx.startWorkflow } as unknown as ScheduledTasksPipelineDeps;
    expect("agentCtx" in workerCtx).toBe(false);
    const result = await dispatchScheduledPipelineJob(undefined, undefined, workerCtx, CHAIN_ID, "");
    expect(result).toBeNull();
    expect(starts).toHaveLength(1);
  });
});
