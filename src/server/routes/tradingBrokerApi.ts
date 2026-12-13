/**
 * Issue #6856 (Epic #6853, Slice 3 — Trading, Broker & Options APIs):
 * Stateless Worker router for Broker & Alpaca Trading/Market-Data `/api/*`
 * endpoints that previously fell through `src/server/routes/core.ts` into
 * `ORCHESTRATOR_AGENT` DO.
 */
import type { Env } from "../../types";
import { createD1McpStore, MCP_GLOBAL_SCOPE_ID } from "../../data/d1McpStore";
import {
  readLoginSetting,
  resolveSupraSetSettings,
} from "../../supra/supraset/core/settings/settingsPort";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "./workerApiDispatch";
import { handleBrokerGateRoutes } from "./handlers/brokerGate";
import { handleOptionsProviderGateRoutes } from "./handlers/optionsProviderGate";
import {
  handleAlpacaMarketDataRoutes,
  handleAlpacaTradingRoutes,
} from "./handlers/alpaca";
import { handleBrokerOptionsRoutes } from "./handlers/brokerOptions";
import { handleBrokerReadsRoutes } from "./handlers/brokerReads";
import { handleBrokerWritesRoutes } from "./handlers/brokerWrites";
import { handleBrokerRiskRoutes } from "./handlers/brokerRisk";
import { handleBrokerConnectRoutes } from "./handlers/brokerConnect";

const TRADING_BROKER_PREFIXES = [
  "/api/broker/gate",
  "/api/broker/options/",
  "/api/broker/accounts",
  "/api/broker/positions",
  "/api/broker/status",
  "/api/broker/quote",
  "/api/broker/orders",
  "/api/broker/alerts",
  "/api/broker/activities",
  "/api/broker/transactions",
  "/api/broker/watchlists",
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

export async function loadWorkerSettingsMap(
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
  // #7577 (f): the D1 reader for the broker-environment key (SupraSet,
  // login-scoped). The MCP map holds only the MCP flags, never the env
  // key, so the broker handlers read the env through this; when AGENT_DB
  // is unbound there is no D1 reader and the handlers fall back to the
  // MCP reader (paper default, as today).
  const d1Settings = resolveSupraSetSettings(env);
  const readSettingRawD1 = d1Settings
    ? (key: string) => readLoginSetting(d1Settings, userLogin, key)
    : undefined;

  const handlers: Array<() => Promise<Response | null>> = [
    () =>
      handleBrokerGateRoutes(undefined, undefined, {
        env,
      }, normalizedRequest, subUrl, subPath, userLogin),
    () =>
      handleOptionsProviderGateRoutes(undefined, undefined, { env }, normalizedRequest, subUrl, subPath, userLogin),
    () =>
      handleAlpacaTradingRoutes(undefined, undefined, {
        env,
        audit,
      }, normalizedRequest, subUrl, subPath, userLogin),
    () =>
      handleAlpacaMarketDataRoutes(undefined, undefined, { env, audit }, normalizedRequest, subUrl, subPath, userLogin),
    () =>
      handleBrokerOptionsRoutes(undefined, undefined, { env, getOrm: () => undefined, readSettingRaw, readSettingRawD1 }, normalizedRequest, subUrl, subPath, userLogin),
    () =>
      handleBrokerReadsRoutes(undefined, undefined, {
        env,
        getOrm: () => undefined,
        readSettingRaw,
        readSettingRawD1,
      }, normalizedRequest, subUrl, subPath, userLogin),
    () =>
      handleBrokerWritesRoutes(undefined, undefined, {
        env,
        getOrm: () => undefined,
        readSettingRaw,
        readSettingRawD1,
      }, normalizedRequest, subUrl, subPath, userLogin),
    () =>
      handleBrokerRiskRoutes(undefined, undefined, {
        env,
        getOrm: () => undefined,
        readSettingRaw,
        readSettingRawD1,
      }, normalizedRequest, subUrl, subPath, userLogin),
    () =>
      handleBrokerConnectRoutes(undefined, undefined, {
        env,
        getOrm: () => undefined,
        readSettingRaw,
        readSettingRawD1,
      }, normalizedRequest, subUrl, subPath, userLogin),
  ];

  for (const run of handlers) {
    const res = await run();
    if (res) return res;
  }

  return null;
}
