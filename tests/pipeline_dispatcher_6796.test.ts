// @vitest-environment node
/**
 * Issue #6796 (SupraFlo R2 parity slice A1) — the Worker-side
 * pipeline dispatcher.
 *
 * The MCP/API control plane reaches the pipeline through a
 * Worker-side dispatcher, not the ScheduledAgent DO stub:
 * - getPipelineDispatcher(env) builds a dispatcher over the
 *   Worker context (no agentCtx, no DO storage);
 * - non-feed runs dispatch to workflow residency (R2) by
 *   default; PIPELINE_JOB_RESIDENCY=host opts a run back onto
 *   the host control over the same D1 stores;
 * - the completion intake runs Worker-side too: a feed
 *   completion fires the enrich hand-off without the DO's
 *   completion log (the log is DO storage; the Worker intake
 *   never writes it);
 * - tests inject a control / workflow seams through the
 *   PIPELINE_DISPATCHER_SEAMS env seam (never set in
 *   production).
 */
import { describe, expect, it } from "vitest";
import {
  handlePipelineCompletion,
  runPipelineJob,
  type PipelineCompletionNote,
  type ScheduledTasksPipelineDeps,
} from "../src/agents/scheduledTasksPipeline";
import { getPipelineDispatcher } from "../src/agents/pipelineDispatcher";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";

const CHAIN_ID = "pipe:yahoo-nasdaq100-quotes";
const ENRICH_ID = "yahoo-nasdaq100-quotes-enrich";

function workerEnv(env: Record<string, unknown> = {}): Env {
  const d1 = new MockD1Database();
  return { AGENT_DB: d1 as unknown as Env["AGENT_DB"], ...env } as Env;
}

function feedCompletion(): PipelineCompletionNote {
  return {
    jobId: "yahoo-nasdaq100-quotes",
    runId: "feed-run-1",
    state: "completed",
    artifactKeys: ["feed-datasets/yahoo/quotes/a"],
    at: "2026-11-07T12:00:00.000Z",
  };
}

describe("the Worker-side pipeline dispatcher (#6796)", () => {
  it("runs a non-feed job to workflow residency by default", async () => {
    const starts: Array<{ jobId: string; opts: Record<string, unknown> }> = [];
    const env = workerEnv({
      PIPELINE_DISPATCHER_SEAMS: {
        startWorkflow: async (jobId: string, opts: Record<string, unknown>) => {
          starts.push({ jobId, opts: { ...opts } });
          return { instanceId: "wf-chain-1" };
        },
        workflowStatus: async () => ({
          status: "complete",
          output: { runId: "run-1", state: "completed" },
        }),
      },
    });
    const dispatcher = getPipelineDispatcher(env);
    const outcome = await dispatcher.runPipelineJob(CHAIN_ID, { trigger: "manual" });
    expect(outcome).toEqual({ jobId: CHAIN_ID, runId: "run-1", state: "completed" });
    expect(starts).toHaveLength(1);
    expect(starts[0]!.jobId).toBe(CHAIN_ID);
    expect(starts[0]!.opts.trigger).toBe("manual");
    expect(starts[0]!.opts.operation).toBe("run");
  });

  it("runs a non-feed job on the host control when PIPELINE_JOB_RESIDENCY=host", async () => {
    const env = workerEnv({ PIPELINE_JOB_RESIDENCY: "host" });
    const dispatcher = getPipelineDispatcher(env);
    const outcome = await dispatcher.runPipelineJob(CHAIN_ID, { trigger: "manual" });
    expect(outcome.jobId).toBe(CHAIN_ID);
    expect(outcome.runId).toBeTruthy();
    // D1 is bound but no R2 capture bucket is, so the chain's
    // first stage refuses BY NAME — the chain halts at feed.
    expect(outcome.state).toBe("failed");
    expect(outcome.error ?? "").toContain("FEED_JOB_NOT_CONFIGURED");
  });

  it("reads one job's status view without the DO", async () => {
    const dispatcher = getPipelineDispatcher(workerEnv());
    const view = await dispatcher.getPipelineJobStatus(CHAIN_ID);
    expect(view.definition.jobId).toBe(CHAIN_ID);
    expect(view.instance?.state).toBe("idle");
  });

  it("lists the feed surface statuses without the DO", async () => {
    const dispatcher = getPipelineDispatcher(workerEnv());
    const views = await dispatcher.listFeedJobSurfaceStatuses();
    expect(views).toHaveLength(28); // #6799: 26 feed jobs + 2 group universe jobs (nasdaq -> 3 groups)
    expect(views[0]!.jobId).toBe("yahoo-nasdaq100-quotes");
  });

  it("runs a chain stage to workflow residency by default", async () => {
    const starts: Array<{ jobId: string; opts: Record<string, unknown> }> = [];
    const env = workerEnv({
      PIPELINE_DISPATCHER_SEAMS: {
        startWorkflow: async (jobId: string, opts: Record<string, unknown>) => {
          starts.push({ jobId, opts: { ...opts } });
          return { instanceId: "wf-stage-1" };
        },
        workflowStatus: async () => ({
          status: "complete",
          output: { runId: "run-2", state: "completed" },
        }),
      },
    });
    const dispatcher = getPipelineDispatcher(env);
    const outcome = await dispatcher.runPipelineStage(CHAIN_ID, {
      nodePath: "0/0/0/0",
      trigger: "manual",
    });
    expect(outcome).toEqual({ jobId: CHAIN_ID, runId: "run-2", state: "completed" });
    expect(starts[0]!.opts.operation).toBe("run");
    expect(starts[0]!.opts.scopePath).toBe("0/0/0/0");
  });

  it("the Worker-side completion intake fires the enrich hand-off without the DO log", async () => {
    const starts: string[] = [];
    const ctx: ScheduledTasksPipelineDeps = {
      env: workerEnv(),
      startWorkflow: async (jobId) => {
        starts.push(jobId);
        return { instanceId: "wf-enrich-1" };
      },
    };
    // No agentCtx: a Worker-side context has no DO storage, so
    // the intake skips the DO completion log and still fires
    // the hand-offs.
    await handlePipelineCompletion(undefined, undefined, ctx, feedCompletion());
    expect(starts).toEqual([ENRICH_ID]);
  });

  it("runPipelineJob dispatches a non-feed job to workflow residency by default", async () => {
    const starts: string[] = [];
    const ctx: ScheduledTasksPipelineDeps = {
      env: workerEnv(),
      startWorkflow: async (jobId) => {
        starts.push(jobId);
        return { instanceId: "wf-run-1" };
      },
      workflowStatus: async () => ({
        status: "complete",
        output: { runId: "run-3", state: "completed" },
      }),
    };
    const outcome = await runPipelineJob(undefined, undefined, ctx, CHAIN_ID, { trigger: "manual" });
    expect(outcome).toEqual({ jobId: CHAIN_ID, runId: "run-3", state: "completed" });
    expect(starts).toEqual([CHAIN_ID]);
  });
});
