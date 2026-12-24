/**
 * Unified OpenAPIHono Trading & Brokerage routes
 * (Domain #6 of docs/architecture/domains/application/api-domains.md; #7347 / #7352 Wave 3B).
 *
 * #7388 slice 5: every route carries strict per-field z.object request
 * and response schemas from src/api/v2/domainSchemas.ts (responses
 * strict + `.catchall(z.unknown())`), derived from the handlers.
 * Request bodies are `.partial()` at the route site (the slice-1
 * auth-first rule — schemas document field names/types, the handlers
 * enforce presence with their own statuses/messages).
 *
 * Verified correction riding with this slice: GET
 * /api/broker/connect/{broker} is added — the handler serves the
 * credential-status read on GET, but the route declared POST only.
 *
 * Dead declarations kept (slice-2 precedent — deletion is a later
 * slice's decision): GET /api/broker/gate, GET
 * /api/trading/options/provider-gate, GET + POST /api/watchlists,
 * GET + POST /api/environment, GET /api/integrations — no handler
 * branch serves any of them anywhere in src/. They stay declared
 * with PassthroughResponseSchema and no requestBody. The HTML
 * approval pages (GET /trade/approve, GET
 * /api/trading/email/approve) and the 302 trade-approve confirm
 * (POST /trade/approve) and the four clear/reset agent-state acks
 * are likewise passthroughs — no JSON body to document.
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { handleBrokerOrderWorkerRoutes } from "../../../server/routes/brokerOrdersWorkerApi";
import { handleBrokerScreenerWorkerRoutes } from "../../../server/routes/brokerScreenerWorkerApi";
import { handleTradingApproveRoutes, handleTradingOmniRoutes, handleTradingLedgerRoutes } from "../../../server/routes/trading";
import { handleTradingBrokerWorkerRoutes } from "../../../server/routes/tradingBrokerApi";
import type { Env } from "../../../types";
import {
  BrokerConnectBodySchema,
  BrokerConnectParamsSchema,
  BrokerConnectQuerySchema,
  BrokerConnectResponseSchema,
  BrokerConnectStatusResponseSchema,
  BrokerDisconnectParamsSchema,
  BrokerDisconnectResponseSchema,
  BrokerOrderCancelBodySchema,
  BrokerOrderCancelResponseSchema,
  BrokerOrderExecuteBodySchema,
  BrokerOrderExecuteResponseSchema,
  BrokerOrderPreviewBodySchema,
  BrokerOrderPreviewResponseSchema,
  BrokerOrdersResponseSchema,
  BrokerQuoteQuerySchema,
  BrokerQuoteResponseSchema,
  BrokerReadResultResponseSchema,
  BrokerStatusResponseSchema,
  FlowSummaryResponseSchema,
  LedgerRunsQuerySchema,
  LedgerRunsResponseSchema,
  OptionsChainsUnavailableResponseSchema,
  OptionsConfigBodySchema,
  OptionsConfigResponseSchema,
  OptionsConfigWriteResponseSchema,
  OptionsRecommendBodySchema,
  OptionsRecommendResponseSchema,
  PassthroughResponseSchema,
  PortfolioRiskResponseSchema,
  TradingEmailInboundBodySchema,
  TradingEmailInboundResponseSchema,
  TradingSlackLinkBodySchema,
  TradingSlackLinkResponseSchema,
  TradingSlackTestBodySchema,
  TradingSlackTestResponseSchema,
  TradingVoiceGreetingResponseSchema,
  TradingVoiceTurnBodySchema,
  TradingVoiceTurnResponseSchema,
  BrokerLegacyAccountsQuerySchema, BrokerLegacyAccountsResponseSchema,
  BrokerLegacyOrderExecuteBodySchema, BrokerLegacyOrderPreviewBodySchema,
  BrokerLegacyPositionsQuerySchema, BrokerLegacyPositionsResponseSchema,
  BrokerLegacyQuoteQuerySchema, BrokerLegacyQuoteResponseSchema,
  BrokerLegacyScreenBodySchema, BrokerLegacyScreenQuerySchema, BrokerLegacyScreenResponseSchema,
  BrokerLegacyStatusQuerySchema, BrokerLegacyStatusResponseSchema,
  OptionsBestTradeResponseSchema, OptionsCompareBodySchema,
  OptionsCompareResponseSchema, OptionsComparisonOutcomesQuerySchema,
  OptionsComparisonOutcomesResponseSchema, OptionsComparisonResponseSchema,
  OptionsDiscoveryBodySchema, OptionsLlmIdeasBodySchema,
  OptionsLlmIdeasResponseSchema, OptionsRegenerateBodySchema,
  OptionsRegenerateResponseSchema, OptionsScreenBodySchema,
  OptionsScreenQuerySchema, OptionsScreenResponseSchema,
  OptionsStrategiesBodySchema, OptionsStrategiesResponseSchema,
  OptionsUnifiedBodySchema, OptionsUnifiedQuerySchema,
  OptionsUnifiedResponseSchema,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "Trading & brokerage";

const wrapTradingBroker: DomainHandlerFn = (req, env, url, path, waiter) =>
  handleTradingBrokerWorkerRoutes(req, env, url, path, waiter);

const wrapBrokerOrder: DomainHandlerFn = (req, env, url, path) =>
  handleBrokerOrderWorkerRoutes(req, env, url, path);

const wrapBrokerScreener: DomainHandlerFn = (req, env, url, path) =>
  handleBrokerScreenerWorkerRoutes(req, env, url, path);

const wrapTradingEdge: DomainHandlerFn = async (req, env, url, path) => {
  const approveRes = await handleTradingApproveRoutes(req, env, url, path);
  if (approveRes) return approveRes;
  return handleTradingOmniRoutes(req, env, url, path);
};

export function registerTradingRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestParams?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
    {
      // Dead: no handler branch serves the gate read anywhere in
      // src/ (the gate handler only intercepts other paths).
      method: "get",
      path: "/api/broker/gate",
      summary: "Read broker trading safety gate",
      handler: wrapTradingBroker,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/broker/status",
      summary: "Read broker connection status",
      handler: wrapTradingBroker,
      responseSchema: BrokerStatusResponseSchema,
    },
    {
      method: "get",
      path: "/api/broker/accounts",
      summary: "List connected brokerage accounts",
      handler: wrapTradingBroker,
      responseSchema: BrokerReadResultResponseSchema,
    },
    {
      method: "get",
      path: "/api/v2/broker/positions",
      summary: "List open brokerage positions",
      handler: wrapTradingBroker,
      responseSchema: BrokerReadResultResponseSchema,
    },
    {
      method: "get",
      path: "/api/broker/quote",
      summary: "Read broker quote",
      handler: wrapTradingBroker,
      // The handler 400s a missing symbol with its own message;
      // presence stays with it.
      requestQuery: BrokerQuoteQuerySchema,
      responseSchema: BrokerQuoteResponseSchema,
    },
    {
      method: "get",
      path: "/api/broker/orders",
      summary: "List brokerage orders",
      handler: wrapTradingBroker,
      responseSchema: BrokerOrdersResponseSchema,
    },
    {
      method: "get",
      path: "/api/broker/portfolio-risk",
      summary: "Evaluate portfolio risk metrics",
      handler: wrapTradingBroker,
      responseSchema: PortfolioRiskResponseSchema,
    },
    {
      // Verified correction: the handler serves the credential
      // status read on GET; the route declared POST only.
      method: "get",
      path: "/api/broker/connect/{broker}",
      summary: "Read broker connection status",
      handler: wrapTradingBroker,
      requestParams: BrokerConnectParamsSchema,
      requestQuery: BrokerConnectQuerySchema,
      responseSchema: BrokerConnectStatusResponseSchema,
    },
    {
      method: "post",
      path: "/api/broker/connect/{broker}",
      summary: "Connect brokerage account",
      handler: wrapTradingBroker,
      requestParams: BrokerConnectParamsSchema,
      // The handler takes environment/side from the body first and
      // falls back to the query (brokerConnect.ts: `parsed.environment
      // ?? parsed.side ?? queryTarget`), so the query is declared on
      // the POST as well as the GET.
      requestQuery: BrokerConnectQuerySchema,
      // The handler 400s a missing key id / secret key with its
      // own messages; .partial() keeps presence with it.
      requestBody: BrokerConnectBodySchema.partial(),
      responseSchema: BrokerConnectResponseSchema,
    },
    {
      method: "post",
      path: "/api/broker/disconnect/{broker}",
      summary: "Disconnect brokerage account",
      handler: wrapTradingBroker,
      requestParams: BrokerDisconnectParamsSchema,
      // The handler resolves the side from the query only
      // (brokerConnect.ts: `queryTarget`); no body is read.
      requestQuery: BrokerConnectQuerySchema,
      responseSchema: BrokerDisconnectResponseSchema,
    },
    {
      method: "post",
      path: "/api/broker/order/preview",
      summary: "Preview brokerage order",
      handler: wrapBrokerOrder,
      // The handler validates broker, asset class, action,
      // time-in-force and account binding with its own coded
      // 400/409 messages; .partial() keeps presence and values
      // with it.
      requestBody: BrokerOrderPreviewBodySchema.partial(),
      responseSchema: BrokerOrderPreviewResponseSchema,
    },
    {
      method: "post",
      path: "/api/broker/order/execute",
      summary: "Execute HITL-approved brokerage order",
      handler: wrapBrokerOrder,
      // The handler 400s a missing orderId and a decision other
      // than approved/rejected with its own messages; .partial()
      // keeps presence and values with it.
      requestBody: BrokerOrderExecuteBodySchema.partial(),
      responseSchema: BrokerOrderExecuteResponseSchema,
    },
    {
      method: "post",
      path: "/api/broker/order/cancel",
      summary: "Cancel brokerage order",
      handler: wrapBrokerOrder,
      // The handler 400s a missing orderId with its own message;
      // .partial() keeps presence with it.
      requestBody: BrokerOrderCancelBodySchema.partial(),
      responseSchema: BrokerOrderCancelResponseSchema,
    },
    {
      // Dead: no handler branch serves the provider-gate read
      // anywhere in src/.
      method: "get",
      path: "/api/trading/options/provider-gate",
      summary: "Check options provider readiness gate",
      handler: wrapTradingBroker,
      responseSchema: PassthroughResponseSchema,
    },
    {
      // Dead: the watchlist handler serves only the broker-spelled
      // watchlist paths, never /api/watchlists.
      method: "get",
      path: "/api/watchlists",
      summary: "List user watchlists",
      handler: wrapBrokerScreener,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/api/watchlists",
      summary: "Create or update watchlist",
      handler: wrapBrokerScreener,
      responseSchema: PassthroughResponseSchema,
    },
    {
      // Not dead: the worker router answers every /api/options/*
      // path except flows with the named 503 store-unavailable
      // envelope, documented here.
      method: "get",
      path: "/api/options/chains",
      summary: "Fetch options chains",
      handler: wrapBrokerScreener,
      responseSchema: OptionsChainsUnavailableResponseSchema,
    },
    {
      // Dead: the integrations handler has no /api/integrations
      // branch; it returns null for this path.
      method: "get",
      path: "/api/integrations",
      summary: "List trading integrations",
      handler: wrapBrokerScreener,
      responseSchema: PassthroughResponseSchema,
    },
    {
      // Dead: only the switch and broker-spelled environment
      // paths have handler branches, never /api/environment.
      method: "get",
      path: "/api/environment",
      summary: "Read trading environment mode (paper/live)",
      handler: wrapBrokerScreener,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/api/environment",
      summary: "Update trading environment mode",
      handler: wrapBrokerScreener,
      responseSchema: PassthroughResponseSchema,
    },
    {
      // HTML approval page (token in the query), not JSON.
      method: "get",
      path: "/trade/approve",
      summary: "Inspect trade approval token page",
      handler: wrapTradingEdge,
      responseSchema: PassthroughResponseSchema,
    },
    {
      // 302 redirect after the approval executes, not JSON.
      method: "post",
      path: "/trade/approve",
      summary: "Confirm signed HITL trade approval",
      handler: wrapTradingEdge,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/options/flows/summary",
      summary: "Read live options flows summary",
      handler: wrapTradingEdge,
      responseSchema: FlowSummaryResponseSchema,
    },
    {
      method: "post",
      path: "/api/trading/options/recommend",
      summary: "Recommend options strategy",
      handler: wrapTradingEdge,
      // The handler normalizes, then validates with its own 400
      // naming the offending field; .partial() keeps presence
      // with it.
      requestBody: OptionsRecommendBodySchema.partial(),
      responseSchema: OptionsRecommendResponseSchema,
    },
    {
      method: "get",
      path: "/api/ledger/runs",
      summary: "Read chronological ledger of trading & execution runs",
      handler: (req, env, url, path) => handleTradingLedgerRoutes(req, env, url, path),
      requestQuery: LedgerRunsQuerySchema,
      responseSchema: LedgerRunsResponseSchema,
    },
    {
      method: "post",
      path: "/api/trading/email/inbound",
      summary: "Ingest signed inbound trading email reply",
      handler: wrapTradingEdge,
      requestBody: TradingEmailInboundBodySchema.partial(),
      responseSchema: TradingEmailInboundResponseSchema,
    },
    {
      // HTML approval page (signed token in the query), not JSON.
      // The execution leg runs through the agent object, which
      // holds the ledger.
      method: "get",
      path: "/api/trading/email/approve",
      summary: "Execute signed HITL email trade approval",
      handler: wrapTradingEdge,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/api/trading/slack/test",
      summary: "Send test Slack trading notification",
      handler: wrapTradingEdge,
      // The body is a Slack event envelope, forwarded as-is to
      // the agent; .partial() keeps presence with the handler.
      requestBody: TradingSlackTestBodySchema.partial(),
      responseSchema: TradingSlackTestResponseSchema,
    },
    {
      method: "post",
      path: "/api/trading/slack/link",
      summary: "Link Slack user/workspace for trade approvals",
      handler: wrapTradingEdge,
      // The handler 400s a missing/invalid code with its own
      // message; .partial() keeps presence with it.
      requestBody: TradingSlackLinkBodySchema.partial(),
      responseSchema: TradingSlackLinkResponseSchema,
    },
    {
      method: "post",
      path: "/api/trading/voice/turn",
      summary: "Process voice trading assistant turn",
      handler: wrapTradingEdge,
      requestBody: TradingVoiceTurnBodySchema.partial(),
      responseSchema: TradingVoiceTurnResponseSchema,
    },
    {
      method: "post",
      path: "/api/trading/voice/test",
      summary: "Run voice trading smoke turn",
      handler: wrapTradingEdge,
      requestBody: TradingVoiceTurnBodySchema.partial(),
      responseSchema: TradingVoiceTurnResponseSchema,
    },
    {
      method: "get",
      path: "/api/trading/voice/greeting",
      summary: "Read voice trading session greeting",
      handler: wrapTradingEdge,
      responseSchema: TradingVoiceGreetingResponseSchema,
    },
    {
      method: "get",
      path: "/api/trading/options/config",
      summary: "Read options strategy configuration",
      handler: wrapTradingEdge,
      responseSchema: OptionsConfigResponseSchema,
    },
    {
      method: "post",
      path: "/api/trading/options/config",
      summary: "Update options strategy configuration",
      handler: wrapTradingEdge,
      requestBody: OptionsConfigBodySchema.partial(),
      responseSchema: OptionsConfigWriteResponseSchema,
    },
    {
      method: "get",
      path: "/trading/options/config",
      summary: "Read options strategy configuration (bare alias)",
      handler: wrapTradingEdge,
      responseSchema: OptionsConfigResponseSchema,
    },
    {
      method: "post",
      path: "/trading/options/config",
      summary: "Update options strategy configuration (bare alias)",
      handler: wrapTradingEdge,
      requestBody: OptionsConfigBodySchema.partial(),
      responseSchema: OptionsConfigWriteResponseSchema,
    },
    {
      // Opaque agent session-state ack, not JSON.
      method: "post",
      path: "/clear",
      summary: "Clear trading session workspace state",
      handler: wrapTradingEdge,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/reset",
      summary: "Reset trading session workspace state",
      handler: wrapTradingEdge,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/api/clear",
      summary: "Clear trading session workspace state (API)",
      handler: wrapTradingEdge,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/api/reset",
      summary: "Reset trading session workspace state (API)",
      handler: wrapTradingEdge,
      responseSchema: PassthroughResponseSchema,
    },
    // #7706: live legacy broker routes registered (broker handler
    // via wrapBrokerScreener; auth-first).
    { method: "get", path: "/api/etrade/status", summary: "Read broker broker status", handler: wrapBrokerScreener, requestQuery: BrokerLegacyStatusQuerySchema, responseSchema: BrokerLegacyStatusResponseSchema },
    { method: "get", path: "/api/etrade/accounts", summary: "List broker accounts", handler: wrapBrokerScreener, requestQuery: BrokerLegacyAccountsQuerySchema, responseSchema: BrokerLegacyAccountsResponseSchema },
    { method: "get", path: "/api/etrade/positions", summary: "List broker positions", handler: wrapBrokerScreener, requestQuery: BrokerLegacyPositionsQuerySchema, responseSchema: BrokerLegacyPositionsResponseSchema },
    { method: "get", path: "/api/etrade/quote", summary: "Read broker quote", handler: wrapBrokerScreener, requestQuery: BrokerLegacyQuoteQuerySchema, responseSchema: BrokerLegacyQuoteResponseSchema },
    { method: "get", path: "/api/etrade/orders", summary: "List broker order history", handler: wrapBrokerScreener, responseSchema: BrokerOrdersResponseSchema },
    { method: "get", path: "/api/etrade/screen", summary: "Screen equities (broker)", handler: wrapBrokerScreener, requestQuery: BrokerLegacyScreenQuerySchema, responseSchema: BrokerLegacyScreenResponseSchema },
    { method: "post", path: "/api/etrade/screen", summary: "Screen equities (broker)", handler: wrapBrokerScreener, requestBody: BrokerLegacyScreenBodySchema.partial(), responseSchema: BrokerLegacyScreenResponseSchema },
    { method: "post", path: "/api/etrade/order/preview", summary: "Preview broker order", handler: wrapBrokerScreener, requestBody: BrokerLegacyOrderPreviewBodySchema.partial(), responseSchema: BrokerOrderPreviewResponseSchema },
    { method: "post", path: "/api/etrade/order/execute", summary: "Execute HITL-approved broker order", handler: wrapBrokerScreener, requestBody: BrokerLegacyOrderExecuteBodySchema.partial(), responseSchema: BrokerOrderExecuteResponseSchema },
    // #7706: trading/options wildcard retired by name — concrete
    // operations declared both spellings (bare spelling retirement
    // is path-convention slice #7707).
    { method: "post", path: "/api/trading/options/llm-ideas", summary: "Evaluate quant option candidates with the LLM", handler: wrapTradingEdge, requestBody: OptionsLlmIdeasBodySchema.partial(), responseSchema: OptionsLlmIdeasResponseSchema },
    { method: "post", path: "/trading/options/llm-ideas", summary: "Evaluate quant option candidates with the LLM", handler: wrapTradingEdge, requestBody: OptionsLlmIdeasBodySchema.partial(), responseSchema: OptionsLlmIdeasResponseSchema },
    { method: "post", path: "/api/trading/options/compare", summary: "Compare quant and LLM strategy rankings", handler: wrapTradingEdge, requestBody: OptionsCompareBodySchema.partial(), responseSchema: OptionsCompareResponseSchema },
    { method: "post", path: "/trading/options/compare", summary: "Compare quant and LLM strategy rankings", handler: wrapTradingEdge, requestBody: OptionsCompareBodySchema.partial(), responseSchema: OptionsCompareResponseSchema },
    { method: "post", path: "/api/trading/options/comparison", summary: "Run 3-way llm/quant/hybrid strategy comparison", handler: wrapTradingEdge, requestBody: OptionsDiscoveryBodySchema.partial(), responseSchema: OptionsComparisonResponseSchema },
    { method: "post", path: "/trading/options/comparison", summary: "Run 3-way llm/quant/hybrid strategy comparison", handler: wrapTradingEdge, requestBody: OptionsDiscoveryBodySchema.partial(), responseSchema: OptionsComparisonResponseSchema },
    { method: "get", path: "/api/trading/options/comparison/outcomes", summary: "Read comparison ledger outcomes for a run", handler: wrapTradingEdge, requestQuery: OptionsComparisonOutcomesQuerySchema, responseSchema: OptionsComparisonOutcomesResponseSchema },
    { method: "get", path: "/trading/options/comparison/outcomes", summary: "Read comparison ledger outcomes for a run", handler: wrapTradingEdge, requestQuery: OptionsComparisonOutcomesQuerySchema, responseSchema: OptionsComparisonOutcomesResponseSchema },
    { method: "post", path: "/api/trading/options/strategies", summary: "Rank option strategies (viewed or no-view)", handler: wrapTradingEdge, requestBody: OptionsStrategiesBodySchema.partial(), responseSchema: OptionsStrategiesResponseSchema },
    { method: "post", path: "/trading/options/strategies", summary: "Rank option strategies (viewed or no-view)", handler: wrapTradingEdge, requestBody: OptionsStrategiesBodySchema.partial(), responseSchema: OptionsStrategiesResponseSchema },
    { method: "post", path: "/api/trading/options/best-trade", summary: "Pick the best option trade", handler: wrapTradingEdge, requestBody: OptionsDiscoveryBodySchema.partial(), responseSchema: OptionsBestTradeResponseSchema },
    { method: "post", path: "/trading/options/best-trade", summary: "Pick the best option trade", handler: wrapTradingEdge, requestBody: OptionsDiscoveryBodySchema.partial(), responseSchema: OptionsBestTradeResponseSchema },
    { method: "get", path: "/api/trading/options/screen", summary: "Screen option contracts", handler: wrapTradingEdge, requestQuery: OptionsScreenQuerySchema, responseSchema: OptionsScreenResponseSchema },
    { method: "get", path: "/trading/options/screen", summary: "Screen option contracts", handler: wrapTradingEdge, requestQuery: OptionsScreenQuerySchema, responseSchema: OptionsScreenResponseSchema },
    { method: "post", path: "/api/trading/options/screen", summary: "Screen option contracts", handler: wrapTradingEdge, requestBody: OptionsScreenBodySchema.partial(), responseSchema: OptionsScreenResponseSchema },
    { method: "post", path: "/trading/options/screen", summary: "Screen option contracts", handler: wrapTradingEdge, requestBody: OptionsScreenBodySchema.partial(), responseSchema: OptionsScreenResponseSchema },
    { method: "post", path: "/api/trading/options/regenerate", summary: "Regenerate a stored options run", handler: wrapTradingEdge, requestBody: OptionsRegenerateBodySchema.partial(), responseSchema: OptionsRegenerateResponseSchema },
    { method: "post", path: "/trading/options/regenerate", summary: "Regenerate a stored options run", handler: wrapTradingEdge, requestBody: OptionsRegenerateBodySchema.partial(), responseSchema: OptionsRegenerateResponseSchema },
    { method: "get", path: "/api/trading/options/unified", summary: "Unified options intelligence query", handler: wrapTradingEdge, requestQuery: OptionsUnifiedQuerySchema, responseSchema: OptionsUnifiedResponseSchema },
    { method: "get", path: "/trading/options/unified", summary: "Unified options intelligence query", handler: wrapTradingEdge, requestQuery: OptionsUnifiedQuerySchema, responseSchema: OptionsUnifiedResponseSchema },
    { method: "post", path: "/api/trading/options/unified", summary: "Unified options intelligence query", handler: wrapTradingEdge, requestBody: OptionsUnifiedBodySchema.partial(), responseSchema: OptionsUnifiedResponseSchema },
    { method: "post", path: "/trading/options/unified", summary: "Unified options intelligence query", handler: wrapTradingEdge, requestBody: OptionsUnifiedBodySchema.partial(), responseSchema: OptionsUnifiedResponseSchema },
    { method: "post", path: "/trading/options/recommend", summary: "Recommend options strategy", handler: wrapTradingEdge, requestBody: OptionsRecommendBodySchema.partial(), responseSchema: OptionsRecommendResponseSchema },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: r.responseSchema });
  }
}

const tradingApp = createDomainOpenApiApp();
registerTradingRoutes(tradingApp);

export async function handleUnifiedTradingRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(tradingApp, request, env, ctx);
}
