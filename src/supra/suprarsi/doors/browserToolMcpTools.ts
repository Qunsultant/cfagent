/**
 * SupraRSI Browser tool MCP doors — Declared Doors
 * (supravia-SW-11, #8388). Mars ruling 2026-12-23: agent tools
 * belong to SupraRSI, all eight Agentic-Tools. Browser
 * snap/capture/scrape declare once here; registerMcpOperations owns
 * registerTool, SupraSec gate, audit-once, OTEL. Parity: names,
 * descriptions, schemas (minus humanApproved), scopes
 * (snap/capture mcp:write, scrape mcp:read), HITL none, sync,
 * identity, trace hop, audit. Dispatch is SupraPub, ticket
 * SupraExe. No platform command, no registry besides SupraReg.
 */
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
import {
  BrowserCapturePageInputSchema,
  BrowserScrapeTablesInputSchema,
  BrowserSnapTransactionInputSchema,
} from "../core/browserToolSchemas";
import {
  capturePageSnapshotViaDoor,
  scrapePageTablesViaDoor,
  sendTransactionSnapViaDoor,
} from "./browserToolDoor";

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
    agent: "BrowserAgent",
  });
}

const base = {
  capability: "suprarsi",
  slug: "rsi",
  source: "suprarsi/doors/browserToolMcpTools.ts:SUPRARSI_BROWSER_OPERATIONS",
  execution: "sync" as const,
};

export const SUPRARSI_BROWSER_DOORS: readonly AnyOperationDeclaration[] = [
  defineOperation({
    ...base,
    operation: "browser_snap_transaction",
    apiName: "browser_snap_transaction",
    mcpName: "browser_snap_transaction",
    method: "post",
    path: "/api/v2/rsi/browser/browser_snap_transaction",
    description:
      "Generate a transaction snap receipt through BrowserAgent and deliver it to the configured Slack destination. Delivery goes only where environment configuration sends it — this command accepts no webhook URL. The agent's result is returned verbatim: a not-delivered outcome is reported as such, never as a success. Requires the chat turn's acting identity.",
    schema: { input: { tool: BrowserSnapTransactionInputSchema } },
    permission: { scope: "mcp:write", mode: "session", hitl: "none" },
    audit: { event: "browser_snap_transaction" },
    service: {
      name: "suprarsi.browser_snap_transaction",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "browser_snap_transaction");
        const result = await sendTransactionSnapViaDoor(context.env, actingLogin, input);
        context.audit("browser_snap_transaction", "mcp", {
          actingLogin: actingLogin ?? null,
          transactionId: input.transaction.transactionId,
          symbol: input.transaction.symbol,
          success: result.success,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    operation: "browser_capture_page",
    apiName: "browser_capture_page",
    mcpName: "browser_capture_page",
    method: "post",
    path: "/api/v2/rsi/browser/browser_capture_page",
    description:
      "Capture a rendered page snapshot through BrowserAgent and deliver it to the configured Slack destination. Delivery goes only where environment configuration sends it — this command accepts no webhook URL. The agent's result is returned verbatim, including a not-delivered outcome. Requires the chat turn's acting identity.",
    schema: { input: { tool: BrowserCapturePageInputSchema } },
    permission: { scope: "mcp:write", mode: "session", hitl: "none" },
    audit: { event: "browser_capture_page" },
    service: {
      name: "suprarsi.browser_capture_page",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "browser_capture_page");
        const result = await capturePageSnapshotViaDoor(context.env, actingLogin, input);
        context.audit("browser_capture_page", "mcp", {
          actingLogin: actingLogin ?? null,
          url: input.url,
          success: result.success,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    operation: "browser_scrape_tables",
    apiName: "browser_scrape_tables",
    mcpName: "browser_scrape_tables",
    method: "post",
    path: "/api/v2/rsi/browser/browser_scrape_tables",
    description:
      "Scrape structured DOM tables from a rendered page through BrowserAgent. Read-only. The inspect result is returned verbatim, including its provenance labelling: when no real browser capture was available, the screenshot is labelled a placeholder and must not be presented as a capture of the page. Requires the chat turn's acting identity.",
    schema: { input: { tool: BrowserScrapeTablesInputSchema } },
    permission: { scope: "mcp:read", mode: "session", hitl: "none" },
    audit: { event: "browser_scrape_tables" },
    service: {
      name: "suprarsi.browser_scrape_tables",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "browser_scrape_tables");
        const result = await scrapePageTablesViaDoor(context.env, actingLogin, input.url);
        context.audit("browser_scrape_tables", "mcp", {
          actingLogin: actingLogin ?? null,
          url: input.url,
          success: result.success,
          screenshotKind: result.screenshotKind ?? null,
          tables: result.tables?.length ?? 0,
        });
        return result;
      },
    },
  }),
];

export interface SupraRsiBrowserOperation {
  name: string;
  description: string;
  scope: "mcp:write" | "mcp:read";
  executionMode: "sync";
  inputSchema: z.ZodType;
  execute: (input: unknown, context: McpToolContext) => Promise<unknown>;
}

export const SUPRARSI_BROWSER_OPERATIONS: readonly SupraRsiBrowserOperation[] =
  SUPRARSI_BROWSER_DOORS.map((door) => ({
    name: door.mcpName,
    description: door.description,
    scope: ("scope" in door.auth
      ? door.auth.scope
      : "mcp:read") as SupraRsiBrowserOperation["scope"],
    executionMode: "sync" as const,
    inputSchema: door.inputSchema as unknown as z.ZodType,
    execute: (input: unknown, context: McpToolContext) =>
      door.handler(door.inputSchema.parse(input ?? {}) as never, context),
  }));

export const SUPRARSI_BROWSER_MCP_TOOL_METADATA = operationMcpToolMetadata(SUPRARSI_BROWSER_DOORS);

export function isSupraRsiBrowserTool(name: string): boolean {
  return SUPRARSI_BROWSER_DOORS.some((door) => door.mcpName === name);
}

export async function executeSupraRsiBrowserTool(
  name: string,
  input: unknown,
  context: McpToolContext,
): Promise<unknown> {
  const op = SUPRARSI_BROWSER_OPERATIONS.find((o) => o.name === name);
  if (!op) return { error: `unknown SupraRSI Browser tool: ${name}` };
  return op.execute(input, context);
}

export function registerSupraRsiBrowserMcpTools(
  server: McpServer,
  env: Env,
  caller: { userLogin: string; principalKind?: string },
): void {
  registerMcpOperations(server, env, caller, SUPRARSI_BROWSER_DOORS);
}
