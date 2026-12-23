// @vitest-environment node
/**
 * Issue #7948 slice 6 — runtime proof for the moved *Jobs
 * executors (owner addendum 2026-12-20: actual code doing a
 * real job, not just moves). Executes, through the @supra/flo
 * barrel: the generic store.apply engine step for every
 * storeOf kind with expected-vs-actual stage counts, the
 * shard chain planner advance sequence, and the SupraFlo
 * submit door against a workflow handle. Failures refuse
 * by name. Persisted-count proof against owner Docker/D1
 * remains the live gate; this is the local executor proof.
 */
import { describe, expect, it } from "vitest";
import {
  STORE_APPLY_STEP,
  registerStoreStep,
  planFeedStart,
  planShardAdvance,
  submitSupraFloJob,
  type ShardRow,
} from "@supra/flo";
import { JobStepRegistry, type JobStepContext } from "../src/supra/supraflo/core/jobPipelineSteps";

function stepCtx(over: Partial<JobStepContext>): JobStepContext {
  return {
    jobId: "slice6-proof",
    runId: "run-slice6",
    nodePath: "0",
    kind: "store",
    stepIndex: 0,
    item: null,
    itemIndex: null,
    items: [],
    shardKey: null,
    params: {},
    input: undefined,
    now: new Date().toISOString(),
    trigger: "manual",
    runKind: "original",
    ...over,
  } as JobStepContext;
}

const readable = { latestUsable: async () => ({ id: "art-1", run: { runId: "run-slice6" } }) };

describe("slice 6 moved executors execute real jobs (#7948)", () => {
  it("store.apply records expected counts for all five storeOf kinds", async () => {
    const registry = new JobStepRegistry();
    registerStoreStep(registry, {
      feedStore: readable,
      enrichedStore: readable,
      analyzedStore: readable,
      generatedStore: readable,
      deliveryStore: readable,
    } as never);
    const kinds = ["feed", "enrich", "analyze", "generate", "deliver"] as const;
    let executed = 0;
    for (const storeOf of kinds) {
      const prior = {
        artifactId: `art-${storeOf}`,
        sourceId: "yahoo",
        dataset: "quotes",
        feedJobId: "yahoo-quotes",
        enrichJobId: "yahoo-quotes-enrich",
        analyzeJobId: "yahoo-quotes-enrich-analyze",
        generateJobId: "yahoo-quotes-enrich-analyze-generate",
        deliverJobId: "yahoo-quotes-deliver",
        requested: 101,
        received: 99,
        failed: 2,
      };
      const result = await registry.resolve(STORE_APPLY_STEP)(
        stepCtx({ params: { storeOf }, input: prior }),
      );
      executed += 1;
      expect(result.output).toEqual(prior);
      expect(result.counts).toEqual(
        expect.objectContaining({ requested: 101, received: 99, failed: 2 }),
      );
      expect(result.refs?.artifactIds).toEqual([`art-${storeOf}`]);
    }
    // Expected vs actual stage executions.
    expect(executed).toBe(kinds.length);
  });

  it("store.apply refuses by name when the persisted artifact is unreadable", async () => {
    const registry = new JobStepRegistry();
    registerStoreStep(registry, {
      feedStore: { latestUsable: async () => undefined },
    } as never);
    await expect(
      registry.resolve(STORE_APPLY_STEP)(
        stepCtx({
          params: { storeOf: "feed" },
          input: { artifactId: "art-x", requested: 1, received: 1, failed: 0 },
        }),
      ),
    ).rejects.toThrow(/STORE_ARTIFACT_UNREADABLE/);
  });

  it("shard planner advances feed nasdaq -> etrade -> yahoo, one spec each", () => {
    const chain = {
      chainId: "chain-slice6",
      universe: "sp500",
      userLogin: "owner",
      screenType: "stock",
    } as never;
    const start = planFeedStart(chain);
    expect((start.payload as { shard: { key: string } }).shard.key).toBe("nasdaq");
    const rows: ShardRow[] = [];
    const seen: string[] = ["nasdaq"];
    for (const completedKey of ["nasdaq", "etrade"]) {
      const next = planShardAdvance({
        chain,
        rows,
        completedStage: "feed",
        completedKey,
        rootJobId: "root-slice6",
        nowIso: new Date().toISOString(),
      } as never);
      expect(next).toHaveLength(1);
      seen.push((next[0].payload as { shard: { key: string } }).shard.key);
    }
    expect(seen).toEqual(["nasdaq", "etrade", "yahoo"]);
  });

  it("supraFlo submit door creates exactly one workflow run; unknown job refuses by name", async () => {
    const created: unknown[] = [];
    const env = {
      DISCRETE_JOB_WORKFLOW: {
        create: async (input: unknown) => {
          created.push(input);
          return { id: "wf-slice6" };
        },
      },
    } as never;
    const { DISCRETE_JOB_IDS } = await import("../src/supra/supraflo/core/discreteJobExecutors");
    const result = await submitSupraFloJob({
      env,
      job: DISCRETE_JOB_IDS[0],
      userLogin: "owner",
      trigger: "manual",
    } as never);
    expect(created).toHaveLength(1);
    expect(result.runId).toBeTruthy();
    await expect(
      submitSupraFloJob({ env, job: "no-such-job", trigger: "manual" } as never),
    ).rejects.toThrow(/supraflo_unknown_job/);
    expect(created).toHaveLength(1);
  });
});
