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
import { createScreenerService } from "../../supra/suprares/core/screenerService";
import { handleLegacyScreenerServicePath } from "../../supra/suprares/doors/legacyScreenerDispatch";
import { getScreenerConfig } from "../../trading";

const BROKER_SCREENER_WORKER_PREFIXES = [
  "/api/watchlists",
  "/api/screener",
  "/api/research",
  "/api/options",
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
 * Handles `/api/watchlists*`, `/api/screener*`, `/api/research*`,
 * `/api/options*`, `/api/market-data*`, `/api/integrations*`,
 * `/api/broker/orders*`, `/api/broker/screen`, and `/api/etrade*` in
 * the Worker + D1.
 *
 * #7249 — `/api/research` and `/api/options` were client-called and
 * unmounted since #6858 retired the `/api/*` DO forwarder (both
 * OODA run buttons 404'd at core.ts:366). They dispatch to the
 * existing handler modules with Worker-only deps, exactly like
 * `/api/screener` (#7131). `/api/options/flows/*` needs no carve-out
 * here: server.ts runs handleTradingApproveRoutes BEFORE core.ts
 * reaches this router, so flows routing is byte-identical.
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

  // #7838: presets + the screener read surface (latest /
  // report.pdf / report.xlsx / report.csv / report/regenerate)
  // invoke the SupraRes service directly — D1/R2, identity the
  // authenticated userLogin parameter, regenerate wired to
  // regenerateLatestReport (never 501).
  const screenerService = createScreenerService(env, { audit: auditFn });
  const screenerHistoryLimit = getScreenerConfig(env).acquisition.historyLimit;
  if (subPath === "/screener/presets" || subPath.startsWith("/screener/presets/")) {
    const res = await handleLegacyScreenerServicePath(screenerService, normalizedRequest, subPath, userLogin, screenerHistoryLimit);
    if (res) return res;
  }

  if (subPath === "/screener" || subPath.startsWith("/screener/")) {
    const serviceRes = await handleLegacyScreenerServicePath(screenerService, normalizedRequest, subPath, userLogin, screenerHistoryLimit);
    if (serviceRes) return serviceRes;
    const res = await handleScreenerResearchRoutes(undefined, undefined, {
        env,
      }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (res) return res;
  }

  if (subPath === "/research" || subPath.startsWith("/research/")) {
    // Issue #7249 — same Worker-only deps as the /screener branch
    // above (same handler module): POST /research/run 503s named
    // ("no research pipeline is bound") until #6892 binds the
    // engine path; latest/history answer honest empty; settings /
    // evaluate 503 named. No DO fallback, no fabricated run.
    const res = await handleScreenerResearchRoutes(undefined, undefined, {
        env,
      }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (res) return res;
  }

  if (subPath === "/options" || subPath.startsWith("/options/")) {
    // Issue #7249 — this API route has no D1 options-run store yet
    // (#7217). Do not call the legacy handler: its latest-runs path
    // reads the Durable Object options:last_runs key. A named 503 is
    // honest until the D1 store move lands; `/api/options/flows/*`
    // remains owned by handleTradingApproveRoutes in server.ts.
    return Response.json({
      error: "Options runs are not available from D1 yet.",
      code: "OPTIONS_RUNS_D1_STORE_UNAVAILABLE",
    }, { status: 503 });
  }

  if (subPath === "/market-data" || subPath.startsWith("/market-data/")) {
    const quoteRes = await handleMarketDataQuoteResearchRoutes(undefined, undefined, { env, audit: auditFn }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (quoteRes) return quoteRes;
    const compareRes = await handleMarketDataCompareScreenRoutes(undefined, undefined, { env, audit: auditFn }, normalizedRequest, normalizedUrl, subPath, sessionId);
    if (compareRes) return compareRes;
    // #7838: the market-data screen via the SupraRes service.
    const screenRes = await handleLegacyScreenerServicePath(screenerService, normalizedRequest, subPath, userLogin, screenerHistoryLimit);
    if (screenRes) return screenRes;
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
