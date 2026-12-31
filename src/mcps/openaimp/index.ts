/**
 * Model Context Protocol (MCP) Server for Multi-Agent Studio
 * The server's catalog and execution layer: all platform capabilities
 * as MCP Tools, Resources, and Prompts. The wire dispatch lives in
 * ./handler (issue #2494: the SDK Server + StreamableHTTP transport
 * composition) — this module owns WHAT the server exposes and how a
 * call executes, never how JSON-RPC is framed.
 *
 * Implements SOLID Principles & GoF Design Patterns:
 * - Single Responsibility Principle (SRP): JSON-RPC routing is separated from command execution.
 * - Open/Closed Principle (OCP): New tools register in McpToolFactory without changing this server.
 * - GoF Command Pattern: Tools execute via IMcpToolCommand instances.
 * - GoF Facade Pattern: Subsystems accessed through McpSystemFacade.
 */

import type { AsyncJobSubmission, Env } from "../../types";
import type { DatabaseORM } from "../../orm";
import { requireOrm } from "../../data/ormFacade";
import { computeMarketplaceRevenueSummary } from "../../data/marketplacePorts";
import {
  createUsageEventMirrorAdapter,
  ensureUsageEventMirrorTables,
} from "../../data/createUsageEventMirrorPorts";
import { mergeMeterRows } from "../../data/d1UsageEventMirrorAdapter";
import { McpToolFactory, executePlatformMcpTool, registerPlatformMcpTools } from "./commands";
import { registerMeshDoorCommands } from "./meshDoorCommands";

registerMeshDoorCommands(registerPlatformMcpTools);
import {
  getMarketplacePortsForMcp,
  listD1CatalogueTableMetadata,
} from "../../services/workerMcpResources";
import { auditEventPort } from "@supra/aud";
import { createObservabilitySink } from "../../supra/supraobs/ports/createObservabilityPorts";
import type { ObservabilitySink } from "../../supra/supraobs/ports/observabilityPorts";
import {
  authorizeMcpToolCall,
  createProductionMcpPermissionPort,
  declareToolScope,
  resolveToolScope,
  type McpPrincipal,
  type ToolPermissionPort,
} from "@supra/sec/authz/mcpPermissionPorts";
import {
  SCREENER_OPERATIONS,
  executeScreenerInput,
  mcpInputToScreenerInput,
} from "../../supra/suprares/doors/screenerRoutes";
import { zodSchemaToJsonSchema } from "../../api/commercialSchemas";
import {
  SUPRASOC_BIZCOPILOT_OPERATIONS,
  SUPRASOC_DOOR_OPERATIONS,
  executeSupraSocBizCopilotTool,
  executeSupraSocBizTool,
  isSupraSocBizCopilotTool,
  isSupraSocBizTool,
} from "@supra/soc";
import {
  OPTIONS_COPILOT_OPERATIONS,
  executeOptionsCopilotTool,
  isOptionsCopilotTool,
} from "../../supra/suprares/doors/optionsCopilotMcpTools";
import {
  STOCK_COPILOT_OPERATIONS,
  executeStockCopilotTool,
  isStockCopilotTool,
} from "../../supra/suprares/doors/stockCopilotMcpTools";
import { TRADING_OPERATIONS, executeTradingTool, isTradingTool } from "@supra/exe";
import { SUPRAPAY_OPERATIONS, executeSupraPayTool, isSupraPayToolName } from "@supra/pay";
import {
  SUPRAFLO_OPERATIONS,
  executeSupraFloTool,
  isSupraFloToolName,
} from "@supra/flo/operations";
import { SUPRADOC_MCP_OPERATIONS, executeSupraDocTool, isSupraDocTool } from "@supra/doc";
import { SUPRAPUB_DOOR_OPERATIONS } from "@supra/pub/doors";
import {
  SUPRARSI_BROWSER_OPERATIONS,
  executeSupraRsiBrowserTool,
  isSupraRsiBrowserTool,
} from "../../supra/suprarsi/doors/browserToolMcpTools";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import { McpSystemFacade } from "../../patterns/facade";
import {
  MEMORY_READ_MODE_SWITCH,
  applyMemoryReadCap,
  memoryConfigErrorEvent,
  resolveMemoryReadMode,
} from "../../config/knowledgeMemoryModes";
import { createStructuredLogger } from "../../supra/supraobs/core/structuredLogger";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "mcps/openaimp/index",
});

export interface MCPRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, any>;
}

