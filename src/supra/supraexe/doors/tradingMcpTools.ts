/**
 * SupraExe trading MCP doors — Declared Doors (supravia-SW-11).
 * The eight trading tools formerly registered as mesh-door
 * command classes declare once here; registerMcpOperations owns direct
 * registerTool, the SupraSec gate, audit-once, OTEL span.
 * Parity: same names, descriptions, schemas, scopes
 * (mcp:trade proposals/approval, mcp:read reads/status — static
 * SupraSec declarations unchanged), execution parity
 * (proposals/approval sync per SYNCHRONOUS_MCP_TOOLS; the four
 * reads queued via SupraFlo, as before), identity from context,
 * tenant-broker resolution, trace hop, audit payloads.
 * #8388 adds slack_send_pre_trade_approval (mcp:trade, HITL
 * approval, sync — posts the ticket only). HITL: start/decide declare "approval" (the durable human
 * decision workflow they drive); proposals/reads "none"
 * (preview-only / read-only, exactly as before).
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import type { Env } from "../../../types";
import type { McpToolContext } from "../../../patterns/interfaces";
import { defineOperation, operationMcpToolMetadata } from "@supra/via/define-operation";
import { registerMcpOperations, type AnyOperationDeclaration } from "@supra/via/gateway";
import { recordTraceHopBestEffort } from "../../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../../observability/meshTrace";
import { resolveTenantBrokerSelection } from "../../../services/tenantProviders";
import { resolveIaaaTenant } from "@supra/sec";
import { newAsyncJobId } from "../../../services/executionTreeIds";
import { submitSupraFloMcpJob } from "../../supraflo/doors/supraFloJobs";
import {
  DecideTradeApprovalInputSchema,
  GetTradeApprovalStatusInputSchema,
  GetTradingAccountsInputSchema,
  GetTradingPositionsInputSchema,
  GetTradingQuoteInputSchema,
  ProposeOptionsTradeInputSchema,
  ProposeStockTradeInputSchema,
  SlackSendPreTradeApprovalInputSchema,
  StartTradeApprovalInputSchema,
} from "../core/tradingDoorSchemas";
import {
  decideTradeApprovalViaDoor,
  getTradeApprovalStatusViaDoor,
  getTradingAccountsViaDoor,
  getTradingPositionsViaDoor,
  getTradingQuoteViaDoor,
  proposeOptionsTradeViaDoor,
  proposeStockTradeViaDoor,
  startTradeApprovalViaDoor,
} from "./tradingDoor";
import { sendPreTradeApprovalTicketViaDoor } from "./approvalTicketDoor";

async function recordDoorHop(
  context: McpToolContext,
  toolName: string,
  targetClass = "TradingAgent",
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

async function providerFor(
  context: McpToolContext,
  provider: string | undefined,
): Promise<string | undefined> {
  const tenantBroker = await resolveTenantBrokerSelection(context.env);
  return provider || tenantBroker || undefined;
}

const base = {
  capability: "supraexe",
  slug: "exe",
  source: "supraexe/doors/tradingMcpTools.ts:TRADING_DOORS",
  execution: "sync" as const,
};

export const TRADING_DOORS: readonly AnyOperationDeclaration[] = [
  defineOperation({
    ...base,
    operation: "propose_stock_trade",
    apiName: "propose_stock_trade",
    mcpName: "propose_stock_trade",
    method: "post",
    path: "/api/v2/exe/trading/propose_stock_trade",
    description:
      "Create a stock trade PROPOSAL through the TradingAgent door: the broker preview for the acting user's own account, returned as a pending-approval proposal. Preview only — this command never places an order; placement happens only through TradingAgent's approval door with an explicit authorizer decision. Requires the chat turn's acting identity.",
    schema: { input: { tool: ProposeStockTradeInputSchema } },
    permission: { scope: "mcp:trade", mode: "session", hitl: "none" },
    audit: { event: "propose_stock_trade" },
    service: {
      name: "supraexe.propose_stock_trade",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "propose_stock_trade");
        const provider = await providerFor(context, input.provider);
        const result = await proposeStockTradeViaDoor(
          context.env,
          actingLogin,
          provider ? { ...input, provider } : input,
        );
        context.audit("propose_stock_trade", "mcp", {
          actingLogin: actingLogin ?? null,
          symbol: input.symbol,
          action: input.action,
          quantity: input.quantity,
          status: result.status,
          orderId: result.proposal?.orderId ?? null,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    operation: "propose_options_trade",
    apiName: "propose_options_trade",
    mcpName: "propose_options_trade",
    method: "post",
    path: "/api/v2/exe/trading/propose_options_trade",
    description:
      "Create an options trade PROPOSAL through the TradingAgent door: single-leg or multi-leg (spreads) via optionLegs, priced from the strategy net debit when given. Returns the broker preview as a pending-approval proposal. Preview only — this command never places an order; placement happens only through TradingAgent's approval door with an explicit authorizer decision. Requires the chat turn's acting identity.",
    schema: { input: { tool: ProposeOptionsTradeInputSchema } },
    permission: { scope: "mcp:trade", mode: "session", hitl: "none" },
    audit: { event: "propose_options_trade" },
    service: {
      name: "supraexe.propose_options_trade",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "propose_options_trade");
        const provider = await providerFor(context, input.provider);
        const result = await proposeOptionsTradeViaDoor(
          context.env,
          actingLogin,
          provider ? { ...input, provider } : input,
        );
        context.audit("propose_options_trade", "mcp", {
          actingLogin: actingLogin ?? null,
          symbol: input.symbol,
          action: input.action,
          quantity: input.quantity,
          legs: input.optionLegs.length,
          status: result.status,
          orderId: result.proposal?.orderId ?? null,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    execution: "supraflo" as const,
    operation: "get_trading_accounts",
    apiName: "get_trading_accounts",
    mcpName: "get_trading_accounts",
    method: "get",
    path: "/api/v2/exe/trading/get_trading_accounts",
    description:
      "Read the acting user's broker accounts through their own TradingAgent instance. Read-only. Requires the chat turn's acting identity.",
    schema: { input: { tool: GetTradingAccountsInputSchema } },
    permission: { scope: "mcp:read", mode: "session", hitl: "none" },
    audit: { event: "get_trading_accounts" },
    service: {
      name: "supraexe.get_trading_accounts",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "get_trading_accounts");
        const provider = await providerFor(context, input.provider);
        const result = await getTradingAccountsViaDoor(context.env, actingLogin, provider);
        context.audit("get_trading_accounts", "mcp", {
          actingLogin: actingLogin ?? null,
          provider: provider ?? null,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    execution: "supraflo" as const,
    operation: "get_trading_positions",
    apiName: "get_trading_positions",
    mcpName: "get_trading_positions",
    method: "get",
    path: "/api/v2/exe/trading/get_trading_positions",
    description:
      "Read the acting user's broker positions through their own TradingAgent instance, optionally for one account. Read-only — this is the broker's live view. Requires the chat turn's acting identity.",
    schema: { input: { tool: GetTradingPositionsInputSchema } },
    permission: { scope: "mcp:read", mode: "session", hitl: "none" },
    audit: { event: "get_trading_positions" },
    service: {
      name: "supraexe.get_trading_positions",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "get_trading_positions");
        const provider = await providerFor(context, input.provider);
        const result = await getTradingPositionsViaDoor(
          context.env,
          actingLogin,
          provider ? { ...input, provider } : input,
        );
        context.audit("get_trading_positions", "mcp", {
          actingLogin: actingLogin ?? null,
          accountKey: input.accountKey ?? null,
          provider: provider ?? null,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    execution: "supraflo" as const,
    operation: "get_trading_quote",
    apiName: "get_trading_quote",
    mcpName: "get_trading_quote",
    method: "get",
    path: "/api/v2/exe/trading/get_trading_quote",
    description:
      "Read a quote for one symbol through the acting user's own TradingAgent instance. Read-only. Requires the chat turn's acting identity.",
    schema: { input: { tool: GetTradingQuoteInputSchema } },
    permission: { scope: "mcp:read", mode: "session", hitl: "none" },
    audit: { event: "get_trading_quote" },
    service: {
      name: "supraexe.get_trading_quote",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "get_trading_quote");
        const provider = await providerFor(context, input.provider);
        const result = await getTradingQuoteViaDoor(
          context.env,
          actingLogin,
          provider ? { ...input, provider } : input,
        );
        context.audit("get_trading_quote", "mcp", {
          actingLogin: actingLogin ?? null,
          symbol: input.symbol,
          provider: provider ?? null,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    operation: "start_trade_approval",
    apiName: "start_trade_approval",
    mcpName: "start_trade_approval",
    method: "post",
    path: "/api/v2/exe/trading/start_trade_approval",
    description:
      "Submit an existing trade proposal (the orderId returned by propose_stock_trade / propose_options_trade) to TradingAgent's approval door: starts the durable TradingTradeWorkflow run that waits for the human's decision (up to 24h) and, on an approved decision, settles the trade exactly once through TradingAgent. Returns the workflowId and awaiting_approval status. Places nothing by itself. Requires the chat turn's acting identity.",
    schema: { input: { tool: StartTradeApprovalInputSchema } },
    permission: { scope: "mcp:trade", mode: "session", hitl: "approval" },
    audit: { event: "start_trade_approval" },
    service: {
      name: "supraexe.start_trade_approval",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "start_trade_approval");
        const result = await startTradeApprovalViaDoor(
          context.env,
          actingLogin,
          input,
          context.traceparent?.(),
        );
        context.audit("start_trade_approval", "mcp", {
          actingLogin: actingLogin ?? null,
          orderId: input.orderId,
          workflowId: result.workflowId,
          status: result.status,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    operation: "decide_trade_approval",
    apiName: "decide_trade_approval",
    mcpName: "decide_trade_approval",
    method: "post",
    path: "/api/v2/exe/trading/decide_trade_approval",
    description:
      "Deliver the human's approval decision for a trade approval run started by start_trade_approval. The authorizer identity is derived from the chat turn's acting identity server-side — it cannot be supplied as an argument. An approved decision settles the trade exactly once through TradingAgent; a rejected decision settles the proposal as rejected and places nothing. Requires the chat turn's acting identity.",
    schema: { input: { tool: DecideTradeApprovalInputSchema } },
    permission: { scope: "mcp:trade", mode: "session", hitl: "approval" },
    audit: { event: "decide_trade_approval" },
    service: {
      name: "supraexe.decide_trade_approval",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "decide_trade_approval");
        const result = await decideTradeApprovalViaDoor(context.env, actingLogin, input);
        context.audit("decide_trade_approval", "mcp", {
          actingLogin: actingLogin ?? null,
          workflowId: input.workflowId,
          decision: input.decision,
          delivered: result.delivered,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    execution: "supraflo" as const,
    operation: "get_trade_approval_status",
    apiName: "get_trade_approval_status",
    mcpName: "get_trade_approval_status",
    method: "get",
    path: "/api/v2/exe/trading/get_trade_approval_status",
    description:
      "Read the status of a trade approval run (from start_trade_approval) from the TradingTradeWorkflow binding's own status surface: the run's status, and its outcome (settled/expired) once complete. Read-only. Requires the chat turn's acting identity.",
    schema: { input: { tool: GetTradeApprovalStatusInputSchema } },
    permission: { scope: "mcp:read", mode: "session", hitl: "none" },
    audit: { event: "get_trade_approval_status" },
    service: {
      name: "supraexe.get_trade_approval_status",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "get_trade_approval_status");
        const result = await getTradeApprovalStatusViaDoor(context.env, actingLogin, input);
        context.audit("get_trade_approval_status", "mcp", {
          actingLogin: actingLogin ?? null,
          workflowId: input.workflowId,
          status: result.status,
        });
        return result;
      },
    },
  }),
  defineOperation({
    ...base,
    operation: "slack_send_pre_trade_approval",
    apiName: "slack_send_pre_trade_approval",
    mcpName: "slack_send_pre_trade_approval",
    method: "post",
    path: "/api/v2/exe/trading/slack_send_pre_trade_approval",
    description:
      "Post a pre-trade approval ticket — the strict human-in-the-loop gate card — for an existing order draft to the configured Slack destination through SlackAgent. This command only REQUESTS the human decision: it approves nothing and executes nothing, and no trade can proceed without the human authorization the ticket asks for. Delivery goes only where environment configuration sends it — this command accepts no webhook URL. Requires the chat turn's acting identity.",
    schema: { input: { tool: SlackSendPreTradeApprovalInputSchema } },
    permission: { scope: "mcp:trade", mode: "session", hitl: "approval" },
    audit: { event: "slack_send_pre_trade_approval" },
    service: {
      name: "supraexe.slack_send_pre_trade_approval",
      execute: async (input, context) => {
        const actingLogin = context.actingLogin?.();
        await recordDoorHop(context, "slack_send_pre_trade_approval", "SlackAgent");
        const result = await sendPreTradeApprovalTicketViaDoor(context.env, actingLogin, input);
        context.audit("slack_send_pre_trade_approval", "mcp", {
          actingLogin: actingLogin ?? null,
          orderId: result.orderId,
          symbol: input.draft.symbol,
          success: result.success,
        });
        return result;
      },
    },
  }),
];

export interface TradingOperation {
  name: string;
  description: string;
  scope: "mcp:trade" | "mcp:read";
  executionMode: "sync" | "supraflo";
  inputSchema: z.ZodType;
  execute: (input: unknown, context: McpToolContext) => Promise<unknown>;
}

export const TRADING_OPERATIONS: readonly TradingOperation[] = TRADING_DOORS.map((door) => ({
  name: door.mcpName,
  description: door.description,
  scope: ("scope" in door.auth ? door.auth.scope : "mcp:read") as TradingOperation["scope"],
  executionMode: door.execution,
  inputSchema: door.inputSchema as unknown as z.ZodType,
  execute: (input: unknown, context: McpToolContext) =>
    door.handler(door.inputSchema.parse(input ?? {}) as never, context),
}));

export const TRADING_MCP_TOOL_METADATA = operationMcpToolMetadata(TRADING_DOORS);

export function isTradingTool(name: string): boolean {
  return TRADING_DOORS.some((door) => door.mcpName === name);
}

export async function executeTradingTool(
  name: string,
  input: unknown,
  context: McpToolContext,
): Promise<unknown> {
  const op = TRADING_OPERATIONS.find((o) => o.name === name);
  if (!op) return { error: `unknown Trading tool: ${name}` };
  return op.execute(input, context);
}

export function registerTradingMcpTools(
  server: McpServer,
  env: Env,
  caller: { userLogin: string; principalKind?: string },
): void {
  registerMcpOperations(server, env, caller, TRADING_DOORS, {
    submitQueued: ({ env: jobEnv, ownerLogin, toolName, payload, runner }) =>
      submitSupraFloMcpJob({
        env: jobEnv,
        jobId: newAsyncJobId(),
        ownerLogin,
        tenantId: resolveIaaaTenant(jobEnv) || "global",
        capability: toolName,
        toolName,
        payload,
        traceparent: null,
        runner,
      }),
  });
}
