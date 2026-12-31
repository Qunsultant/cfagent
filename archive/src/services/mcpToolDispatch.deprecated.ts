// superseded-by: src/services/mcpToolDispatch.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7827 item 6 / #7829 — stateless MCP tool dispatch, replacing the
 * PlatformCommandRegistry / McpToolFactory indirection (archived
 * path-mirrored, zero callers). There is no registry state and no
 * registration side effect: each tool estate is an explicit array
 * owned by its capability/gateway module (PLATFORM_MCP_TOOLS in
 * src/mcps/openaimp/commands.ts, DOMAIN_MCP_TOOLS in
 * platformDomainCommands.ts), tool definitions are generated from
 * those arrays, and execution is a direct gated call on the named
 * command. Coordination: #7793 (CPO command-registry retirement /
 * agent-consumes-MCP-client) owns the turn-consumption end state;
 * this module is the shrink seam it retires per capability as each
 * capability's generated gateway land — it must not grow new tool
 * estates. CTO command-registry deprecation overlap is the same
 * retirement; do not build a second registry beside this dispatch.
 */
import type { AsyncJobSubmission, Env } from "../types";
import { DetailedBusinessError } from "../outcomes/outcomeAspects";
import type { DatabaseORM } from "../orm";
import type { IMcpToolCommand, McpToolContext } from "../patterns/interfaces";
import { zodSchemaToJsonSchema } from "../api/commercialSchemas";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import type { ObservabilitySink } from "../observability/observabilityPorts";
import type { ExecutionContext } from "@supra/sec/gateway/executionContext";
import {
  createProductionMcpPermissionPort,
  executeWithPermissionGate,
} from "@supra/sec/authz/mcpPermissionPorts";

const defaultPermissionPort = createProductionMcpPermissionPort();

/** Direct lookup in an explicit tool array — no registry state. */
export function findMcpTool(
  tools: readonly IMcpToolCommand[],
  name: string,
): IMcpToolCommand | undefined {
  return tools.find((tool) => tool.name === name);
}

/**
 * MCP tool definitions generated from the explicit tool array:
 * the advertised inputSchema is derived from each tool's one zod
 * schema (#7055), never a hand-written literal.
 */
export function mcpToolDefinitions(
  tools: readonly IMcpToolCommand[],
): Array<{ name: string; description: string; inputSchema: any }> {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: zodSchemaToJsonSchema(tool.zodSchema),
  }));
}

/**
 * Execute one command directly behind the permission gate
 * (#1744: scope check before execution, sealed execution id).
 * Unknown-principal handling is the gate's, unchanged.
 */
export async function executeMcpToolCommand(
  command: IMcpToolCommand,
  input: any,
  context: McpToolContext,
): Promise<any> {
  const port = context.permissionPort ?? defaultPermissionPort;
  const principal = context.principal ?? { kind: "system" as const, login: null };
  return executeWithPermissionGate({
    port,
    principal,
    toolName: command.name,
    sessionId: context.sessionId,
    audit: context.audit,
    decisionSink: context.permissionDecisionSink,
    executionContext: context.executionContext,
    run: (executionId) => command.execute(input, { ...context, executionId }),
  });
}

/**
 * Execution input: every McpToolContext carrier, with orm/facade
 * optional. Dispatch never invents a facade (the former executeTool
 * shape — direct execution stays direct); callers whose contract
 * carries one (async mcp.tool jobs) supply it explicitly.
 */
export type McpToolExecutionInput = Omit<
  McpToolContext,
  "orm" | "facade" | "executionId" | "readSettingRaw"
> & {
  orm?: DatabaseORM;
  facade?: McpToolContext["facade"];
  // Async-job executor supplies the async reader (#3922); it rides
  // the context unchanged, as it did through the former executor.
  readSettingRaw?: (key: string) => string | null | Promise<string | null>;
};

/**
 * Execute a named tool from an explicit tool array. Unknown names
 * refuse by name, lookup before the gate.
 */
export async function executeMcpTool(
  tools: readonly IMcpToolCommand[],
  toolName: string,
  args: Record<string, any>,
  input: McpToolExecutionInput,
): Promise<any> {
  const command = findMcpTool(tools, toolName);
  if (!command) {
    throw new DetailedBusinessError("FAILURE_UNEXPECTED_ERROR", `MCP Tool '${toolName}' is not registered`);
  }
  return executeMcpToolCommand(command, args, {
    ...(input as unknown as McpToolContext),
    permissionDecisionSink:
      input.permissionDecisionSink ?? createObservabilitySink(input.env),
  });
}
