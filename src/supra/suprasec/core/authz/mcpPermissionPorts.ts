/**
 * Issue #1744 — MCP tool permission port: per-tool scopes +
 * cryptographic execution isolation, port-first / adapter-first.
 *
 * WHAT THIS IS
 * Every MCP tool declares exactly one permission scope
 * (MCP_TOOL_SCOPES, completeness-pinned by test against the live
 * factory registry). Every tool execution passes through the gate
 * (executeWithPermissionGate): scope check BEFORE execution,
 * per-execution cryptographic isolation (see executionStore.ts),
 * denial as a business error + audit + stream event, never a
 * technical leak. Scopes resolve from the principal via an
 * adapter — never from tool-call arguments (a forged `scope`
 * argument is ignored, pinned by test).
 *
 * SCOPE ASSIGNMENT (explicit, #1717 SCOPED DEFAULTS)
 * The default assignment is current behavior: every interactive
 * principal kind (session, api-key, agent-turn) and every
 * platform-internal caller (system) holds every scope, so no
 * legitimate call changes behavior at launch. That default is
 * recorded here so the owner can overturn it, and it is the ONLY
 * thing a future IAAA role→scope adapter changes: the gate,
 * the declarations, and the isolation mechanics stay untouched.
 * The one non-default assignment at launch: scanner-payment
 * principals hold only mcp:payments (the paid-tool entitlement),
 * and unknown principals hold nothing and are always denied.
 * Scope assignment tied to IAAA identity beyond kind+login —
 * i.e. resolving a login to role bindings at the SearchAgent DO
 * tool-call site — does NOT exist in #945's consumed surface
 * today, so it is a follow-up for the CISO lane, not built here.
 *
 * GAP-4 (#5468, CISO coordination #5350, design #5343 / ADR 0034)
 * plugs the adapter into the seam below
 * (`resolveScopesWithRoleAdapter` + `scopesForIaaaRoles`): scopes
 * derive from IAAA roles through the permission correspondence,
 * read off the compiled policy snapshot — the CISO-owned role
 * table stays authoritative, no second table is introduced. The
 * correspondence itself is a PROPOSAL put to CISO review on the
 * GAP-4 PR, not a CISO decision. Where the adapter cannot
 * derive — no role resolver is supplied at the call site, or
 * the resolver reports the roles unresolvable — the recorded
 * defaults above remain, explicitly: no gate call site threads
 * a membership store or a tenant today, and the MCP call
 * carries no tenant, so login→roles resolution at the gate is
 * still the CISO-lane follow-up this header names. `system`
 * principals are never role-governed (in-process platform
 * callers, route layer already authenticated). The gate, the
 * declarations, and the isolation mechanics stay untouched.
 *
 * WHAT THIS IS NOT
 * - Not session authentication: the Worker /mcp route (401
 *   without a session or cfk_ key) and IAAA requireAuth stand
 *   unchanged; this gate sits behind them.
 * - Not invocation-auth verification or scanner attribution:
 *   that is #1717/#1763 (CISO lane) territory, linked not
 *   duplicated.
 * - Not the chain.run execution binding: chain.run's scope is
 *   declared (mcp:execute) but its semantics are untouched.
 * - Not a replacement for HITL approval, x402 payment gates, or
 *   route auth: the scope gate composes with them.
 *
 * CHOKE POINTS (all use this gate; no tool execution bypasses it)
 * - executePlatformMcpTool (JSON-RPC sync path, REST bridge,
 *   job executor) — principal from context, defaulting to system
 *   for in-process platform callers whose route layer already
 *   authenticated; unknown tools keep the pre-existing
 *   not-registered error (lookup precedes the gate).
 * - handleMCPRequest tools/call queued path — authorize BEFORE
 *   submitJob, so a refused call never receives a job receipt.
 *   Since #2496 this is also the chat turn's enforcement point:
 *   the turn's discovered tools execute through the instance's
 *   own /mcp handler, with the principal resolved from the
 *   loopback carrier's stamped identity headers.
 * - McpAgentToolAdapter (direct in-process command adaptation —
 *   the mesh-door suites drive commands through it) — principal
 *   kind agent-turn: the turn runs inside the owner's own agent
 *   instance, so the instance boundary IS the identity boundary;
 *   threading the turn's userLogin into the principal is a
 *   follow-up, not a launch requirement.
 */

import { BusinessError } from "../../../../outcomes/outcomeAspects";
import {
  newTraceContext,
  sessionRefFor,
  timestampIsoFor,
  type ObservabilityEvent,
  type ObservabilitySink,
} from "../../../../observability/observabilityPorts";
import {
  authorizeAgentInvocation,
  type AgentAccessDeps,
  type AgentAccessMode,
  type AgentInvocationRequest,
} from "@supra/sec/authz/agentAccess";
import {
  getCompiledPolicySnapshot,
  type Permission,
  type PolicySnapshot,
  type Role,
} from "@supra/sec/authz/authorization";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import type { ObligationAuditWriter } from "@supra/sec/authz/obligations";
import {
  createExecutionStore,
  type ExecutionRecord,
  type ExecutionSeal,
} from "../../../../mcps/openaimp/executionStore";
import {
  SCREENER_OPERATION_ACCESS,
  SCREENER_OPERATION_NAMES,
  screenerMcpToolName,
} from "../../../suprares/doors/screenerNames";
import {
  SUPRAPUB_OPERATION_ACCESS,
  supraPubMcpToolName,
} from "../../../suprapub/core/operationAccess";

/** Stable business-error code for a refused tool call (see outcomeCatalog.json). */
export const MCP_PERMISSION_DENIED_CODE = "FAILURE_MCP_PERMISSION_DENIED";

