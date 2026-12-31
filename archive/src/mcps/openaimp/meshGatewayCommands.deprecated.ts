// superseded-by: src/mcps/openaimp/meshGatewayCommands.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #2341 (Agent Mesh S5, programme #2225 G1 batch A) — the
 * chat-turn commands over the mesh gateway.
 *
 * Four thin commands, listed in PLATFORM_MCP_TOOLS alongside (never
 * instead of) the existing catalog, each declaring exactly one
 * scope in MCP_TOOL_SCOPES (#1744):
 *   - `list_scheduled_goals`  (mcp:read)     — list/inspect the
 *     scheduled-goal catalogue through the ScheduledAgent gateway.
 *   - `trigger_scheduled_goal` (mcp:write)   — trigger one goal;
 *     the returned tick is the agent's real outcome.
 *   - `check_payment_budget`  (mcp:payments) — PaymentsAgent budget
 *     verdict for a proposed spend, against the orchestrator bucket.
 *   - `get_payments_overview` (mcp:payments) — today's spend +
 *     recent payments, read through PaymentsAgent.
 *
 * The commands are thin by design (gateway-and-layers §11.1): resolve
 * identity -> gate -> dispatch. Identity comes ONLY from the tool
 * context's actingLogin carrier — populated server-side by the
 * chat-turn context owner and threaded through the async-job path —
 * never from tool arguments (a caller-supplied login argument would
 * be a forgery surface, and the schemas deliberately carry none).
 * Without an identified chat turn the gateway refuses (fail-closed);
 * external MCP callers reach these agents through the A2A gateway
 * (#2223) instead. All behavior lives in the gateway module
 * (src/agents/orchestrator/meshGateways.ts); these classes validate
 * input shape, dispatch, and audit.
 *
 * Batch B (#2349) adds seven commands over the TradingAgent and
 * ReportAssetAgent gateway, each also declaring exactly one scope:
 *   - `propose_stock_trade`   (mcp:trade) — create a stock trade
 *     proposal (preview only; the result is a pending-approval
 *     proposal, never a placed order).
 *   - `propose_options_trade` (mcp:trade) — create an options
 *     trade proposal (preview only).
 *   - `get_trading_accounts`  (mcp:read)  — the acting user's
 *     broker accounts through TradingAgent.
 *   - `get_trading_positions` (mcp:read)  — their positions.
 *   - `get_trading_quote`     (mcp:read)  — a symbol quote.
 *   - `list_report_assets`    (mcp:read)  — the acting user's
 *     report assets (metadata) through ReportAssetAgent.
 *   - `get_report_asset`      (mcp:read)  — one asset by key.
 * Batch B deliberately had no command reaching TradingAgent's
 * approval gateway: no execute/approve/decide command existed in this
 * family, by design — order execution stayed behind the existing
 * approval gateway until S9/G4.
 *
 * Batch D (#2375, S9/G4) adds three commands over the approval
 * gateway, each also declaring exactly one scope:
 *   - `start_trade_approval`    (mcp:trade) — submit an existing
 *     proposal (orderId) to the approval gateway: starts the durable
 *     TradingTradeWorkflow run that waits for the human decision.
 *     Places nothing.
 *   - `decide_trade_approval`   (mcp:trade) — deliver the human's
 *     approved/rejected decision to that run. The schema carries
 *     NO identity field: the authorizer DID is derived server-side
 *     from the acting identity by the gateway.
 *   - `get_trade_approval_status` (mcp:read) — the run's status
 *     from the TRADE_WORKFLOW binding's own status surface.
 * The synchronous settle (executeApprovedOrder) still has no
 * command: it is reached only by the workflow's settle step.
 *
 * Batch C (#2351) adds five commands over the BrowserAgent and
 * SlackAgent gateway, each also declaring exactly one scope:
 *   - `browser_snap_transaction`      (mcp:write) — a transaction
 *     snap receipt delivered to the configured Slack destination
 *     through BrowserAgent.
 *   - `browser_capture_page`          (mcp:write) — a page
 *     snapshot delivered the same way.
 *   - `browser_scrape_tables`         (mcp:read)  — DOM tables
 *     scraped through BrowserAgent; a placeholder-labelled
 *     screenshot stays labelled in the result.
 *   - `slack_send_pre_trade_approval` (mcp:trade) — post the
 *     strict HITL pre-trade approval ticket through SlackAgent.
 *     The command only requests the human decision; it approves
 *     and executes nothing.
 *   - `slack_dispatch_transaction_snap` (mcp:write) — a
 *     transaction snap dispatched through SlackAgent.
 * No command in this batch accepts a webhookUrl: delivery targets
 * are env configuration only (the #2223 A2A delivery-target
 * discipline, adopted as the mesh-gateway policy in meshGateways.ts).
 * Slack ingress is not served here — S13/G10 owns it.
 *
 * Batch E (#2488) screen command is RETIRED (#7838): the stock
 * screen is the generated mcp_screener_screen_run gateway
 * (src/supra/suprares/gateway/screenerRoutes.ts) executing the
 * SupraRes service directly — no mesh gateway, no command here.
 *
 * Batch F (#2581) adds one command over the mesh
 * options-strategy gateway (src/agents/orchestrator/
 * meshOptionsStrategyGateway.ts), declaring mcp:write:
 *   - `run_options_strategy_screen` (mcp:write) — screen
 *     options strategies over a universe by structured
 *     constraints (catalog strategy type, max loss, min
 *     profit, reward/risk, DTE window) through the gateway: the
 *     gateway assembles the engine's structured filters and calls
 *     the existing evaluation seam the NLQ
 *     options_opportunities action dispatches to
 *     (runOptionsStrategyAction), returning its ranked result
 *     directly — the engine's carriage is a direct awaited
 *     call, so this gateway has no workflow/job carriage. This is
 *     the chat options-strategy path the prompt steers to; it
 *     replaces no NLQ surface (the NLQ options actions keep
 *     serving their own callers) and routes nothing through
 *     NLQ.
 */

import { z } from "zod";
import type { IMcpToolCommand, McpToolContext } from "../../patterns/interfaces";
import type {
  BrowserAgentSnapResult,
  BrowserInspectResult,
} from "../../types";
import {
  listScheduledGoalsViaGateway,
  triggerScheduledGoalViaGateway,
  checkPaymentBudgetViaGateway,
  getPaymentsOverviewViaGateway,
  proposeStockTradeViaGateway,
  proposeOptionsTradeViaGateway,
  getTradingAccountsViaGateway,
  getTradingPositionsViaGateway,
  getTradingQuoteViaGateway,
  startTradeApprovalViaGateway,
  decideTradeApprovalViaGateway,
  getTradeApprovalStatusViaGateway,
  listReportAssetsViaGateway,
  getReportAssetViaGateway, generateReportAssetViaGateway,
  sendTransactionSnapViaGateway,
  capturePageSnapshotViaGateway,
  scrapePageTablesViaGateway,
  sendPreTradeApprovalTicketViaGateway,
  dispatchTransactionSnapViaGateway,
  type ScheduledGoalsGatewayResult,
  type ScheduledGoalTriggerGatewayResult,
  type PaymentBudgetGatewayResult,
  type PaymentsOverviewGatewayResult,
  type TradeProposalGatewayResult,
  type StockTradeProposalInput,
  type OptionsTradeProposalInput,
  type TradeApprovalStartGatewayResult,
  type TradeApprovalDecisionGatewayResult,
  type TradeApprovalStatusGatewayResult,
  type ReportAssetsGatewayResult,
  type ReportAssetGatewayResult,
  type TransactionSnapGatewayInput,
  type PreTradeApprovalDraftGatewayInput,
  type PreTradeApprovalTicketGatewayResult,
  MeshGatewayError,
} from "../../agents/orchestrator/meshGateways";
import { recordTraceHopBestEffort } from "../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../observability/meshTrace";
import { readActingLoginSetting, writeActingLoginSetting } from "@supra/set"; // #7893 D1 settings
import { resolveTenantBrokerSelection } from "../../services/tenantProviders";
import {
  meshOptionsStrategyGatewayContextFromMcp,
  runOptionsStrategyScreenViaGateway,
  type MeshOptionsStrategyGatewayInput,
  type MeshOptionsStrategyScreenResult,
} from "../../agents/orchestrator/meshOptionsStrategyGateway";
import {
  controlOptionsStageViaGateway,
  meshOptionsStageControlGatewayContextFromMcp,
  type OptionsStageControlGatewayInput,
  type OptionsStageControlGatewayResult,
} from "../../agents/orchestrator/meshOptionsStageControlGateway";
import {
  OPTIONS_PIPELINE_STAGES,
  type OptionsPipelineStage,
} from "../../workflows/stageRuntimeIds";
import {
  getStockCopilotStatusViaGateway,
  controlStockCopilotViaGateway,
  introspectStockCopilotViaGateway,
  fileStockCopilotProposalViaGateway,
  getLearningsViaGateway,
  evaluateStockCopilotViaGateway,
  type StockCopilotGatewayDeps,
  type StockCopilotStatusResult,
  type StockCopilotControlInput,
  type StockCopilotControlResult,
  type StockCopilotLearningsResult,
} from "../../agents/orchestrator/meshStockCopilotGateway";
import {
  type StockCopilotIntrospectionResult,
  remediatePlatformGaps,
  type PlatformRemediationResult,
} from "../../services/stockCopilotIntrospection";
import type { StockCopilotEvaluationResult } from "../../services/stockCopilotEvaluation";
import { COPILOT_SESSIONS } from "../../services/stockCopilotSessions";
import { UNIVERSES, type UniverseId } from "../../trading";
import { PROVIDER_DEFINITIONS } from "../../supra/supratap/seeds/providers";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "mcps/openaimp/meshGatewayCommands",
});

/**
 * Issue #2428 (Agent Mesh S17): record this gateway call's hop on
 * the turn's mesh trace. Every command in this family calls it
 * once, right after resolving the acting identity and before
 * dispatch — the hop records the ATTEMPT under the gateway's own
 * discipline (a refused call still leaves its hop, with the
 * refusal in the command's audit; the trace observes, it does
 * not gate). No traceparent carrier (external MCP callers,
 * untraced turns) → no hop: the registry's recorded break,
 * never a fabricated trace.
 */
async function recordGatewayHop(
  context: McpToolContext,
  commandName: string,
  targetClass: string,
): Promise<void> {
  const child = childContextOfTraceparent(context.traceparent?.());
  if (!child) return;
  await recordTraceHopBestEffort(context.env, {
    traceId: child.traceId,
    spanId: child.spanId,
    parentSpanId: child.parentSpanId,
    kind: "gateway",
    operation: commandName,
    timestampMs: Date.now(),
    caller: context.actingLogin?.() ?? undefined,
    agent: targetClass,
  });
}

/* ------------------------------------------------------------------ */
/* list_scheduled_goals                                                */
/* ------------------------------------------------------------------ */

export class ListScheduledGoalsCommand implements IMcpToolCommand<{
  goalId?: string;
}> {
  readonly name = "list_scheduled_goals";
  readonly description =
    "List the scheduled-goal catalogue from the D1 goal service (the catalogue lives in `unified_schedules`, `kind='goal'` rows), or inspect one goal when goalId is given. Read-only. Requires the chat turn's acting identity; the catalogue is the shared operator catalogue the schedule routes expose to any signed-in user.";
  readonly zodSchema = z.object({
    goalId: z.string().min(1).optional().describe("Optional goal id to inspect"),
  });

  async execute(
    input: { goalId?: string },
    context: McpToolContext,
  ): Promise<ScheduledGoalsGatewayResult> {
    const actingLogin = context.actingLogin?.();
    // Issue #6935 slice 5 — the hop target is the D1 goal service,
    // not the ScheduledAgent gateway anymore (the list backend moved).
    await recordGatewayHop(context, this.name, "D1GoalService");
    const result = await listScheduledGoalsViaGateway(context.env, actingLogin, input.goalId);
    context.audit("list_scheduled_goals", "mcp", {
      actingLogin: actingLogin ?? null,
      goalId: input.goalId ?? null,
      count: result.goals.length,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* trigger_scheduled_goal                                              */
/* ------------------------------------------------------------------ */

export class TriggerScheduledGoalCommand implements IMcpToolCommand<{
  goalId: string;
}> {
  readonly name = "trigger_scheduled_goal";
  readonly description =
    "Trigger one scheduled goal now through the ScheduledAgent gateway. Returns the agent's real tick outcome (jobs created/skipped, errors) — a budget-denied firing is reported in the tick, never as success. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    goalId: z.string().min(1).describe("The scheduled goal id"),
  });

  async execute(
    input: { goalId: string },
    context: McpToolContext,
  ): Promise<ScheduledGoalTriggerGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "ScheduledAgent");
    const result = await triggerScheduledGoalViaGateway(context.env, actingLogin, input.goalId);
    context.audit("trigger_scheduled_goal", "mcp", {
      actingLogin: actingLogin ?? null,
      goalId: input.goalId,
      jobsCreated: result.tick.jobsCreated,
      jobsSkipped: result.tick.jobsSkipped,
      errors: result.tick.errors.length,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* check_payment_budget                                                */
/* ------------------------------------------------------------------ */

export class CheckPaymentBudgetCommand implements IMcpToolCommand<{
  operation: string;
  amountCents: number;
}> {
  readonly name = "check_payment_budget";
  readonly description =
    "Ask PaymentsAgent whether a proposed spend is within budget: evaluates the BudgetGuard against the orchestrator spend bucket (the bucket chat-executed spend is attributed to in the ledger). A check records nothing. The verdict, including a denial's reason, is the guard's own. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    operation: z.string().min(1).describe("The budget-guarded operation name"),
    amountCents: z.number().int().positive().describe("The proposed spend, in cents"),
  });

  async execute(
    input: { operation: string; amountCents: number },
    context: McpToolContext,
  ): Promise<PaymentBudgetGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "PaymentsAgent");
    const result = await checkPaymentBudgetViaGateway(context.env, actingLogin, input);
    context.audit("check_payment_budget", "mcp", {
      actingLogin: actingLogin ?? null,
      operation: input.operation,
      amountCents: input.amountCents,
      agentId: result.agentId,
      allowed: result.allowed,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* get_payment_budget                                                  */
/* ------------------------------------------------------------------ */

export class GetPaymentBudgetCommand implements IMcpToolCommand<{
  operation?: string;
  amountCents?: number;
}> {
  readonly name = "get_payment_budget";
  readonly description =
    "Retrieve current payment budget and remaining spend allowance for agentic tools (e.g. options screener, market research, search.query, nlq.execute). Evaluates against BudgetGuard and the user's commercial tier. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    operation: z.string().optional().describe("The budget-guarded operation name (defaults to 'paid_options_screener')."),
    amountCents: z.number().int().positive().optional().describe("The proposed spend, in cents (defaults to 5)."),
  });

  async execute(
    input: { operation?: string; amountCents?: number },
    context: McpToolContext,
  ): Promise<PaymentBudgetGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "PaymentsAgent");
    const op = input.operation ?? "paid_options_screener";
    const amount = input.amountCents ?? 5;
    const result = await checkPaymentBudgetViaGateway(context.env, actingLogin, {
      operation: op,
      amountCents: amount,
    });
    context.audit("get_payment_budget", "mcp", {
      actingLogin: actingLogin ?? null,
      operation: op,
      amountCents: amount,
      agentId: result.agentId,
      allowed: result.allowed,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* get_payments_overview                                               */
/* ------------------------------------------------------------------ */

export class GetPaymentsOverviewCommand implements IMcpToolCommand<{
  limit?: number;
}> {
  readonly name = "get_payments_overview";
  readonly description =
    "Read the payments overview through PaymentsAgent: total spent today (cents) and the most recent payments from the ledger of record. Read-only. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    limit: z.number().int().positive().max(50).optional().describe("Recent payments to include (default 10)"),
  });

  async execute(
    input: { limit?: number },
    context: McpToolContext,
  ): Promise<PaymentsOverviewGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "PaymentsAgent");
    const result = await getPaymentsOverviewViaGateway(context.env, actingLogin, input.limit);
    context.audit("get_payments_overview", "mcp", {
      actingLogin: actingLogin ?? null,
      todaySpentCents: result.todaySpentCents,
      count: result.recentPayments.length,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* propose_stock_trade (#2349)                                         */
/* ------------------------------------------------------------------ */

const tradeActionSchema = z.enum(["BUY", "SELL", "BUY_TO_COVER", "SELL_SHORT"]);
const tradeOrderTypeSchema = z.enum(["MARKET", "LIMIT", "STOP", "STOP_LIMIT"]);

export class ProposeStockTradeCommand implements IMcpToolCommand<StockTradeProposalInput> {
  readonly name = "propose_stock_trade";
  readonly description =
    "Create a stock trade PROPOSAL through the TradingAgent gateway: the broker preview for the acting user's own account, returned as a pending-approval proposal. Preview only — this command never places an order; placement happens only through TradingAgent's approval gateway with an explicit authorizer decision. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    symbol: z.string().min(1).describe("The stock symbol"),
    action: tradeActionSchema.describe("BUY, SELL, BUY_TO_COVER, or SELL_SHORT"),
    quantity: z.number().positive().describe("Share quantity"),
    orderType: tradeOrderTypeSchema.optional().describe("Order type (optional)"),
    limitPrice: z.number().positive().optional().describe("Limit price (optional)"),
    stopPrice: z.number().positive().optional().describe("Stop price (optional)"),
    provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
  });

  async execute(
    input: StockTradeProposalInput,
    context: McpToolContext,
  ): Promise<TradeProposalGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "TradingAgent");
    const tenantBroker = await resolveTenantBrokerSelection(context.env);
    const provider = input.provider || tenantBroker || undefined;
    const proposalInput: StockTradeProposalInput = provider ? { ...input, provider } : input;
    const result = await proposeStockTradeViaGateway(context.env, actingLogin, proposalInput);
    context.audit("propose_stock_trade", "mcp", {
      actingLogin: actingLogin ?? null,
      symbol: input.symbol,
      action: input.action,
      quantity: input.quantity,
      status: result.status,
      orderId: result.proposal?.orderId ?? null,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* propose_options_trade (#2349)                                       */
/* ------------------------------------------------------------------ */

const optionLegSchema = z.object({
  underlyingSymbol: z.string().min(1).describe("The leg's underlying symbol"),
  securityType: z.literal("OPTN").describe("Leg security type (OPTN)"),
  side: z.enum(["BUY", "SELL"]).describe("Leg side"),
  quantity: z.number().positive().describe("Leg quantity"),
  optionType: z.enum(["CALL", "PUT"]).optional().describe("CALL or PUT (optional)"),
  strike: z.number().positive().optional().describe("Strike price (optional)"),
  expirationDate: z.string().optional().describe("Expiration date (optional)"),
});

export class ProposeOptionsTradeCommand implements IMcpToolCommand<OptionsTradeProposalInput> {
  readonly name = "propose_options_trade";
  readonly description =
    "Create an options trade PROPOSAL through the TradingAgent gateway: single-leg or multi-leg (spreads) via optionLegs, priced from the strategy net debit when given. Returns the broker preview as a pending-approval proposal. Preview only — this command never places an order; placement happens only through TradingAgent's approval gateway with an explicit authorizer decision. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    symbol: z.string().min(1).describe("The underlying symbol"),
    action: tradeActionSchema.describe("BUY, SELL, BUY_TO_COVER, or SELL_SHORT"),
    quantity: z.number().positive().describe("Contract quantity"),
    optionLegs: z.array(optionLegSchema).min(1).describe("The option legs (at least one)"),
    orderType: tradeOrderTypeSchema.optional().describe("Order type (optional)"),
    limitPrice: z.number().positive().optional().describe("Limit price (optional)"),
    stopPrice: z.number().positive().optional().describe("Stop price (optional)"),
    strategyNetDebit: z.number().optional().describe("Strategy net debit (optional)"),
    provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
  });

  async execute(
    input: OptionsTradeProposalInput,
    context: McpToolContext,
  ): Promise<TradeProposalGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "TradingAgent");
    const tenantBroker = await resolveTenantBrokerSelection(context.env);
    const provider = input.provider || tenantBroker || undefined;
    const proposalInput: OptionsTradeProposalInput = provider ? { ...input, provider } : input;
    const result = await proposeOptionsTradeViaGateway(context.env, actingLogin, proposalInput);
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
  }
}

/* ------------------------------------------------------------------ */
/* get_trading_accounts (#2349)                                        */
/* ------------------------------------------------------------------ */

export class GetTradingAccountsCommand implements IMcpToolCommand<{ provider?: string }> {
  readonly name = "get_trading_accounts";
  readonly description =
    "Read the acting user's broker accounts through their own TradingAgent instance. Read-only. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
  });

  async execute(input: { provider?: string }, context: McpToolContext): Promise<unknown> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "TradingAgent");
    const tenantBroker = await resolveTenantBrokerSelection(context.env);
    const provider = input.provider || tenantBroker || undefined;
    const result = await getTradingAccountsViaGateway(context.env, actingLogin, provider);
    context.audit("get_trading_accounts", "mcp", {
      actingLogin: actingLogin ?? null,
      provider: provider ?? null,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* get_trading_positions (#2349)                                       */
/* ------------------------------------------------------------------ */

export class GetTradingPositionsCommand implements IMcpToolCommand<{
  accountKey?: string;
  provider?: string;
}> {
  readonly name = "get_trading_positions";
  readonly description =
    "Read the acting user's broker positions through their own TradingAgent instance, optionally for one account. Read-only — this is the broker's live view. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    accountKey: z.string().min(1).optional().describe("Account key (optional)"),
    provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
  });

  async execute(
    input: { accountKey?: string; provider?: string },
    context: McpToolContext,
  ): Promise<unknown> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "TradingAgent");
    const tenantBroker = await resolveTenantBrokerSelection(context.env);
    const provider = input.provider || tenantBroker || undefined;
    const result = await getTradingPositionsViaGateway(context.env, actingLogin, provider ? { ...input, provider } : input);
    context.audit("get_trading_positions", "mcp", {
      actingLogin: actingLogin ?? null,
      accountKey: input.accountKey ?? null,
      provider: provider ?? null,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* get_trading_quote (#2349)                                           */
/* ------------------------------------------------------------------ */

export class GetTradingQuoteCommand implements IMcpToolCommand<{
  symbol: string;
  provider?: string;
}> {
  readonly name = "get_trading_quote";
  readonly description =
    "Read a quote for one symbol through the acting user's own TradingAgent instance. Read-only. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    symbol: z.string().min(1).describe("The symbol to quote"),
    provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
  });

  async execute(
    input: { symbol: string; provider?: string },
    context: McpToolContext,
  ): Promise<unknown> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "TradingAgent");
    const tenantBroker = await resolveTenantBrokerSelection(context.env);
    const provider = input.provider || tenantBroker || undefined;
    const result = await getTradingQuoteViaGateway(context.env, actingLogin, provider ? { ...input, provider } : input);
    context.audit("get_trading_quote", "mcp", {
      actingLogin: actingLogin ?? null,
      symbol: input.symbol,
      provider: provider ?? null,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* start_trade_approval (#2375)                                        */
/* ------------------------------------------------------------------ */

export class StartTradeApprovalCommand implements IMcpToolCommand<{
  orderId: string;
  provider?: string;
}> {
  readonly name = "start_trade_approval";
  readonly description =
    "Submit an existing trade proposal (the orderId returned by propose_stock_trade / propose_options_trade) to TradingAgent's approval gateway: starts the durable TradingTradeWorkflow run that waits for the human's decision (up to 24h) and, on an approved decision, settles the trade exactly once through TradingAgent. Returns the workflowId and awaiting_approval status. Places nothing by itself. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    orderId: z.string().min(1).describe("The proposal's order id"),
    provider: z.string().min(1).optional().describe("Broker provider id (optional)"),
  });

  async execute(
    input: { orderId: string; provider?: string },
    context: McpToolContext,
  ): Promise<TradeApprovalStartGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "TradingAgent");
    // Issue #2730: the same server-side traceparent resolver the
    // gateway hop reads also stamps the run's params, so the trade
    // workflow's steps join this trace (S17). Never a tool
    // argument — the S5 carrier discipline.
    const result = await startTradeApprovalViaGateway(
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
  }
}

/* ------------------------------------------------------------------ */
/* decide_trade_approval (#2375)                                       */
/* ------------------------------------------------------------------ */

export class DecideTradeApprovalCommand implements IMcpToolCommand<{
  workflowId: string;
  decision: "approved" | "rejected";
  reason?: string;
}> {
  readonly name = "decide_trade_approval";
  readonly description =
    "Deliver the human's approval decision for a trade approval run started by start_trade_approval. The authorizer identity is derived from the chat turn's acting identity server-side — it cannot be supplied as an argument. An approved decision settles the trade exactly once through TradingAgent; a rejected decision settles the proposal as rejected and places nothing. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    workflowId: z.string().min(1).describe("The approval run's workflowId"),
    decision: z.enum(["approved", "rejected"]).describe("approved or rejected"),
    reason: z.string().min(1).optional().describe("Decision reason (optional)"),
  });

  async execute(
    input: { workflowId: string; decision: "approved" | "rejected"; reason?: string },
    context: McpToolContext,
  ): Promise<TradeApprovalDecisionGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "TradingAgent");
    const result = await decideTradeApprovalViaGateway(context.env, actingLogin, input);
    context.audit("decide_trade_approval", "mcp", {
      actingLogin: actingLogin ?? null,
      workflowId: input.workflowId,
      decision: input.decision,
      delivered: result.delivered,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* get_trade_approval_status (#2375)                                   */
/* ------------------------------------------------------------------ */

export class GetTradeApprovalStatusCommand implements IMcpToolCommand<{
  workflowId: string;
}> {
  readonly name = "get_trade_approval_status";
  readonly description =
    "Read the status of a trade approval run (from start_trade_approval) from the TradingTradeWorkflow binding's own status surface: the run's status, and its outcome (settled/expired) once complete. Read-only. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    workflowId: z.string().min(1).describe("The approval run's workflowId"),
  });

  async execute(
    input: { workflowId: string },
    context: McpToolContext,
  ): Promise<TradeApprovalStatusGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "TradingAgent");
    const result = await getTradeApprovalStatusViaGateway(context.env, actingLogin, input);
    context.audit("get_trade_approval_status", "mcp", {
      actingLogin: actingLogin ?? null,
      workflowId: input.workflowId,
      status: result.status,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* Batch C shared input shapes (#2351)                                 */
/* ------------------------------------------------------------------ */

const transactionSnapLegSchema = z.object({
  action: z.string().min(1).describe("Leg action"),
  symbol: z.string().min(1).describe("Leg symbol"),
  strike: z.number().optional().describe("Leg strike (optional)"),
  expiry: z.string().optional().describe("Leg expiry (optional)"),
  type: z.string().optional().describe("Leg type (optional)"),
});

const transactionSnapSchema = z.object({
  transactionId: z.string().min(1).describe("The transaction id"),
  symbol: z.string().min(1).describe("The transaction symbol"),
  action: z.string().min(1).describe("The transaction action, e.g. BUY"),
  quantity: z.number().describe("The transaction quantity"),
  status: z.string().min(1).describe("The transaction status, e.g. executed"),
  price: z.number().optional().describe("Execution price (optional)"),
  orderType: z.string().optional().describe("Order type (optional)"),
  totalValue: z.number().optional().describe("Total value (optional)"),
  environment: z.string().optional().describe("Environment label (optional)"),
  accountKey: z.string().optional().describe("Account key (optional)"),
  commission: z.number().optional().describe("Commission (optional)"),
  timestamp: z.string().optional().describe("Transaction timestamp (optional)"),
  humanApproved: z
    .boolean()
    .optional()
    .describe("Set ONLY when a flow recorded an actual human approval for this transaction (optional)"),
  notes: z.string().optional().describe("Notes (optional)"),
  legs: z.array(transactionSnapLegSchema).optional().describe("Option legs (optional)"),
});

const transactionSnapJsonProperties = {
  transactionId: { type: "string", description: "The transaction id." },
  symbol: { type: "string", description: "The transaction symbol." },
  action: { type: "string", description: "The transaction action, e.g. BUY." },
  quantity: { type: "number", description: "The transaction quantity." },
  status: { type: "string", description: "The transaction status, e.g. executed." },
  price: { type: "number", description: "Execution price (optional)." },
  orderType: { type: "string", description: "Order type (optional)." },
  totalValue: { type: "number", description: "Total value (optional)." },
  environment: { type: "string", description: "Environment label (optional)." },
  accountKey: { type: "string", description: "Account key (optional)." },
  commission: { type: "number", description: "Commission (optional)." },
  timestamp: { type: "string", description: "Transaction timestamp (optional)." },
  humanApproved: {
    type: "boolean",
    description: "Set ONLY when a flow recorded an actual human approval for this transaction (optional).",
  },
  notes: { type: "string", description: "Notes (optional)." },
  legs: { type: "array", description: "Option legs: action, symbol, and optionally strike, expiry, type (optional)." },
};

/* ------------------------------------------------------------------ */
/* browser_snap_transaction (#2351)                                    */
/* ------------------------------------------------------------------ */

export interface BrowserSnapTransactionInput {
  transaction: TransactionSnapGatewayInput;
  channel?: string;
  caption?: string;
}

export class BrowserSnapTransactionCommand implements IMcpToolCommand<BrowserSnapTransactionInput> {
  readonly name = "browser_snap_transaction";
  readonly description =
    "Generate a transaction snap receipt through BrowserAgent and deliver it to the configured Slack destination. Delivery goes only where environment configuration sends it — this command accepts no webhook URL. The agent's result is returned verbatim: a not-delivered outcome is reported as such, never as a success. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    transaction: transactionSnapSchema.describe("The transaction to snap"),
    channel: z.string().min(1).optional().describe("Slack channel override (optional)"),
    caption: z.string().optional().describe("Caption (optional)"),
  });

  async execute(
    input: BrowserSnapTransactionInput,
    context: McpToolContext,
  ): Promise<BrowserAgentSnapResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "BrowserAgent");
    const result = await sendTransactionSnapViaGateway(context.env, actingLogin, input);
    context.audit("browser_snap_transaction", "mcp", {
      actingLogin: actingLogin ?? null,
      transactionId: input.transaction.transactionId,
      symbol: input.transaction.symbol,
      success: result.success,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* browser_capture_page (#2351)                                        */
/* ------------------------------------------------------------------ */

export interface BrowserCapturePageInput {
  url: string;
  caption?: string;
  channel?: string;
}

export class BrowserCapturePageCommand implements IMcpToolCommand<BrowserCapturePageInput> {
  readonly name = "browser_capture_page";
  readonly description =
    "Capture a rendered page snapshot through BrowserAgent and deliver it to the configured Slack destination. Delivery goes only where environment configuration sends it — this command accepts no webhook URL. The agent's result is returned verbatim, including a not-delivered outcome. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    url: z.string().min(1).describe("The page URL to capture"),
    caption: z.string().optional().describe("Caption (optional)"),
    channel: z.string().min(1).optional().describe("Slack channel override (optional)"),
  });

  async execute(
    input: BrowserCapturePageInput,
    context: McpToolContext,
  ): Promise<BrowserAgentSnapResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "BrowserAgent");
    const result = await capturePageSnapshotViaGateway(context.env, actingLogin, input);
    context.audit("browser_capture_page", "mcp", {
      actingLogin: actingLogin ?? null,
      url: input.url,
      success: result.success,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* browser_scrape_tables (#2351)                                       */
/* ------------------------------------------------------------------ */

export class BrowserScrapeTablesCommand implements IMcpToolCommand<{ url: string }> {
  readonly name = "browser_scrape_tables";
  readonly description =
    "Scrape structured DOM tables from a rendered page through BrowserAgent. Read-only. The inspect result is returned verbatim, including its provenance labelling: when no real browser capture was available, the screenshot is labelled a placeholder and must not be presented as a capture of the page. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    url: z.string().min(1).describe("The page URL to scrape"),
  });

  async execute(
    input: { url: string },
    context: McpToolContext,
  ): Promise<BrowserInspectResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "BrowserAgent");
    const result = await scrapePageTablesViaGateway(context.env, actingLogin, input.url);
    context.audit("browser_scrape_tables", "mcp", {
      actingLogin: actingLogin ?? null,
      url: input.url,
      success: result.success,
      screenshotKind: result.screenshotKind ?? null,
      tables: result.tables?.length ?? 0,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* slack_send_pre_trade_approval (#2351)                               */
/* ------------------------------------------------------------------ */

const approvalDraftSchema = z.object({
  orderId: z.string().min(1).describe("The draft order id"),
  symbol: z.string().min(1).describe("The draft symbol"),
  action: z.enum(["BUY", "SELL", "BUY_TO_COVER", "SELL_SHORT"]).describe("The draft action"),
  quantity: z.number().positive().describe("The draft quantity"),
  orderType: z.enum(["MARKET", "LIMIT", "STOP", "STOP_LIMIT"]).optional().describe("Order type (optional)"),
  limitPrice: z.number().positive().optional().describe("Limit price (optional)"),
  estimatedPrice: z
    .union([z.number(), z.string()])
    .optional()
    .describe("Estimated price (optional)"),
  estimatedTotal: z
    .union([z.number(), z.string()])
    .optional()
    .describe("Estimated total (optional)"),
  commission: z.union([z.number(), z.string()]).optional().describe("Commission (optional)"),
  proposerDid: z.string().optional().describe("Proposer DID (optional)"),
  expiresAt: z.string().optional().describe("Expiry (optional)"),
  notes: z.string().optional().describe("Notes (optional)"),
});

export interface SlackSendPreTradeApprovalInput {
  draft: PreTradeApprovalDraftGatewayInput;
  channel?: string;
  threadTs?: string;
}

export class SlackSendPreTradeApprovalCommand implements IMcpToolCommand<SlackSendPreTradeApprovalInput> {
  readonly name = "slack_send_pre_trade_approval";
  readonly description =
    "Post a pre-trade approval ticket — the strict human-in-the-loop gate card — for an existing order draft to the configured Slack destination through SlackAgent. This command only REQUESTS the human decision: it approves nothing and executes nothing, and no trade can proceed without the human authorization the ticket asks for. Delivery goes only where environment configuration sends it — this command accepts no webhook URL. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    draft: approvalDraftSchema.describe("The order draft"),
    channel: z.string().min(1).optional().describe("Slack channel override (optional)"),
    threadTs: z.string().min(1).optional().describe("Thread timestamp (optional)"),
  });

  async execute(
    input: SlackSendPreTradeApprovalInput,
    context: McpToolContext,
  ): Promise<PreTradeApprovalTicketGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "SlackAgent");
    const result = await sendPreTradeApprovalTicketViaGateway(context.env, actingLogin, input);
    context.audit("slack_send_pre_trade_approval", "mcp", {
      actingLogin: actingLogin ?? null,
      orderId: result.orderId,
      symbol: input.draft.symbol,
      success: result.success,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* slack_dispatch_transaction_snap (#2351)                             */
/* ------------------------------------------------------------------ */

export interface SlackDispatchTransactionSnapInput {
  transaction: TransactionSnapGatewayInput;
  channel?: string;
  caption?: string;
}

export class SlackDispatchTransactionSnapCommand implements IMcpToolCommand<SlackDispatchTransactionSnapInput> {
  readonly name = "slack_dispatch_transaction_snap";
  readonly description =
    "Dispatch a transaction snap to the configured Slack destination through SlackAgent (which coordinates BrowserAgent for the receipt image). Delivery goes only where environment configuration sends it — this command accepts no webhook URL. The agent's result is returned verbatim, including a not-delivered outcome. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    transaction: transactionSnapSchema.describe("The transaction to snap"),
    channel: z.string().min(1).optional().describe("Slack channel override (optional)"),
    caption: z.string().optional().describe("Caption (optional)"),
  });

  async execute(
    input: SlackDispatchTransactionSnapInput,
    context: McpToolContext,
  ): Promise<BrowserAgentSnapResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "SlackAgent");
    const result = await dispatchTransactionSnapViaGateway(context.env, actingLogin, input);
    context.audit("slack_dispatch_transaction_snap", "mcp", {
      actingLogin: actingLogin ?? null,
      transactionId: input.transaction.transactionId,
      symbol: input.transaction.symbol,
      success: result.success,
    });
    return result;
  }
}

/* #7838: mcp_screener_screen_run command retired — mcp_screener_screen_run is
   generated from the SupraRes registry (screenerRoutes.ts). */

/* ------------------------------------------------------------------ */
/* run_options_strategy_screen (#2581)                                 */
/* ------------------------------------------------------------------ */

// Issue #8016: derived from the one catalogue universe definition
// (via the trading registry table); TECH is a sector, not a universe.
const SCREEN_UNIVERSE_IDS = Object.keys(UNIVERSES) as UniverseId[];

export class RunOptionsStrategyScreenCommand implements IMcpToolCommand<MeshOptionsStrategyGatewayInput> {
  readonly name = "run_options_strategy_screen";
  readonly description =
    "Screen options strategies over a named universe (NASDAQ100, SP100, SP500, RUSSELL2000, ETF, LEV_ETF) by structured constraints through the mesh options-strategy gateway: the strategy type is validated against the engine's strategy catalog (an id, label, or alias — e.g. \"put_credit_spread\" or \"Bull Put Credit Spread\"), the universe resolves to its symbol batch, and the existing options evaluation engine ranks candidate spreads under the stated caps (maxLoss, minProfit, minRewardRisk, DTE window). Returns the engine's ranked candidates with the constraint echo; an empty result is an honest no-qualifying-spreads payload, not an error. Research only — places no orders. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    universe: z
      .enum(SCREEN_UNIVERSE_IDS.filter((u) => u !== "ALL") as [UniverseId, ...UniverseId[]])
      .optional()
      .describe("The universe to screen (default NASDAQ100)"),
    strategyType: z.string().min(1).optional().describe("Strategy catalog id, label, or alias"),
    maxLoss: z.number().positive().optional().describe("Max loss cap per spread in dollars"),
    minProfit: z.number().nonnegative().optional().describe("Minimum max-profit floor per spread in dollars"),
    minRewardRisk: z.number().nonnegative().optional().describe("Reward/risk scoring floor"),
    thesis: z
      .enum(["bullish", "bearish", "range_bound", "large_move"])
      .optional()
      .describe("Scan thesis (default: the strategy's catalog thesis)"),
    riskProfile: z
      .enum(["conservative", "balanced", "aggressive"])
      .optional()
      .describe("Ranking posture (default balanced)"),
    broker: z.enum(PROVIDER_DEFINITIONS.filter((d) => d.execution?.supports.optionChains).map((d) => d.id) as [string, ...string[]]).optional().describe("Run against this broker's option chains"),
    mode: z.enum(["paper", "live"]).optional().describe("Execution mode for this run"),
    accountId: z.string().min(1).optional().describe("Broker account to scope the run to"),
    minDte: z.number().int().positive().optional().describe("Minimum days to expiration"),
    maxDte: z.number().int().positive().optional().describe("Maximum days to expiration"),
    minProbabilityOfProfit: z.number().min(0).max(1).optional().describe("Probability-of-profit floor, 0–1"),
    requireFresh: z.boolean().optional().describe("Require fresh quotes only"),
  });

  async execute(
    input: MeshOptionsStrategyGatewayInput,
    context: McpToolContext,
  ): Promise<MeshOptionsStrategyScreenResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "ScreenerAgent");
    const result = await runOptionsStrategyScreenViaGateway(undefined, undefined, 
      meshOptionsStrategyGatewayContextFromMcp(context),
      actingLogin,
      input,
    );
    context.audit("run_options_strategy_screen", "mcp", {
      actingLogin: actingLogin ?? null,
      universe: result.universe,
      status: result.status,
      count: result.count,
      strategyTypes: result.constraints.strategyTypes,
      // Issue #5190 — the context this run executed under.
      broker: typeof input.broker === "string" ? input.broker : "tenant",
      mode: input.mode ?? "resolved",
      accountId: input.accountId ?? null,
    });
    return result;
  }
}

export class OptionsCopilotStageControlCommand implements IMcpToolCommand<OptionsStageControlGatewayInput> {
  readonly name = "options_copilot_stage_control";
  readonly description =
    "Drive one stage of one options or strategy screen run from the Options Copilot turn: run, re-run, stop, resume, or cancel a stage by (runId, stageId) on the 8-stage options/strategy vocabulary (plan, chainFetch, enrich, screen, risk, persistCanonicalResults, shapeReport, deliver). The strategy vocabulary (#4272) is the same 8 stages by design — the strategy pipeline is the eight-stage options pipeline over strategy ports — so a strategy run (engine job strategy-screen:<runId>) supports the same per-stage operations as an options run (engine job options-screen:<runId>), with the same gates. The run must have been dispatched from the copilot turn through the engine-routed workflow, so its engine record is durable in this host; runs on other hosts, in-memory paid-screen runs, and runs dispatched before #4066 persisted requests refuse by name with the stage + reason, never as an absence. A goal-shape run dispatched through the workflow host (#4859) is controllable per stage over the D1 residency stores; a goal run whose job record is not D1-addressable still refuses by name (#4274). The manual route's shapeReport/deliver cannot be rebuilt in a chat turn and refuse by name. Research only — places no orders. Requires the chat turn's acting identity.";
  readonly zodSchema = z.object({
    runId: z.string().min(1).describe("The options or strategy run id to control"),
    stage: z
      .enum([...OPTIONS_PIPELINE_STAGES] as [OptionsPipelineStage, ...OptionsPipelineStage[]])
      .describe("One of the 8 addressable options/strategy stages"),
    operation: z
      .enum(["run", "rerun", "stop", "resume", "cancel"])
      .describe("The stage operation"),
  });

  async execute(
    input: OptionsStageControlGatewayInput,
    context: McpToolContext,
  ): Promise<OptionsStageControlGatewayResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "OrchestratorAgent");
    const result = await controlOptionsStageViaGateway(undefined, undefined, 
      meshOptionsStageControlGatewayContextFromMcp(context),
      actingLogin,
      input,
    );
    context.audit("options_copilot_stage_control", "mcp", {
      actingLogin: actingLogin ?? null,
      runId: result.runId,
      stage: result.stage,
      operation: result.operation,
      state: result.state,
    });
    return result;
  }
}

/* ------------------------------------------------------------------ */
/* stock_copilot_status & stock_copilot_control (#3513)               */
/* ------------------------------------------------------------------ */

export function meshStockCopilotGatewayContextFromMcp(context: McpToolContext): StockCopilotGatewayDeps {
  const storage = context.storage as unknown as
    | { sql?: any }
    | undefined;
  const sql = storage?.sql;
  if (!sql) {
    throw new MeshGatewayError(
      "gateway_unavailable",
      "Stock Copilot gateway cannot access SQLite: executing context carries no instance SQL storage.",
    );
  }
  return {
    env: context.env,
    sql: sql,
    // #7893: SupraSet D1 settings only — no DO mas_settings port.
    readSettingRaw: (key: string) =>
      readActingLoginSetting(context.env as never, async () => context.actingLogin?.(), key),
    writeSetting: async (key: string, value: string) => {
      try {
        await writeActingLoginSetting(context.env as never, async () => context.actingLogin?.(), key, value);
      } catch (e) {
        structuredLog.error("stock_copilot.setting_write_failed", {
          message: "Failed to write setting via MCP gateway",
          key,
          error: e instanceof Error ? e.message : String(e),
        });
        throw e;
      }
    },
    audit: (type, agent, payload) => {
      try {
        context.audit(type, agent, payload);
      } catch {}
    },
  };
}

export class StockCopilotStatusCommand implements IMcpToolCommand<Record<string, never>> {
  readonly name = "stock_copilot_status";
  // Issue #4164: this payload also answers "how many strategies do you
  // know" (`strategies`) and "which broker in which mode" (`activeBroker`,
  // `activeMode`) - the two questions the copilot used to answer from
  // synthesized knowledge after a failed document search.
  readonly description =
    "Inspect the real-time status of the autonomous Stock Copilot trading loop. This is the authoritative source for: the strategies the loop runs (`strategies` — the answer to \"how many / which strategies do you know\"), the active broker and mode (`activeBroker`, `activeMode` — the answer to \"which broker in which mode\"), the current and enabled sessions, open positions with bracket exit targets (take-profit, stop-loss), recently closed trades, and recent cycle activity/refusal telemetry.";
  readonly zodSchema = z.object({});

  async execute(
    _input: Record<string, never>,
    context: McpToolContext,
  ): Promise<StockCopilotStatusResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "OrchestratorAgent");
    const result = await getStockCopilotStatusViaGateway(undefined, undefined, 
      meshStockCopilotGatewayContextFromMcp(context),
      actingLogin,
    );
    context.audit("stock_copilot_status", "mcp", {
      actingLogin: actingLogin ?? null,
      status: result.status,
      activeBroker: result.activeBroker,
      activeMode: result.activeMode,
      openCount: result.openPositions.length,
    });
    return result;
  }
}

export class StockCopilotControlCommand implements IMcpToolCommand<StockCopilotControlInput> {
  readonly name = "stock_copilot_control";
  readonly description =
    "Pause or resume the autonomous Stock Copilot trading loop, enable/disable 24/7 Autopilot and emergency kill-switch, configure Autopilot risk limits, switch interactive Chat Copilot execution mode ('hitl' vs 'autonomous'), set cycle cadence/interval, update enabled trading sessions, configure watch universe, switch loop execution mode (deterministic vs agentic), or toggle RSI mode (governed vs self).";
  readonly zodSchema = z.object({
    paused: z.boolean().optional().describe("Pause or resume the loop"),
    pauseUntil: z.string().optional().describe("Pause trading until specific time (e.g. '9:30 AM')"),
    autopilotRunning: z.boolean().optional().describe("Enable or disable the autonomous Autopilot envelope"),
    copilotExecutionMode: z.enum(["hitl", "autonomous"]).optional().describe("Interactive chat execution mode ('hitl' or 'autonomous')"),
    killSwitch: z.boolean().optional().describe("Engage or clear the emergency Autopilot kill-switch"),
    killSwitchReason: z.string().optional().describe("Reason for engaging the emergency kill-switch"),
    autopilotLimits: z
      .object({
        maxPositionPct: z.number().positive().max(100).optional(),
        minCashReservePct: z.number().min(0).max(100).optional(),
        maxOrdersPerDay: z.number().int().positive().optional(),
        drawdownAlertPct: z.number().positive().max(100).optional(),
        universeAllowlist: z.array(z.string()).optional(),
      })
      .optional()
      .describe("Optional Autopilot risk policy limit overrides"),
    cadence: z.string().optional().describe("Cycle interval cadence (e.g. 'every 1 hour', 'every 30 minutes')"),
    sessions: z.array(z.enum(COPILOT_SESSIONS as unknown as [string, ...string[]])).optional().describe("Enabled session IDs"),
    universe: z.union([z.string(), z.array(z.string())]).optional().describe("Universe preset or ticker array"),
    strategies: z.union([z.string(), z.array(z.string())]).optional().describe("Strategy array or 'all'"),
    executionMode: z.enum(["deterministic", "agentic"]).optional().describe("Execution mode"),
    rsiMode: z.enum(["governed", "self"]).optional().describe("RSI mode ('governed' or 'self')"),
  });

  async execute(
    input: StockCopilotControlInput,
    context: McpToolContext,
  ): Promise<StockCopilotControlResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "OrchestratorAgent");
    const result = await controlStockCopilotViaGateway(undefined, undefined, 
      meshStockCopilotGatewayContextFromMcp(context),
      actingLogin,
      input,
    );
    context.audit("stock_copilot_control", "mcp", {
      actingLogin: actingLogin ?? null,
      paused: result.paused,
      enabledSessions: result.enabledSessions,
      executionMode: result.executionMode,
    });
    return result;
  }
}

