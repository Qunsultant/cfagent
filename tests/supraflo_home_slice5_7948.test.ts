/**
 * Slice 5 (#7948): orchestrator/pipeline/workflows SupraFlo-owned code
 * lives in the capability home; legacy stubs archived. Runtime proof:
 * the moved pipeline executor runs a real 4-stage job
 * (feed -> enrich -> analyze -> store) with a named failure and a
 * resume, expected-vs-actual counts asserted exactly.
 */
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { executePipeline, MemoryPipelineLedger } from "../src/supra/supraflo/core/pipeline";
import { assertWorkflowCatalog, listWorkflows } from "../src/supra/supraflo/core/workflowCatalog";
import { envStrings } from "../src/supra/supraflo/core/envStrings";

const MOVED: Array<[string, string]> = [
  ["src/agents/pipeline.ts", "src/supra/supraflo/core/pipeline.ts"],
  ["src/agents/scheduledTasksPipeline.ts", "src/supra/supraflo/core/scheduledTasksPipeline.ts"],
  ["src/agents/pipelineDispatcher.ts", "src/supra/supraflo/core/pipelineDispatcher.ts"],
  [
    "src/agents/scheduledTasksPipelineDoors.ts",
    "src/supra/supraflo/doors/scheduledTasksPipelineDoors.ts",
  ],
  ["src/services/pipelineTick.ts", "src/supra/supraflo/doors/pipelineTick.ts"],
  [
    "src/supra/supraflo/workflows/cfWorkflowAdapter.ts",
    "src/supra/supraflo/adapters/cfWorkflowAdapter.ts",
  ],
  [
    "src/supra/supraflo/workflows/inMemoryWorkflowAdapter.ts",
    "src/supra/supraflo/adapters/inMemoryWorkflowAdapter.ts",
  ],
  [
    "src/supra/supraflo/workflows/createWorkflowPorts.ts",
    "src/supra/supraflo/adapters/createWorkflowPorts.ts",
  ],
  [
    "src/supra/supraflo/workflows/workflowInstanceSeam.ts",
    "src/supra/supraflo/adapters/workflowInstanceSeam.ts",
  ],
  ["src/agents/orchestrator/runBridge.ts", "src/supra/supraflo/adapters/runBridge.ts"],
  ["src/supra/supraflo/workflows/workflowPorts.ts", "src/supra/supraflo/ports/workflowPorts.ts"],
  [
    "src/supra/supraflo/workflows/workflowEventWait.ts",
    "src/supra/supraflo/ports/workflowEventWait.ts",
  ],
  [
    "src/supra/supraflo/workflows/workflowCommandEnvelope.ts",
    "src/supra/supraflo/ports/workflowCommandEnvelope.ts",
  ],
  ["src/supra/supraflo/workflows/legRegistry.ts", "src/supra/supraflo/ports/legRegistry.ts"],
  ["src/supra/supraflo/workflows/workflowCatalog.ts", "src/supra/supraflo/core/workflowCatalog.ts"],
  ["src/supra/supraflo/workflows/envStrings.ts", "src/supra/supraflo/core/envStrings.ts"],
  [
    "src/supra/supraflo/workflows/blocks/blockContract.ts",
    "src/supra/supraflo/core/blocks/blockContract.ts",
  ],
  [
    "src/supra/supraflo/workflows/blocks/contractStack.ts",
    "src/supra/supraflo/core/blocks/contractStack.ts",
  ],
  [
    "src/supra/supraflo/workflows/blocks/uniformExecution.ts",
    "src/supra/supraflo/core/blocks/uniformExecution.ts",
  ],
  ["src/supra/supraflo/workflows/blocks/plannerPort.ts", "src/supra/supraflo/ports/plannerPort.ts"],
  [
    "src/supra/supraflo/workflows/runLedgerQueueTransport.ts",
    "archive/src/workflows/runLedgerQueueTransport.deprecated.ts",
  ],
  [
    "src/agents/orchestrator/runLedgerReconcile.ts",
    "archive/src/agents/orchestrator/runLedgerReconcile.deprecated.ts",
  ],
];

describe("supraflo home slice5 #7948", () => {
  it("moved code lives in the home, old paths are gone (20 moved + 2 legacy archived)", () => {
    expect(MOVED).toHaveLength(22);
    for (const [oldPath, newPath] of MOVED) {
      expect(existsSync(newPath), newPath).toBe(true);
      expect(existsSync(oldPath), oldPath).toBe(false);
    }
  });

  it("runtime proof: 4-stage job, named failure, resume — expected vs actual counts", async () => {
    const ledger = new MemoryPipelineLedger();
    const executions: Record<string, number> = { feed: 0, enrich: 0, analyze: 0, store: 0 };
    let analyzeFails = true;
    const stageFns = {
      feed: async (ctx: { date: string; brief?: string }) => {
        executions.feed++;
        ctx.brief = "brief-7948";
        return { status: "completed" as const };
      },
      enrich: async () => {
        executions.enrich++;
        return { status: "completed" as const };
      },
      analyze: async () => {
        executions.analyze++;
        if (analyzeFails) throw new Error("slice5_injected_failure:analyze");
        return { status: "completed" as const };
      },
      store: async () => {
        executions.store++;
        return { status: "completed" as const };
      },
    };
    const run = () =>
      executePipeline({
        pipelineId: "slice5-proof",
        runKey: "slice5-proof:2026-12-21",
        date: "2026-12-21",
        stages: ["feed", "enrich", "analyze", "store"],
        stageFns,
        ledger,
        context: { date: "2026-12-21" },
      });

    const first = await run();
    // Expected: failed at analyze; feed/enrich/analyze ran once, store never.
    expect(first.status).toBe("failed");
    expect(first.stages.map((s) => `${s.name}:${s.status}`)).toEqual([
      "feed:completed",
      "enrich:completed",
      "analyze:failed",
    ]);
    expect(first.errors).toEqual(["stage analyze failed: slice5_injected_failure:analyze"]);
    expect(executions).toEqual({ feed: 1, enrich: 1, analyze: 1, store: 0 });

    analyzeFails = false;
    const resumed = await run();
    // Expected: resume re-runs only analyze+store; total executions 1/1/2/1 = 5,
    // 4 stages completed, ledger record completed with brief restored.
    expect(resumed.status).toBe("completed");
    expect(resumed.stages).toHaveLength(4);
    expect(resumed.stages.every((s) => s.status === "completed")).toBe(true);
    expect(executions).toEqual({ feed: 1, enrich: 1, analyze: 2, store: 1 });
    const record = await ledger.getRun("slice5-proof:2026-12-21");
    expect(record?.status).toBe("completed");
    expect(record?.brief).toBe("brief-7948");
    expect(Object.values(record?.stages ?? {})).toEqual([
      "completed",
      "completed",
      "completed",
      "completed",
    ]);
  });

  it("moved workflow catalogue validates and lists its 7 families", () => {
    assertWorkflowCatalog();
    expect(listWorkflows()).toHaveLength(7);
    expect(envStrings({ A: "1", B: 2 } as never)).toEqual({ A: "1" });
  });
});