/** Audit event type for a refused tool call (durable trail, via context.audit). */
export const MCP_PERMISSION_DENIED_AUDIT = "mcp.permission_denied";

/** #2171 — audit event types for agent-grant decisions at this gate. */
export const AGENT_ACTION_AUDIT = "agent.action";
export const AGENT_ACCESS_DENIED_AUDIT = "agent.access_denied";
export const AGENT_ACCESS_SHADOW_DENIED_AUDIT = "agent.access_shadow_denied";

/** Stream event type for a refused tool call (counts/outcomes only, via #1743's port). */
export const MCP_PERMISSION_DENIED_STREAM = "mcp.permission_denied";

export const MCP_SCOPES = [
  "mcp:read",
  "mcp:write",
  "mcp:execute",
  "mcp:trade",
  "mcp:payments",
  "mcp:admin",
] as const;

export type McpScope = (typeof MCP_SCOPES)[number];

/**
 * Caller classes at a tool-call site. `system` = in-process
 * platform code (REST bridge, job executor) whose route layer
 * already authenticated; `agent-turn` = model-driven calls inside
 * the owner's own agent instance; `unknown` = no identity could
 * be resolved — always denied, never defaulted to system.
 */
export type McpPrincipalKind =
  "session" | "api-key" | "agent-turn" | "system" | "scanner-payment" | "unknown";

export interface McpPrincipal {
  login: string | null;
  kind: McpPrincipalKind;
}

export interface PermissionDecision {
  allowed: boolean;
  /** Null for unknown tools (no scope declared, no execution). */
  scope: McpScope | null;
  reason?: string;
}

export interface ToolPermissionPort {
  requiredScope(toolName: string): McpScope | null;
  scopesFor(principal: McpPrincipal): Promise<readonly McpScope[]>;
  authorize(principal: McpPrincipal, toolName: string): Promise<PermissionDecision>;
  beginExecution(principal: McpPrincipal, toolName: string): ExecutionSeal;
  openExecution(executionId: string, executionKey: string): ExecutionRecord | null;
  endExecution(executionId: string, executionKey: string): boolean;
}

/**
 * Per-tool scope declarations. One scope per tool, chosen by
 * what the tool DOES, not what it reads:
 * - read: pure reads (quotes, positions, status, history, lists, search).
 * - write: state-changing, non-financial (manage_*, memory, goal compile/schedule).
 * - execute: general execution (NLQ, chain.run, sandbox, backtest, webhook, think validation, screenshot).
 * - trade: order flow (preview counts as trade: it validates/reserves the order path, it is not a market-data read).
 * - payments: money movement + payment-domain data + paid-tool entitlement.
 * - admin: platform-wide reads (audit events, table listing/query, revenue summary).
 * The completeness test pins this table against the live factory
 * registry in both directions, so a future tool without a scope
 * fails loudly instead of executing unscoped.
 */