export class StockCopilotLearningsCommand implements IMcpToolCommand<{ limit?: number }> {
  readonly name = "stock_copilot_learnings";
  readonly description =
    "Retrieve distilled learnings, critic verdicts, and self-corrections from recent autonomous Stock Copilot cycles. Explains past adaptation recommendations and trade rejections.";
  readonly zodSchema = z.object({
    limit: z.number().int().positive().max(100).optional().describe("Maximum learning records to return"),
  });

  async execute(
    input: { limit?: number },
    context: McpToolContext,
  ): Promise<StockCopilotLearningsResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "OrchestratorAgent");
    const result = await getLearningsViaGateway(undefined, undefined, 
      meshStockCopilotGatewayContextFromMcp(context),
      actingLogin,
      input.limit,
    );
    context.audit("stock_copilot_learnings", "mcp", {
      actingLogin: actingLogin ?? null,
      count: result.learnings.length,
    });
    return result;
  }
}

export class StockCopilotEvaluateCommand implements IMcpToolCommand<{ symbol: string; strategies?: string[] }> {
  readonly name = "stock_copilot_evaluate";
  readonly description =
    "Evaluate a single stock symbol against the Copilot's active pattern and quantitative strategies on demand without placing orders or modifying portfolio positions.";
  readonly zodSchema = z.object({
    symbol: z.string().min(1).describe("Stock ticker symbol"),
    strategies: z.array(z.string()).optional().describe("Optional strategy IDs"),
  });

