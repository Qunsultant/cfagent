/**
 * #1724 (parent #1717, slice (d)): TWO runtime config switches for the
 * async jobs systems — the PAYMENTS_FLOW_MODE (#1711) / ads-revenue
 * (#1721) / NLQ_MODE (#1722) / KNOWLEDGE_MODE (#1723) pattern applied
 * to this domain.
 *
 * Switch 1 — HTTP_DELIVERY_MODE ("sync" | "queued", Worker env var,
 * non-secret, owner-set; this slice sets NO production value):
 *   Governs the delivery decision for /api requests at the DO entry
 *   (OrchestratorAgent.onRequest) AND for MCP tools/call
 *   (handleMCPRequest). Both transports keep BOTH code paths; neither
 *   path is deleted and no endpoint is removed.
 *   "sync"   = run the handler inline (DO routeRequest for HTTP,
 *              executeMCPTool for MCP) and return its result.
 *   "queued" = submit an async job (capability "http.request" for
 *              HTTP, "mcp.tool" for MCP) and return the job receipt
 *              ({jobId, status: "queued", statusUrl: "/api/jobs/{id}"}).
 *   Built-in default = the calling surface's own legacy contract
 *   (there is no single public-route delivery behavior: the legacy
 *   IS the per-prefix rule on HTTP and the submitter rule on MCP):
 *     HTTP: immediate prefixes → "sync"; every other /api-prefixed
 *       or async-eligible request → "queued". The immediate list is
 *       the onRequest list (clear|reset|memory|audit|chat|
 *       chat-activity|screener|etrade|broker|trading|options); the
 *       Worker forwarder list is the same minus chat-activity, and
 *       the Worker grants async-eligibility to a queued-header
 *       immediate request (see src/server.ts) so the override reaches
 *       the DO. Worker special branches (incl. /api/jobs/history and
 *       /api/jobs/reconcile) stand in every mode — they never queue.
 *     MCP: a submitJob submitter present → "queued"; absent → "sync"
 *       (direct execution, the only option without a submitter).
 *   Exclusions stand in EVERY mode: /jobs* endpoints (the async-job
 *   endpoints themselves), /mcp* (its own wrapping rule), and
 *   /schedules* never queue at the DO entry; get_async_job and
 *   list_async_jobs are NEVER wrapped as jobs on the MCP path, in
 *   any mode — they are the synchronous status readers.
 *
 * Switch 2 — JOB_LIST_ENVELOPE ("count" | "nocount", Worker env var,
 * non-secret, owner-set; this slice sets NO production value):
 *   Governs the LIST envelope only.
 *   "count"   = {count, jobs}; "nocount" = {jobs} (no count field).
 *   Built-in default = the calling surface's own legacy envelope:
 *     MCP list_async_jobs → "count"; REST GET /jobs → "nocount".
 *   An explicitly set level overrides BOTH surfaces uniformly.
 *   Single-job reads are NOT switched: MCP get_async_job and REST
 *   GET /jobs/{uuid} both return the FULL record including `result`
 *   already, and list records are result-stripped on both surfaces
 *   already (MCP by the /mcp route context, REST by onRequest).
 *   REST-only POST /jobs/{uuid}/retry is unchanged.
 *
 * Resolution order (owner directive 2026-10-26):
 *   run > session > user > global env > built-in (surface legacy).
 * Carriers: HTTP run = the `x-delivery-mode` request header; REST
 * list run = the `?envelope=` query param; MCP list run = the
 * per-call `envelope` input; MCP tools/call run = the
 * `x-delivery-mode` header on the /mcp POST. Session / user = the
 * optional scoped carriers on the execution context, populated by
 * the execution-context owner; unset carriers fall through to env.
 * A blank/unset level falls through; the FIRST non-blank level wins.
 * An unrecognized winning value FAILS CLOSED to the surface legacy,
 * logged + audited as jobs.config_error, with no fall-through.
 *
 * What the switches do NOT govern (ENFORCEMENT, never opt-out):
 * - Job visibility/tenancy: mas_async_jobs reads stay session-scoped
 *   (sessionKey) in every mode; the AgentDB projection read stays
 *   tenant-scoped and reconcile stays platform-admin-only, in every
 *   mode. No switch value widens a session or tenant boundary, and
 *   no switch value lets a caller disable its own audit scoping.
 * - The three J01 systems stay separate: the outcome sink
 *   (mas_job_outcomes) is NOT merged into mas_async_jobs and is NOT
 *   queryable by async jobId; the AgentDB shard-job projection is
 *   NOT absorbed here (#1729's slice). Queue consumption stays
 *   idempotent (submit schedules executeAsyncJob with
 *   {idempotent: true}; execute claims queued→running atomically).
 * - Caps stand in every mode: async-job payload 17 MB, async-job
 *   result 12 MB, queued HTTP request body 8 MB, REST list limit
 *   default 50 clamped 1–100, outcome list limit default 50 clamped
 *   1–200 at the /autopilot/jobs route, stale-running auto-fail 2 h.
 * - Identity is not switched: HTTP keeps x-user-login / session key,
 *   MCP keeps sessionId, async jobs keep payload userLogin /
 *   session key, in both modes.
 *
 * Boundary, stated honestly: no persisted settings store is
 * introduced here. Session/user carriers are honored in resolution
 * order and unit-pinned, but in production today only run
 * (per-request header / query param / tool input) and global env are
 * settable — the same boundary as #1721/#1722/#1723. The Worker
 * forwarder change is eligibility-only: it can grant
 * x-async-eligible on a queued header (or suppress it on a sync
 * header); the DO entry remains the decider.
 */

