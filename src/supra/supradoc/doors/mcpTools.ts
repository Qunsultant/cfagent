/** SupraDoc report MCP doors — Declared Doors (supravia-SW-11, #8358).
 * The three report tools declare once here; registerMcpOperations owns
 * direct registerTool, the SupraSec gate, audit-once, OTEL span.
 * Parity: same names, descriptions, schemas, scopes
 * (list/get mcp:read, generate mcp:write — static SupraSec
 * declarations unchanged), HITL none, sync execution (direct
 * in-process, no SupraFlo — #7800), identity from context
 * (fail-closed, owner-scoped in the SupraDoc seam), audit payloads.
 * The meshDoors report section and its dead command imports are
 * deleted in the same slice; no platform command, no registry
 * besides SupraReg (catalogue aggregates SUPRADOC_OPERATIONS). */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import type { Env } from "../../../types";
import type { McpToolContext } from "../../../patterns/interfaces";
import {
  defineOperation,
  operationMcpToolMetadata,
  registerMcpOperations,
  type AnyOperationDeclaration,
} from "@supra/via/gateway";
import { recordTraceHopBestEffort } from "../../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../../observability/meshTrace";
import { supraDocMcpDoor } from "./index";
import { SupraDocGenerateMcpInput, SupraDocGetInput, SupraDocListInput } from "./schema";

async function recordDoorHop(context: McpToolContext, toolName: string): Promise<void> {
  const child = childContextOfTraceparent(context.traceparent?.());
  if (!child) return;
  await recordTraceHopBestEffort(context.env, {
    traceId: child.traceId,
    spanId: child.spanId,
    parentSpanId: child.parentSpanId,
    kind: "door",
    operation: toolName,
    timestampMs: Date.now(),
    caller: context.actingLogin?.() ?? undefined,
    agent: "SupraDoc",
  });
}

const base = {
  capability: "supradoc",
  slug: "doc",
  source: "supradoc/doors/mcpTools.ts:SUPRADOC_DOORS",
  execution: "sync" as const,
};

function handlerFor(name: "list_report_assets" | "get_report_asset" | "generate_report_asset") {
  return async (input: Record<string, unknown>, context: McpToolContext) => {
    const actingLogin = context.actingLogin?.() ?? "";
    await recordDoorHop(context, name);
    const result = await supraDocMcpDoor.dispatch(context.env, actingLogin, name, input);
    context.audit(name, "mcp", {
      actingLogin: actingLogin || null,
      execution: "direct-in-process",
    });
    return result;
  };
}

export const SUPRADOC_DOORS: readonly AnyOperationDeclaration[] = [
  defineOperation({
    ...base,
    operation: "list_report_assets",
    apiName: "list_report_assets",
    mcpName: "list_report_assets",
    method: "get",
    path: "/api/v2/supradoc/assets",
    description: "List acting user's SupraDoc report assets, owner-scoped. Direct in-process.",
    schema: { input: { tool: SupraDocListInput } },
    permission: { scope: "mcp:read", mode: "session", hitl: "none" },
    audit: { event: "list_report_assets" },
    service: { name: "supradoc.list_report_assets", execute: handlerFor("list_report_assets") },
  }),
  defineOperation({
    ...base,
    operation: "get_report_asset",
    apiName: "get_report_asset",
    mcpName: "get_report_asset",
    method: "get",
    path: "/api/v2/supradoc/assets/{key}",
    description: "Get one SupraDoc report asset by key, owner-scoped. Direct in-process.",
    schema: { input: { tool: SupraDocGetInput } },
    permission: { scope: "mcp:read", mode: "session", hitl: "none" },
    audit: { event: "get_report_asset" },
    service: { name: "supradoc.get_report_asset", execute: handlerFor("get_report_asset") },
  }),
  defineOperation({
    ...base,
    operation: "generate_report_asset",
    apiName: "generate_report_asset",
    mcpName: "generate_report_asset",
    method: "post",
    path: "/api/v2/supradoc/generate",
    description:
      "Generate SupraDoc report asset from canonical payload, formats selectable. Direct in-process, no SupraFlo.",
    schema: { input: { tool: SupraDocGenerateMcpInput } },
    permission: { scope: "mcp:write", mode: "session", hitl: "none" },
    audit: { event: "generate_report_asset" },
    service: {
      name: "supradoc.generate_report_asset",
      execute: handlerFor("generate_report_asset"),
    },
  }),
];

export interface SupraDocMcpOperation {
  name: string;
  description: string;
  scope: "mcp:read" | "mcp:write";
  executionMode: "sync";
  inputSchema: z.ZodType;
  execute: (input: unknown, context: McpToolContext) => Promise<unknown>;
}

export const SUPRADOC_MCP_OPERATIONS: readonly SupraDocMcpOperation[] = SUPRADOC_DOORS.map(
  (door) => ({
    name: door.mcpName,
    description: door.description,
    scope: ("scope" in door.auth ? door.auth.scope : "mcp:read") as SupraDocMcpOperation["scope"],
    executionMode: "sync" as const,
    inputSchema: door.inputSchema as unknown as z.ZodType,
    execute: (input: unknown, context: McpToolContext) =>
      door.handler(door.inputSchema.parse(input ?? {}) as never, context),
  }),
);

/** Back-compat name for existing consumers/tests; same operations. */
export const supraDocMcpTools = SUPRADOC_MCP_OPERATIONS.map((op) => ({
  name: op.name,
  description: op.description,
  zodSchema: op.inputSchema,
  execute: (input: Record<string, unknown>, context: McpToolContext) => op.execute(input, context),
}));

export const SUPRADOC_MCP_TOOL_METADATA = operationMcpToolMetadata(SUPRADOC_DOORS);

export function isSupraDocTool(name: string): boolean {
  return SUPRADOC_DOORS.some((door) => door.mcpName === name);
}

export async function executeSupraDocTool(
  name: string,
  input: unknown,
  context: McpToolContext,
): Promise<unknown> {
  const op = SUPRADOC_MCP_OPERATIONS.find((o) => o.name === name);
  if (!op) return { error: `unknown SupraDoc tool: ${name}` };
  return op.execute(input, context);
}

export function registerSupraDocMcpTools(
  server: McpServer,
  env: Env,
  caller: { userLogin: string; principalKind?: string },
): void {
  registerMcpOperations(server, env, caller, SUPRADOC_DOORS);
}