export interface MCPResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: any;
  error?: {
    code: number;
    message: string;
    data?: any;
  };
}

export interface MCPToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, any>;
    required?: string[];
  };
}

export interface MCPResourceDefinition {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface MCPPromptDefinition {
  name: string;
  description?: string;
  arguments?: Array<{
    name: string;
    description?: string;
    required?: boolean;
  }>;
}

/**
 * Issue #2494: the OpenAIMP MCP server's name — PROVISIONAL (owner
 * pick pending). This constant is the single place the name lives,
 * beside the folder it names (src/mcps/openaimp/): renaming the
 * server is renaming this value and that folder, nothing else. The
 * `initialize` serverInfo name is served from here via
 * MCP_SERVER_INFO.
 */
export const OPENAIMP_MCP_SERVER_NAME = "openaimp";

export const MCP_SERVER_INFO = {
  name: OPENAIMP_MCP_SERVER_NAME,
  title: "Multi-Agent Studio Enterprise MCP Server",
  version: "1.0.0",
  description:
    "Exposes asynchronous agent capabilities, SQLite ORM, HITL payments with DIDs, NLQ, trading, and platform operations via MCP. Tool calls return job IDs; use mcp_flo_get_async_job or mcp_flo_list_async_jobs to retrieve results.",
  protocolVersion: "2024-11-05",
};

/**
 * All Tools exposed via MCP dynamically collected from McpToolFactory (GoF Factory Pattern)
 */
/**
 * #7838: the generated screener tools (mcp_screener_*) join the
 * openaimp catalog from the one SupraRes registry — the chat turn
 * discovers them through this server exactly like every catalog
 * tool, but they are NOT platform commands: no McpToolFactory /
 * PlatformCommandRegistry registration (#7793 shrink-only), and
 * executeMCPTool dispatches them directly to the generated door.
 */
for (const op of SCREENER_OPERATIONS) {
  if (!resolveToolScope(op.mcpTool)) {
    declareToolScope(op.mcpTool, op.access.scope);
  }
}

export const GENERATED_SCREENER_TOOLS: MCPToolDefinition[] = SCREENER_OPERATIONS.map((op) => ({
  name: op.mcpTool,
  description: op.summary,
  inputSchema: ((op.mcpInputSchema ?? op.requestBody ?? op.requestQuery ?? op.requestParams)
    ? zodSchemaToJsonSchema(
        (op.mcpInputSchema ?? op.requestBody ?? op.requestQuery ?? op.requestParams) as never,
      )
    : { type: "object", properties: {} }) as MCPToolDefinition["inputSchema"],
}));

/** Generated-door tools queue like catalog commands; execution is direct. */
export function isGeneratedScreenerTool(name: string): boolean {
  return SCREENER_OPERATIONS.some((op) => op.mcpTool === name);
}

/**
 * #7466: the SupraSoc BizCopilot tools (manage_accounts /
 * manage_channels) join the openaimp catalog from the one SupraSoc
 * operations registry — chat discovery exactly like every catalog
 * tool, but NOT platform commands: no McpToolFactory /
 * command-registry registration (#7793 shrink-only), and
 * executeMCPTool dispatches them directly to the SupraSoc door.
 * Scope stays the static mcp:admin declaration in SupraSec.
 */
export { isSupraSocBizCopilotTool };
export const GENERATED_SUPRASOC_TOOLS: MCPToolDefinition[] = SUPRASOC_BIZCOPILOT_OPERATIONS.map(
  (op) => ({
    name: op.name,
    description: op.description,
    inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
  }),
);

/**
 * #8127: the Options Copilot tools join the openaimp catalog from
 * the one SupraRes operations registry — chat discovery exactly
 * like every catalog tool, but NOT platform commands: no
 * command-registry registration (#7793 shrink-only), and
 * executeMCPTool dispatches them directly to the SupraRes door.
 * Scope stays the static mcp:write declaration in SupraSec.
 */
export { isOptionsCopilotTool };
export const GENERATED_OPTIONS_COPILOT_TOOLS: MCPToolDefinition[] = OPTIONS_COPILOT_OPERATIONS.map(
  (op) => ({
    name: op.name,
    description: op.description,
    inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
  }),
);

/**
 * #8129 (6d-1): the Stock Copilot tools join the openaimp catalog
 * from the one SupraRes operations registry — chat discovery
 * exactly like every catalog tool, but NOT platform commands: no
 * command-registry registration (#7793 shrink-only), and
 * executeMCPTool dispatches them directly to the SupraRes door.
 * Scopes stay the static SupraSec declarations (mcp:read for
 * status/introspect/learnings/evaluate, mcp:write for control);
 * synchronous execution (#3624) is preserved.
 */
export { isStockCopilotTool };
export const GENERATED_STOCK_COPILOT_TOOLS: MCPToolDefinition[] = STOCK_COPILOT_OPERATIONS.map(
  (op) => ({
    name: op.name,
    description: op.description,
    inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
  }),
);

/**
 * Trading tools join the catalog from SupraExe Declared Doors —
 * NOT platform commands; executeMCPTool dispatches directly.
 * Scopes stay static SupraSec mcp:trade / mcp:read.
 */
export { isTradingTool };
export const GENERATED_TRADING_TOOLS: MCPToolDefinition[] = TRADING_OPERATIONS.map((op) => ({
  name: op.name,
  description: op.description,
  inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
}));

/**
 * Report tools join the catalog from SupraDoc Declared Doors —
 * NOT platform commands; executeMCPTool dispatches directly.
 * Scopes stay static SupraSec mcp:read / mcp:write.
 */
export { isSupraDocTool };
export const GENERATED_SUPRADOC_TOOLS: MCPToolDefinition[] = SUPRADOC_MCP_OPERATIONS.map((op) => ({
  name: op.name,
  description: op.description,
  inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
}));

/**
 * Browser snap/capture/scrape join the catalog from SupraRSI
 * Declared Doors and Slack dispatch from the SupraPub registry
 * operation pub_slack_transaction_snap (#8388 corrected homes,
 * #7884 survivor) — NOT platform commands; executeMCPTool
 * dispatches directly. The approval ticket rides the SupraExe
 * trading doors above.
 */
export { isSupraRsiBrowserTool };
export function isSupraPubSnapTool(name: string): boolean {
  return name === "mcp_pub_slack_transaction_snap";
}
export const GENERATED_SUPRARSI_BROWSER_TOOLS: MCPToolDefinition[] =
  SUPRARSI_BROWSER_OPERATIONS.map((op) => ({
    name: op.name,
    description: op.description,
    inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
  }));
export const GENERATED_SUPRAPUB_SNAP_TOOLS: MCPToolDefinition[] = SUPRAPUB_DOOR_OPERATIONS.filter(
  (op) => op.name === "mcp_pub_slack_transaction_snap",
).map((op) => ({
  name: op.name,
  description: op.description,
  inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
}));

/**
 * #7793: the five SupraSoc biz operations join the openaimp
 * catalog from the one definition — chat discovery exactly
 * like every catalog tool, not platform commands;
 * executeMCPTool dispatches directly to the generated
 * definition. Scopes stay the static SupraSec declarations.
 */
export { isSupraSocBizTool };
export const GENERATED_SUPRASOC_BIZ_TOOLS: MCPToolDefinition[] = SUPRASOC_DOOR_OPERATIONS.map(
  (op) => ({
    name: op.mcpName,
    description: op.description,
    inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
  }),
);

/**
 * The one aggregate of generated (non-factory) MCP tools. A new
 * generated family is added here once and flows to MCP_TOOLS and to
 * every consumer/test deriving from this list — never re-enumerate
 * families elsewhere (the stale hand list in the catalog test is
 * what nightly shard 1 caught: 37 served vs 33 enumerated).
 */
/**
 * SupraPay tools join the catalog from the one SupraPay definitions
 * (#8030 successor, gateway #8769) — NOT platform commands;
 * executeMCPTool dispatches directly to the SupraPay service.
 * Scope stays the static mcp:payments declaration in SupraSec.
 */
export { isSupraPayToolName };
export const GENERATED_SUPRAPAY_TOOLS: MCPToolDefinition[] = SUPRAPAY_OPERATIONS.map((op) => ({
  name: op.mcpName,
  description: op.description,
  inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
}));

/**
 * SupraFlo JOB tools join the catalog from the one SupraFlo
 * definitions (#7793) — NOT platform commands; executeMCPTool
 * dispatches directly to the JOB handler. Scopes stay the
 * static mcp:read / mcp:write declarations in SupraSec.
 */
export { isSupraFloToolName };
export const GENERATED_SUPRAFLO_TOOLS: MCPToolDefinition[] = SUPRAFLO_OPERATIONS.map((op) => ({
  name: op.mcpName,
  description: op.description,
  inputSchema: zodSchemaToJsonSchema(op.inputSchema as never) as MCPToolDefinition["inputSchema"],
}));

export const GENERATED_MCP_TOOLS: MCPToolDefinition[] = [
  ...GENERATED_SUPRAFLO_TOOLS,
  ...GENERATED_SUPRAPAY_TOOLS,
  ...GENERATED_SCREENER_TOOLS,
  ...GENERATED_SUPRASOC_TOOLS,
  ...GENERATED_SUPRASOC_BIZ_TOOLS,
  ...GENERATED_OPTIONS_COPILOT_TOOLS,
  ...GENERATED_STOCK_COPILOT_TOOLS,
  ...GENERATED_TRADING_TOOLS,
  ...GENERATED_SUPRADOC_TOOLS,
  ...GENERATED_SUPRAPUB_SNAP_TOOLS,
  ...GENERATED_SUPRARSI_BROWSER_TOOLS,
];

export const MCP_TOOLS: MCPToolDefinition[] = [
  ...(McpToolFactory.getToolDefinitions() as MCPToolDefinition[]),
  ...GENERATED_MCP_TOOLS,
];

/**
 * Resources exposed via MCP
 */
export const MCP_RESOURCES: MCPResourceDefinition[] = [
  {
    uri: "sqlite://schema/tables",
    name: "Database Tables & Schema",
    description:
      "Comprehensive schema definitions and row counts for all SQLite tables in Multi-Agent Studio.",
    mimeType: "application/json",
  },
  {
    uri: "sqlite://revenue/summary",
    name: "Platform Revenue Summary",
    description:
      "Real-time financial summary of gross revenue, ad earnings, transaction fees, and net profit.",
    mimeType: "application/json",
  },
  {
    uri: "sqlite://categories/list",
    name: "Referral Categories Taxonomy",
    description: "Active referral and partner link taxonomy categories.",
    mimeType: "application/json",
  },
  {
    uri: "sqlite://external-ads/inventory",
    name: "External Ad Network Inventory",
    description: "Active advertising placements, impression counters, and earnings.",
    mimeType: "application/json",
  },
  {
    uri: "sqlite://memory/facts",
    name: "Persistent Session Facts",
    description: "Grounding facts and long-term user preferences saved in SQLite.",
    mimeType: "application/json",
  },
  {
    uri: "sqlite://audit/recent",
    name: "Observability Audit Stream",
    description: "Recent router decisions, HITL authorizations, and agent execution events.",
    mimeType: "application/json",
  },
  {
    uri: "sqlite://trading/orders",
    name: "E*TRADE Order Ledger",
    description:
      "Historical equity orders, execution statuses, and cryptographic Agent DID stamps.",
    mimeType: "application/json",
  },
  {
    uri: "etrade://portfolio/positions",
    name: "E*TRADE Account Positions & Holdings",
    description:
      "Active equity portfolio holdings, cost basis, and unrealized market gains/losses.",
    mimeType: "application/json",
  },
  {
    uri: "market-data://market/quote/NVDA",
    name: "Market Data Quote (Yahoo Finance & Alpaca)",
    description: "Real-time Level 1 quote and NBBO bid/ask spread for active ticker.",
    mimeType: "application/json",
  },
  {
    uri: "market-data://research/fundamentals/NVDA",
    name: "Market Data Company Fundamentals & Valuations",
    description:
      "Institutional P/E, PEG, price targets, and balance sheet metrics from Yahoo Finance.",
    mimeType: "application/json",
  },
  {
    uri: "market-data://providers/status",
    name: "Market Data Providers Health",
    description:
      "Connection status, rate limits, and capabilities of Yahoo Finance and Alpaca integrations.",
    mimeType: "application/json",
  },
  // #1906: deprecated aliases for the market-data resources above.
  // Same handlers; the requested URI is echoed back. Removal is a
  // follow-up slice.
  {
    uri: "foss://market/quote/NVDA",
    name: "Market Data Quote (Yahoo Finance & Alpaca)",
    description:
      "Deprecated alias for market-data://market/quote/NVDA; use market-data://market/quote/NVDA instead.",
    mimeType: "application/json",
  },
  {
    uri: "foss://research/fundamentals/NVDA",
    name: "Market Data Company Fundamentals & Valuations",
    description:
      "Deprecated alias for market-data://research/fundamentals/NVDA; use market-data://research/fundamentals/NVDA instead.",
    mimeType: "application/json",
  },
  {
    uri: "foss://providers/status",
    name: "Market Data Providers Health",
    description:
      "Deprecated alias for market-data://providers/status; use market-data://providers/status instead.",
    mimeType: "application/json",
  },
];

/**
 * Prompts exposed via MCP
 */
export const MCP_PROMPTS: MCPPromptDefinition[] = [
  {
    name: "audit_security_review",
    description:
      "Security and compliance review of pending financial drafts and cryptographic DID proof signatures.",
    arguments: [
      {
        name: "draftId",
        description: "Draft payment ID to inspect",
        required: true,
      },
    ],
  },
  {
    name: "revenue_performance_analysis",
    description:
      "Analyze monetization efficiency across external ad networks (CPM/CPC) and recommend inventory optimizations.",
    arguments: [],
  },
  {
    name: "nlq_schema_exploration",
    description:
      "Formulate optimal natural language queries to explore data and relationships across SQLite tables.",
    arguments: [],
  },
  {
    name: "market_data_equity_research_report",
    description:
      "Generate comprehensive equity research report synthesizing fundamentals, technical indicators, and analyst price targets via Yahoo Finance and Alpaca.",
    arguments: [
      {
        name: "symbol",
        description: "Stock ticker symbol (e.g. NVDA, AAPL, MSFT)",
        required: true,
      },
    ],
  },
  // #1906: deprecated alias for the renamed prompt above. prompts/get
  // finds by name and echoes prompt.name, so no rendering change is
  // needed. Removal is a follow-up slice.
  {
    name: "foss_equity_research_report",
    description:
      "Deprecated alias for market_data_equity_research_report; use market_data_equity_research_report instead.",
    arguments: [
      {
        name: "symbol",
        description: "Stock ticker symbol (e.g. NVDA, AAPL, MSFT)",
        required: true,
      },
    ],
  },
];

/**
 * Executes an MCP Tool Call using the GoF Command Pattern and Facade Pattern.
 */
export async function executeMCPTool(
  toolName: string,
  args: Record<string, any>,
  context: {
    env: Env;
    orm?: DatabaseORM;
    sessionId: string;
    /** #1744: calling principal + gate port; unset → factory defaults (system, production port). */
    principal?: McpPrincipal;
    /** #2341: acting-identity resolver, spread through to the tool context like the scoped carriers (see McpToolContext.actingLogin). */
    actingLogin?: () => string | undefined;
    /** #2428: mesh-trace traceparent resolver, spread through to the tool context like the actingLogin carrier (see McpToolContext.traceparent). */
    traceparent?: () => string | undefined;
    permissionPort?: ToolPermissionPort;
    permissionDecisionSink?: ObservabilitySink;
    /** #6173: the call's validated ExecutionContext, resolved once at the MCP entry. */
    executionContext?: ExecutionContext;
    /** #1722: NLQ_MODE session/user carriers, spread through to the tool context. */
    scopedNlqModes?: import("../../config/nlqModes").NlqScopedModes;
    /** #1723: KNOWLEDGE_MODE / MEMORY_READ_MODE carriers, spread likewise. */
    scopedKnowledgeModes?: import("../../config/knowledgeMemoryModes").KnowledgeScopedModes;
    scopedMemoryModes?: import("../../config/knowledgeMemoryModes").MemoryScopedModes;
    /** #1724: JOB_LIST_ENVELOPE carrier, spread through to the tool context. */
    scopedJobListModes?: import("../../supra/supraflo/core/asyncJobModes").JobListScopedModes;
    /** #1728: agentic-payments / premium-gating carriers, spread likewise. */
    scopedPaymentsModes?: import("../../config/agenticPaymentsModes").PaymentsScopedModes;
    /** #1729: GOAL_COMPILE_MODE carrier, spread likewise. */
    scopedGoalChainModes?: import("../../config/goalChainModes").GoalChainScopedModes;
    /** #1686: optional DO blob handle, spread through to the tool context like the scoped carriers (the factory spread forwards it to the tool command). */
    storage?: import("../../trading").NasdaqUniverseRouteBundleInput["storage"];
    /** #4357: the async job id executing this call, spread through to the tool context (the factory spread forwards it); doors that open a bridge row stamp it as the bridge row's parent. */
    asyncJobId?: string;
    /** #6558: the async-job execution deadline's abort signal, spread through to the tool context like asyncJobId (the factory spread forwards it); tools that fetch with it stop when the deadline fires. */
    signal?: AbortSignal;
    audit: (type: string, agent: any, payload: Record<string, unknown>) => void;
    submitJob?: (job: AsyncJobSubmission) => Promise<{
      jobId: string;
      status: "queued";
      statusUrl: string;
    }>;
    getJob?: (jobId: string) => unknown | Promise<unknown>;
    listJobs?: () => unknown[] | Promise<unknown[]>;
  },
): Promise<any> {
  if (isSupraFloToolName(toolName)) {
    // Direct consumption (#7793): caller -> SupraFlo definition
    // service; scope gate first, identity from the acting-login
    // carrier only, handler executes in-process — run_*
    // handlers submit their own job, nothing routes through
    // the SupraFlo MCP job wrapper.
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    return executeSupraFloTool(toolName, args ?? {}, {
      env: context.env,
      orm: context.orm,
      sessionId: context.sessionId,
      principal,
      actingLogin: context.actingLogin,
      traceparent: context.traceparent,
      permissionPort: context.permissionPort,
      permissionDecisionSink: context.permissionDecisionSink,
      executionContext: context.executionContext,
      scopedJobListModes: context.scopedJobListModes,
      storage: context.storage,
      asyncJobId: context.asyncJobId,
      signal: context.signal,
      audit: context.audit,
      submitJob: context.submitJob,
      getJob: context.getJob,
      listJobs: context.listJobs,
    } as never);
  }
  if (isSupraPayToolName(toolName)) {
    // Direct consumption (#8030 successor): caller -> SupraPay
    // definition service; executeSupraPayTool applies the same
    // mcp:payments permission gate the registry applied.
    return executeSupraPayTool(toolName, args ?? {}, {
      env: context.env,
      orm: context.orm,
      sessionId: context.sessionId,
      principal: context.principal,
      actingLogin: context.actingLogin,
      traceparent: context.traceparent,
      permissionPort: context.permissionPort,
      permissionDecisionSink: context.permissionDecisionSink,
      executionContext: context.executionContext,
      scopedPaymentsModes: context.scopedPaymentsModes,
      storage: context.storage,
      asyncJobId: context.asyncJobId,
      signal: context.signal,
      audit: context.audit,
      submitJob: context.submitJob,
      getJob: context.getJob,
      listJobs: context.listJobs,
    });
  }
  const screenerOp = SCREENER_OPERATIONS.find((op) => op.mcpTool === toolName);
  if (screenerOp) {
    // Direct consumption (#7838): caller -> generated door -> service.
    // Identity fails closed: the acting login carrier is the only
    // identity source, never tool arguments.
    const actingLogin = context.actingLogin?.()?.trim();
    if (!actingLogin) {
      const err = new Error(
        `${toolName} refused: no acting identity on this call (identity_required). No screen ran.`,
      ) as Error & { code: string };
      err.code = "identity_required";
      throw err;
    }
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    const input = (args ?? {}) as Record<string, unknown>;
    const res = await executeScreenerInput(
      screenerOp.id,
      mcpInputToScreenerInput(screenerOp.id, input),
      context.env,
      undefined,
      { userLogin: actingLogin, principalKind: principal.kind },
    );
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Binary downloads surface status only.
    }
    if (res.status >= 400) {
      const message =
        body && typeof body === "object" && "error" in body
          ? String((body as { error: unknown }).error)
          : `${toolName} failed with HTTP ${res.status}`;
      const code =
        body && typeof body === "object" && "code" in body
          ? String((body as { code: unknown }).code)
          : undefined;
      const err = new Error(message) as Error & { code?: string };
      if (code) err.code = code;
      throw err;
    }
    return screenerOp.binary
      ? { httpStatus: res.status, contentType: res.headers.get("content-type") }
      : body;
  }
  if (isSupraSocBizTool(toolName)) {
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    return executeSupraSocBizTool(toolName, args ?? {}, {
      env: context.env,
      orm: context.orm,
      scopedModes: (context as { scopedModes?: unknown }).scopedModes,
      sessionId: context.sessionId,
      actingLogin: context.actingLogin,
      audit: context.audit,
    } as never);
  }
  if (isSupraSocBizCopilotTool(toolName)) {
    // Direct consumption (#7466): caller -> SupraSoc door -> executor,
    // under the same mcp:admin scope gate as factory commands.
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    return executeSupraSocBizCopilotTool(toolName, args ?? {}, {
      env: context.env,
      orm: context.orm,
      actingLogin: context.actingLogin,
      audit: context.audit,
    } as never);
  }
  if (isOptionsCopilotTool(toolName)) {
    // Direct consumption (#8127): caller -> SupraRes door -> executor,
    // under the same mcp:write scope gate as catalog tools.
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    // Spread the whole executor context: door seams/carriers the
    // async-job executor stamps (meshOptionsStrategyDoorSeams,
    // storage, traceparent) reach the door exactly as the factory
    // spread forwarded them to the retired command classes.
    return executeOptionsCopilotTool(toolName, args ?? {}, {
      ...context,
      audit: context.audit,
    } as never);
  }
  if (isStockCopilotTool(toolName)) {
    // Direct consumption (#8129 6d-1): caller -> SupraRes door ->
    // executor, under the same SupraSec scope gate as catalog tools.
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    return executeStockCopilotTool(toolName, args ?? {}, {
      ...context,
      audit: context.audit,
    } as never);
  }
  if (isTradingTool(toolName)) {
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    return executeTradingTool(toolName, args ?? {}, {
      ...context,
      audit: context.audit,
    } as never);
  }
  if (isSupraDocTool(toolName)) {
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    return executeSupraDocTool(toolName, args ?? {}, {
      ...context,
      audit: context.audit,
    } as never);
  }
  if (isSupraPubSnapTool(toolName)) {
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    const op = SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === toolName)!;
    const actingLogin = context.actingLogin?.();
    const input = op.inputSchema.parse(args ?? {});
    const output = op.outputSchema.parse(
      await op.handler(
        context.env,
        input,
        actingLogin ? { userLogin: actingLogin, principalKind: principal.kind } : null,
      ),
    );
    context.audit?.(toolName, "mcp", { actingLogin: actingLogin ?? null });
    return output;
  }
  if (isSupraRsiBrowserTool(toolName)) {
    const port = context.permissionPort ?? createProductionMcpPermissionPort();
    const principal = context.principal ?? {
      kind: "system" as const,
      login: null,
    };
    await authorizeMcpToolCall(port, principal, toolName, {
      sessionId: context.sessionId,
      audit: context.audit,
      decisionSink: context.permissionDecisionSink ?? createObservabilitySink(context.env),
      executionContext: context.executionContext,
    });
    return executeSupraRsiBrowserTool(toolName, args ?? {}, {
      ...context,
      audit: context.audit,
    } as never);
  }
  return executePlatformMcpTool(toolName, args, {
    ...context,
    facade: new McpSystemFacade(context.env, context.orm, context.sessionId),
  });
}