import {
  levelsForSwitch,
  normalizeSwitchString,
  resolveSwitchWalk,
  type ResolvedSwitch,
  type ScopeLevels,
  type ScopedModes,
} from "../../../config/modeSwitch";
import { SCREENER_OPERATION_NAMES, screenerMcpToolName } from "../../suprares/doors/screenerNames";

/** The two HTTP/MCP delivery variants behind the switch. */
export type HttpDeliveryMode = "sync" | "queued";

/** The HTTP/MCP delivery switch's Worker env var name. */
export const HTTP_DELIVERY_MODE_SWITCH = "HTTP_DELIVERY_MODE" as const;

/** The two job-list envelope variants behind the switch. */
export type JobListEnvelope = "count" | "nocount";

/** The job-list envelope switch's Worker env var name. */
export const JOB_LIST_ENVELOPE_SWITCH = "JOB_LIST_ENVELOPE" as const;

/** Audit event emitted when either jobs switch value fails closed. */
export function jobsConfigErrorEvent(): string {
  return "jobs.config_error";
}

/** One level of the delivery resolution order. Blank/unset falls through. */
/** Phase 5 (#6983) — the one generic level set: this is now an alias of the generic type, not a separate interface. */
export type HttpDeliveryScopeLevels = ScopeLevels;

/** Session/user carriers for the delivery switch, as carried by an execution context. */
/** Phase 5 (#6983) — the one generic carrier: this is now an alias of the generic type, not a separate interface. */
export type HttpDeliveryScopedModes = ScopedModes<unknown>;

/** One level of the envelope resolution order. Blank/unset falls through. */
/** Phase 5 (#6983) — the one generic level set: this is now an alias of the generic type, not a separate interface. */
export type JobListScopeLevels = ScopeLevels;

/** Session/user carriers for the envelope switch, as carried by an execution context. */
/** Phase 5 (#6983) — the one generic carrier: this is now an alias of the generic type, not a separate interface. */
export type JobListScopedModes = ScopedModes<unknown>;

/** Phase 5 (#6983) — the one generic result: this is now an alias of the generic type, not a separate interface. */
export type ResolvedHttpDeliveryMode = ResolvedSwitch<HttpDeliveryMode>;

/** Phase 5 (#6983) — the one generic result: this is now an alias of the generic type, not a separate interface. */
export type ResolvedJobListEnvelope = ResolvedSwitch<JobListEnvelope>;

/**
 * Phase 5 (#6983) — the private normalizer copy is retired: the one
 * normalizer is `normalizeSwitchString` in modeSwitch.ts.
 */
function normalizeHttpDeliveryValue(raw: unknown): HttpDeliveryMode | "invalid" | null {
  return normalizeSwitchString(raw, ["sync", "queued"]) as HttpDeliveryMode | "invalid" | null;
}

/**
 * Phase 5 (#6983) — the private normalizer copy is retired: the one
 * normalizer is `normalizeSwitchString` in modeSwitch.ts.
 */
function normalizeJobListEnvelopeValue(raw: unknown): JobListEnvelope | "invalid" | null {
  return normalizeSwitchString(raw, ["count", "nocount"]) as JobListEnvelope | "invalid" | null;
}

/**
 * Resolves HTTP_DELIVERY_MODE in run > session > user > env > builtin
 * order. `legacy` is the calling surface's own legacy delivery (the
 * builtin default: HTTP per-prefix rule, MCP submitter rule). First
 * non-blank level wins; an invalid winner fails closed to `legacy`
 * with invalid=true (no fall-through).
 */
export function resolveHttpDeliveryMode(
  levels: HttpDeliveryScopeLevels,
  legacy: HttpDeliveryMode,
): ResolvedHttpDeliveryMode {
  return resolveSwitchWalk(levels, normalizeHttpDeliveryValue, legacy);
}

