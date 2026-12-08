/**
 * Unified OpenAPIHono Trading & Brokerage routes
 * (Domain #6 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { handleBrokerOrderWorkerRoutes } from "../../../server/routes/brokerOrdersWorkerApi";
import { handleBrokerScreenerWorkerRoutes } from "../../../server/routes/brokerScreenerWorkerApi";
import { handleTradingApproveRoutes, handleTradingOmniRoutes, handleTradingScheduleRoutes } from "../../../server/routes/trading";
import { handleTradingBrokerWorkerRoutes } from "../../../server/routes/tradingBrokerApi";
import type { Env } from "../../../types";
import { GenericDomainRecordSchema, GenericDomainRequestSchema } from "../domainSchemas";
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
    requestBody?: z.ZodTypeAny;
  }> = [
    { method: "get", path: "/api/broker/gate", summary: "Read broker trading safety gate", handler: wrapTradingBroker },
    { method: "get", path: "/api/broker/status", summary: "Read broker connection status", handler: wrapTradingBroker },
    { method: "get", path: "/api/broker/accounts", summary: "List connected brokerage accounts", handler: wrapTradingBroker },
    { method: "get", path: "/api/broker/positions", summary: "List open brokerage positions", handler: wrapTradingBroker },
    { method: "get", path: "/api/broker/quote", summary: "Read broker quote", handler: wrapTradingBroker },
    { method: "get", path: "/api/broker/orders", summary: "List brokerage orders", handler: wrapTradingBroker },
    { method: "get", path: "/api/broker/portfolio-risk", summary: "Evaluate portfolio risk metrics", handler: wrapTradingBroker },
    { method: "post", path: "/api/broker/connect/{broker}", summary: "Connect brokerage account", handler: wrapTradingBroker, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/broker/disconnect/{broker}", summary: "Disconnect brokerage account", handler: wrapTradingBroker },
    { method: "post", path: "/api/broker/order/preview", summary: "Preview brokerage order", handler: wrapBrokerOrder, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/broker/order/execute", summary: "Execute HITL-approved brokerage order", handler: wrapBrokerOrder, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/broker/order/cancel", summary: "Cancel brokerage order", handler: wrapBrokerOrder, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/trading/options/provider-gate", summary: "Check options provider readiness gate", handler: wrapTradingBroker },
    { method: "get", path: "/api/watchlists", summary: "List user watchlists", handler: wrapBrokerScreener },
    { method: "post", path: "/api/watchlists", summary: "Create or update watchlist", handler: wrapBrokerScreener, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/options/chains", summary: "Fetch options chains", handler: wrapBrokerScreener },
    { method: "get", path: "/api/integrations", summary: "List trading integrations", handler: wrapBrokerScreener },
    { method: "get", path: "/api/environment", summary: "Read trading environment mode (paper/live)", handler: wrapBrokerScreener },
    { method: "post", path: "/api/environment", summary: "Update trading environment mode", handler: wrapBrokerScreener, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/trade/approve", summary: "Inspect trade approval token page", handler: wrapTradingEdge },
    { method: "post", path: "/trade/approve", summary: "Confirm signed HITL trade approval", handler: wrapTradingEdge },
    { method: "get", path: "/api/options/flows/summary", summary: "Read live options flows summary", handler: wrapTradingEdge },
    { method: "post", path: "/api/trading/options/recommend", summary: "Recommend options strategy", handler: wrapTradingEdge, requestBody: GenericDomainRequestSchema },
    {
      method: "get",
      path: "/api/ledger/runs",
      summary: "Read chronological ledger of trading & execution runs",
      handler: (req, env, url, path) => handleTradingScheduleRoutes(req, env, url, path),
    },
    { method: "post", path: "/api/trading/email/inbound", summary: "Ingest signed inbound trading email reply", handler: wrapTradingEdge },
    { method: "get", path: "/api/trading/email/approve", summary: "Execute signed HITL email trade approval", handler: wrapTradingEdge },
    { method: "post", path: "/api/trading/slack/test", summary: "Send test Slack trading notification", handler: wrapTradingEdge, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/trading/slack/link", summary: "Link Slack user/workspace for trade approvals", handler: wrapTradingEdge, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/trading/voice/turn", summary: "Process voice trading assistant turn", handler: wrapTradingEdge, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/trading/voice/test", summary: "Run voice trading smoke turn", handler: wrapTradingEdge, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/trading/voice/greeting", summary: "Read voice trading session greeting", handler: wrapTradingEdge },
    { method: "get", path: "/api/trading/options/catalog", summary: "List options strategy catalog", handler: wrapTradingEdge },
    { method: "get", path: "/trading/options/catalog", summary: "List options strategy catalog (bare alias)", handler: wrapTradingEdge },
    { method: "get", path: "/api/trading/options/config", summary: "Read options strategy configuration", handler: wrapTradingEdge },
    { method: "post", path: "/api/trading/options/config", summary: "Update options strategy configuration", handler: wrapTradingEdge, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/trading/options/config", summary: "Read options strategy configuration (bare alias)", handler: wrapTradingEdge },
    { method: "post", path: "/trading/options/config", summary: "Update options strategy configuration (bare alias)", handler: wrapTradingEdge, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/clear", summary: "Clear trading session workspace state", handler: wrapTradingEdge },
    { method: "post", path: "/reset", summary: "Reset trading session workspace state", handler: wrapTradingEdge },
    { method: "post", path: "/api/clear", summary: "Clear trading session workspace state (API)", handler: wrapTradingEdge },
    { method: "post", path: "/api/reset", summary: "Reset trading session workspace state (API)", handler: wrapTradingEdge },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: GenericDomainRecordSchema });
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