export const MCP_TOOL_SCOPES: Record<string, McpScope> = {
  // read (43)
  knowledge_search: "mcp:read",
  // #2760 (tracker #2708 A3): the standalone web fetch — a pure
  // read of a public page through the webFetch service (no state
  // changes, no delivery); the web-fetch family's first tool.
  web_fetch: "mcp:read",
  query_platform_knowledge: "mcp:read",
  // #2731: web_search — read-only; provider-gated at the seam
  // (src/services/webSearch.ts), not by scope.
  web_search: "mcp:read",
  mcp_flo_get_async_job: "mcp:read",
  // Issue #5175 slice 5: the id resolver — read-only, synchronous.
  mcp_flo_resolve_id: "mcp:read",
  mcp_flo_get_job_status: "mcp:read",
  mcp_flo_get_job_stage_status: "mcp:read",
  mcp_flo_stock_copilot_stage_control: "mcp:write",
  // Issue #5739 — whole-job control rides the same scope as the stage tool.
  mcp_flo_stock_copilot_job_control: "mcp:write",
  // Issue #5765 — cancelling an order is a trade action on the trade tier.
  broker_order_cancel: "mcp:trade",
  // Issue #5806 — scoped cancel-ticker and cancel-all on the trade tier.
  broker_order_cancel_ticker: "mcp:trade",
  broker_order_cancel_all: "mcp:trade",
  // Issue #5766 — replacing an open order is a trade action too.
  broker_order_replace: "mcp:trade",
  // Issue #5767 — a broker-side preview moves no money; trade tier anyway.
  broker_order_preview: "mcp:trade",
  // Issue #5767 — creating a proposal is a trade action.
  broker_order_create: "mcp:trade",
  // Issue #5806 — listing orders on the selected broker is a read.
  broker_orders_list: "mcp:read",
  mcp_flo_set_job_execution_mode: "mcp:write",
  mcp_flo_list_async_jobs: "mcp:read",
  // #8141: generated async-jobs catalogue operation — pure read.
  mcp_flo_async_jobs_catalogue: "mcp:read",
  etrade_get_quote: "mcp:read",
  etrade_get_positions: "mcp:read",
  etrade_auth_status: "mcp:read",
  etrade_account_discovery: "mcp:read",
  etrade_market_scan: "mcp:read",
  // Issue #4660 (matrix gap 8): listing orders is a read, like alpaca_orders
  // and public_orders above.
  etrade_orders: "mcp:read",
  market_data_get_quote: "mcp:read",
  market_data_company_fundamentals: "mcp:read",
  market_data_historical_bars: "mcp:read",
  market_data_research: "mcp:read",
  alpaca_snapshot: "mcp:read",
  alpaca_account: "mcp:read",
  alpaca_positions: "mcp:read",
  alpaca_orders: "mcp:read",
  // Issue #3990: the Public orders read, like the Alpaca read above.
  public_orders: "mcp:read",
  // Issue #3782: the Alpaca quote tool is a read, like the other
  // Alpaca reads above.
  alpaca_get_quote: "mcp:read",
  alpaca_get_option_chain: "mcp:read",
  // Issue #3990: the Public quote tool is a read, like the Alpaca
  // read above.
  public_get_quote: "mcp:read",
  // Issue #4048: the account read is a read too — it never trades.
  public_account: "mcp:read",
  // #1906: deprecated aliases for the renamed market-data tools above;
  // same scopes as their canonical tools. Use canonical names instead.
  // Removal is a follow-up slice.
  foss_get_quote: "mcp:read",
  foss_company_fundamentals: "mcp:read",
  foss_historical_bars: "mcp:read",
  foss_market_research: "mcp:read",
  foss_alpaca_snapshot: "mcp:read",
  foss_alpaca_account: "mcp:read",
  foss_alpaca_positions: "mcp:read",
  foss_alpaca_orders: "mcp:read",
  browser_inspect_page: "mcp:read",
  ai_search_financial_docs: "mcp:read",
  ai_search_agent_search: "mcp:read",
  "agentdb.chain.status": "mcp:read",
  "agentdb.jobs.history": "mcp:read",
  "agentdb.audit.history": "mcp:read",
  "agentdb.reports.list": "mcp:read",
  "agentdb.trace.get": "mcp:read",
  // #2341 (mesh S5): the ScheduledAgent door's read — a pure list/inspect.
  mcp_flo_list_scheduled_goals: "mcp:read",
  // #3535: the ScheduledAgent pipeline door's reads — feed-job
  // status and the feed-job list (pure inspect of the host's
  // merged surface views).
  mcp_flo_get_feed_job_status: "mcp:read",
  mcp_flo_list_feed_jobs: "mcp:read",
  // #3530 slice B: the stored feed-job schedule — a pure inspect
  // read, like the status reads above.
  mcp_flo_get_feed_job_schedule: "mcp:read",
  mcp_flo_get_enrich_job_status: "mcp:read",
  mcp_flo_list_enrich_jobs: "mcp:read",
  // #3537: the analyze-job reads — pure inspect of the host's
  // merged surface views, like the feed/enrich reads above.
  mcp_flo_get_analyze_job_status: "mcp:read",
  mcp_flo_list_analyze_jobs: "mcp:read",
  // #3538: the generate-job reads — pure inspect of the host's
  // merged surface views, like the analyze reads above.
  mcp_flo_get_generate_job_status: "mcp:read",
  mcp_flo_list_generate_jobs: "mcp:read",
  // #3539: the deliver-job reads — pure inspect of the host's
  // merged surface views, like the generate reads above.
  mcp_flo_get_deliver_job_status: "mcp:read",
  mcp_flo_list_deliver_jobs: "mcp:read",
  // #3540: the pipeline-chain reads — pure inspect of the host's
  // end-to-end roll-up views, like the deliver reads above.
  mcp_flo_get_pipeline_chain_status: "mcp:read",
  mcp_flo_list_pipeline_chains: "mcp:read",
  // #2349 (mesh S6): the TradingAgent door's reads (accounts,
  // positions, quote) and the ReportAssetAgent door's list/get —
  // pure reads of the acting user's own data through their agents.
  mcp_exe_get_trading_accounts: "mcp:read",
  mcp_exe_get_trading_positions: "mcp:read",
  mcp_exe_get_trading_quote: "mcp:read",
  mcp_doc_list_report_assets: "mcp:read",
  mcp_doc_get_report_asset: "mcp:read",
  mcp_doc_generate_report_asset: "mcp:write",
  // #2375 (mesh S9): the trade approval run's status read — a pure
  // read of the workflow binding's own status surface.
  mcp_exe_get_trade_approval_status: "mcp:read",
  // #2351 (mesh S7): the BrowserAgent door's scrape — a pure read of
  // a rendered page through the agent (its snap/capture siblings
  // deliver to Slack, so they sit in write).
  mcp_rsi_browser_scrape_tables: "mcp:read",
  // #3513: Stock Copilot loop telemetry and status read
  stock_copilot_status: "mcp:read",
  // #3588: Stock Copilot runtime tool introspection & self-explanation
  stock_copilot_introspect: "mcp:read",
  // #3514: Stock Copilot reflection learnings & strategy evaluation
  stock_copilot_learnings: "mcp:read",
  stock_copilot_evaluate: "mcp:read",
  // write (10)
  manage_session_memory: "mcp:write",
  // #7793: direct SupraSoc doors (mcp_soc_*), scopes carried over exactly.
  mcp_soc_manage_categories: "mcp:write",
  mcp_soc_manage_referrals: "mcp:write",
  mcp_soc_manage_external_ads: "mcp:write",
  "goal.compile": "mcp:write",
  "goal.schedule": "mcp:write",
  // #2341 (mesh S5): firing a goal changes state (and is budget-gated
  // inside ScheduledAgent/PaymentsAgent); the trigger itself moves no money.
  mcp_flo_trigger_scheduled_goal: "mcp:write",
  // #3535: the ScheduledAgent pipeline door's writes — running a
  // feed job pulls + persists a dataset; managing one changes
  // the job's run state (pause/resume/cancel/retry).
  mcp_flo_run_feed_job: "mcp:write",
  mcp_flo_manage_feed_job: "mcp:write",
  // #3530 slice B: configuring a feed job's stored schedule is a
  // write on the same control plane as managing its runs.
  mcp_flo_set_feed_job_schedule: "mcp:write",
  // Issue #5111 (Sub-issue 2 of #5094): account binding configuration changes control-plane state only.
  broker_account_binding: "mcp:write",
  mcp_flo_run_enrich_job: "mcp:write",
  mcp_flo_manage_enrich_job: "mcp:write",
  // #3537: the analyze-job writes — running an analyze job
  // computes + persists a dataset; managing one changes the
  // job's run state (pause/resume/cancel/retry).
  mcp_flo_run_analyze_job: "mcp:write",
  mcp_flo_manage_analyze_job: "mcp:write",
  // #3538: the generate-job writes — running a generate job
  // renders + persists the generated results; managing one
  // changes the job's run state (pause/resume/cancel/retry).
  mcp_flo_run_generate_job: "mcp:write",
  mcp_flo_manage_generate_job: "mcp:write",
  // #3539: the deliver-job writes — running a deliver job
  // delivers the persisted reports to the configured channels
  // and persists the per-channel outcomes; managing one changes
  // the job's run state (pause/resume/cancel/retry).
  mcp_flo_run_deliver_job: "mcp:write",
  mcp_flo_manage_deliver_job: "mcp:write",
  // #3540: the pipeline-chain writes — running a chain executes
  // the lineage's five stages end-to-end (pulls, derives, and
  // delivers); managing one changes the chain's run state or
  // one of its stages' states (pause/resume/cancel/retry,
  // stage_pause/stage_resume/stage_cancel).
  mcp_flo_run_pipeline_chain: "mcp:write",
  mcp_flo_manage_pipeline_chain: "mcp:write",
  // #5117: nightly research job & runtime chain definition.
  // #5976: the one OODA configuration — `get` reads, `update` writes, so the
  // tool carries the write scope (the narrower read-only door would let an
  // update through under a read grant).
  research_config: "mcp:write",
  run_research_job: "mcp:write",
  define_pipeline_chain: "mcp:write",
  // #2351 (mesh S7): the BrowserAgent/SlackAgent doors' deliveries —
  // each posts a snap to the configured Slack destination (an
  // outbound side effect; no caller-supplied webhook is accepted).
  mcp_rsi_browser_snap_transaction: "mcp:write",
  mcp_rsi_browser_capture_page: "mcp:write",
  // #8741: all 13 SupraPub MCP doors declare permission in the
  // one access declaration (SUPRAPUB_OPERATION_ACCESS) consumed
  // by defineOperation — generated here, never hand-listed.
  ...Object.fromEntries(
    Object.entries(SUPRAPUB_OPERATION_ACCESS).map(([operation, access]) => [
      supraPubMcpToolName(operation),
      access.scope,
    ]),
  ),
  // #7949: all 12 screener MCP doors declare scope in the one
  // definition (SCREENER_OPERATION_ACCESS) — generated here,
  // never hand-listed.
  ...Object.fromEntries(
    SCREENER_OPERATION_NAMES.map((name) => [
      screenerMcpToolName(name),
      SCREENER_OPERATION_ACCESS[name].scope,
    ]),
  ),
  // #2581: the mesh options-strategy door — runs the options
  // evaluation engine over a universe batch (a read-shaped
  // scan that persists nothing itself and moves no money; the
  // write scope matches its sibling screen door).
  mcp_res_run_options_strategy_screen: "mcp:write",
  // #4066: Options Copilot per-stage chat control — drives one stage
  // of one options run through the engine control plane (a write
  // operation on the run's stage state, same scope as the screen
  // door and stock_copilot_control).
  mcp_res_options_copilot_stage_control: "mcp:write",
  // #3513: Stock Copilot loop control (pause/resume & sessions)
  stock_copilot_control: "mcp:write",
  // #3769: Stock Copilot autonomous platform gap remediation
  stock_copilot_remediate_gaps: "mcp:write",
  // execute (7)
  execute_nlq: "mcp:execute",
  "chain.run": "mcp:execute",
  run_sandbox_command: "mcp:execute",
  run_quant_backtest: "mcp:execute",
  dispatch_trading_webhook: "mcp:execute",
  think_trade_validation: "mcp:execute",
  browser_screenshot: "mcp:execute",
  // payments (9)
  mcp_pay_draft_payment: "mcp:payments",
  mcp_pay_confirm_payment_draft: "mcp:payments",
  mcp_pay_get_transactions: "mcp:payments",
  mcp_pay_get_payment_gateways: "mcp:payments",
  mcp_pay_paid_options_screener: "mcp:payments",
  mcp_pay_paid_market_research: "mcp:payments",
  mcp_pay_agentic_wallet_status: "mcp:payments",
  // #2341 (mesh S5): the PaymentsAgent door — payment-domain verdicts
  // and payment-domain data (a check records nothing; the overview is
  // ledger data, so both sit in the payments scope, not read).
  mcp_pay_check_payment_budget: "mcp:payments",
  mcp_pay_get_payment_budget: "mcp:payments",
  mcp_pay_get_payments_overview: "mcp:payments",
  // trade (11)
  etrade_preview_order: "mcp:trade",
  etrade_execute_order: "mcp:trade",
  // Issue #4660 (matrix gap 8): cancelling one order changes broker state —
  // the same scope as placing one, and the same as public_cancel_order.
  etrade_cancel_order: "mcp:trade",
  alpaca_place_order: "mcp:trade",
  alpaca_execute_order: "mcp:trade",
  // Issue #3782: the Alpaca preview tool is a trade-scope draft
  // (a proposal, never a placed order), alongside etrade_preview_order.
  alpaca_preview_order: "mcp:trade",
  alpaca_place_bracket_ladder: "mcp:trade",
  alpaca_cancel_bracket_ladder: "mcp:trade",
  // Issue #3883: cancelling one order changes broker state — same scope
  // as placing one.
  alpaca_cancel_order: "mcp:trade",
  // Issue #4670 (matrix gap 16): replacing one order changes broker state — the
  // same scope as placing or cancelling one.
  alpaca_replace_order: "mcp:trade",
  alpaca_exercise_option: "mcp:trade",
  // Issue #3884: cancelling a ticker's open orders is a broker-state change.
  alpaca_cancel_ticker: "mcp:trade",
  // Issue #3885: “cancel everything” is a trade-scope act with its own
  // two-step gate (preview token + configured cap).
  alpaca_cancel_all: "mcp:trade",
  // Issue #3990: the Public order tools are trade-scope, mirroring
  // Alpaca's — preview is a trade-scope draft (a proposal, never a
  // placed order), placing and cancelling change broker state.
  public_preview_order: "mcp:trade",
  public_place_order: "mcp:trade",
  public_cancel_order: "mcp:trade",
  // Issue #3888: the externalized limits. Reading them is trade-scope
  // data (the same values every order engine enforces), and a change
  // moves a risk ceiling, so it belongs behind the same scope.
  trading_limits: "mcp:trade",
  foss_alpaca_place_order: "mcp:trade", // #1906 deprecated alias, same scope as canonical
  execute_durable_twap: "mcp:trade",
  // #2349 (mesh S6): the TradingAgent door's proposal commands —
  // preview-only (a proposal is a pending-approval preview, never a
  // placed order), in the trade scope alongside etrade_preview_order.
  mcp_exe_propose_stock_trade: "mcp:trade",
  mcp_exe_slack_send_pre_trade_approval: "mcp:trade",
  mcp_exe_propose_options_trade: "mcp:trade",
  // #2351 (mesh S7): the SlackAgent door's approval-ticket command —
  // it posts the strict HITL gate card for a trade draft (part of
  // the trade flow, alongside the proposal commands); the ticket
  // approves and executes nothing by itself.
  // #2375 (mesh S9): the TradingAgent approval door's workflow
  // commands — submitting a proposal to the approval door and
  // delivering the human's decision are order-flow acts (the start
  // places nothing; the decision is what authorizes settlement).
  mcp_exe_start_trade_approval: "mcp:trade",
  mcp_exe_decide_trade_approval: "mcp:trade",
  // admin (5)
  get_audit_events: "mcp:admin",
  list_database_tables: "mcp:admin",
  query_table_data: "mcp:admin",
  // Issue #4741 (BizCopilot): tenant administration — platform-wide
  // reads + writes (create, settings-update) through the Tenants page's
  // own routes; the platform-privilege scope, so the GAP-4 adapter
  // restricts it to roles holding audit:read / audit:export / role:assign.
  // Issue #7466: account/channel administration — same platform-privilege scope.
  mcp_soc_get_revenue_summary: "mcp:admin",
  mcp_soc_manage_tenants: "mcp:admin",
  // Issue #7466: account/channel administration — same platform-privilege scope.
  manage_accounts: "mcp:admin",
  manage_channels: "mcp:admin",
};

