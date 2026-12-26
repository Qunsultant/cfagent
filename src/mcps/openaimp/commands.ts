/**
 * GoF Command Pattern & Factory Pattern: Platform MCP Tools
 *
 * Implements:
 * - GoF Command Pattern: Every capability is an encapsulated IMcpToolCommand.
 * - GoF Factory Pattern: McpToolFactory instantiates, registers, and dispatches commands.
 * - SOLID Single Responsibility Principle (SRP): Each command class does only its designated task.
 * - SOLID Open/Closed Principle (OCP): New tools can be plugged in without modifying existing commands.
 * - SOLID Liskov Substitution Principle (LSP): All commands are polymorphically interchangeable.
 * - GRASP Information Expert: Database and payment domain queries delegate to the respective entities.
 * - GRASP Low Coupling & High Cohesion: Commands interact through McpToolContext / McpSystemFacade.
 */

import { BusinessError } from "../../outcomes/outcomeAspects";
import { resolveAgentDbBinding } from "../../data/d1RetentionAdapters";
import { z } from "zod";
import { requireOrm } from "../../data/ormFacade";
import {
  executeMcpTool,
  findMcpTool,
  mcpToolDefinitions,
  type McpToolExecutionInput,
} from "../../services/mcpToolDispatch";
import {
  ALLOWED_QUERY_TABLES,
  executeConfirmPaymentDraft,
  executeDraftPayment,
  executeGetAuditEvents,
  executeGetPaymentGateways,
  executeGetRevenueSummary,
  executeGetTransactions,
  executeListDatabaseTables,
  executeManageSessionMemory,
  executeQueryTableData,
} from "../../services/platformDomainCommands";
import { getMarketplacePortsForMcp } from "../../services/workerMcpResources";
import { createETradeService } from "../../services/etrade";
import { auditEventPort } from "@supra/aud";
import { GetJobStageStatusCommand, GetJobStatusCommand } from "./jobStatusCommands";
import {
  BrokerOrderCancelAllCommand,
  BrokerOrderCancelCommand,
  BrokerOrderCancelTickerCommand,
  BrokerOrderCreateCommand,
  BrokerOrderPreviewCommand,
  BrokerOrderReplaceCommand,
  BrokerOrdersListCommand,
} from "./brokerOrderCommands";
import {
  StockCopilotJobControlCommand,
  StockCopilotStageControlCommand,
} from "./jobStageControlCommands";
import { SetJobExecutionModeCommand } from "./jobExecutionModeCommands";
import type { IMcpToolCommand, McpToolContext } from "../../patterns/interfaces";
import { computeMarketplaceRevenueSummary } from "../../data/marketplacePorts";
// Issue #5175 slice 5: the resolver reads through slice 2's resolve
// port (never a second read path); the shared shape is idResolution.
import { createD1RunRegistryPorts } from "../../data/createRunRegistryPorts";
import { toIdResolution } from "../../services/idResolution";
import {
  createProductionMcpPermissionPort,
  declareToolScope,
  executeWithPermissionGate,
  type McpScope,
} from "@supra/sec/authz/mcpPermissionPorts";
import {
  isSupportedGateway,
  SUPPORTED_GATEWAYS,
  type SupportedGateway,
} from "../../services/payments";
import {
  AGENTIC_WALLET_MODE_SWITCH,
  paymentsConfigErrorEvent,
  PAYMENTS_CONFIRM_MODE_SWITCH,
  PAYMENTS_CREATE_MODE_SWITCH,
  PAYMENTS_TRANSACTIONS_MODE_SWITCH,
  PREMIUM_RESEARCH_MODE_SWITCH,
  PREMIUM_SCREENER_MODE_SWITCH,
  resolvePaymentsSwitchByKey,
  type PaymentsModeValues,
  type PaymentsSurfaceMode,
} from "../../config/agenticPaymentsModes";
import { AGENT_DIDS, createDidAttestation, getUserDid } from "../../agents/did";
import { executeNaturalLanguageQuery } from "../../agents/nlq";
import { registerDraftOwner } from "../../payments/draftOwners";
import {
  ETradeMarketScanCommand,
  ETradeGetQuoteCommand,
  ETradePreviewOrderCommand,
  ETradeExecuteOrderCommand,
  ETradeGetPositionsCommand,
  ETradeAuthStatusCommand,
  ETradeAccountDiscoveryCommand,
  // Issue #4660 (matrix gap 8): the order read and the one-order cancel.
  ETradeOrdersCommand,
  ETradeCancelOrderCommand,
} from "./etradeCommands";
import {
  MarketDataGetQuoteCommand,
  MarketDataFundamentalsCommand,
  MarketDataHistoricalBarsCommand,
  MarketDataResearchCommand,
  AlpacaSnapshotCommand,
  AlpacaAccountCommand,
  AlpacaPositionsCommand,
  AlpacaOrdersCommand,
  AlpacaPlaceOrderCommand,
  AlpacaExecuteOrderCommand,
  AlpacaPlaceBracketLadderCommand,
  AlpacaCancelBracketLadderCommand,
  AlpacaGetOptionChainCommand,
  AlpacaGetQuoteCommand,
  AlpacaPreviewOrderCommand,
  DeprecatedToolAlias,
} from "./marketDataCommands";
import { TradingLimitsCommand } from "./tradingLimitCommands";
import {
  PublicCancelOrderCommand,
  PublicAccountCommand,
  PublicGetQuoteCommand,
  PublicOrdersCommand,
  PublicPlaceOrderCommand,
  PublicPreviewOrderCommand,
} from "./publicCommands";
import { BrokerAccountBindingCommand } from "./accountBindingCommands";
import {
  AlpacaCancelAllCommand,
  AlpacaCancelOrderCommand,
  AlpacaReplaceOrderCommand,
  AlpacaExerciseOptionCommand,
  AlpacaCancelTickerCommand,
} from "./cancelOrderCommands";
import {
  PaidOptionsScreenerCommand,
  PaidMarketResearchCommand,
  AgenticWalletStatusCommand,
} from "./agenticPaymentCommands";
import {
  BrowserInspectCommand,
  BrowserScreenshotCommand,
  DispatchTradingWebhookCommand,
  SandboxRunCommand,
  QuantBacktestCommand,
  ThinkTradeValidationCommand,
  AISearchFinancialDocsCommand,
  AISearchAgentSearchCommand,
  DurableTWAPOrderCommand,
} from "./cloudflareAgentCommands";
import { ChainRunCommand, GoalCompileCommand, GoalScheduleCommand } from "./goalChainCommands";
import { WebFetchCommand } from "./webFetchCommands";
import {
  AgentDbAuditHistoryCommand,
  AgentDbChainStatusCommand,
  AgentDbJobsHistoryCommand,
  AgentDbReportsListCommand,
  AgentDbTraceGetCommand,
} from "./agentDbReadCommands";
import { WebSearchCommand } from "./webSearchCommands";
import {
  RunFeedJobCommand,
  GetFeedJobStatusCommand,
  ListFeedJobsCommand,
  ManageFeedJobCommand,
  GetFeedJobScheduleCommand,
  SetFeedJobScheduleCommand,
} from "@supra/tap/commands";
import {
  RunEnrichJobCommand,
  GetEnrichJobStatusCommand,
  ListEnrichJobsCommand,
  ManageEnrichJobCommand,
} from "./enrichJobCommands";
import {
  RunAnalyzeJobCommand,
  GetAnalyzeJobStatusCommand,
  ListAnalyzeJobsCommand,
  ManageAnalyzeJobCommand,
} from "./analyzeJobCommands";
import {
  RunResearchJobCommand,
  DefinePipelineChainCommand,
  ResearchConfigCommand,
} from "./researchJobCommands";
import {
  RunGenerateJobCommand,
  GetGenerateJobStatusCommand,
  ListGenerateJobsCommand,
  ManageGenerateJobCommand,
} from "./generateJobCommands";
import {
  RunDeliverJobCommand,
  GetDeliverJobStatusCommand,
  ListDeliverJobsCommand,
  ManageDeliverJobCommand,
} from "./deliverJobCommands";
import {
  RunPipelineChainCommand,
  GetPipelineChainStatusCommand,
  ListPipelineChainsCommand,
  ManagePipelineChainCommand,
} from "./chainJobCommands";
import { ManageTenantsCommand } from "./bizCopilotTenantCommands";