  async execute(
    input: { symbol: string; strategies?: string[] },
    context: McpToolContext,
  ): Promise<StockCopilotEvaluationResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "OrchestratorAgent");
    const result = await evaluateStockCopilotViaGateway(undefined, undefined, 
      meshStockCopilotGatewayContextFromMcp(context),
      actingLogin,
      input.symbol,
      input.strategies,
    );
    context.audit("stock_copilot_evaluate", "mcp", {
      actingLogin: actingLogin ?? null,
      symbol: result.symbol,
      barsCount: result.barsCount,
    });
    return result;
  }
}

export class StockCopilotIntrospectCommand implements IMcpToolCommand<{
  fileProposalGapId?: string;
  approveProposalFiling?: boolean;
}> {
  readonly name = "stock_copilot_introspect";
  readonly description =
    "Perform runtime tool-driven reflection and self-explanation of the Stock Copilot: inspects active tools mapped across the 5-stage execution pipeline (Feed, Enrich, Analyze, Generate, Deliver), live configuration state from DO SQLite (cadence, sessions, broker/mode, universe, pause), and distilled learnings from recent cycle executions.";
  readonly zodSchema = z.object({
    fileProposalGapId: z.string().optional().describe("Optional: the gapId of a governed proposal to FILE as a GitHub issue after the introspection. Requires approveProposalFiling=true (#5057)."),
    approveProposalFiling: z.boolean().optional().describe("Optional: explicit human approval for filing fileProposalGapId. Filing refuses without it \u2014 the agent proposes, the human disposes."),
  });

  async execute(
    input: { fileProposalGapId?: string; approveProposalFiling?: boolean },
    context: McpToolContext,
  ): Promise<
    StockCopilotIntrospectionResult & {
      filedProposal?: { gapId: string; number: number; url: string };
    }
  > {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "OrchestratorAgent");
    const gatewayContext = meshStockCopilotGatewayContextFromMcp(context);
    const result = await introspectStockCopilotViaGateway(undefined, undefined, 
      gatewayContext,
      actingLogin,
    );
    context.audit("stock_copilot_introspect", "mcp", {
      actingLogin: actingLogin ?? null,
      broker: result.configuration.broker,
      mode: result.configuration.mode,
      stagesCount: result.pipeline.length,
    });
    if (!input.fileProposalGapId) return result;
    const filed = await fileStockCopilotProposalViaGateway(undefined, undefined, 
      gatewayContext,
      actingLogin,
      {
        gapId: input.fileProposalGapId,
        approve: input.approveProposalFiling === true,
      },
      result.reflection.capabilityProposals,
    );
    return { ...result, filedProposal: filed };
  }
}