/**
 * Runtime scope declarations for dynamically registered tools
 * (the factory's OCP promise: tools can be registered after
 * boot). Static declarations above are IMMUTABLE: declaring a
 * scope for a statically declared tool throws, so runtime code
 * can never weaken a sensitive tool's scope by re-declaring it
 * (re-registering a static tool's implementation keeps its
 * static scope, since the gate resolves scope by NAME).
 */
const DYNAMIC_TOOL_SCOPES = new Map<string, McpScope>();

export function declareToolScope(toolName: string, scope: McpScope): void {
  if (!MCP_SCOPES.includes(scope)) {
    throw new BusinessError("FAILURE_MCP_TOOL_SCOPE_INVALID", {
      detail: `declareToolScope: unknown scope ${scope} for tool ${toolName}`,
      toolName,
      scope,
    });
  }
  if (toolName in MCP_TOOL_SCOPES) {
    throw new BusinessError("FAILURE_MCP_TOOL_SCOPE_INVALID", {
      detail: `declareToolScope: tool ${toolName} already has a static scope declaration`,
      toolName,
      scope,
    });
  }
  DYNAMIC_TOOL_SCOPES.set(toolName, scope);
}

export function resolveToolScope(toolName: string): McpScope | null {
  return DYNAMIC_TOOL_SCOPES.get(toolName) ?? MCP_TOOL_SCOPES[toolName] ?? null;
}

