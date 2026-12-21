/**
 * SupraRSI one-schema door registry (#7793). SSOT for both doors:
 * api_rsi_<operation> (Hono/OpenAPI) and mcp_rsi_<operation> (MCP
 * tool) share the identical remainder, generated from this one
 * registry — the SupraTik operations pattern. The 13 operations are
 * the former command-registry commands (cloudflareAgentCommands
 * minus AI Search, goalChainCommands, researchJobCommands) moved
 * into the SupraRSI core; each operation derives its description and
 * input schema from the moved operation itself, so the doors cannot
 * drift from the implementation. No command/interaction layer, no
 * SupraFlo in MCP invocation: MCP clients consume the tool directly,
 * UX consumes the API directly.
 *
 * Scopes carry over exactly from the retired static declarations in
 * mcpPermissionPorts (read/write/execute/trade per operation).
 */
import { declareToolScope, resolveToolScope, type McpScope } from "@supra/sec/authz/mcpPermissionPorts";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../../../types";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import type { SupraRsiDoorCaller, SupraRsiDoorDeps } from "../ports/context";
import {
  BrowserInspectCommand,
  BrowserScreenshotCommand,
  DispatchTradingWebhookCommand,
  DurableTWAPOrderCommand,
  QuantBacktestCommand,
  SandboxRunCommand,
  ThinkTradeValidationCommand,
} from "../core/cloudflareAgentOps";
import {
  ChainRunCommand,
  GoalCompileCommand,
  GoalScheduleCommand,
} from "../core/goalChainOps";
import {
  DefinePipelineChainCommand,
  ResearchConfigCommand,
  RunResearchJobCommand,
} from "../core/researchJobOps";

export const SUPRARSI_SLUG = "rsi" as const;
export const apiNameFor = (operation: string) => "api_rsi_" + operation;
export const mcpNameFor = (operation: string) => "mcp_rsi_" + operation;

export const rsiOutputSchema = z.object({
  operation: z.string(),
  apiName: z.string(),
  mcpName: z.string(),
  data: z.unknown(),
});
export type RsiOutput = z.infer<typeof rsiOutputSchema>;

export interface RsiDoorOperation {
  operation: string;
  /** Legacy command-registry name this operation replaces. */
  legacyName: string;
  apiName: string;
  mcpName: string;
  description: string;
  scope: McpScope;
  method: "post";
  path: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: typeof rsiOutputSchema;
  handler: (
    env: Env,
    input: Record<string, unknown>,
    caller?: SupraRsiDoorCaller | null,
    deps?: Partial<SupraRsiDoorDeps>,
  ) => Promise<RsiOutput>;
}

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/suprarsi/doors/operations",
});

/**
 * Build the door context from the verified caller — never from tool
 * arguments. Identity-gated operations (research) fail closed when
 * no caller login is present, exactly as they did on actingLogin.
 */
export function supraRsiDoorDeps(
  env: Env,
  caller?: SupraRsiDoorCaller | null,
): SupraRsiDoorDeps {
  const userLogin = caller?.userLogin?.trim() ? caller.userLogin : undefined;
  return {
    env,
    sessionId: userLogin ?? "",
    actingLogin: () => userLogin,
    audit: (type, agent, payload) =>
      structuredLog.info(type, { ...payload, agent }, { actorId: userLogin ?? null }),
  };
}

interface RsiOperationImpl {
  name: string;
  description: string;
  zodSchema: z.ZodTypeAny;
  execute: (input: never, context: SupraRsiDoorDeps) => Promise<unknown>;
}

function define(impl: RsiOperationImpl, scope: McpScope): RsiDoorOperation {
  const operation = impl.name.replace(/\./g, "_");
  return {
    operation,
    legacyName: impl.name,
    apiName: apiNameFor(operation),
    mcpName: mcpNameFor(operation),
    description: impl.description,
    scope,
    method: "post",
    path: "/api/v2/rsi/" + apiNameFor(operation),
    inputSchema: impl.zodSchema,
    outputSchema: rsiOutputSchema,
    handler: async (env, input, caller, deps) => ({
      operation,
      apiName: apiNameFor(operation),
      mcpName: mcpNameFor(operation),
      data: await impl.execute(input as never, {
        ...supraRsiDoorDeps(env, caller),
        ...deps,
        env,
      }),
    }),
  };
}

export const SUPRARSI_DOOR_OPERATIONS: RsiDoorOperation[] = [
  define(new BrowserInspectCommand(), "mcp:read"),
  define(new BrowserScreenshotCommand(), "mcp:execute"),
  define(new DispatchTradingWebhookCommand(), "mcp:execute"),
  define(new SandboxRunCommand(), "mcp:execute"),
  define(new QuantBacktestCommand(), "mcp:execute"),
  define(new ThinkTradeValidationCommand(), "mcp:execute"),
  define(new DurableTWAPOrderCommand(), "mcp:trade"),
  define(new GoalCompileCommand(), "mcp:write"),
  define(new GoalScheduleCommand(), "mcp:write"),
  define(new ChainRunCommand(), "mcp:execute"),
  define(new RunResearchJobCommand(), "mcp:write"),
  define(new ResearchConfigCommand(), "mcp:write"),
  define(new DefinePipelineChainCommand(), "mcp:write"),
];

export const SUPRARSI_DOOR_CATALOGUE = SUPRARSI_DOOR_OPERATIONS.map((op) => ({
  operation: op.operation,
  legacyName: op.legacyName,
  apiName: op.apiName,
  mcpName: op.mcpName,
  method: op.method,
  path: op.path,
  scope: op.scope,
  description: op.description,
}));

export const SUPRARSI_MCP_TOOL_METADATA = SUPRARSI_DOOR_OPERATIONS.map((op) => ({
  name: op.mcpName,
  scope: op.scope,
  executionMode: "sync" as const,
  description: op.description,
}));

export function registerSupraRsiMcpTools(
  server: McpServer,
  env: Env,
  caller?: SupraRsiDoorCaller | null,
): void {
  for (const op of SUPRARSI_DOOR_OPERATIONS) {
    if (!resolveToolScope(op.mcpName)) declareToolScope(op.mcpName, op.scope);
    server.registerTool(
      op.mcpName,
      { description: op.description, inputSchema: op.inputSchema },
      async (args: unknown) => {
        const input = op.inputSchema.parse(args ?? {}) as Record<string, unknown>;
        const output = op.outputSchema.parse(await op.handler(env, input, caller));
        return { content: [{ type: "text" as const, text: JSON.stringify(output) }] };
      },
    );
  }
}
