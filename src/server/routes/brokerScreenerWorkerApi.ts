/**
 * Issue #6883 (Epic #6853) — Worker + D1 router for ETrade, BrokerOrders,
 * BrokerScreen, TradingIntegrations, Watchlists, ScreenerPresets,
 * ScreenerResearch, and MarketDataResearch `/api/*` endpoints.
 *
 * Executes statelessly in the Worker using D1 (`env.AGENT_DB`) with zero
 * Durable Object forwarding.
 */
import type { Env } from "../../types";
import { handleWatchlistsRoutes } from "../../agents/routes/watchlists";
import { handleScreenerPresetRoutes } from "../../agents/routes/screenerPresets";
import { handleScreenerResearchRoutes } from "../../agents/routes/screenerResearch";
import {
  handleMarketDataCompareScreenRoutes,
  handleMarketDataQuoteResearchRoutes,
} from "../../agents/routes/marketDataResearch";
import { handleTradingIntegrationsRoutes } from "../../agents/routes/tradingIntegrations";
import { handleBrokerOrderRoutes } from "../../agents/routes/brokerOrders";
import { handleBrokerScreenRoutes } from "../../agents/routes/brokerScreen";
import {
  handleEtradeBrokerActivityRoutes,
  handleEtradeBrokerRoutes,
} from "../../agents/routes/etradeBroker";
import { handleEtradeOptionsRoutes } from "../../agents/routes/etradeOptions";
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
  const envParam = normalizedUrl.searchParams.get("env")?.toUpperCase();
  const requestedEnv: "TEST" | "PROD" | undefined =
    envParam === "TEST" || envParam === "PROD" ? envParam : undefined;

  if (subPath === "/watchlists" || subPath.startsWith("/watchlists/")) {
    const res = await handleWatchlistsRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        requestedEnv,
      },
    );
    if (res) return res;
  }

  if (subPath === "/screener/presets" || subPath.startsWith("/screener/presets/")) {
    const res = await handleScreenerPresetRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        db: (env as unknown as { AGENT_DB?: D1Database }).AGENT_DB,
      },
    );
    if (res) return res;
  }

  if (subPath === "/screener" || subPath.startsWith("/screener/")) {
    const res = await handleScreenerResearchRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      {
        env,
        audit: auditFn,
      } as never,
    );
    if (res) return res;
  }

  if (subPath === "/market-data" || subPath.startsWith("/market-data/")) {
    const quoteRes = await handleMarketDataQuoteResearchRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      { env, audit: auditFn },
    );
    if (quoteRes) return quoteRes;
    const compareRes = await handleMarketDataCompareScreenRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      { env, audit: auditFn },
    );
    if (compareRes) return compareRes;
  }

  if (subPath === "/integrations" || subPath.startsWith("/integrations/")) {
    const res = await handleTradingIntegrationsRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      { env, audit: auditFn },
    );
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
    const res = await handleBrokerScreenRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      { env },
    );
    if (res) return res;
  }

  if (
    subPath === "/etrade" ||
    subPath.startsWith("/etrade/") ||
    subPath.startsWith("/broker/etrade/") ||
    subPath === "/environment" ||
    subPath.startsWith("/environment/")
  ) {
    const optRes = await handleEtradeOptionsRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      { env, requestedEnv, audit: auditFn } as never,
    );
    if (optRes) return optRes;

    const brokerRes = await handleEtradeBrokerRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      { env, requestedEnv, audit: auditFn } as never,
    );
    if (brokerRes) return brokerRes;

    const actRes = await handleEtradeBrokerActivityRoutes(
      normalizedRequest,
      normalizedUrl,
      subPath,
      sessionId,
      { env, requestedEnv, audit: auditFn } as never,
    );
    if (actRes) return actRes;
  }

  return null;
}
