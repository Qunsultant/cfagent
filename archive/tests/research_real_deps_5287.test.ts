/**
 * @deprecated (gitops section 22) — superseded by
 * the run_research_job MCP command / dispatchResearchEngineRun (Qunsultant/cfagent#8128, 6c-0 of #7466).
 * Zero production consumers; retained path-mirrored for audit only.
 * Archived with its surface; not run.
 * Do not import.
 */
import { describe, expect, it, vi } from "vitest";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
} from "../src/services/jobPipelineEngine";
import { JobStepRegistry } from "../src/services/jobPipelineSteps";
import {
  ANALYZE_OODA_STEP,
  createDefaultResearchStepDeps,
} from "../src/services/researchPipelineJobs";
import { buildResearchJobDefinition } from "../src/services/researchPipelineJobs";
import { createPipelineStepRegistry } from "../src/services/enrichPipelineJobs";
import {
  dispatchResearchEngineRun,
  executeResearchStageControl,
} from "../src/workflows/researchScreenEngine";
import { handleScreenerResearchRoutes } from "../src/server/routes/handlers/screenerResearch";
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

  it("wires real researchDeps through POST /research/runs/:runId/stages/:stageId and executeResearchStageControl", async () => {
    const runResearchAndPublish = vi.fn(async () => ({ success: true, reportId: "rep-5287" }));
    const composedStores = createInMemoryJobPipelineStores();
    const control = new JobPipelineControl({
      stores: composedStores,
      runRecorder: jobRunRecorderFromStore(new InMemoryJobRunRecordStore()),
      publisher: null,
      steps: new JobStepRegistry(),
    });
    await control.defineJob(
      buildResearchJobDefinition("r-5287", {
        userLogin: "alice",
        trigger: "manual",
      }),
    );
    const ctx = {
      getScreenerDoors: vi.fn(),
      getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "alice" })),
      getResearchAgent: vi.fn(() => null),
      runResearchAndPublish,
      getOrm: vi.fn(() => undefined),
      env: { AGENT_DB: new MockD1Database() },
      readSettingRaw: vi.fn(() => null),
      writeSetting: vi.fn(),
      stores: composedStores,
    } as any;

    const res = await handleScreenerResearchRoutes(undefined, undefined, ctx, new Request("https://agent.internal/research/runs/r-5287/stages/analyze", {
        method: "POST",
        headers: { "content-type": "application/json", "x-user-login": "alice" },
        body: JSON.stringify({ op: "run" }),
      }), new URL("https://agent.internal/research/runs/r-5287/stages/analyze"), "/research/runs/r-5287/stages/analyze", "alice");
    expect((res as Response).status).toBe(200);
    // Issue #5911 — the stage's run id is the publish entry's run id.
    expect(runResearchAndPublish).toHaveBeenCalledWith("manual", "alice", { runId: "r-5287" });

    const doorStores = createInMemoryJobPipelineStores();
    const doorRunRecorder = jobRunRecorderFromStore(new InMemoryJobRunRecordStore());
    const doorControl = new JobPipelineControl({
      stores: doorStores,
      runRecorder: doorRunRecorder,
      publisher: null,
      steps: new JobStepRegistry(),
    });
    await doorControl.defineJob(
      buildResearchJobDefinition("door-comp-5287", {
        userLogin: "alice",
        trigger: "manual",
      }),
    );
    const oodaSpy = vi.fn(async () => ({ success: true, doorRealDeps: true }));
    // Deprecated-archive-all (domain C): the retired mesh door is
    // archived; the per-stage control successor is exercised
    // directly with the same real researchDeps threading.
    const composed = await executeResearchStageControl({
      userLogin: "alice",
      runId: "door-comp-5287",
      stageId: "analyze",
      op: "run",
      stores: doorStores,
      runRecorder: doorRunRecorder,
      researchDeps: { runOodaAnalysis: oodaSpy },
    });
    expect(composed.engineJobId).toBe("research:door-comp-5287");
    expect(composed.stage?.kind).toBe("analyze");
    expect(oodaSpy).toHaveBeenCalledTimes(1);
  });
});
