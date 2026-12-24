/**
 * SupraPub snap MCP doors — Declared Doors (supravia-SW-11,
 * #8388). The three snap/capture/dispatch tools formerly
 * registered as mesh-door command classes declare once here;
 * registerDoors owns direct registerTool, the SupraSec gate,
 * audit-once, OTEL span. Parity: same names, descriptions,
 * schemas (minus the caller-supplied humanApproved flag, removed
 * as a forgery surface), scopes (mcp:write x3 — static SupraSec
 * declarations unchanged), HITL none, sync execution (all three
 * in SYNCHRONOUS_MCP_TOOLS), identity from context, trace hop,
 * audit payloads. No platform command, no registry besides
 * SupraReg (catalogue aggregates SUPRAPUB_SNAP_OPERATIONS).
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import type { Env } from "../../../types";
import type { McpToolContext } from "../../../patterns/interfaces";
import {
  defineDoor,
  doorMcpToolMetadata,
  registerDoors,
  type AnyDoorDeclaration,
} from "@supra/via";
import { recordTraceHopBestEffort } from "../../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../../observability/meshTrace";
import {
  BrowserCapturePageInputSchema,
  BrowserSnapTransactionInputSchema,
  SlackDispatchTransactionSnapInputSchema,
} from "../core/snapDoorSchemas";
import {
  capturePageSnapshotViaDoor,
  dispatchTransactionSnapViaDoor,
  sendTransactionSnapViaDoor,
} from "./snapDoor";

async function recordDoorHop(
  context: McpToolContext,
  toolName: string,
  targetClass: string,
): Promise<void> {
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
    agent: targetClass,
  });
}

const base = {
  capability: "suprapub",
  slug: "pub",
  source: "suprapub/doors/snapMcpTools.ts:SUPRAPUB_SNAP_OPERATIONS",
  execution: "sync" as const,
};

export const SUPRAPUB_SNAP_DOORS: readonly AnyDoorDeclaration[] = [
  defineDoor({
    ...base,
    operation: "browser_snap_transaction",
    apiName: "browser_snap_transaction",
    mcpName: "browser_snap_transaction",
    scope: "write",
    method: "post",
    path: "/api/v2/pub/snap/browser_snap_transaction",
    description:
      "Generate a transaction snap receipt through BrowserAgent and deliver it to the configured Slack destination. Delivery goes only where environment configuration sends it — this command accepts no webhook URL. The agent's result is returned verbatim: a not-delivered outcome is reported as such, never as a success. Requires the chat turn's acting identity.",
    inputSchema: BrowserSnapTransactionInputSchema,
    auth: { scope: "mcp:write", mode: "session" },
    hitl: "none",
    audit: { event: "browser_snap_transaction" },
    handler: async (input, context) => {
      const actingLogin = context.actingLogin?.();
      await recordDoorHop(context, "browser_snap_transaction", "BrowserAgent");
      const result = await sendTransactionSnapViaDoor(context.env, actingLogin, input);
      context.audit("browser_snap_transaction", "mcp", {
        actingLogin: actingLogin ?? null,
        transactionId: input.transaction.transactionId,
        symbol: input.transaction.symbol,
        success: result.success,
      });
      return result;
    },
  }),
  defineDoor({
    ...base,
    operation: "browser_capture_page",
    apiName: "browser_capture_page",
    mcpName: "browser_capture_page",
    scope: "write",
    method: "post",
    path: "/api/v2/pub/snap/browser_capture_page",
    description:
      "Capture a rendered page snapshot through BrowserAgent and deliver it to the configured Slack destination. Delivery goes only where environment configuration sends it — this command accepts no webhook URL. The agent's result is returned verbatim, including a not-delivered outcome. Requires the chat turn's acting identity.",
    inputSchema: BrowserCapturePageInputSchema,
    auth: { scope: "mcp:write", mode: "session" },
    hitl: "none",
    audit: { event: "browser_capture_page" },
    handler: async (input, context) => {
      const actingLogin = context.actingLogin?.();
      await recordDoorHop(context, "browser_capture_page", "BrowserAgent");
      const result = await capturePageSnapshotViaDoor(context.env, actingLogin, input);
      context.audit("browser_capture_page", "mcp", {
        actingLogin: actingLogin ?? null,
        url: input.url,
        success: result.success,
      });
      return result;
    },
  }),
  defineDoor({
    ...base,
    operation: "slack_dispatch_transaction_snap",
    apiName: "slack_dispatch_transaction_snap",
    mcpName: "slack_dispatch_transaction_snap",
    scope: "write",
    method: "post",
    path: "/api/v2/pub/snap/slack_dispatch_transaction_snap",
    description:
      "Dispatch a transaction snap to the configured Slack destination through SlackAgent (which coordinates BrowserAgent for the receipt image). Delivery goes only where environment configuration sends it — this command accepts no webhook URL. The agent's result is returned verbatim, including a not-delivered outcome. Requires the chat turn's acting identity.",
    inputSchema: SlackDispatchTransactionSnapInputSchema,
    auth: { scope: "mcp:write", mode: "session" },
    hitl: "none",
    audit: { event: "slack_dispatch_transaction_snap" },
    handler: async (input, context) => {
      const actingLogin = context.actingLogin?.();
      await recordDoorHop(context, "slack_dispatch_transaction_snap", "SlackAgent");
      const result = await dispatchTransactionSnapViaDoor(context.env, actingLogin, input);
      context.audit("slack_dispatch_transaction_snap", "mcp", {
        actingLogin: actingLogin ?? null,
        transactionId: input.transaction.transactionId,
        symbol: input.transaction.symbol,
        success: result.success,
      });
      return result;
    },
  }),
];

export interface SupraPubSnapOperation {
  name: string;
  description: string;
  scope: "mcp:write";
  executionMode: "sync";
  inputSchema: z.ZodType;
  execute: (input: unknown, context: McpToolContext) => Promise<unknown>;
}

export const SUPRAPUB_SNAP_OPERATIONS: readonly SupraPubSnapOperation[] =
  SUPRAPUB_SNAP_DOORS.map((door) => ({
    name: door.mcpName,
    description: door.description,
    scope: "mcp:write" as const,
    executionMode: "sync" as const,
    inputSchema: door.inputSchema as unknown as z.ZodType,
    execute: (input: unknown, context: McpToolContext) =>
      door.handler(door.inputSchema.parse(input ?? {}) as never, context),
  }));

export const SUPRAPUB_SNAP_MCP_TOOL_METADATA =
  doorMcpToolMetadata(SUPRAPUB_SNAP_DOORS);

export function isSupraPubSnapTool(name: string): boolean {
  return SUPRAPUB_SNAP_DOORS.some((door) => door.mcpName === name);
}

export async function executeSupraPubSnapTool(
  name: string,
  input: unknown,
  context: McpToolContext,
): Promise<unknown> {
  const op = SUPRAPUB_SNAP_OPERATIONS.find((o) => o.name === name);
  if (!op) return { error: `unknown SupraPub snap tool: ${name}` };
  return op.execute(input, context);
}

export function registerSupraPubSnapMcpTools(
  server: McpServer,
  env: Env,
  caller: { userLogin: string; principalKind?: string },
): void {
  registerDoors(server, env, caller, SUPRAPUB_SNAP_DOORS);
}