import { searchPlatformKnowledge } from "../../services/platformKnowledge";
// Issue #3342: the "search" contract's AI-search attempt reads the
// namespace binding through this helper (the public-endpoint fetch
// it replaced is retired).
import { searchAiSearchNamespaceChunks } from "../../agents/aiSearchPaths";
import {
  KNOWLEDGE_MODE_SWITCH,
  MEMORY_READ_MODE_SWITCH,
  applyMemoryReadCap,
  knowledgeConfigErrorEvent,
  levelsForKnowledge,
  levelsForMemory,
  memoryConfigErrorEvent,
  resolveKnowledgeMode,
  resolveMemoryReadMode,
  type KnowledgeMode,
  type MemoryReadMode,
} from "../../config/knowledgeMemoryModes";
import {
  NLQ_MODE_SWITCH,
  levelsForNlq,
  nlqConfigErrorEvent,
  resolveNlqMode,
} from "../../config/nlqModes";
import {
  JOB_LIST_ENVELOPE_SWITCH,
  applyJobListEnvelope,
  jobsConfigErrorEvent,
  levelsForJobListEnvelope,
  resolveJobListEnvelope,
  type JobListEnvelope,
} from "../../supra/supraflo/core/asyncJobModes";
import {
  ADS_REVENUE_SWITCHES,
  adsRevenueConfigErrorEvent,
  categoryCreateId,
  categoryCreateSlug,
  categoryCreateValues,
  categoryListOptions,
  categoryUpdatePatch,
  externalAdClickEarnings,
  externalAdCreateId,
  externalAdCreateValues,
  externalAdImpressionEarnings,
  externalAdListOptions,
  externalAdUpdatePatch,
  levelsForDomain,
  referralCreateValues,
  referralListOptions,
  resolveAdsRevenueMode,
  type AdsRevenueDomain,
  type AdsRevenueMode,
} from "../../config/adsRevenueModes";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "mcps/openaimp/commands",
});

/**
 * #1721: resolves one ads/revenue switch for an MCP execution in
 * run > session > user > env > builtin order. Run = the per-call
 * `mode` input; session/user = context.scopedModes carriers; env =
 * context.env. An invalid winning value fails closed to "rest" and
 * is logged + audited as `<domain>.config_error`.
 */
function resolveCommandMode(
  context: McpToolContext,
  domain: AdsRevenueDomain,
  run: unknown,
): AdsRevenueMode {
  const switchName = ADS_REVENUE_SWITCHES[domain];
  const resolved = resolveAdsRevenueMode(
    levelsForDomain(
      context.scopedModes,
      domain,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[switchName],
    ),
  );
  if (resolved.invalid) {
    structuredLog.error(adsRevenueConfigErrorEvent(domain), {
      message: `[ads-revenue] invalid ${switchName} value ${JSON.stringify(resolved.raw)} — failing closed to "rest"`,
      switch: switchName,
      raw: resolved.raw ?? null,
      resolved: "rest",
    });
    context.audit(adsRevenueConfigErrorEvent(domain), "orchestrator", {
      setting: switchName,
      value: resolved.raw ?? "",
      resolved: "rest",
    });
  }
  return resolved.mode;
}

/**
 * #1728: resolves one agentic-payments switch for an MCP execution in
 * run > session > user > env > builtin order. Run = the per-call
 * `mode` input; session/user = context.scopedPaymentsModes carriers;
 * env = context.env. `legacy` is the calling tool's own legacy
 * contract ("mcp" for every MCP command here). An invalid winning
 * value fails closed to `legacy` and is logged + audited as
 * payment.config_error.
 */
function resolvePaymentsCommandMode(
  context: McpToolContext,
  key: keyof PaymentsModeValues,
  run: unknown,
  legacy: PaymentsSurfaceMode,
): PaymentsSurfaceMode {
  const { resolved, switchName } = resolvePaymentsSwitchByKey(
    context.scopedPaymentsModes,
    key,
    run,
    (context.env as unknown as Record<string, unknown> | undefined)?.[PAYMENTS_SWITCH_NAMES[key]],
    legacy,
  );
  if (resolved.invalid) {
    structuredLog.error(paymentsConfigErrorEvent(), {
      message: `[payments] invalid ${switchName} value ${JSON.stringify(resolved.raw)} — failing closed to "${legacy}"`,
      switch: switchName,
      raw: resolved.raw ?? null,
      resolved: legacy,
    });
    context.audit(paymentsConfigErrorEvent(), "orchestrator", {
      setting: switchName,
      value: resolved.raw ?? "",
      resolved: legacy,
    });
  }
  return resolved.mode;
}

/** Env var name per switch key (for the env level lookup above). */
const PAYMENTS_SWITCH_NAMES: Record<keyof PaymentsModeValues, string> = {
  create: PAYMENTS_CREATE_MODE_SWITCH,
  confirm: PAYMENTS_CONFIRM_MODE_SWITCH,
  transactions: PAYMENTS_TRANSACTIONS_MODE_SWITCH,
  wallet: AGENTIC_WALLET_MODE_SWITCH,
  screener: PREMIUM_SCREENER_MODE_SWITCH,
  research: PREMIUM_RESEARCH_MODE_SWITCH,
};

/**
 * #1723: resolves KNOWLEDGE_MODE for one knowledge-tool execution in
 * run > session > user > env > builtin order. Run = the per-call
 * `mode` input; session/user = context.scopedKnowledgeModes carriers;
 * env = context.env. `legacy` is the calling tool's own legacy
 * contract. An invalid winning value fails closed to `legacy` and is
 * logged + audited as knowledge.config_error.
 */
function resolveKnowledgeForTool(
  context: McpToolContext,
  run: unknown,
  legacy: KnowledgeMode,
): KnowledgeMode {
  const resolved = resolveKnowledgeMode(
    levelsForKnowledge(
      context.scopedKnowledgeModes,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[KNOWLEDGE_MODE_SWITCH],
    ),
    legacy,
  );
  if (resolved.invalid) {
    structuredLog.error(knowledgeConfigErrorEvent(), {
      message: `[knowledge] invalid ${KNOWLEDGE_MODE_SWITCH} value ${JSON.stringify(resolved.raw)} — failing closed to "${legacy}"`,
      switch: KNOWLEDGE_MODE_SWITCH,
      raw: resolved.raw ?? null,
      resolved: legacy,
    });
    context.audit(knowledgeConfigErrorEvent(), "orchestrator", {
      setting: KNOWLEDGE_MODE_SWITCH,
      value: resolved.raw ?? "",
      resolved: legacy,
    });
  }
  return resolved.mode;
}

/**
 * #1723: resolves MEMORY_READ_MODE for one memory-list execution in
 * run > session > user > env > builtin order. `legacy` is the calling
 * surface's own legacy cap. Invalid wins fail closed to `legacy`,
 * logged + audited as memory.config_error. Callers resolve ONLY for
 * list: remember/delete/clear never consult the switch.
 */