/* ------------------------------------------------------------------ */
/* stock_copilot_remediate_gaps                                       */
/* ------------------------------------------------------------------ */

export class StockCopilotRemediateGapsCommand implements IMcpToolCommand<{ pipelineChainSource?: string }> {
  readonly name = "stock_copilot_remediate_gaps";
  readonly description =
    "Autonomously remediate diagnosed platform gaps: kicks off or resumes stalled 5-stage pipeline chains (Feed -> Enrich -> Analyze -> Generate -> Deliver), clears execution bottlenecks, confirms Cloudflare Workers/DO runtime invariant (zero Kafka/RabbitMQ), and verifies payment tool allowance.";
  readonly zodSchema = z.object({
    pipelineChainSource: z.string().optional().describe("The pipeline chain to run/resume (e.g. 'nasdaq100 pipeline'). Defaults to 'nasdaq100 pipeline'."),
  });

  async execute(
    input: { pipelineChainSource?: string },
    context: McpToolContext,
  ): Promise<PlatformRemediationResult> {
    const actingLogin = context.actingLogin?.();
    await recordGatewayHop(context, this.name, "OrchestratorAgent");
    const sql = context.orm?.getSql?.() ?? (context.storage as any)?.sql;
    const result = await remediatePlatformGaps({
      env: context.env,
      userLogin: actingLogin ?? "owner",
      sql,
      sessionId: context.sessionId,
      readSettingRaw: (key: string) =>
        readActingLoginSetting(context.env as never, async () => actingLogin, key),
      pipelineChainSource: input.pipelineChainSource,
    });
    context.audit("stock_copilot_remediate_gaps", "mcp", {
      actingLogin: actingLogin ?? null,
      remediated: result.remediated,
      actionsCount: result.actions.length,
    });
    return result;
  }
}

