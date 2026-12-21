import { describe, expect, it } from "vitest";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import {
  DefinePipelineChainCommand,
  RunResearchJobCommand,
  SUPRARSI_DOOR_OPERATIONS,
} from "@supra/rsi";
import { codedMessage } from "../src/outcomes/outcomeAspects";
import { MockD1Database } from "./mock-d1";

describe("Issue #5117 (Sub-issue 5 of #5109) — Research MCP Endpoints", () => {
  it("registers run_research_job and define_pipeline_chain as direct SupraRSI doors (#7793)", () => {
    const names = SUPRARSI_DOOR_OPERATIONS.map((op) => op.mcpName);
    expect(names).toContain("mcp_rsi_run_research_job");
    expect(names).toContain("mcp_rsi_define_pipeline_chain");
    expect(McpToolFactory.getTool("run_research_job")).toBeUndefined();
    expect(McpToolFactory.getTool("define_pipeline_chain")).toBeUndefined();
  });

  it("executes run_research_job (full run & per-stage) and define_pipeline_chain with acting identity", async () => {
    const runCmd = new RunResearchJobCommand();
    // Issue #6926 — stage control never defines a run: the MCP
    // flow dispatches first (a real dispatch target + the SAME D1
    // the stage control reads, so the recorded definition persists
    // across the two calls), then controls a stage of the run that
    // already exists. A per-stage op on a never-dispatched runId
    // refuses by name instead of rebuilding a default definition.
    const mockD1 = new MockD1Database();
    const ctx = {
      actingLogin: () => "trader@example.com",
      audit: () => {},
      env: { AGENT_DB: mockD1 },
      researchDispatch: {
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
        execute: async () => ({ ok: true }),
      },
    } as any;

    // The full run dispatches for real (op "run", no stageId):
    // the receipt names the run id and its job id.
    const full = await runCmd.execute({ trigger: "manual", runId: "r-mcp-1", op: "run" }, ctx);
    expect((full as any).jobId).toBe("research:r-mcp-1");

    // The dispatch completes the evaluate stage, so the control op
    // for it is "rerun" (op "run" is for a stage that never ran).
    const stage = await runCmd.execute(
      { runId: "r-mcp-1", stageId: "evaluate", op: "rerun" },
      ctx,
    );
    expect(stage).toMatchObject({
      ok: true,
      engineJobId: "research:r-mcp-1",
      stageId: "evaluate",
      op: "rerun",
    });

    await expect(
      runCmd.execute({ trigger: "manual" }, { actingLogin: () => undefined, audit: () => {}, env: {} } as any),
    ).rejects.toThrow(codedMessage("FAILURE_RESEARCH_OWNER_MISSING"));

    const defineCmd = new DefinePipelineChainCommand();
    const defined = await defineCmd.execute(
      {
        jobId: "research-custom-chain",
        stages: ["feed", "enrich", "analyze", "generate", "deliver", "evaluate"],
      },
      ctx,
    );
    expect(defined).toMatchObject({
      ok: true,
      jobId: "research-custom-chain",
      owner: "trader@example.com",
    });
  });
});