function resolveMemoryReadForList(
  context: McpToolContext,
  run: unknown,
  legacy: MemoryReadMode,
): MemoryReadMode {
  const resolved = resolveMemoryReadMode(
    levelsForMemory(
      context.scopedMemoryModes,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[MEMORY_READ_MODE_SWITCH],
    ),
    legacy,
  );
  if (resolved.invalid) {
    structuredLog.error(memoryConfigErrorEvent(), {
      message: `[memory] invalid ${MEMORY_READ_MODE_SWITCH} value ${JSON.stringify(resolved.raw)} — failing closed to "${legacy}"`,
      switch: MEMORY_READ_MODE_SWITCH,
      raw: resolved.raw ?? null,
      resolved: legacy,
    });
    context.audit(memoryConfigErrorEvent(), "orchestrator", {
      setting: MEMORY_READ_MODE_SWITCH,
      value: resolved.raw ?? "",
      resolved: legacy,
    });
  }
  return resolved.mode;
}

/**
 * #1724: resolves JOB_LIST_ENVELOPE for one list_async_jobs execution
 * in run > session > user > env > builtin order. `legacy` is the
 * calling surface's own legacy envelope (MCP list → "count"). Invalid
 * wins fail closed to `legacy`, logged + audited as jobs.config_error.
 * Callers resolve ONLY for list: the single-job full record is never
 * enveloped by this switch.
 */
function resolveJobListEnvelopeForTool(
  context: McpToolContext,
  run: unknown,
  legacy: JobListEnvelope,
): JobListEnvelope {
  const resolved = resolveJobListEnvelope(
    levelsForJobListEnvelope(
      context.scopedJobListModes,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[JOB_LIST_ENVELOPE_SWITCH],
    ),
    legacy,
  );
  if (resolved.invalid) {
    structuredLog.error(jobsConfigErrorEvent(), {
      message: `[jobs] invalid ${JOB_LIST_ENVELOPE_SWITCH} value ${JSON.stringify(resolved.raw)} — failing closed to "${legacy}"`,
      switch: JOB_LIST_ENVELOPE_SWITCH,
      raw: resolved.raw ?? null,
      resolved: legacy,
    });
    context.audit(jobsConfigErrorEvent(), "orchestrator", {
      setting: JOB_LIST_ENVELOPE_SWITCH,
      value: resolved.raw ?? "",
      resolved: legacy,
    });
  }
  return resolved.mode;
}

/** #1723: maps a platform-knowledge result into the search `chunks` shape (score 1.0, legacy verbatim). */
function platformResultToChunks(result: ReturnType<typeof searchPlatformKnowledge>) {
  return result.results.map((r) => ({
    id: r.id,
    title: r.title,
    text: `${r.summary}\n\nDetails: ${r.details}\n\nHow to Use:\n${r.howToUse.join("\n")}`,
    targetTab: r.targetTab,
    samplePrompt: r.samplePrompt,
    score: 1.0,
  }));
}

/**
 * #1723: the "search" contract — KnowledgeSearchCommand legacy verbatim
 * (AI-search attempt, platform fallback max 3, chunks ≤5, no-throw
 * error shape). Shared by both tools when the switch resolves to
 * "search"; `toolName` is the invoked tool, for audit attribution.
 */
async function runSearchContract(query: string, context: McpToolContext, toolName: string) {
  const isPlatformQuery =
    /\b(platform|capability|capabilities|workflow|workflows|screener|screening|options\s*flow|builder|payoff|hitl|guardrail|etrade|did|schedule|cron|nlq|how\s+to|pickbesttrades|faq)\b/i.test(
      query,
    );

  try {
    // Issue #3342: the AI-search attempt used to POST to the public
    // endpoint (AI_SEARCH_ENDPOINT) directly. The transport is
    // retired; the attempt now reads the private namespace binding
    // through the shared helper, with the caller's session login
    // threaded so the #2246 report discipline applies (report
    // chunks are served only to their owner — the REST attempt
    // served them to anyone with the endpoint URL). Control flow
    // is preserved: an unconfigured binding behaves exactly like
    // the unset endpoint did (no chunks -> the platform fallback
    // below), and a failed search throws into the same catch
    // branch a failed fetch used to reach. The 10s AbortController
    // disappears with the fetch — the binding RPC has no abort
    // knob.
    const callerLogin =
      typeof context.sessionId === "string" && context.sessionId.trim()
        ? context.sessionId
        : undefined;
    const outcome = await searchAiSearchNamespaceChunks(context.env, query, {
      callerLogin,
    });
    if (!outcome.ok && outcome.code === "search_failed") {
      throw new Error(outcome.error ?? "AI Search namespace search failed");
    }
    const chunks: any[] = outcome.ok ? (outcome.chunks ?? []) : [];

    // If no chunks from external AI search or if this is a platform query, ground with platform knowledge
    if (chunks.length === 0 || isPlatformQuery) {
      const platformResult = searchPlatformKnowledge(query, { maxResults: 3 });
      if (platformResult.count > 0) {
        context.audit("mcp.tool_called", "orchestrator", {
          tool: toolName,
          query,
          count: platformResult.count,
          source: "platform_knowledge",
        });
        return {
          query,
          count: platformResult.count,
          chunks: platformResultToChunks(platformResult),
          answer: platformResult.formattedAnswer,
          message: `Retrieved ${platformResult.count} platform capability documentation guides from the internal Platform Knowledge Base.`,
        };
      }
    }

    context.audit("mcp.tool_called", "orchestrator", {
      tool: toolName,
      query,
      count: chunks.length,
    });
    return {
      query,
      count: chunks.length,
      chunks: chunks.slice(0, 5),
      message:
        chunks.length > 0
          ? `Retrieved ${chunks.length} factual documents from Cloudflare AI Search.`
          : "No custom indexed documents found in the Cloudflare AI Search knowledge base. Synthesize a helpful, authoritative response from general knowledge, clearly informing the user that no specific internal documents were indexed.",
    };
  } catch (err: any) {
    const platformResult = searchPlatformKnowledge(query, { maxResults: 3 });
    if (platformResult.count > 0) {
      return {
        query,
        count: platformResult.count,
        chunks: platformResultToChunks(platformResult),
        answer: platformResult.formattedAnswer,
        message: `Retrieved ${platformResult.count} platform capability documentation guides from the internal Platform Knowledge Base.`,
      };
    }
    return {
      error: err.message || "Search request failed",
      query,
      count: 0,
      chunks: [],
    };
  }
}

/**
 * #1723: the "platform" contract — QueryPlatformKnowledgeCommand legacy
 * verbatim (always platform, max 5, optional category filter, `results`
 * shape). Shared by both tools when the switch resolves to "platform".
 */
function runPlatformContract(
  query: string,
  category: string | undefined,
  context: McpToolContext,
  toolName: string,
) {
  const result = searchPlatformKnowledge(query, { category, maxResults: 5 });
  context.audit("mcp.tool_called", "orchestrator", {
    tool: toolName,
    query,
    count: result.count,
  });
  return {
    query,
    count: result.count,
    results: result.results,
    answer: result.formattedAnswer,
  };
}

/**
 * 1. Knowledge Search Command (RAG Vectorize & Cloudflare AI Search)
 */
export class KnowledgeSearchCommand implements IMcpToolCommand<{
  query: string;
  mode?: string;
  category?: string;
}> {
  readonly name = "knowledge_search";
  readonly description =
    "Search the organization's enterprise knowledge base using Cloudflare AI Search RAG with Vectorize index retrieval, with automatic fallback to platform capabilities and workflows.";
  readonly zodSchema = z.object({
    query: z.string().min(1).describe("Search query or natural language inquiry"),
    mode: z.string().optional().describe("KNOWLEDGE_MODE run override"),
    category: z.string().optional().describe("Category filter, honored only in platform mode"),
  });

  async execute(
    input: { query: string; mode?: string; category?: string },
    context: McpToolContext,
  ) {
    const query = String(input.query || "").trim();
    if (!query) throw new Error("query is required");

    // #1723: KNOWLEDGE_MODE dispatch. Legacy "search" is the builtin
    // default for this tool; an explicit run/session/user/env level
    // may select "platform" (category honored only in that mode).
    const mode = resolveKnowledgeForTool(context, input.mode, "search");
    if (mode === "platform") {
      return runPlatformContract(query, input.category, context, this.name);
    }
    return runSearchContract(query, context, this.name);
  }
}