/** Builds the level set from the scoped carrier + run + env. */
export function levelsForHttpDelivery(
  scoped: HttpDeliveryScopedModes | undefined,
  run: unknown,
  envValue: unknown,
): HttpDeliveryScopeLevels {
  return { run, session: scoped?.session, user: scoped?.user, env: envValue };
}

/**
 * Resolves JOB_LIST_ENVELOPE in run > session > user > env > builtin
 * order. `legacy` is the calling surface's own legacy envelope
 * (MCP list → "count", REST list → "nocount"). First non-blank level
 * wins; an invalid winner fails closed to `legacy` with invalid=true
 * (no fall-through).
 */
export function resolveJobListEnvelope(
  levels: JobListScopeLevels,
  legacy: JobListEnvelope,
): ResolvedJobListEnvelope {
  return resolveSwitchWalk(levels, normalizeJobListEnvelopeValue, legacy);
}

/** Builds the level set from the scoped carrier + run + env. */
export function levelsForJobListEnvelope(
  scoped: JobListScopedModes | undefined,
  run: unknown,
  envValue: unknown,
): JobListScopeLevels {
  return { run, session: scoped?.session, user: scoped?.user, env: envValue };
}

/** Applies a resolved list envelope to an already-stripped job list. */
export function applyJobListEnvelope<T>(
  jobs: T[],
  mode: JobListEnvelope,
): { jobs: T[]; count?: number } {
  return mode === "count" ? { count: jobs.length, jobs } : { jobs };
}

/**
 * The DO entry queue decision, pure: queue only an API request that
 * is not a jobs / MCP / schedules endpoint and whose resolved
 * delivery mode is "queued". The caller resolves the mode first
 * (run > session > user > env > per-request legacy); this function
 * only applies the exclusions, which stand in every mode.
 */
export function shouldQueueApiRequest(opts: {
  isApiRequest: boolean;
  isJobsEndpoint: boolean;
  isMcpEndpoint: boolean;
  isScheduleEndpoint: boolean;
  deliveryMode: HttpDeliveryMode;
  /**
   * #2456: the request method. GET/HEAD are reads and are never
   * queued — a read gains nothing from queueing, since the client
   * waits on the replay anyway. An absent method keeps the legacy
   * behavior so callers that do not carry a method are untouched.
   */
  method?: string;
}): boolean {
  const method = typeof opts.method === "string" ? opts.method.toUpperCase() : "";
  if (method === "GET" || method === "HEAD") return false;
  if (!opts.isApiRequest) return false;
  if (opts.isJobsEndpoint || opts.isMcpEndpoint || opts.isScheduleEndpoint) return false;
  return opts.deliveryMode === "queued";
}

/**
 * #3624 (#3605): MCP tools that are strictly synchronous and NEVER wrapped into async jobs.
 * These tools run sub-millisecond local reads/writes (status queries, job
 * retrieval, and immediate Stock Copilot runtime telemetry/controls) and must
 * return inline responses without being queued into background jobs.
 */
