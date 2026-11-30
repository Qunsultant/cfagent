import { describe, expect, it, vi } from "vitest";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import { jobRunRecorderFromStore } from "../src/services/jobPipelineEngine";
import {
  ANALYZE_OODA_STEP,
  createDefaultResearchStepDeps,
} from "../src/services/researchPipelineJobs";
import { createPipelineStepRegistry } from "../src/services/enrichPipelineJobs";
import { executeAgentComposedResearchViaDoor } from "../src/agents/orchestrator/meshResearchDoor.deprecated";
import {
  dispatchResearchEngineRun,
  executeResearchStageControl,
} from "../src/workflows/researchScreenEngine";
import { handleScreenerResearchRoutes } from "../src/agents/routes/screenerResearch";
import { MockD1Database } from "./mock-d1";

describe("Issue #5287 — Real researchDeps wiring & stub-unreachable pins", () => {
  it("refuses createDefaultResearchStepDeps stub execution unless allowTestStub or real runOodaAnalysis is provided", async () => {
    const prodRegistry = createPipelineStepRegistry(
      {} as never,
      {} as never,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      createDefaultResearchStepDeps(),
    );
    await expect(
      prodRegistry.resolve(ANALYZE_OODA_STEP)({
        jobId: "research:prod-guard-1",
        runId: "r-1",
        nodePath: "2",
        kind: "analyze",
        stepIndex: 0,
        item: null,
        itemIndex: null,
        items: [],
        shardKey: null,
        params: { runId: "prod-guard-1", userLogin: "alice", trigger: "manual" },
        input: null,
        now: new Date().toISOString(),
      }),
    ).rejects.toThrow("FAILURE_RESEARCH_DEPS_MISSING");
  });

  it("refuses executeResearchStageControl execution ops without researchDeps when allowTestStub is false", async () => {
    await expect(
      executeResearchStageControl({
        runId: "no-deps-1",
        stageId: "analyze",
        op: "rerun",
        userLogin: "alice",
        allowTestStub: false,
      }),
    ).rejects.toThrow("FAILURE_RESEARCH_DEPS_MISSING");
  });

  it("wires real researchDeps through POST /research/runs/:runId/stages/:stageId and executeAgentComposedResearchViaDoor", async () => {
    const runResearchAndPublish = vi.fn(async () => ({ success: true, reportId: "rep-5287" }));
    // Issue #6926 — the stage control never defines a run: the run
    // must be dispatched first, into the SAME D1 the route reads
    // (ctx.env.AGENT_DB; the route's sql resolver is undefined in
    // this ctx, so D1 is the store). The dispatch's feed/enrich
    // legs are stubs; the analyze leg is the mocked publish entry.
    const mockD1 = new MockD1Database();
    await dispatchResearchEngineRun({
      runId: "r-5287",
      userLogin: "alice",
      trigger: "manual",
      d1: mockD1 as never,
      env: { AGENT_DB: mockD1 } as unknown as Record<string, string | undefined>,
      researchDeps: {
        runFeedStage: async (input: { runId: string }) => ({
          runId: input.runId,
          asOf: new Date().toISOString(),
          regime: null,
          universe: "NASDAQ100",
          universeError: null,
          symbols: ["AAPL"],
          quotes: [],
          universeSize: 1,
          quotesRetrieved: 0,
        }),
        runEnrichStage: async () => ({ bySymbol: {}, quotes: [] }),
      },
      execute: async (runCtx) =>
        runResearchAndPublish("manual", "alice", { runId: runCtx.runId }),
    });
    const ctx = {
      getScreenerAgent: vi.fn(),
      getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "alice" })),
      getResearchAgent: vi.fn(() => null),
      runResearchAndPublish,
      getOrm: vi.fn(() => undefined),
      env: { AGENT_DB: mockD1 },
      readSettingRaw: vi.fn(() => null),
      writeSetting: vi.fn(),
    } as any;

    const res = await handleScreenerResearchRoutes(
      new Request("https://agent.internal/research/runs/r-5287/stages/analyze", {
        method: "POST",
        headers: { "content-type": "application/json", "x-user-login": "alice" },
        body: JSON.stringify({ op: "run" }),
      }),
      new URL("https://agent.internal/research/runs/r-5287/stages/analyze"),
      "/research/runs/r-5287/stages/analyze",
      "alice",
      ctx,
    );
    expect((res as Response).status).toBe(200);
    // Issue #5911 — the stage's run id is the publish entry's run id.
    expect(runResearchAndPublish).toHaveBeenCalledWith("manual", "alice", { runId: "r-5287" });

    const stores = createInMemoryJobPipelineStores();
    const runRecorder = jobRunRecorderFromStore(new InMemoryJobRunRecordStore());
    const oodaSpy = vi.fn(async () => ({ success: true, doorRealDeps: true }));
    const composed = await executeAgentComposedResearchViaDoor({
      actingLogin: "alice",
      runId: "door-comp-5287",
      stages: ["analyze"],
      stores,
      runRecorder,
      researchDeps: { runOodaAnalysis: oodaSpy },
    });
    expect(composed.mode).toBe("agent_composed");
    expect(oodaSpy).toHaveBeenCalledTimes(1);
  });
});