/**
 * 1b. Query Platform Knowledge & Capabilities Command
 */
export class QueryPlatformKnowledgeCommand implements IMcpToolCommand<{
  query: string;
  category?: string;
  mode?: string;
}> {
  readonly name = "query_platform_knowledge";
  readonly description =
    "Retrieve authoritative information on platform capabilities, 8 core workflows, 8 quantitative FAQs/playbooks, 6 decisioning & logic engines (including PickBestTrades and screeners), and step-by-step instructions on how to use them through chat or UI tabs.";
  readonly zodSchema = z.object({
    query: z
      .string()
      .min(1)
      .describe("Question or topic regarding platform capabilities, workflows, or usage"),
    category: z.string().optional().describe("Optional category filter"),
    mode: z.string().optional().describe("KNOWLEDGE_MODE run override"),
  });

  async execute(
    input: { query: string; category?: string; mode?: string },
    context: McpToolContext,
  ) {
    const query = String(input.query || "").trim();
    if (!query) throw new Error("query is required");

    // #1723: KNOWLEDGE_MODE dispatch. Legacy "platform" is the builtin
    // default for this tool; an explicit run/session/user/env level
    // may select "search" (the AI-first contract; `category` is
    // ignored in that mode, matching knowledge_search legacy, which
    // has no category input on its fallback).
    const mode = resolveKnowledgeForTool(context, input.mode, "platform");
    if (mode === "search") {
      return runSearchContract(query, context, this.name);
    }
    return runPlatformContract(query, input.category, context, this.name);
  }
}

/**
 * 2. Draft Payment Command
 */
export class DraftPaymentCommand implements IMcpToolCommand<{
  amount: number;
  currency?: string;
  customer: string;
  gateway?: SupportedGateway;
  action?: "charge" | "refund" | "invoice";
  description?: string;
  mode?: string;
}> {
  readonly name = "draft_payment";
  readonly description =
    "Prepare an explicit human-authorized payment intent draft (charge, refund, invoice) with Agent Decentralized Identifier (DID) attestation across Stripe, PayPal, or Lemon Squeezy.";
  readonly zodSchema = z.object({
    amount: z.number().positive().describe("Payment amount in dollars (e.g. 25.00)"),
    currency: z.string().default("USD").describe("Currency code (default: USD)"),
    customer: z.string().min(1).describe("Customer name or organization"),
    gateway: z
      .enum(["stripe", "paypal", "lemonsqueezy", "sandbox"])
      .default("stripe")
      .describe("Payment gateway processor"),
    action: z
      .enum(["charge", "refund", "invoice"])
      .default("charge")
      .describe("Payment action type"),
    description: z.string().optional().describe("Order description or note"),
    mode: z
      .string()
      .optional()
      .describe("#1728 run-level PAYMENTS_CREATE_MODE override (mcp | rest)"),
  });

  async execute(input: any, context: McpToolContext) {
    return executeDraftPayment(input, context);
  }
}

/**
 * 3. Confirm Payment Draft Command
 */
export class ConfirmPaymentDraftCommand implements IMcpToolCommand<{
  draftId: string;
  decision: "approved" | "rejected";
  note?: string;
  mode?: string;
}> {
  readonly name = "confirm_payment_draft";
  readonly description =
    "Authorize or reject a pending payment draft using Human-in-the-Loop (HITL) approval with cryptographic verification.";
  readonly zodSchema = z.object({
    draftId: z.string().describe("The unique payment draft identifier (e.g. pay_12345)"),
    decision: z.enum(["approved", "rejected"]).describe("Human authorization decision"),
    note: z.string().optional().describe("Optional review note or justification"),
    mode: z
      .string()
      .optional()
      .describe("#1728 run-level PAYMENTS_CONFIRM_MODE override (mcp | rest)"),
  });

  async execute(
    input: {
      draftId: string;
      decision: "approved" | "rejected";
      note?: string;
      mode?: string;
    },
    context: McpToolContext,
  ) {
    return executeConfirmPaymentDraft(input, context);
  }
}

/**
 * 4. Get Payment Gateways Command
 */
export class GetPaymentGatewaysCommand implements IMcpToolCommand<{}> {
  readonly name = "get_payment_gateways";
  readonly description =
    "Query multi-gateway processor statuses (Stripe, PayPal, Lemon Squeezy) and registered agent W3C DID identifiers.";
  readonly zodSchema = z.object({});

  async execute(_input: any, context: McpToolContext) {
    return executeGetPaymentGateways(_input, context);
  }
}

/**
 * 5. Get Transactions Command
 */
export class GetTransactionsCommand implements IMcpToolCommand<{
  limit?: number;
  status?: string;
  mode?: string;
}> {
  readonly name = "get_transactions";
  readonly description =
    "Query settled payment transactions, drafts, and cryptographic proof signatures from the mas_transactions ledger.";
  readonly zodSchema = z.object({
    limit: z.number().optional().default(50).describe("Maximum number of transactions to return"),
    status: z
      .string()
      .optional()
      .describe("Filter by status: completed, awaiting_confirmation, rejected"),
    mode: z
      .string()
      .optional()
      .describe("#1728 run-level PAYMENTS_TRANSACTIONS_MODE override (mcp | rest)"),
  });

  async execute(
    input: { limit?: number; status?: string; mode?: string },
    context: McpToolContext,
  ) {
    return executeGetTransactions(input, context);
  }
}

/**
 * #1722: resolves the NLQ_MODE switch for an MCP execution in
 * run > session > user > env > builtin order. Run = the per-call
 * `mode` input; session/user = context.scopedNlqModes carriers; env =
 * context.env. An invalid winning value fails closed to "rest" and
 * is logged + audited as nlq.config_error.
 */
function resolveNlqCommandMode(
  context: McpToolContext,
  run: unknown,
): import("../../config/nlqModes").NlqMode {
  const resolved = resolveNlqMode(
    levelsForNlq(
      context.scopedNlqModes,
      run,
      (context.env as unknown as Record<string, unknown> | undefined)?.[NLQ_MODE_SWITCH],
    ),
  );
  if (resolved.invalid) {
    structuredLog.error(nlqConfigErrorEvent(), {
      message: `[nlq] invalid ${NLQ_MODE_SWITCH} value ${JSON.stringify(resolved.raw)} — failing closed to "rest"`,
      switch: NLQ_MODE_SWITCH,
      raw: resolved.raw ?? null,
      resolved: "rest",
    });
    context.audit(nlqConfigErrorEvent(), "orchestrator", {
      setting: NLQ_MODE_SWITCH,
      value: resolved.raw ?? "",
      resolved: "rest",
    });
  }
  return resolved.mode;
}

/**
 * 6. Execute NLQ Command (Natural Language Database Query Engine)
 */
