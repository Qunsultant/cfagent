/**
 * Issue #6856 (Epic #6853, Slice 3 — Trading, Broker & Options APIs):
 * Stateless Worker router for Broker & Alpaca Trading/Market-Data `/api/*`
 * endpoints that previously fell through `src/server/routes/core.ts` into
 * `ORCHESTRATOR_AGENT` DO.
 */
import type { Env } from "../../types";
import { createD1McpStore, MCP_GLOBAL_SCOPE_ID } from "../../data/d1McpStore";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "./workerApiDispatch";
import { handleBrokerGateRoutes } from "../../agents/routes/brokerGate";
import { handleOptionsProviderGateRoutes } from "../../agents/routes/optionsProviderGate";
import {
  handleAlpacaMarketDataRoutes,
  handleAlpacaTradingRoutes,
} from "../../agents/routes/alpaca";
import { handleBrokerOptionsRoutes } from "../../agents/routes/brokerOptions";
import { handleBrokerReadsRoutes } from "../../agents/routes/brokerReads";
import { handleBrokerRiskRoutes } from "../../agents/routes/brokerRisk";
import { handleBrokerConnectRoutes } from "../../agents/routes/brokerConnect";

const TRADING_BROKER_PREFIXES = [
  "/api/broker/gate",
  "/api/broker/options/",
  "/api/broker/accounts",
  "/api/broker/positions",
  "/api/broker/status",
  "/api/broker/quote",
  "/api/broker/orders",
  "/api/broker/portfolio-risk",
  "/api/broker/connect/",
  "/api/broker/disconnect/",
  "/api/trading/alpaca/",
  "/api/market-data/alpaca/",
  "/api/trading/options/provider-gate",
] as const;

export function isTradingBrokerWorkerApiPath(path: string): boolean {
  return TRADING_BROKER_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix),
  );
}

async function loadWorkerSettingsMap(
  env: Env,
  userLogin: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!env.AGENT_DB) return map;
  try {
    const store = createD1McpStore(env.AGENT_DB);
    const [globalRows, userRows] = await Promise.all([
      store.listSettings(MCP_GLOBAL_SCOPE_ID),
      store.listSettings(userLogin),
    ]);
    for (const [k, v] of Object.entries(globalRows)) map.set(k, v);
    for (const [k, v] of Object.entries(userRows)) map.set(k, v);
  } catch {
    // Degrade gracefully to env defaults if D1 settings table is unavailable.
  }
  return map;
}

export async function handleTradingBrokerWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response | null> {
  if (!isTradingBrokerWorkerApiPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const audit = createWorkerAuditFn(env, userLogin, executionWaiter);
  const subUrl = new URL(normalizedRequest.url);
  const settingsMap = await loadWorkerSettingsMap(env, userLogin);
  const readSettingRaw = (key: string): string | null =>
    settingsMap.get(key) ?? null;

  const handlers: Array<() => Promise<Response | null>> = [
    () =>
      handleBrokerGateRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
      }),
    () =>
      handleOptionsProviderGateRoutes(
        normalizedRequest,
        subUrl,
        subPath,
        userLogin,
        { env },
      ),
    () =>
      handleAlpacaTradingRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
        audit,
      }),
    () =>
      handleAlpacaMarketDataRoutes(
        normalizedRequest,
        subUrl,
        subPath,
        userLogin,
        { env, audit },
      ),
    () =>
      handleBrokerOptionsRoutes(
        normalizedRequest,
        subUrl,
        subPath,
        userLogin,
        { env, getOrm: () => undefined, readSettingRaw },
      ),
    () =>
      handleBrokerReadsRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
        getOrm: () => undefined,
        readSettingRaw,
      }),
    () =>
      handleBrokerRiskRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
        getOrm: () => undefined,
        readSettingRaw,
      }),
    () =>
      handleBrokerConnectRoutes(normalizedRequest, subUrl, subPath, userLogin, {
        env,
        getOrm: () => undefined,
        readSettingRaw,
      }),
  ];

  for (const run of handlers) {
    const res = await run();
    if (res) return res;
  }

  return null;
}