/** Default scope assignment (see the header: current behavior, explicitly recorded). */
export function defaultScopesForKind(kind: McpPrincipalKind): readonly McpScope[] {
  switch (kind) {
    case "system":
    case "session":
    case "api-key":
    case "agent-turn":
      return MCP_SCOPES;
    case "scanner-payment":
      return ["mcp:payments"];
    case "unknown":
      return [];
  }
}

/**
 * GAP-4 (#5468) — the IAAA permission correspondence the
 * role→scope adapter derives through. A scope is held when the
 * principal's roles grant ANY of the scope's source permissions
 * under the compiled policy snapshot. This correspondence is a
 * PROPOSAL put to CISO review (#5350), not a CISO decision:
 * - `mcp:trade` derives from `action:execute` because no IAAA
 *   permission governs order flow; the correspondence is the
 *   review question, not a settled mapping.
 * - `mcp:payments` derives from `ledger:record` (GAP-2, #5450),
 *   the money permission for the payment surface.
 * - `mcp:admin` derives from the audit permissions plus
 *   `role:assign`, the platform-privilege grant (GAP-1 precedent).
 * The role→permission table itself is never copied here: the
 * adapter reads it from the compiled snapshot every call, so a
 * CISO change to ROLE_GRANTS moves the derivation with it.
 */