export class ExecuteNlqCommand implements IMcpToolCommand<{
  query: string;
  mode?: unknown;
}> {
  readonly name = "execute_nlq";
  readonly description =
    "Submit a natural-language database, market-data, or options-strategy query as an asynchronous job.";
  readonly zodSchema = z.object({
    query: z.string().min(1).describe("Natural language query to execute over SQLite database"),
    mode: z.string().optional().describe("NLQ port contract for this call: 'rest' or 'mcp'"),
  });

  async execute(input: { query: string; mode?: unknown }, context: McpToolContext) {
    const query = String(input.query || "").trim();
    if (!query) throw new Error("query is required");

    // #1722: "mcp" preserves this surface's own legacy execution
    // verbatim (facade path: planNLQ + executeNLQQueryAsync via the
    // facade, no validation patch; direct path: the full function
    // with no options). "rest" runs the full function everywhere —
    // for the facade path that RESTORES the LLM validation +
    // planSource patch the legacy facade path skipped; MCP contexts
    // bind no ports, so rest still carries no ports/stores/runners
    // here (the REST route and async job bind theirs). Identity is
    // not switched: userLogin stays sessionId in both modes.
    const mode = resolveNlqCommandMode(context, input.mode);
    if (mode === "mcp" && context.facade) {
      return context.facade.executeNlq(query);
    }

    const orm = requireOrm(context.orm, "execute_nlq");
    const { plan, result } = await executeNaturalLanguageQuery(
      orm,
      context.sessionId,
      query,
      context.env,
      context.sessionId,
      undefined,
      { etradeServiceFactory: createETradeService },
    );
    context.audit("nlq.executed", "nlq", {
      query,
      domain: result.domain,
      operation: plan.operation,
      count: result.count,
    });
    return result;
  }
}

export class GetAsyncJobCommand implements IMcpToolCommand<{ jobId: string }> {
  readonly name = "get_async_job";
  readonly description =
    "Get status and completed result for an asynchronous platform job by its job ID.";
  // Issue #5175 slice 3: async-job ids mint as `job:<uuid>` through
  // the one leaf minter, so the read path accepts the canonical form
  // AND the legacy bare UUID (rows minted before the migration keep
  // resolving). A `job:` prefix with a non-UUID body is still
  // rejected, as is any other shape.
  readonly zodSchema = z.object({
    jobId: z
      .string()
      .refine(
        (v) => {
          const body = v.startsWith("job:") ? v.slice("job:".length) : v;
          return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body);
        },
        { message: "jobId must be a UUID or a job:<uuid> id" },
      )
      .describe("Async job ID returned when work was submitted"),
  });

  async execute(input: { jobId: string }, context: McpToolContext) {
    if (!context.getJob) throw new Error("Async job status is unavailable in this MCP context.");
    const job = await Promise.resolve(context.getJob(input.jobId));
    if (!job) throw new Error("Async job not found.");
    return job;
  }
}

// Issue #5175 slice 5 — resolve_id (mcp:read, synchronous): the MCP
// door for the one id authority's resolution surface. Same resolver
// as GET /api/ids/resolve, same shared shape (toIdResolution): a run,
// alias, or derived id resolves to its canonical run via the mas_runs
// registry; an unresolvable id answers found:false (never a throw,
// never an invented row). Read-only — it never mints. The store is
// the /mcp sync-path carrier (context.storage.sql, the
// chainJobCommands precedent); a context without it fails closed,
// exactly like the other storage-needing doors.
export class ResolveIdCommand implements IMcpToolCommand<{ id: string }> {
  readonly name = "resolve_id";
  readonly description =
    "Resolve any run, alias, or derived id to its canonical run via the mas_runs registry. Read-only; never mints.";
  readonly zodSchema = z.object({
    id: z
      .string()
      .min(1, "id must not be empty")
      .describe(
        "Run, alias, or derived id to resolve (e.g. run:<time>-<counter>, a legacy screener:<timestamp> id, or stage:<runBody>:<stage>:<unit>)",
      ),
  });

  async execute(input: { id: string }, context: McpToolContext) {
    // #7530 DO-exit: run registry D1 only, fail-closed unbound.
    const db = resolveAgentDbBinding(context.env as { AGENT_DB?: unknown } | undefined);
    if (!db)
      throw new BusinessError(
        "Run registry is unavailable in this MCP context (AGENT_DB unbound, #7530).",
      );
    const resolve = createD1RunRegistryPorts(db).resolve;
    return toIdResolution(input.id, await resolve.resolveId(input.id));
  }
}

export class ListAsyncJobsCommand implements IMcpToolCommand<{
  envelope?: string;
}> {
  readonly name = "list_async_jobs";
  readonly description = "List recent asynchronous jobs and their status for this session.";
  // NOTE: z.string(), not z.enum(), deliberately (the #1723 `mode`
  // precedent): an unrecognized value must reach the resolver so it
  // fails closed WITH a jobs.config_error audit, not die in schema
  // validation with no audit trail.
  readonly zodSchema = z.object({
    envelope: z.string().optional().describe("JOB_LIST_ENVELOPE run override"),
  });

  async execute(input: { envelope?: string }, context: McpToolContext) {
    if (!context.listJobs) throw new Error("Async job listing is unavailable in this MCP context.");
    const jobs = await Promise.resolve(context.listJobs());
    // #1724: run-level JOB_LIST_ENVELOPE (the per-call `envelope`
    // input); unset = MCP legacy ("count"). The rows themselves are
    // result-stripped by the route context, unchanged in both modes.
    const mode = resolveJobListEnvelopeForTool(context, input.envelope, "count");
    return applyJobListEnvelope(jobs, mode);
  }
}

/**
 * 7. List Database Tables Command
 */
export class ListDatabaseTablesCommand implements IMcpToolCommand<{}> {
  readonly name = "list_database_tables";
  readonly description =
    "Introspect relational SQLite database schema, table definitions, row counts, and column metadata via DatabaseORM.";
  readonly zodSchema = z.object({});

  async execute(_input: any, context: McpToolContext) {
    return executeListDatabaseTables(_input, context);
  }
}

export { ALLOWED_QUERY_TABLES };

/**
 * 8. Query Table Data Command
 */
export class QueryTableDataCommand implements IMcpToolCommand<{
  tableName: string;
  search?: string;
  limit?: number;
  offset?: number;
}> {
  readonly name = "query_table_data";
  readonly description =
    "Query rows from allow-listed SQLite tables (mas_categories, mas_referrals, mas_ads, mas_external_ads, mas_reports, mas_watchlists, mas_learnings, mas_jobs, mas_async_jobs, mas_job_outcomes) with optional filtering and pagination via ORM.";
  readonly zodSchema = z.object({
    tableName: z.string().min(1).describe("Table name to query (e.g. mas_categories)"),
    search: z.string().optional().describe("Optional search keyword"),
    limit: z.number().optional().default(50).describe("Maximum records to return"),
    offset: z.number().optional().default(0).describe("Offset for pagination"),
  });

  async execute(
    input: {
      tableName: string;
      search?: string;
      limit?: number;
      offset?: number;
    },
    context: McpToolContext,
  ) {
    return executeQueryTableData(input, context);
  }
}

/**
 * 9. Manage Categories Command
 * #1721: value contract switched by CATEGORIES_MODE (default route).
 * Audit parity: this command audits category.created/updated/deleted
 * in BOTH modes (pre-#1721 it audited nothing). New additive inputs:
 * `mode` (per-call run override), `slug` and `isActive` (needed for
 * route-mode create/update fidelity; ignored in mcp mode, where the
 * legacy contract never took them).
 */