export const SYNCHRONOUS_MCP_TOOLS = new Set<string>([
  "get_async_job",
  // Issue #5175 slice 5: the id resolver is a read, synchronous like get_async_job.
  "resolve_id",
  "list_async_jobs",
  "get_job_status",
  "get_job_stage_status",
  // Issue #5976 — the OODA config door answers inline (a store read or a
  // validated write), so it is synchronous like the job-status reads, not
  // queued: queueing a settings read would add latency with no job to wait on.
  "research_config",
  "stock_copilot_stage_control",
  "mcp_flo_stock_copilot_stage_control",
  // #5739: whole-job control is immediate state/control, never a queued job.
  "stock_copilot_job_control",
  "mcp_flo_stock_copilot_job_control",
  // #5765: a cancel is answered in the turn, never queued.
  "broker_order_cancel",
  // #5806: scoped cancels and order reads answer in the turn, never queued.
  "broker_order_cancel_ticker",
  "broker_order_cancel_all",
  "broker_orders_list",
  // #5766: a replace is answered in the turn, never queued.
  "broker_order_replace",
  // #5767: a preview answers in the turn.
  "broker_order_preview",
  // #5767: create answers in the turn with the proposal + approval run.
  "broker_order_create",
  "set_job_execution_mode",
  "stock_copilot_status",
  "stock_copilot_control",
  "stock_copilot_introspect",
  "stock_copilot_learnings",
  "stock_copilot_evaluate",
  "stock_copilot_remediate_gaps",
  "get_pipeline_chain_status",
  "list_pipeline_chains",
  "run_pipeline_chain",
  "resume_pipeline_chain",
  "manage_pipeline_chain",
  "run_feed_job",
  "manage_feed_job",
  "get_feed_job_status",
  "list_feed_jobs",
  "get_feed_job_schedule",
  "set_feed_job_schedule",
  "run_enrich_job",
  "manage_enrich_job",
  "get_enrich_job_status",
  "list_enrich_jobs",
  "get_enrich_job_schedule",
  "set_enrich_job_schedule",
  "run_analyze_job",
  "manage_analyze_job",
  "get_analyze_job_status",
  "list_analyze_jobs",
  "get_analyze_job_schedule",
  "set_analyze_job_schedule",
  "run_generate_job",
  "manage_generate_job",
  "get_generate_job_status",
  "list_generate_jobs",
  "get_generate_job_schedule",
  "set_generate_job_schedule",
  "run_deliver_job",
  "manage_deliver_job",
  "get_deliver_job_status",
  "list_deliver_jobs",
  "get_deliver_job_schedule",
  "set_deliver_job_schedule",
  "mcp_pay_get_payment_budget",
  "mcp_pay_check_payment_budget",
  "agentdb.trace.get",
  "agentdb.chain.status",
  "agentdb.jobs.history",
  "agentdb.audit.history",
  "agentdb.reports.list",
  "mcp_pay_agentic_wallet_status",
  "mcp_pay_get_payments_overview",
  "alpaca_get_quote",
  "alpaca_preview_order",
  "alpaca_place_order",
  "alpaca_execute_order",
  "alpaca_orders",
  "alpaca_positions",
  "alpaca_account",
  "alpaca_snapshot",
  "alpaca_place_bracket_ladder",
  "alpaca_cancel_bracket_ladder",
  // Issue #4048: the Public account read answers a balance question in the
  // turn it is asked; a queued job receipt would be no answer at all.
  "public_account",
  // Issue #4102: #3990 declared those five tools in the catalog and the
  // factory but never here, so a quote answered with a job receipt and the
  // money paths became polled jobs. Reads answer in the turn; preview/place/
  // cancel execute inline like every other broker's money path (#3839), with
  // the approval binding unchanged. Pinned against BROKER_CATALOG by
  // tests/synchronous_broker_tools_4102.test.ts - a broker that declares a
  // tool without registering it fails there by name.
  "public_get_quote",
  "public_preview_order",
  "public_place_order",
  "public_orders",
  "public_cancel_order",
  // Issue #3839: the E*TRADE and mesh-door trade tools are money paths
  // too. Queuing them turns a one-turn draft into a polled job (the #3812
  // RCA); they execute inline like their Alpaca counterparts.
  "etrade_get_quote",
  "etrade_preview_order",
  "etrade_execute_order",
  "mcp_exe_propose_stock_trade",
  "mcp_exe_propose_options_trade",
  "mcp_exe_start_trade_approval",
  "mcp_exe_decide_trade_approval",
  "market_data_get_quote",
  "market_data_company_fundamentals",
  "market_data_historical_bars",
  "market_data_research",
  // Issue #3896: browser, web fetch/search, sandbox, think, and Slack/webhook
  // tools execute inline during chat turns instead of returning status:"queued".
  "browser_inspect_page",
  "browser_screenshot",
  "mcp_rsi_browser_scrape_tables",
  "mcp_rsi_browser_capture_page",
  "mcp_rsi_browser_snap_transaction",
  "web_fetch",
  "web_search",
  "run_sandbox_command",
  "run_quant_backtest",
  "think_trade_validation",
  "dispatch_trading_webhook",
  "mcp_pub_slack_transaction_snap",
  "mcp_exe_slack_send_pre_trade_approval",
  // Issue #4741: tenant administration answers in the turn (in-process
  // route calls, bounded, no polling) — a queued job receipt would be
  // no answer at all.
  "mcp_soc_manage_tenants",
  // Issue #7466: account/channel administration answers in the turn.
  "manage_accounts",
  "manage_channels",
  // Issue #7800: subproduct MCP tools execute directly in-process;
  // no SupraFlo in MCP invocation.
  "mcp_doc_generate_report_asset",
  "mcp_doc_list_report_assets",
  "mcp_doc_get_report_asset",
  // #7949: generated screener doors answer in the turn (reads,
  // preset writes, report regeneration/downloads); only
  // mcp_screener_screen_run queues (durable workflow).
  ...SCREENER_OPERATION_NAMES.filter((name) => name !== "screener_screen_run").map((name) =>
    screenerMcpToolName(name),
  ),
]);

const LEGACY_BROKER_TOOL_PREFIX = ["et", "ra", "de_"].join("");

export function isSynchronousMcpTool(name: string): boolean {
  return SYNCHRONOUS_MCP_TOOLS.has(name) || name.startsWith(LEGACY_BROKER_TOOL_PREFIX);
}
