import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { declareToolScope, resolveToolScope } from "@supra/sec/authz/mcpPermissionPorts";
import type { Env } from "../../../types";
import {
  floOutputSchema,
  type FloDoorContext,
  type FloDoorOperation,
  type FloOutput,
} from "./operation";
import {
  getAsyncJobOperation,
  listAsyncJobsOperation,
  listScheduledGoalsOperation,
  resolveIdOperation,
  triggerScheduledGoalOperation,
} from "./asyncJobs";
import {
  getJobStageStatusOperation,
  getJobStatusOperation,
  setJobExecutionModeOperation,
  stockCopilotJobControlOperation,
  stockCopilotStageControlOperation,
} from "./jobControl";
import {
  getAnalyzeJobStatusOperation,
  getDeliverJobStatusOperation,
  getEnrichJobStatusOperation,
  getFeedJobScheduleOperation,
  getFeedJobStatusOperation,
  getGenerateJobStatusOperation,
  getPipelineChainStatusOperation,
  listAnalyzeJobsOperation,
  listDeliverJobsOperation,
  listEnrichJobsOperation,
  listFeedJobsOperation,
  listGenerateJobsOperation,
  listPipelineChainsOperation,
  manageAnalyzeJobOperation,
  manageDeliverJobOperation,
  manageEnrichJobOperation,
  manageFeedJobOperation,
  manageGenerateJobOperation,
  managePipelineChainOperation,
  runAnalyzeJobOperation,
  runDeliverJobOperation,
  runEnrichJobOperation,
  runFeedJobOperation,
  runGenerateJobOperation,
  runPipelineChainOperation,
  setFeedJobScheduleOperation,
} from "./pipelineJobs";

export {
  SUPRAFLO_SLUG,
  floApiNameFor,
  floMcpNameFor,
  floOutputSchema,
  type FloDoorContext,
  type FloDoorOperation,
  type FloOutput,
} from "./operation";
export * from "./asyncJobs";
export * from "./jobControl";
export * from "./pipelineJobs";

/**
 * SupraFlo door registry (#7793) — the ONE array both generated
 * doors derive from: api_flo_<operation> routes
 * (src/api/v2/routes/suprafloRoutes.ts) and mcp_flo_<operation>
 * tools (registerSupraFloMcpTools, composed in
 * src/mcps/v2/server.ts). The openaimp catalog and the chat-turn
 * tool set derive from this same array, so no surface carries a
 * second list. These 36 operations are the JOB commands retired
 * from PlatformCommandRegistry in this slice; the registry pin
 * baseline drops by exactly this count.
 */
export const SUPRAFLO_DOOR_OPERATIONS: FloDoorOperation[] = [
  getAsyncJobOperation,
  resolveIdOperation,
  listAsyncJobsOperation,
  getJobStatusOperation,
  getJobStageStatusOperation,
  stockCopilotStageControlOperation,
  stockCopilotJobControlOperation,
  setJobExecutionModeOperation,
  listScheduledGoalsOperation,
  triggerScheduledGoalOperation,
  runFeedJobOperation,
  getFeedJobStatusOperation,
  listFeedJobsOperation,
  manageFeedJobOperation,
  getFeedJobScheduleOperation,
  setFeedJobScheduleOperation,
  runEnrichJobOperation,
  getEnrichJobStatusOperation,
  listEnrichJobsOperation,
  manageEnrichJobOperation,
  runAnalyzeJobOperation,
  getAnalyzeJobStatusOperation,
  listAnalyzeJobsOperation,
  manageAnalyzeJobOperation,
  runGenerateJobOperation,
  getGenerateJobStatusOperation,
  listGenerateJobsOperation,
  manageGenerateJobOperation,
  runDeliverJobOperation,
  getDeliverJobStatusOperation,
  listDeliverJobsOperation,
  manageDeliverJobOperation,
  runPipelineChainOperation,
  getPipelineChainStatusOperation,
  listPipelineChainsOperation,
  managePipelineChainOperation,
];

export const SUPRAFLO_DOOR_CATALOGUE = SUPRAFLO_DOOR_OPERATIONS.map((op) => ({
  operation: op.operation,
  apiName: op.apiName,
  mcpName: op.mcpName,
  method: op.method,
  path: op.path,
  scope: op.scope,
  executionMode: op.executionMode,
  description: op.description,
}));

/** Derived v2 MCP metadata — server.ts spreads this, never hand-lists. */
export const SUPRAFLO_MCP_TOOL_METADATA = SUPRAFLO_DOOR_OPERATIONS.map((op) => ({
  name: op.mcpName,
  scope: (op.scope === "write" ? "mcp:write" : "mcp:read") as "mcp:read" | "mcp:write",
  executionMode: op.executionMode,
  description: op.description,
}));

export function floOperationByMcpName(name: string): FloDoorOperation | undefined {
  return SUPRAFLO_DOOR_OPERATIONS.find((op) => op.mcpName === name);
}

/** Declare every flo tool scope once (idempotent across surfaces). */
export function declareSupraFloToolScopes(): void {
  for (const op of SUPRAFLO_DOOR_OPERATIONS) {
    if (!resolveToolScope(op.mcpName)) {
      declareToolScope(op.mcpName, op.scope === "write" ? "mcp:write" : "mcp:read");
    }
  }
}

/**
 * Execute one flo operation directly in-process. This is the
 * only invocation path: no PlatformCommandRegistry, no
 * SupraFlo MCP job wrapper — a run_* handler submits its job
 * itself and returns the settled outcome.
 */
export async function executeSupraFloOperation(
  op: FloDoorOperation,
  input: Record<string, unknown>,
  ctx: FloDoorContext,
): Promise<unknown> {
  const parsed = op.inputSchema.parse(input ?? {});
  return op.handler(parsed as never, ctx);
}

export function floEnvelope(op: FloDoorOperation, data: unknown): FloOutput {
  return floOutputSchema.parse({
    operation: op.operation,
    apiName: op.apiName,
    mcpName: op.mcpName,
    data,
  });
}

/**
 * Register the mcp_flo_ tools directly on the v2 MCP server
 * from this home (#7793). The caller is the authenticated v2
 * identity; it rides actingLogin/sessionId, never arguments.
 */
export function registerSupraFloMcpTools(
  server: McpServer,
  env: Env,
  caller: { userLogin: string },
): void {
  declareSupraFloToolScopes();
  for (const op of SUPRAFLO_DOOR_OPERATIONS) {
    server.registerTool(
      op.mcpName,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        const data = await executeSupraFloOperation(
          op,
          (args ?? {}) as Record<string, unknown>,
          {
            env,
            actingLogin: caller.userLogin,
            sessionId: caller.userLogin,
            audit: () => {},
          },
        );
        return {
          content: [
            { type: "text" as const, text: JSON.stringify(floEnvelope(op, data)) },
          ],
        };
      },
    );
  }
}
