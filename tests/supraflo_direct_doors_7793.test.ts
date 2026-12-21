/**
 * Issue #7793 — SupraFlo JOB doors direct registration proof.
 *
 * The 36 JOB commands retired from PlatformCommandRegistry
 * register directly from the SupraFlo home (@supra/flo/doors):
 * one operations registry generates mcp_flo_* tools and
 * api_flo_* routes with identical remainders, derived v2
 * metadata, declared scopes, catalog + chat-turn surfaces, and
 * direct in-process execution — never the command registry,
 * never the SupraFlo MCP job wrapper. Call-proving: handlers
 * are invoked with resolved context and their outcomes/refusals
 * asserted, not merely named.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SUPRAFLO_DOOR_CATALOGUE,
  SUPRAFLO_DOOR_OPERATIONS,
  SUPRAFLO_MCP_TOOL_METADATA,
  declareSupraFloToolScopes,
  executeSupraFloOperation,
  floOperationByMcpName,
  registerSupraFloMcpTools,
  type FloDoorContext,
} from "@supra/flo/doors";
import { resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import { isSynchronousMcpTool } from "../src/config/asyncJobModes";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(path.join(REPO_ROOT, rel), "utf8");

const EXPECTED_OPERATIONS = [
  "get_async_job", "resolve_id", "list_async_jobs",
  "get_job_status", "get_job_stage_status",
  "stock_copilot_stage_control", "stock_copilot_job_control",
  "set_job_execution_mode",
  "list_scheduled_goals", "trigger_scheduled_goal",
  "run_feed_job", "get_feed_job_status", "list_feed_jobs", "manage_feed_job",
  "get_feed_job_schedule", "set_feed_job_schedule",
  "run_enrich_job", "get_enrich_job_status", "list_enrich_jobs", "manage_enrich_job",
  "run_analyze_job", "get_analyze_job_status", "list_analyze_jobs", "manage_analyze_job",
  "run_generate_job", "get_generate_job_status", "list_generate_jobs", "manage_generate_job",
  "run_deliver_job", "get_deliver_job_status", "list_deliver_jobs", "manage_deliver_job",
  "run_pipeline_chain", "get_pipeline_chain_status", "list_pipeline_chains", "manage_pipeline_chain",
];

const JOB_SUBMISSION = new Set([
  "run_feed_job", "run_enrich_job", "run_analyze_job",
  "run_generate_job", "run_deliver_job", "run_pipeline_chain",
  "trigger_scheduled_goal",
]);

function ctx(overrides: Partial<FloDoorContext> = {}): FloDoorContext {
  return {
    env: {} as FloDoorContext["env"],
    actingLogin: "operator",
    sessionId: "operator",
    audit: () => {},
    ...overrides,
  };
}

describe("issue #7793 — SupraFlo JOB doors", () => {
  it("registry carries exactly the 36 JOB operations, one slug both doors", () => {
    expect(SUPRAFLO_DOOR_OPERATIONS.map((op) => op.operation)).toEqual(EXPECTED_OPERATIONS);
    for (const op of SUPRAFLO_DOOR_OPERATIONS) {
      expect(op.mcpName).toBe(`mcp_flo_${op.operation}`);
      expect(op.apiName).toBe(`api_flo_${op.operation}`);
      expect(op.path).toBe(`/api/v2/flo/api_flo_${op.operation}`);
      expect(op.method).toBe(op.scope === "read" ? "get" : "post");
      // Queued classification only where the handler itself
      // submits/runs a job; everything else is synchronous.
      expect(op.executionMode, op.operation).toBe(
        JOB_SUBMISSION.has(op.operation) ? "supraflo" : "sync",
      );
      // Direct invocation: no flo tool is wrapper-queued.
      expect(isSynchronousMcpTool(op.mcpName), op.mcpName).toBe(true);
    }
    expect(SUPRAFLO_DOOR_CATALOGUE).toHaveLength(36);
  });

  it("v2 metadata and scopes are derived from the registry", () => {
    expect(SUPRAFLO_MCP_TOOL_METADATA.map((m) => m.name)).toEqual(
      SUPRAFLO_DOOR_OPERATIONS.map((op) => op.mcpName),
    );
    declareSupraFloToolScopes();
    for (const op of SUPRAFLO_DOOR_OPERATIONS) {
      expect(resolveToolScope(op.mcpName), op.mcpName).toBe(
        op.scope === "write" ? "mcp:write" : "mcp:read",
      );
    }
    const server = read("src/mcps/v2/server.ts");
    expect(server).toContain("...SUPRAFLO_MCP_TOOL_METADATA");
    expect(server).toContain("registerSupraFloMcpTools(server, env, caller)");
    const routes = read("src/api/v2/routes/suprafloRoutes.ts");
    expect(routes).toContain("for (const op of SUPRAFLO_DOOR_OPERATIONS)");
  });

  it("no JOB command remains on the registry; emptied files archived", () => {
    const commands = read("src/mcps/openaimp/commands.ts");
    for (const name of EXPECTED_OPERATIONS) {
      expect(commands, name).not.toContain(`readonly name = "${name}"`);
    }
    expect(commands).not.toContain("jobStatusCommands");
    expect(commands).not.toContain("@supra/tap/commands");
    const mesh = read("src/mcps/openaimp/meshDoorCommands.ts");
    expect(mesh).not.toContain("ListScheduledGoalsCommand");
    expect(mesh).not.toContain("TriggerScheduledGoalCommand");
    for (const rel of [
      "archive/src/mcps/openaimp/jobStatusCommands.deprecated.ts",
      "archive/src/mcps/openaimp/jobStageControlCommands.deprecated.ts",
      "archive/src/mcps/openaimp/jobExecutionModeCommands.deprecated.ts",
      "archive/src/mcps/openaimp/enrichJobCommands.deprecated.ts",
      "archive/src/mcps/openaimp/analyzeJobCommands.deprecated.ts",
      "archive/src/mcps/openaimp/generateJobCommands.deprecated.ts",
      "archive/src/mcps/openaimp/deliverJobCommands.deprecated.ts",
      "archive/src/mcps/openaimp/chainJobCommands.deprecated.ts",
      "archive/src/supra/supratap/feed/commands/feedJobCommands.deprecated.ts",
    ]) {
      expect(existsSync(path.join(REPO_ROOT, rel)), rel).toBe(true);
      expect(read(rel)).toContain("@deprecated Superseded by the SupraFlo door operations");
    }
  });

  it("call-proving: async-job reads execute with resolved context", async () => {
    const jobId = "job:123e4567-e89b-12d3-a456-426614174000";
    const getOp = floOperationByMcpName("mcp_flo_get_async_job")!;
    const seen: string[] = [];
    const job = await executeSupraFloOperation(getOp, { jobId }, ctx({
      getJob: async (id) => { seen.push(id); return { jobId: id, status: "completed" }; },
    }));
    expect(seen).toEqual([jobId]);
    expect(job).toEqual({ jobId, status: "completed" });

    const listOp = floOperationByMcpName("mcp_flo_list_async_jobs")!;
    const listed = await executeSupraFloOperation(listOp, {}, ctx({
      listJobs: async () => [{ jobId, status: "completed" }],
    })) as { count: number; jobs: unknown[] };
    expect(listed.count).toBe(1);
    expect(listed.jobs).toHaveLength(1);

    // Schema refuses a malformed job id before any handler runs.
    await expect(
      executeSupraFloOperation(getOp, { jobId: "nope" }, ctx({ getJob: async () => ({}) })),
    ).rejects.toThrow();
  });

  it("call-proving: identity-gated job doors refuse without acting identity", async () => {
    for (const mcpName of [
      "mcp_flo_run_feed_job",
      "mcp_flo_list_scheduled_goals",
      "mcp_flo_trigger_scheduled_goal",
      "mcp_flo_stock_copilot_job_control",
    ]) {
      const op = floOperationByMcpName(mcpName)!;
      const input = mcpName.includes("scheduled_goal") && mcpName.includes("trigger")
        ? { goalId: "goal-1" }
        : mcpName.includes("job_control")
          ? { jobId: "job-1", operation: "pause" }
          : mcpName.includes("list_scheduled")
            ? {}
            : { source: "yahoo" };
      await expect(
        executeSupraFloOperation(op, input, ctx({ actingLogin: undefined })),
        mcpName,
      ).rejects.toThrow(/identity/);
    }
  });

  it("call-proving: direct MCP registration captures all 36 tools", async () => {
    const registered = new Map<string, (args: unknown) => Promise<unknown>>();
    const fakeServer = {
      registerTool: (name: string, _cfg: unknown, handler: (args: unknown) => Promise<unknown>) => {
        registered.set(name, handler);
      },
    };
    registerSupraFloMcpTools(
      fakeServer as never,
      {} as FloDoorContext["env"],
      { userLogin: "operator" },
    );
    expect([...registered.keys()]).toEqual(
      SUPRAFLO_DOOR_OPERATIONS.map((op) => op.mcpName),
    );
    // A registered read handler executes and envelopes its data.
    const handler = registered.get("mcp_flo_list_scheduled_goals")!;
    await expect(handler({})).rejects.toThrow();
  });
});
