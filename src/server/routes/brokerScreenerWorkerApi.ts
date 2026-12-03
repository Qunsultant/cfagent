/**
 * Issue #6883 (Epic #6853) — Worker + D1 router for ETrade, BrokerOrders,
 * BrokerScreen, TradingIntegrations, Watchlists, ScreenerPresets,
 * ScreenerResearch, and MarketDataResearch `/api/*` endpoints.
 *
 * Executes statelessly in the Worker using D1 (`env.AGENT_DB`) with zero
 * Durable Object forwarding.
 */
import type { TradingMode } from "../../config/modeSwitch";
import type { Env } from "../../types";
import { handleWatchlistsRoutes } from "./handlers/watchlists";
import { handleScreenerPresetRoutes } from "./handlers/screenerPresets";
import { handleScreenerResearchRoutes } from "./handlers/screenerResearch";
import {
  handleMarketDataCompareScreenRoutes,
  handleMarketDataQuoteResearchRoutes,
} from "./handlers/marketDataResearch";
import { handleTradingIntegrationsRoutes } from "./handlers/tradingIntegrations";
import { handleBrokerOrderRoutes } from "./handlers/brokerOrders";
import { handleBrokerScreenRoutes } from "./handlers/brokerScreen";
import {
  handleEtradeBrokerActivityRoutes,
  handleEtradeBrokerRoutes,
} from "./handlers/etradeBroker";
import { handleEtradeOptionsRoutes } from "./handlers/etradeOptions";
import { authenticateWorkerApiRequest, createWorkerAuditFn } from "./workerApiDispatch";

const BROKER_SCREENER_WORKER_PREFIXES = [
  "/api/watchlists",
  "/api/screener",
  "/api/market-data",
  "/api/integrations",
  "/api/broker/orders",
  "/api/broker/screen",
  "/api/broker/etrade",
  "/api/environment",
  "/api/etrade",
] as const;

function isBrokerScreenerWorkerPath(path: string): boolean {
  return BROKER_SCREENER_WORKER_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/**
 * Handles `/api/watchlists*`, `/api/screener*`, `/api/market-data*`,
 * `/api/integrations*`, `/api/broker/orders*`, `/api/broker/screen`, and
 * `/api/etrade*` in the Worker + D1.
 */
export async function handleBrokerScreenerWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
): Promise<Response | null> {
  if (!isBrokerScreenerWorkerPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const sessionId = userLogin;
  const normalizedUrl = new URL(normalizedRequest.url);
  const auditFn = createWorkerAuditFn(env, sessionId);
  const envParam = normalizedUrl.searchParams.get("env")?.toLowerCase();
  const requestedEnv: TradingMode | undefined =
    envParam === "paper" || envParam === "live" ? envParam : undefined;

  if (subPath === "/watchlists" || subPath.startsWith("/watchlists/")) {
    const res = await handleWatchlistsRoutes(undefined, undefined, {
        env,
        requestedEnv,
      }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (res) return res;
  }

  if (subPath === "/screener/presets" || subPath.startsWith("/screener/presets/")) {
    const res = await handleScreenerPresetRoutes(undefined, undefined, {
        db: (env as unknown as { AGENT_DB?: D1Database }).AGENT_DB,
      }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (res) return res;
  }

  if (subPath === "/screener" || subPath.startsWith("/screener/")) {
    // Issue #7131 — the screener read surface is D1/R2 (latest /
    // report.pdf / report.xlsx / report.csv), so the Worker passes
    // only `{ env }`: the DO-bound deps are optional on the handler
    // (mount-provided) and every route that needs one guards for its
    // absence with a coded 503. No `as never` stub.
    const res = await handleScreenerResearchRoutes(undefined, undefined, {
        env,
      }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (res) return res;
  }

  if (subPath === "/market-data" || subPath.startsWith("/market-data/")) {
    const quoteRes = await handleMarketDataQuoteResearchRoutes(undefined, undefined, { env, audit: auditFn }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (quoteRes) return quoteRes;
    const compareRes = await handleMarketDataCompareScreenRoutes(undefined, undefined, { env, audit: auditFn }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (compareRes) return compareRes;
  }

  if (subPath === "/integrations" || subPath.startsWith("/integrations/")) {
    const res = await handleTradingIntegrationsRoutes(undefined, undefined, { env, audit: auditFn }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (res) return res;
  }

  if (subPath === "/broker/orders" || subPath.startsWith("/broker/orders/")) {
    const res = await handleBrokerOrderRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      { env, requestedEnv, audit: auditFn } as never,
    );
    if (res) return res;
  }

  if (subPath === "/broker/screen") {
    const res = await handleBrokerScreenRoutes(undefined, undefined, { env }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (res) return res;
  }

  if (
    subPath === "/etrade" ||
    subPath.startsWith("/etrade/") ||
    subPath.startsWith("/broker/etrade/") ||
    subPath === "/environment" ||
    subPath.startsWith("/environment/")
  ) {
    const optRes = await handleEtradeOptionsRoutes(undefined, undefined, { env, requestedEnv, audit: auditFn } as never, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (optRes) return optRes;

    const brokerRes = await handleEtradeBrokerRoutes(undefined, undefined, { env, requestedEnv, audit: auditFn } as never, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (brokerRes) return brokerRes;

    const actRes = await handleEtradeBrokerActivityRoutes(undefined, undefined, { env, requestedEnv, audit: auditFn } as never, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (actRes) return actRes;
  }

  return null;
}