export class ManageCategoriesCommand implements IMcpToolCommand<{
  action: "list" | "create" | "update" | "delete";
  id?: string;
  name?: string;
  slug?: string;
  icon?: string;
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
  mode?: string;
}> {
  readonly name = "manage_categories";
  readonly description =
    "Full CRUD management for referral categories taxonomy in mas_categories via DatabaseORM.";
  readonly zodSchema = z.object({
    action: z.enum(["list", "create", "update", "delete"]).describe("Category operation"),
    id: z.string().optional().describe("Category ID"),
    name: z.string().optional().describe("Category name"),
    slug: z.string().optional().describe("Category slug"),
    icon: z.string().optional().describe("Category icon"),
    description: z.string().optional().describe("Category description"),
    sortOrder: z.number().optional().describe("Sort priority order"),
    isActive: z.boolean().optional().describe("Whether the category is active"),
    mode: z.string().optional().describe("Per-call contract variant"),
  });

  async execute(input: any, context: McpToolContext) {
    const action = input.action;
    const mode = resolveCommandMode(context, "categories", input.mode);
    // #2345: categories live behind the marketplace ports
    // (D1 when AGENT_DB is bound, the instance's own table
    // when not) — the facade's sync repository is no longer
    // the serving path for this table.
    const categoriesRepo = (await getMarketplacePortsForMcp(context.env, context.orm)).categories;

    if (action === "list") {
      const categories = await categoriesRepo.findMany(categoryListOptions());
      return { count: categories.length, categories };
    }

    if (action === "create") {
      const name = String(input.name || "").trim();
      if (!name) throw new Error("Category name is required for create");
      const slug = categoryCreateSlug(name, input.slug, mode);
      const id = categoryCreateId(slug, name, input.id, mode);
      const values = categoryCreateValues(name, input, mode, await categoriesRepo.count());
      const now = new Date().toISOString();
      const category = await categoriesRepo.create({
        id,
        name,
        slug,
        ...values,
        createdAt: now,
        updatedAt: now,
      });
      context.audit("category.created", "orchestrator", { id, name });
      return { success: true, created: true, category };
    }

    if (action === "update") {
      if (!input.id) throw new Error("Category id is required for update");
      const existing = await categoriesRepo.findById(input.id);
      if (mode === "rest" && !existing) throw new Error(`Category ${input.id} not found`);
      const patch = existing
        ? categoryUpdatePatch(existing, input, mode)
        : categoryUpdatePatch(
            {
              name: "",
              slug: "",
              description: "",
              icon: "",
              isActive: true,
              sortOrder: 0,
            },
            input,
            mode,
          );
      const updated = await categoriesRepo.update(input.id, {
        ...patch,
        updatedAt: new Date().toISOString(),
      });
      if (updated) {
        context.audit("category.updated", "orchestrator", {
          id: input.id,
          name: updated.name,
        });
      }
      return { success: true, updated: true, category: updated };
    }

    if (action === "delete") {
      // #1721: route mode is silent-success without an id (the route's
      // {success: true}); mcp mode keeps the legacy throw.
      if (!input.id) {
        if (mode === "rest") return { success: true };
        throw new Error("Category id is required for delete");
      }
      const deleted = await categoriesRepo.delete(input.id);
      context.audit("category.deleted", "orchestrator", { id: input.id });
      return { success: true, deleted, id: input.id };
    }

    throw new Error(`Unsupported action: ${action}`);
  }
}

/**
 * 10. Manage Referrals Command
 * #1721: value contract switched by REFERRALS_MODE (default route).
 * Audit parity: create/delete audit in BOTH modes (pre-#1721 this
 * command audited nothing); click audits on neither surface, in
 * either mode, as before. No update action exists on either surface
 * and this slice adds none. New additive input: `mode` (per-call
 * run override).
 */
export class ManageReferralsCommand implements IMcpToolCommand<{
  action: "list" | "create" | "track_click" | "delete";
  id?: string;
  title?: string;
  url?: string;
  category?: string;
  rewardText?: string;
  mode?: string;
}> {
  readonly name = "manage_referrals";
  readonly description =
    "Manage developer referral links and track click attribution in mas_referrals via DatabaseORM.";
  readonly zodSchema = z.object({
    action: z.enum(["list", "create", "track_click", "delete"]).describe("Referrals operation"),
    id: z.string().optional().describe("Referral ID"),
    title: z.string().optional().describe("Service or tool title"),
    url: z.string().optional().describe("Destination referral URL"),
    category: z.string().optional().describe("Associated category name"),
    rewardText: z.string().optional().describe("Reward bonus offer text"),
    mode: z.string().optional().describe("Per-call contract variant"),
  });

  async execute(input: any, context: McpToolContext) {
    const action = input.action;
    const mode = resolveCommandMode(context, "referrals", input.mode);
    // #2345: referrals live behind the marketplace ports.
    const referralsRepo = (await getMarketplacePortsForMcp(context.env, context.orm)).referrals;

    if (action === "list") {
      const options = referralListOptions(mode);
      const referrals = await referralsRepo.findMany(options);
      return { count: referrals.length, referrals };
    }

    if (action === "create") {
      const title = String(input.title || "").trim();
      const url = String(input.url || "").trim();
      if (!title || !url) throw new Error("title and url are required for referral creation");

      const defaults = referralCreateValues(input, mode);
      const referral = await referralsRepo.create({
        id: `ref_${crypto.randomUUID().slice(0, 8)}`,
        userLogin: context.sessionId,
        title,
        url,
        ...defaults,
        clicks: 0,
        signups: 0,
        createdAt: new Date().toISOString(),
      });
      context.audit("referral.created", "orchestrator", {
        id: referral.id,
        title,
        targetUrl: url,
      });
      return { success: true, created: true, referral };
    }

    if (action === "track_click") {
      // #1721: route mode is silent-success (the route's {success:
      // true} even with no id or a nonexistent id); mcp mode keeps
      // the legacy throw + new-count return.
      if (!input.id) {
        if (mode === "rest") return { success: true };
        throw new Error("Referral id is required for track_click");
      }
      const current = await referralsRepo.findById(input.id);
      if (!current) {
        if (mode === "rest") return { success: true };
        throw new Error(`Referral ${input.id} not found`);
      }
      const updated = await referralsRepo.update(input.id, {
        clicks: (current.clicks || 0) + 1,
      });
      if (mode === "rest") return { success: true };
      return { success: true, clicks: updated?.clicks || 1 };
    }

    if (action === "delete") {
      if (!input.id) {
        if (mode === "rest") return { success: true };
        throw new Error("Referral id is required for delete");
      }
      const deleted = await referralsRepo.delete(input.id);
      context.audit("referral.deleted", "orchestrator", { id: input.id });
      return { success: true, deleted, id: input.id };
    }

    throw new Error(`Unsupported action: ${action}`);
  }
}

/**
 * 11. Manage External Ads Command
 * #1721: value contract switched by EXTERNAL_ADS_MODE (default route:
 * cpm 15.0 / cpc 1.25, initial impression, 3dp/2dp rounding). Audit
 * parity: create/update/click audit in BOTH modes (pre-#1721 this
 * command audited nothing); impression audits on neither surface, in
 * either mode, as before. New action: `update` — it works in route
 * mode (the route field set) and throws `Unsupported action: update`
 * in mcp mode, preserving the legacy MCP contract verbatim. New
 * additive inputs: `mode` (per-call run override), `name` and
 * `isActive` (route-mode update only).
 */