export const MCP_SCOPE_PERMISSION_SOURCES: Record<McpScope, readonly Permission[]> = {
  "mcp:read": ["task:read", "artifact:read"],
  "mcp:write": ["task:create", "artifact:edit", "task:cancel"],
  "mcp:execute": ["action:execute"],
  "mcp:trade": ["action:execute"],
  "mcp:payments": ["ledger:record"],
  "mcp:admin": ["audit:read", "audit:export", "role:assign"],
};

/**
 * GAP-4 (#5468) — derive MCP scopes from IAAA roles. Pure: roles
 * in, scopes out, union over roles. A role unknown to the
 * snapshot contributes nothing (fail-closed); an empty role set
 * holds nothing. The snapshot defaults to the compiled policy
 * snapshot, so the derivation always follows the live role
 * table; callers pass a snapshot only to pin the derivation
 * against a fixed policy in tests.
 */
export function scopesForIaaaRoles(
  roles: readonly Role[],
  snapshot: PolicySnapshot = getCompiledPolicySnapshot(),
): readonly McpScope[] {
  const held = new Set<Permission>();
  for (const role of roles) {
    for (const permission of snapshot.roleGrants[role] ?? []) held.add(permission);
  }
  return MCP_SCOPES.filter((scope) =>
    MCP_SCOPE_PERMISSION_SOURCES[scope].some((permission) => held.has(permission)),
  );
}

/**
 * GAP-4 (#5468) — resolves a principal's IAAA roles for the
 * adapter. Returns null when the roles cannot be resolved (no
 * identity, no store, no tenant): the caller falls back to the
 * recorded defaults. The resolver is injected server-side by
 * the call site — roles never come from tool-call arguments or
 * forwarded headers, the same rule as scopes. No call site
 * supplies one yet: login→roles resolution at the gate is the
 * CISO-lane follow-up (ADR 0012), still open.
 */
export type McpRoleResolver = (
  principal: McpPrincipal,
) => Promise<readonly Role[] | null> | readonly Role[] | null;

/**
 * GAP-4 (#5468) — the IAAA role→scope adapter, plugged into the
 * ADR 0012 seam. Returns the adapter-derived scopes, or null
 * when the adapter does not govern this principal and the
 * recorded defaults remain:
 * - `scanner-payment` always resolves to `[mcp:payments]` — the
 *   paid-tool pin, now adapter-expressed. No production code
 *   constructs this kind today (the /mcp/scanner path is what
 *   distinguishes paid callers); the pin is the scope-level
 *   assignment, pinned by test. Tool-level pinning to the
 *   scanner tools only is not expressible in the one-scope-per-
 *   tool system and sequences with the one-registry work
 *   (#5386).
 * - `unknown` always resolves to `[]` — fail closed, unchanged.
 * - `system` never resolves here — in-process platform callers
 *   hold the defaults; roles do not apply to them.
 * - session / api-key / agent-turn resolve through the injected
 *   resolver when one is supplied and returns roles; otherwise
 *   null, and the defaults remain (stated explicitly, #5350).
 */
export async function resolveScopesWithRoleAdapter(
  principal: McpPrincipal,
  resolveRoles?: McpRoleResolver,
): Promise<readonly McpScope[] | null> {
  switch (principal.kind) {
    case "scanner-payment":
      return ["mcp:payments"];
    case "unknown":
      return [];
    case "system":
      return null;
    default:
      break;
  }
  if (!resolveRoles) return null;
  const roles = await resolveRoles(principal);
  if (roles === null) return null;
  return scopesForIaaaRoles(roles);
}

function basePort(
  resolveScopes: (principal: McpPrincipal) => Promise<readonly McpScope[]>,
): ToolPermissionPort {
  const store = createExecutionStore();
  return {
    requiredScope(toolName) {
      return resolveToolScope(toolName);
    },
    async scopesFor(principal) {
      return resolveScopes(principal);
    },
    async authorize(principal, toolName) {
      const scope = resolveToolScope(toolName);
      if (scope === null) {
        return {
          allowed: false,
          scope: null,
          reason: `unknown tool: ${toolName}`,
        };
      }
      const scopes = await resolveScopes(principal);
      if (scopes.includes(scope)) return { allowed: true, scope };
      return {
        allowed: false,
        scope,
        reason: `principal kind ${principal.kind} lacks scope ${scope}`,
      };
    },
    beginExecution(principal, toolName) {
      return store.begin(principal, toolName);
    },
    openExecution(executionId, executionKey) {
      return store.open(executionId, executionKey);
    },
    endExecution(executionId, executionKey) {
      return store.end(executionId, executionKey);
    },
  };
}

export interface ProductionMcpPermissionPortOptions {
  /**
   * GAP-4 (#5468) — injected IAAA role resolver. When supplied,
   * session / api-key / agent-turn principals resolve through
   * the role→scope adapter, falling back to the recorded
   * defaults where the resolver reports roles unresolvable.
   * Absent → the recorded defaults exactly (all current call
   * sites: no resolver is threaded yet).
   */
  resolveRoles?: McpRoleResolver;
}

