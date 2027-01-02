import { describe, expect, it, vi } from "vitest";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import { jobRunRecorderFromStore } from "../src/supra/supraflo/core/jobPipelineEngine";
import {
  ANALYZE_OODA_STEP,
  EVALUATE_APPLY_STEP,
  createDefaultResearchStepDeps,
} from "../src/supra/supraflo/adapters/researchPipelineJobs";
import { createPipelineStepRegistry } from "../src/supra/supraflo/adapters/enrichPipelineJobs";
import {
  dispatchResearchEngineRun,
  executeResearchStageControl,
} from "../src/workflows/researchScreenEngine";
import { resolveResearchJobConfig } from "../src/config/researchJobConfig";

describe("Issue #5237 — Nightly OODA J-stack engine cutover & view=ooda UX route", () => {
  it("executes analyze.ooda and evaluate.apply via JobPipelineControl.runJob and records observed stageVisibility", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const runRecorder = jobRunRecorderFromStore(runStore);

    const oodaSpy = vi.fn(async (ctx: { runId: string; userLogin: string; trigger: string }) => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return {
        success: true,
        runId: ctx.runId,
        userLogin: ctx.userLogin,
        trigger: ctx.trigger,
        recommendationsCount: 3,
      };
    });
    const evalSpy = vi.fn(async (ctx: { runId: string; userLogin: string }) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return {
        runId: ctx.runId,
        evaluatedAt: new Date().toISOString(),
        aggregates: { evaluated: 3, wins: 2, losses: 1 },
      };
    });

    const result = await dispatchResearchEngineRun({
      runId: "cutover-run-1",
      userLogin: "alice",
      trigger: "manual",
      stores,
      runRecorder,
      // Issue #7214 item 3 — the direct-rollback path is deleted: the
      // engine path is the only path, no flag is consulted.
      researchDeps: {
        runOodaAnalysis: oodaSpy,
        runEvaluateStage: evalSpy,
      },
      execute: async () => ({ shouldNotBeCalledDirect: true }),
    });

    expect(result.cutoverMode).toBe("engine");
    expect(result.engineJobId).toBe("research:cutover-run-1");
    expect(oodaSpy).toHaveBeenCalledTimes(1);
    expect(oodaSpy).toHaveBeenCalledWith(expect.objectContaining({
      runId: "cutover-run-1",
      userLogin: "alice",
      trigger: "manual",
      datasetAsOf: null,
      attempt: 1,
      stepName: "analyze.ooda",
      stepCount: 1,
      config: expect.any(Object),
    }));
    expect(evalSpy).toHaveBeenCalledTimes(1);
    expect(result.outcome).toMatchObject({
      success: true,
      runId: "cutover-run-1",
      recommendationsCount: 3,
    });

    // Verify engine persisted the job definition, instance, and run record
    const def = await stores.definitions.getDefinition("research:cutover-run-1");
    expect(def).not.toBeNull();
    const inst = await stores.instances.getInstance("research:cutover-run-1");
    expect(inst?.state).toBe("completed");
    const runs = runStore.listByJob("research:cutover-run-1", 10);
    expect(runs).toHaveLength(1);
    expect(runs[0].outcome).toBe("success");

    // Verify observed stageVisibility comes from the engine (analyze & evaluate recorded)
    const analyzeVis = result.stageVisibility.find((s) => s.stageId === "analyze");
    const evaluateVis = result.stageVisibility.find((s) => s.stageId === "evaluate");
    expect(analyzeVis?.status).toBe("completed");
    expect(evaluateVis?.status).toBe("completed");
    expect(analyzeVis!.durationMs).toBeGreaterThanOrEqual(10);
    expect(evaluateVis!.durationMs).toBeGreaterThanOrEqual(5);
  });

  it("executes real stage control operations (status, run, rerun) against JobPipelineControl", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const runRecorder = jobRunRecorderFromStore(runStore);

    const oodaSpy = vi.fn(async () => ({ ok: true, pass: "initial" }));
    await dispatchResearchEngineRun({
      runId: "stage-ctrl-1",
      userLogin: "alice",
      trigger: "manual",
      stores,
      runRecorder,
      researchDeps: { runOodaAnalysis: oodaSpy },
      execute: async () => ({ ok: true }),
    });

    const statusRes = await executeResearchStageControl({
      runId: "stage-ctrl-1",
      stageId: "analyze",
      op: "status",
      userLogin: "alice",
      stores,
      runRecorder,
    });
    expect(statusRes.ok).toBe(true);
    expect(statusRes.jobState).toBe("completed");
    expect(statusRes.stage?.kind).toBe("analyze");

    const rerunRes = await executeResearchStageControl({
      runId: "stage-ctrl-1",
      stageId: "analyze",
      op: "rerun",
      userLogin: "alice",
      stores,
      runRecorder,
      researchDeps: { runOodaAnalysis: oodaSpy },
    });
    expect(rerunRes.ok).toBe(true);
    expect(oodaSpy).toHaveBeenCalledTimes(2);
    expect(rerunRes.jobState).toBe("completed");
  });

  it("wires research steps into createPipelineStepRegistry via createDefaultResearchStepDeps", () => {
    const registry = createPipelineStepRegistry(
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
    expect(registry.has(ANALYZE_OODA_STEP)).toBe(true);
    expect(registry.has(EVALUATE_APPLY_STEP)).toBe(true);
  });

  it("defaults storageMode to durable and honors RESEARCH_STORAGE_MODE=in-memory (#5273)", async () => {
    expect(resolveResearchJobConfig().storageMode).toBe("durable");
    expect(resolveResearchJobConfig({ RESEARCH_STORAGE_MODE: "in-memory" }).storageMode).toBe(
      "in-memory",
    );

    const res = await dispatchResearchEngineRun({
      runId: "storage-mode-1",
      userLogin: "alice",
      trigger: "manual",
      sql: {} as never,
      env: { RESEARCH_STORAGE_MODE: "in-memory" },
      execute: async () => ({ success: true }),
    });
    expect(res.storageMode).toBe("in-memory");
    expect(res.outcome).toEqual({ success: true });
  });
});