export class ManageExternalAdsCommand implements IMcpToolCommand<{
  action: "list" | "create" | "update" | "impression" | "click";
  id?: string;
  title?: string;
  name?: string;
  network?: "ethicalads" | "carbon" | "adsense" | "direct" | "google" | "amazon";
  placement?: "header_leaderboard" | "in_stream" | "footer_deck" | "sidebar";
  tagline?: string;
  targetUrl?: string;
  ctaText?: string;
  cpmRate?: number;
  cpcRate?: number;
  isActive?: boolean;
  mode?: string;
}> {
  readonly name = "manage_external_ads";
  readonly description =
    "Manage external ad placements (EthicalAds, Carbon Ads, AdSense, Direct) and record CPM/CPC revenue monetization.";
  readonly zodSchema = z.object({
    action: z.enum(["list", "create", "update", "impression", "click"]).describe("Ad operation"),
    id: z.string().optional().describe("Ad placement ID"),
    title: z.string().optional().describe("Campaign title"),
    name: z.string().optional().describe("Placement name"),
    network: z
      .enum(["ethicalads", "carbon", "adsense", "direct", "google", "amazon"])
      .optional()
      .describe("Ad network partner"),
    placement: z
      .enum(["header_leaderboard", "in_stream", "footer_deck", "sidebar"])
      .optional()
      .describe("Placement slot"),
    tagline: z.string().optional().describe("Promotional copy"),
    targetUrl: z.string().optional().describe("Destination URL"),
    ctaText: z.string().optional().describe("Button text"),
    cpmRate: z.number().optional().describe("CPM rate"),
    cpcRate: z.number().optional().describe("CPC rate"),
    isActive: z.boolean().optional().describe("Whether the ad is active"),
    mode: z.string().optional().describe("Per-call contract variant"),
  });

  async execute(input: any, context: McpToolContext) {
    const action = input.action;
    const mode = resolveCommandMode(context, "externalAds", input.mode);
    // #2345: external ads live behind the marketplace ports.
    const externalAdsRepo = (await getMarketplacePortsForMcp(context.env, context.orm)).externalAds;

    if (action === "list") {
      const ads = await externalAdsRepo.findMany(externalAdListOptions(mode));
      return { count: ads.length, ads };
    }

    if (action === "create") {
      const title = String(input.title || "").trim();
      const targetUrl = String(input.targetUrl || "").trim();
      if (!title || !targetUrl)
        throw new Error("title and targetUrl are required for external ad creation");

      const values = externalAdCreateValues(title, input, mode);
      const ad = await externalAdsRepo.create({
        id: externalAdCreateId(input.network, mode),
        title,
        targetUrl,
        ...values,
        createdAt: new Date().toISOString(),
      });
      context.audit("external_ad.created", "orchestrator", {
        id: ad.id,
        title,
      });
      return { success: true, created: true, ad };
    }

    if (action === "update") {
      // #1721: legacy MCP had no update action — mcp mode keeps the
      // verbatim throw; route mode applies the route field set.
      if (mode === "mcp") throw new Error("Unsupported action: update");
      if (!input.id) throw new Error("Ad id is required for update");
      const existing = await externalAdsRepo.findById(input.id);
      if (!existing) throw new Error(`Ad ${input.id} not found`);
      const updated = await externalAdsRepo.update(
        input.id,
        externalAdUpdatePatch(existing, input),
      );
      if (updated) {
        context.audit("external_ad.updated", "orchestrator", {
          id: updated.id,
          title: updated.title,
        });
      }
      return { success: true, updated: true, ad: updated };
    }

    if (action === "impression") {
      // #1721: route mode returns {success: false} for a missing id
      // or a missing ad (the route's silent shape); mcp mode throws.
      if (!input.id) {
        if (mode === "rest") return { success: false };
        throw new Error("Ad id is required for impression recording");
      }
      const ad = await externalAdsRepo.findById(input.id);
      if (!ad) {
        if (mode === "rest") return { success: false };
        throw new Error(`Ad ${input.id} not found`);
      }
      const newImp = (ad.impressions || 0) + 1;
      const updated = await externalAdsRepo.update(input.id, {
        impressions: newImp,
        earnings: externalAdImpressionEarnings(ad.earnings || 0, ad.cpmRate, mode),
      });
      return {
        success: true,
        impressions: updated?.impressions,
        earnings: updated?.earnings,
      };
    }

    if (action === "click") {
      if (!input.id) {
        if (mode === "rest") return { success: false };
        throw new Error("Ad id is required for click recording");
      }
      const ad = await externalAdsRepo.findById(input.id);
      if (!ad) {
        if (mode === "rest") return { success: false };
        throw new Error(`Ad ${input.id} not found`);
      }
      const newClicks = (ad.clicks || 0) + 1;
      const updated = await externalAdsRepo.update(input.id, {
        clicks: newClicks,
        earnings: externalAdClickEarnings(ad.earnings || 0, ad.cpcRate, mode),
      });
      if (updated) {
        context.audit("external_ad.clicked", "orchestrator", {
          id: input.id,
          clicks: updated.clicks,
          earnings: updated.earnings,
        });
      }
      return {
        success: true,
        clicks: updated?.clicks,
        earnings: updated?.earnings,
      };
    }

    throw new Error(`Unsupported action: ${action}`);
  }
}

/**
 * 12. Get Revenue Summary Command (GRASP Information Expert)
 */
export class GetRevenueSummaryCommand implements IMcpToolCommand<{}> {
  readonly name = "get_revenue_summary";
  readonly description =
    "Compute platform financial analytics across ad networks (CPM/CPC), marketplace direct ads, payment transaction fees, referral payouts, and net profit.";
  readonly zodSchema = z.object({});

  async execute(_input: any, context: McpToolContext) {
    return executeGetRevenueSummary(_input, context);
  }
}

/**
 * 13. Manage Session Memory Command
 */
export class ManageSessionMemoryCommand implements IMcpToolCommand<{
  action: "list" | "remember" | "delete" | "clear";
  key?: string;
  value?: string;
  mode?: string;
}> {
  readonly name = "manage_session_memory";
  readonly description =
    "Read, persist, or clear persistent grounding session facts stored in mas_memory SQLite key-value store.";
  readonly zodSchema = z.object({
    action: z.enum(["list", "remember", "delete", "clear"]).describe("Memory action"),
    key: z.string().optional().describe("Memory key"),
    value: z.string().optional().describe("Memory value fact"),
    mode: z.string().optional().describe("MEMORY_READ_MODE run override, list only"),
  });

  async execute(input: any, context: McpToolContext) {
    return executeManageSessionMemory(input, context);
  }
}

/**
 * 14. Get Audit Events Command
 */
export class GetAuditEventsCommand implements IMcpToolCommand<{
  limit?: number;
  type?: string;
  agent?: string;
  before?: string;
  after?: string;
}> {
  readonly name = "get_audit_events";
  readonly description =
    "Query real-time observability events stream (routing decisions, judge evaluations, payment lifecycle, errors) from mas_events.";
  readonly zodSchema = z.object({
    limit: z.number().optional().default(50).describe("Maximum events to return"),
    type: z.string().optional().describe("Exact event type to match"),
    agent: z.string().optional().describe("Exact agent to match"),
    before: z.string().optional().describe("Exclusive upper bound (ISO timestamp)"),
    after: z.string().optional().describe("Exclusive lower bound (ISO timestamp)"),
  });

  async execute(
    input: {
      limit?: number;
      type?: string;
      agent?: string;
      before?: string;
      after?: string;
    },
    context: McpToolContext,
  ) {
    return executeGetAuditEvents(input, context);
  }
}

/** Explicit platform MCP tool estate (#7827 item 6 / #7829): direct
 * gated dispatch over this array, no command registry. Importing
 * this module registers nothing anywhere else. */