/**
 * Production adapter: the role→scope adapter over the static
 * default policy. Adapter-derived scopes govern where the
 * adapter resolves (kind pins always; role-derived scopes when
 * a resolver is supplied); the recorded defaults remain
 * everywhere else, explicitly (see the header).
 */
export function createProductionMcpPermissionPort(
  options: ProductionMcpPermissionPortOptions = {},
): ToolPermissionPort {
  return basePort(
    async (principal) =>
      (await resolveScopesWithRoleAdapter(principal, options.resolveRoles)) ??
      defaultScopesForKind(principal.kind),
  );
}

export interface InMemoryPermissionPortOptions {
  /**
   * Explicit per-principal assignments, keyed by kind and login
   * as "kind:login" (empty login when the principal has none).
   * A principal with an override uses exactly that set; every other
   * principal falls back to the role→scope adapter and then the
   * production default policy. This was the seam a future IAAA
   * role→scope adapter plugs into (GAP-4, #5468, plugged in); the
   * overrides remain the mechanism tests use to build restricted
   * principals, and they take precedence over the adapter.
   */
  overrides?: Map<string, readonly McpScope[]> | Record<string, readonly McpScope[]>;
  /** GAP-4 (#5468) — injected IAAA role resolver; see the production adapter. */
  resolveRoles?: McpRoleResolver;
}

/** In-memory adapter: explicit overrides over the adapter over the production default policy. */
export function createInMemoryMcpPermissionPort(
  options: InMemoryPermissionPortOptions = {},
): ToolPermissionPort {
  const overrides =
    options.overrides instanceof Map
      ? options.overrides
      : new Map(Object.entries(options.overrides ?? {}));
  return basePort(async (principal) => {
    const key = `${principal.kind}:${principal.login ?? ""}`;
    return (
      overrides.get(key) ??
      (await resolveScopesWithRoleAdapter(principal, options.resolveRoles)) ??
      defaultScopesForKind(principal.kind)
    );
  });
}

/**
 * Resolve the calling principal from the DO-forwarded identity
 * headers (set by the Worker /mcp route: x-user-login always,
 * x-principal-kind session|api-key). A missing login resolves to
 * `unknown` — fail closed, never defaulted to system: only
 * in-process callers (which never pass through this resolver)
 * may use the system default.
 */
export function resolveMcpPrincipalFromHeaders(headers: {
  get(name: string): string | null;
}): McpPrincipal {
  const login = headers.get("x-user-login");
  if (!login) return { login: null, kind: "unknown" };
  const kindRaw = headers.get("x-principal-kind");
  // Issue #2681: a service-token caller is never a session principal
  // at the MCP gate. Token roles are enforced by the PDP seam, not by
  // this kind mapping, so until #945 route wiring adopts it, a token
  // caller maps to "unknown" (deny-all scopes) instead of inheriting
  // session scope through the legacy default below.
  if (kindRaw === "service-token") return { login, kind: "unknown" };
  const kind: McpPrincipalKind = kindRaw === "api-key" ? "api-key" : "session";
  return { login, kind };
}

/**
 * #2171 — agent-grant enforcement at this gate, opt-in per call
 * site. The mode comes from the platform-only
 * IAAA_AGENT_ACCESS_MODE switch, resolved by the CALLER from its
 * platform env (never from run/session/user carriers) and passed
 * here already resolved. Absent → the pre-#2171 gate exactly
 * (scope check only). mode=off → evaluated never, nothing
 * audited. mode=audit → evaluated and audited as a shadow
 * denial, but never denies (the scope decision stands).
 * mode=enforce → a grant denial audits as agent.access_denied
 * and throws the same BusinessError as a scope denial, before
 * execution begins; a grant allow audits as agent.action (the
 * uniform allowed-call row G-AUD-1 asked for). The scope check
 * always runs first: a scope denial keeps its own audit and
 * never reaches the agent check.
 */
export interface McpAgentAccessOptions {
  mode: AgentAccessMode;
  deps: Omit<AgentAccessDeps, "auditSink">;
  agentId: string;
  tenantId: string;
  purpose?: string;
  resourceId?: string;
  nowMs: number;
  enforceObligations?: boolean;
  authTimeMs?: number;
  obligationAudit?: ObligationAuditWriter;
}

export interface PermissionGateOptions {
  port: ToolPermissionPort;
  principal: McpPrincipal;
  toolName: string;
  sessionId?: string;
  audit: (type: string, agent: unknown, payload: Record<string, unknown>) => void;
  /** Optional #1743 stream sink; denials only. Never fails the call. */
  decisionSink?: ObservabilitySink;
  /** Optional #2171 agent-grant enforcement (see McpAgentAccessOptions). */
  agentAccess?: McpAgentAccessOptions;
  /**
   * #6173: the call's validated ExecutionContext (resolved once
   * at the MCP entry). When present, the denial event + audit
   * carry its dimensions (tenant, run, session, trace) and the
   * surface label "mcp"; absent → today's unattributed denial
   * exactly (nulls), so in-process callers are unaffected.
   */
  executionContext?: ExecutionContext;
}