/**
 * Reads an MCP Resource by URI.
 */
export async function readMCPResource(
  uri: string,
  context: {
    orm?: DatabaseORM;
    sessionId: string;
    /** #1723: env for the MEMORY_READ_MODE env level (resource protocol has no run carrier). */
    env?: Env;
    /** #1723: optional audit channel for memory.config_error on an invalid env value. */
    audit?: (type: string, agent: any, payload: Record<string, unknown>) => void;
  },
): Promise<{ uri: string; mimeType: string; text: string }> {
  const { orm, sessionId } = context;

  // #1906: deprecated legacy resource URIs dispatch to the same handlers
  // as their canonical market-data:// URIs; the REQUESTED uri is echoed
  // back (existing behavior), so legacy callers see their own URI.
  const dispatchUri = uri.startsWith("foss://") ? uri.replace("foss://", "market-data://") : uri;

  switch (dispatchUri) {
    case "sqlite://schema/tables": {
      const tables = orm
        ? await orm.listTables()
        : context.env?.AGENT_DB
          ? listD1CatalogueTableMetadata()
          : await requireOrm(orm, uri).listTables();
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(tables, null, 2),
      };
    }
    case "sqlite://revenue/summary": {
      // #2345: revenue computes over the marketplace ports
      // (fleet counters when D1-bound) + the DO-resident ledger.
      // #6769: Worker-hosted MCP runs over D1 (`AGENT_DB`) when `orm`
      // is omitted, using the D1 usage-event mirror and marketplace ports.
      const mp = await getMarketplacePortsForMcp(context.env, orm);
      let meterRows = orm ? [...(await orm.usageEvents.listAllWithDetail())] : [];
      const mirror = createUsageEventMirrorAdapter(context.env ?? {});
      if (mirror) {
        try {
          await ensureUsageEventMirrorTables(mirror);
          meterRows = mergeMeterRows(meterRows, await mirror.listAll());
        } catch {
          // Mirror read failure never fails the resource: the DO
          // rows above still answer the coverage cut.
        }
      }
      const transactionsRepo = orm
        ? orm.transactions
        : ({ findMany: () => [] } as unknown as DatabaseORM["transactions"]);
      const summary = await computeMarketplaceRevenueSummary(mp, transactionsRepo, meterRows);
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(summary, null, 2),
      };
    }
    case "sqlite://categories/list": {
      const mp = await getMarketplacePortsForMcp(context.env, orm);
      const categories = await mp.categories.findMany({
        orderBy: "sort_order ASC",
      });
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(categories, null, 2),
      };
    }
    case "sqlite://external-ads/inventory": {
      const mp = await getMarketplacePortsForMcp(context.env, orm);
      const ads = await mp.externalAds.findMany({ orderBy: "earnings DESC" });
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(ads, null, 2),
      };
    }
    case "sqlite://memory/facts": {
      const resolvedOrm = requireOrm(orm, uri);
      // #1723: MEMORY_READ_MODE over the read cap only. The resource
      // protocol carries no per-call mode, so only the env level
      // applies here (builtin legacy = "uncapped"); an invalid env
      // value fails closed to uncapped, is logged, and is audited
      // when the caller supplied an audit channel.
      const resolved = resolveMemoryReadMode(
        {
          env: (context.env as unknown as Record<string, unknown> | undefined)?.[
            MEMORY_READ_MODE_SWITCH
          ],
        },
        "uncapped",
      );
      if (resolved.invalid) {
        structuredLog.error(memoryConfigErrorEvent(), {
          message: `[memory] invalid ${MEMORY_READ_MODE_SWITCH} value ${JSON.stringify(resolved.raw)} — failing closed to "uncapped"`,
          switch: MEMORY_READ_MODE_SWITCH,
          raw: resolved.raw ?? null,
          resolved: "uncapped",
        });
        context.audit?.(memoryConfigErrorEvent(), "orchestrator", {
          setting: MEMORY_READ_MODE_SWITCH,
          value: resolved.raw ?? "",
          resolved: "uncapped",
        });
      }
      const memories = applyMemoryReadCap(
        await resolvedOrm.memory.findMany({ orderBy: "updated_at DESC" }),
        resolved.mode,
      );
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(memories, null, 2),
      };
    }
    case "sqlite://audit/recent": {
      // #6102: the event log lives in D1 now; without a bound
      // AGENT_DB the resource reads empty (never the frozen DO rows).
      const port = await auditEventPort(context.env as unknown as { AGENT_DB?: unknown });
      const events = port
        ? await port.findMany({
            where: { sessionId },
            orderBy: "created_at DESC",
            limit: 30,
          })
        : [];
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(events, null, 2),
      };
    }
    case "sqlite://trading/orders": {
      const resolvedOrm = requireOrm(orm, uri);
      const orders = await resolvedOrm.trades.findMany({
        orderBy: "created_at DESC",
        limit: 50,
      });
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(orders, null, 2),
      };
    }
    case "etrade://portfolio/positions": {
      const resolvedOrm = requireOrm(orm, uri);
      const { ETradeService } = await import("../../services/etrade");
      const etrade = new ETradeService(resolvedOrm, undefined, sessionId);
      const holdings = await etrade.getPositions(sessionId);
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(holdings, null, 2),
      };
    }
    case "market-data://providers/status": {
      const { MarketDataResearchService } = await import("../../services/marketDataResearch");
      const marketDataResearch = new MarketDataResearchService();
      const statuses = marketDataResearch.getProviderStatuses();
      return {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(statuses, null, 2),
      };
    }
    default: {
      if (dispatchUri.startsWith("market-data://market/quote/")) {
        const sym = dispatchUri.replace("market-data://market/quote/", "");
        const { MarketDataResearchService } = await import("../../services/marketDataResearch");
        const marketDataResearch = new MarketDataResearchService();
        const quote = await marketDataResearch.getQuote(sym);
        return {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(quote, null, 2),
        };
      }
      if (dispatchUri.startsWith("market-data://research/fundamentals/")) {
        const sym = dispatchUri.replace("market-data://research/fundamentals/", "");
        const { MarketDataResearchService } = await import("../../services/marketDataResearch");
        const marketDataResearch = new MarketDataResearchService();
        const fundamentals = await marketDataResearch.getFundamentals(sym);
        return {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(fundamentals, null, 2),
        };
      }
      throw new Error(`MCP Resource not found: ${uri}`);
    }
  }
}