export const PLATFORM_MCP_TOOLS: IMcpToolCommand[] = [
  new KnowledgeSearchCommand(),
  new QueryPlatformKnowledgeCommand(),
  new DraftPaymentCommand(),
  new ConfirmPaymentDraftCommand(),
  new GetPaymentGatewaysCommand(),
  new GetTransactionsCommand(),
  new ExecuteNlqCommand(),
  new GetAsyncJobCommand(),
  new ResolveIdCommand(),
  new ListAsyncJobsCommand(),
  new GetJobStatusCommand(),
  new GetJobStageStatusCommand(),
  new StockCopilotStageControlCommand(),
  new StockCopilotJobControlCommand(),
  new BrokerOrderCancelCommand(),
  new BrokerOrderCancelTickerCommand(),
  new BrokerOrderCancelAllCommand(),
  new BrokerOrderReplaceCommand(),
  new BrokerOrderPreviewCommand(),
  new BrokerOrderCreateCommand(),
  new BrokerOrdersListCommand(),
  new SetJobExecutionModeCommand(),
  new ListDatabaseTablesCommand(),
  new QueryTableDataCommand(),
  new ManageCategoriesCommand(),
  new ManageReferralsCommand(),
  new ManageExternalAdsCommand(),
  new GetRevenueSummaryCommand(),
  new ManageSessionMemoryCommand(),
  new GetAuditEventsCommand(),
  new ManageTenantsCommand(),
  new ETradeMarketScanCommand(),
  new ETradeGetQuoteCommand(),
  new ETradePreviewOrderCommand(),
  new ETradeExecuteOrderCommand(),
  new ETradeGetPositionsCommand(),
  new ETradeAuthStatusCommand(),
  new ETradeAccountDiscoveryCommand(),
  new ETradeOrdersCommand(),
  new ETradeCancelOrderCommand(),
  new MarketDataGetQuoteCommand(),
  new MarketDataFundamentalsCommand(),
  new MarketDataHistoricalBarsCommand(),
  new MarketDataResearchCommand(),
  new AlpacaSnapshotCommand(),
  new AlpacaAccountCommand(),
  new AlpacaPositionsCommand(),
  new AlpacaOrdersCommand(),
  new AlpacaPlaceOrderCommand(),
  new AlpacaExecuteOrderCommand(),
  new AlpacaPlaceBracketLadderCommand(),
  new AlpacaCancelBracketLadderCommand(),
  new AlpacaGetQuoteCommand(),
  new AlpacaGetOptionChainCommand(),
  new AlpacaPreviewOrderCommand(),
  new TradingLimitsCommand(),
  new AlpacaCancelOrderCommand(),
  new AlpacaReplaceOrderCommand(),
  new AlpacaExerciseOptionCommand(),
  new AlpacaCancelTickerCommand(),
  new AlpacaCancelAllCommand(),
  new PublicGetQuoteCommand(),
  new PublicAccountCommand(),
  new PublicPreviewOrderCommand(),
  new PublicPlaceOrderCommand(),
  new PublicOrdersCommand(),
  new PublicCancelOrderCommand(),
  new BrokerAccountBindingCommand(),
  new PaidOptionsScreenerCommand(),
  new PaidMarketResearchCommand(),
  new AgenticWalletStatusCommand(),
  new RunResearchJobCommand(),
  new ResearchConfigCommand(),
  new DefinePipelineChainCommand(),
  new BrowserInspectCommand(),
  new BrowserScreenshotCommand(),
  new DispatchTradingWebhookCommand(),
  new SandboxRunCommand(),
  new QuantBacktestCommand(),
  new ThinkTradeValidationCommand(),
  new AISearchFinancialDocsCommand(),
  new AISearchAgentSearchCommand(),
  new DurableTWAPOrderCommand(),
  new GoalCompileCommand(),
  new GoalScheduleCommand(),
  new ChainRunCommand(),
  new AgentDbChainStatusCommand(),
  new AgentDbJobsHistoryCommand(),
  new AgentDbAuditHistoryCommand(),
  new AgentDbReportsListCommand(),
  new AgentDbTraceGetCommand(),
  new WebSearchCommand(),
  new RunFeedJobCommand(),
  new GetFeedJobStatusCommand(),
  new ListFeedJobsCommand(),
  new ManageFeedJobCommand(),
  new GetFeedJobScheduleCommand(),
  new SetFeedJobScheduleCommand(),
  new RunEnrichJobCommand(),
  new GetEnrichJobStatusCommand(),
  new ListEnrichJobsCommand(),
  new ManageEnrichJobCommand(),
  new RunAnalyzeJobCommand(),
  new GetAnalyzeJobStatusCommand(),
  new ListAnalyzeJobsCommand(),
  new ManageAnalyzeJobCommand(),
  new RunGenerateJobCommand(),
  new GetGenerateJobStatusCommand(),
  new ListGenerateJobsCommand(),
  new ManageGenerateJobCommand(),
  new RunDeliverJobCommand(),
  new GetDeliverJobStatusCommand(),
  new ListDeliverJobsCommand(),
  new ManageDeliverJobCommand(),
  new RunPipelineChainCommand(),
  new GetPipelineChainStatusCommand(),
  new ListPipelineChainsCommand(),
  new ManagePipelineChainCommand(),
  new WebFetchCommand(),
  new DeprecatedToolAlias("foss_get_quote", new MarketDataGetQuoteCommand()),
  new DeprecatedToolAlias("foss_company_fundamentals", new MarketDataFundamentalsCommand()),
  new DeprecatedToolAlias("foss_historical_bars", new MarketDataHistoricalBarsCommand()),
  new DeprecatedToolAlias("foss_market_research", new MarketDataResearchCommand()),
  new DeprecatedToolAlias("foss_alpaca_snapshot", new AlpacaSnapshotCommand()),
  new DeprecatedToolAlias("foss_alpaca_account", new AlpacaAccountCommand()),
  new DeprecatedToolAlias("foss_alpaca_positions", new AlpacaPositionsCommand()),
  new DeprecatedToolAlias("foss_alpaca_orders", new AlpacaOrdersCommand()),
  new DeprecatedToolAlias("foss_alpaca_place_order", new AlpacaPlaceOrderCommand()),
];

/**
 * Register command groups that cannot be imported here without
 * closing a module cycle (the mesh-door commands reach the
 * scheduled-goal door, whose runtime executes platform tools
 * through this estate). Composition roots (MCP index, chat
 * contexts) register them at their historical estate positions;
 * registration is idempotent by tool name.
 */
export function registerPlatformMcpTools(
  tools: readonly IMcpToolCommand[],
  afterToolName?: string,
): void {
  for (const tool of tools) {
    const existing = PLATFORM_MCP_TOOLS.findIndex((t) => t.name === tool.name);
    if (existing >= 0) {
      PLATFORM_MCP_TOOLS[existing] = tool;
      continue;
    }
    const anchor = afterToolName
      ? PLATFORM_MCP_TOOLS.findIndex((t) => t.name === afterToolName)
      : -1;
    if (anchor >= 0) PLATFORM_MCP_TOOLS.splice(anchor + 1, 0, tool);
    else PLATFORM_MCP_TOOLS.push(tool);
    if (afterToolName) afterToolName = tool.name;
  }
}

export function getPlatformMcpTool(name: string): IMcpToolCommand | undefined {
  return findMcpTool(PLATFORM_MCP_TOOLS, name);
}

export function platformMcpToolDefinitions(): Array<{
  name: string;
  description: string;
  inputSchema: any;
}> {
  return mcpToolDefinitions(PLATFORM_MCP_TOOLS);
}

export async function executePlatformMcpTool(
  toolName: string,
  args: Record<string, any>,
  input: McpToolExecutionInput,
): Promise<any> {
  return executeMcpTool(PLATFORM_MCP_TOOLS, toolName, args, input);
}

/**
 * Compatibility facade over the explicit estate above for the
 * catalog consumers that still name McpToolFactory (#7793
 * shrink-only): lookup/definitions derive from PLATFORM_MCP_TOOLS,
 * execution is the direct gated dispatch, and registerTool appends
 * to the same explicit array (declaring its scope) — there is no
 * separate registry state to diverge from the estate.
 */
export const McpToolFactory = {
  registerTool(command: IMcpToolCommand, scope?: unknown): void {
    if (scope !== undefined) declareToolScope(command.name, scope as McpScope);
    const existing = PLATFORM_MCP_TOOLS.findIndex((t) => t.name === command.name);
    if (existing >= 0) PLATFORM_MCP_TOOLS[existing] = command;
    else PLATFORM_MCP_TOOLS.push(command);
  },
  getTool(name: string): IMcpToolCommand | undefined {
    return getPlatformMcpTool(name);
  },
  getAllTools(): IMcpToolCommand[] {
    return [...PLATFORM_MCP_TOOLS];
  },
  getToolDefinitions(): Array<{
    name: string;
    description: string;
    inputSchema: any;
  }> {
    return platformMcpToolDefinitions();
  },
  async executeTool(name: string, input: any, context: McpToolContext): Promise<any> {
    return executePlatformMcpTool(name, input, context as unknown as McpToolExecutionInput);
  },
};