function denialStreamEvent(
  toolName: string,
  scope: McpScope | null,
  principal: McpPrincipal,
  sessionId: string | undefined,
  executionContext?: ExecutionContext,
): ObservabilityEvent {
  const now = Date.now();
  return {
    type: MCP_PERMISSION_DENIED_STREAM,
    level: "warn",
    operation: toolName,
    // #6173: attributed when the entry resolved a context;
    // nulls exactly as today when it did not.
    tenantId: executionContext?.tenantId ?? null,
    // The principal identity stays in the audit trail, not the
    // stream: actor/agent are null on the denial event.
    actorId: null,
    agentId: null,
    component: "mcp-permissions",
    runId: executionContext?.runId ?? null,
    sessionRef: executionContext?.sessionId
      ? sessionRefFor(executionContext.sessionId)
      : sessionId
        ? sessionRefFor(sessionId)
        : null,
    traceId: executionContext?.traceId ?? newTraceContext().traceId,
    timestampMs: now,
    timestampIso: timestampIsoFor(now),
    count: 1,
    errorCode: MCP_PERMISSION_DENIED_CODE,
    // Counts/outcomes only: tool, scope, kind. Never arguments,
    // never login material beyond the session correlator.
    // #6173: the surface label — this event is always an MCP
    // denial, so the call is separable from the aggregate.
    fields: {
      tool: toolName,
      requiredScope: scope,
      principalKind: principal.kind,
      surface: "mcp",
      serviceId: executionContext?.serviceId,
    },
  };
}

/**
 * Authorize one tool call. On allow, returns the decision. On
 * deny, audits (durable trail, with the authenticated login for
 * review), streams a denial event (counts/outcomes only), and
 * throws BusinessError FAILURE_MCP_PERMISSION_DENIED — a business error, never a
 * technical leak. The sink write is best-effort: a sink failure
 * never changes the decision.
 */
export async function authorizeMcpToolCall(
  port: ToolPermissionPort,
  principal: McpPrincipal,
  toolName: string,
  opts: Omit<PermissionGateOptions, "port" | "principal" | "toolName">,
): Promise<PermissionDecision> {
  const decision = await port.authorize(principal, toolName);
  if (decision.allowed) {
    // #2171: agent-grant enforcement runs AFTER the scope allow,
    // so a scope denial is never relabeled and never reaches the
    // agent check. In audit (shadow) mode a grant denial is
    // audited but the scope decision stands; in enforce mode it
    // throws the same business error before execution begins.
    // The gate's audit fn is the sink of record: an allow whose
    // audit write throws is denied inside authorizeAgentInvocation
    // (AUDIT_FAILED) and never executes — fail-closed, mirroring
    // the scope path, where audit failure likewise precedes run.
    const agentAccess = opts.agentAccess;
    if (agentAccess && agentAccess.mode !== "off") {
      const request: AgentInvocationRequest = {
        agentId: agentAccess.agentId,
        tenantId: agentAccess.tenantId,
        targetKind: "tool",
        target: toolName,
        purpose: agentAccess.purpose,
        resourceId: agentAccess.resourceId,
        nowMs: agentAccess.nowMs,
        enforceObligations: agentAccess.enforceObligations,
        authTimeMs: agentAccess.authTimeMs,
        obligationAudit: agentAccess.obligationAudit,
      };
      const agentDecision = await authorizeAgentInvocation(
        {
          ...agentAccess.deps,
          auditSink: (event) => {
            const type =
              event.decision === "allow"
                ? AGENT_ACTION_AUDIT
                : agentAccess.mode === "audit"
                  ? AGENT_ACCESS_SHADOW_DENIED_AUDIT
                  : AGENT_ACCESS_DENIED_AUDIT;
            opts.audit(type, "mcp", {
              tool: toolName,
              agentId: event.agentId,
              agentKind: event.agentKind,
              grantId: event.grantId,
              delegatingPrincipal: event.delegatingPrincipal,
              tenantId: event.tenantId,
              decision: event.decision,
              reason: event.reason,
            });
          },
        },
        request,
      );
      if (agentDecision.decision === "deny" && agentAccess.mode === "enforce") {
        throw new BusinessError(MCP_PERMISSION_DENIED_CODE, {
          tool: toolName,
          scope: decision.scope ?? "none",
        });
      }
      // mode=audit: any agent outcome stands aside — the scope
      // decision is returned and execution proceeds.
    }
    return decision;
  }
  opts.audit(MCP_PERMISSION_DENIED_AUDIT, "mcp", {
    tool: toolName,
    requiredScope: decision.scope,
    principalKind: principal.kind,
    login: principal.login,
    // #6173: the call's dimensions when the entry resolved a
    // context; absent → these keys are undefined, exactly as
    // the pre-#6173 payload (no fabricated attribution).
    tenantId: opts.executionContext?.tenantId,
    traceId: opts.executionContext?.traceId,
    serviceId: opts.executionContext?.serviceId,
  });
  if (opts.decisionSink) {
    try {
      await opts.decisionSink.write(
        denialStreamEvent(
          toolName,
          decision.scope,
          principal,
          opts.sessionId,
          opts.executionContext,
        ),
      );
    } catch {
      // Sink failure never fails the producer (#1743 discipline).
    }
  }
  throw new BusinessError(MCP_PERMISSION_DENIED_CODE, {
    tool: toolName,
    scope: decision.scope ?? "none",
  });
}

/**
 * Run one tool execution behind the gate: authorize first (deny
 * throws before `run` is invoked), then begin a sealed execution
 * and destroy its seal in a finally block however `run` settles.
 * `run` receives the execution id for correlation; the execution
 * KEY never leaves the gate.
 */
export async function executeWithPermissionGate<T>(
  opts: PermissionGateOptions & { run: (executionId: string) => Promise<T> },
): Promise<T> {
  await authorizeMcpToolCall(opts.port, opts.principal, opts.toolName, opts);
  const seal = opts.port.beginExecution(opts.principal, opts.toolName);
  try {
    return await opts.run(seal.executionId);
  } finally {
    opts.port.endExecution(seal.executionId, seal.executionKey);
  }
}
