/**
 * @deprecated (gitops section 22) — superseded by
 * the run_research_job MCP command / dispatchResearchEngineRun (Qunsultant/cfagent#8128, 6c-0 of #7466).
 * Zero production consumers; retained path-mirrored for audit only.
 * Archived with its surface; not run.
 * Do not import.
 */
import { describe, expect, it } from "vitest";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import { jobRunRecorderFromStore } from "../src/supra/supraflo/core/jobPipelineEngine";
import { runDeterministicResearchViaGateway } from "../archive/src/agents/orchestrator/meshResearchGateway.deprecated";
import { RunResearchJobCommand } from "../src/mcps/openaimp/researchJobCommands";
import {
  dispatchResearchEngineRun,
  executeResearchStageControl,
} from "../src/workflows/researchScreenEngine";

describe("Issue #5286 — Gateway + MCP research dispatch/control on durable stores", () => {
  it("persists gateway-dispatched research:<runId> on shared stores so stage control observes completed state instead of idle", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const runRecorder = jobRunRecorderFromStore(runStore);

    const gatewayRes = await runDeterministicResearchViaGateway({
      actingLogin: "alice",
      trigger: "manual",
      runId: "gateway-durable-1",
      stores,
      runRecorder,
    });

    expect(gatewayRes.skipped).toBe(false);
    expect(gatewayRes.storageMode).toBe("durable");
    expect(gatewayRes.ephemeralFallback).toBe(false);

    const statusRes = await executeResearchStageControl({
      runId: "gateway-durable-1",
      stageId: "analyze",
      op: "status",
      userLogin: "alice",
      stores,
      runRecorder,
    });

    expect(statusRes.storageMode).toBe("durable");
    expect(statusRes.ephemeralFallback).toBe(false);
    expect(statusRes.jobState).toBe("completed");
    expect(statusRes.stage?.kind).toBe("analyze");
  });

  it("surfaces a named ephemeralFallback state when no durable store is reachable", async () => {
    const res = await dispatchResearchEngineRun({
      runId: "ephemeral-1",
      userLogin: "alice",
      trigger: "manual",
      execute: async () => ({ ok: true }),
    });
    expect(res.storageMode).toBe("in-memory");
    expect(res.ephemeralFallback).toBe(true);
    expect(res.ephemeralReason).toBe("no_durable_store_reachable");

    const cmd = new RunResearchJobCommand();
    const mcpRes = (await cmd.execute(
      { trigger: "manual", runId: "mcp-ephemeral-1" },
      { actingLogin: () => "alice", audit: () => {}, env: {} } as any,
    )) as Record<string, unknown>;
    expect(mcpRes.engineJobId).toBe("research:mcp-ephemeral-1");
  });
});