describe("Issue #7214 item 9 — copilot/autopilot dispatch through the one dispatch", () => {
  it("records runTrigger 'copilot' on the run and keeps stage params manual", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const runRecorder = jobRunRecorderFromStore(runStore);

    const oodaSpy = vi.fn(async (ctx: { runId: string; userLogin: string; trigger: string }) => ({
      success: true,
      runId: ctx.runId,
      userLogin: ctx.userLogin,
      trigger: ctx.trigger,
    }));
    const result = await dispatchResearchEngineRun({
      runId: "copilot-run-1",
      userLogin: "alice",
      trigger: "copilot",
      stores,
      runRecorder,
      researchDeps: { runOodaAnalysis: oodaSpy },
      execute: async () => ({ shouldNotBeCalledDirect: true }),
    });

    expect(result.cutoverMode).toBe("engine");
    expect(result.trigger).toBe("copilot");
    // The stage params keep the research job's two-valued trigger: a
    // copilot dispatch is manual as far as the stages are concerned.
    expect(oodaSpy).toHaveBeenCalledWith(expect.objectContaining({
      runId: "copilot-run-1",
      userLogin: "alice",
      trigger: "manual",
      datasetAsOf: null,
      attempt: 1,
      stepName: "analyze.ooda",
      stepCount: 1,
      config: expect.any(Object),
    }));
    const inst = await stores.instances.getInstance("research:copilot-run-1");
    expect(inst?.runTrigger).toBe("copilot");
    const runs = runStore.listByJob("research:copilot-run-1", 10);
    expect(runs).toHaveLength(1);
    expect(runs[0].triggeredBy).toBe("copilot");
  });

  it("records runTrigger 'autopilot' on the run", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const runRecorder = jobRunRecorderFromStore(runStore);

    const result = await dispatchResearchEngineRun({
      runId: "autopilot-run-1",
      userLogin: "alice",
      trigger: "autopilot",
      stores,
      runRecorder,
      researchDeps: {
        runOodaAnalysis: vi.fn(async () => ({ success: true })),
      },
      execute: async () => ({ shouldNotBeCalledDirect: true }),
    });

    expect(result.cutoverMode).toBe("engine");
    expect(result.trigger).toBe("autopilot");
    const inst = await stores.instances.getInstance("research:autopilot-run-1");
    expect(inst?.runTrigger).toBe("autopilot");
    const runs = runStore.listByJob("research:autopilot-run-1", 10);
    expect(runs).toHaveLength(1);
    expect(runs[0].triggeredBy).toBe("autopilot");
  });

  it("the MCP run_research_job command accepts the copilot/autopilot modes and rejects unknown ones", async () => {
    const { RunResearchJobCommand } = await import("../src/mcps/openaimp/researchJobCommands");
    const schema = new RunResearchJobCommand().zodSchema;
    expect(schema.parse({ trigger: "copilot" }).trigger).toBe("copilot");
    expect(schema.parse({ trigger: "autopilot" }).trigger).toBe("autopilot");
    expect(schema.parse({ trigger: "triggered" }).trigger).toBe("triggered");
    expect(() => schema.parse({ trigger: "bogus" })).toThrow();
  });
});
