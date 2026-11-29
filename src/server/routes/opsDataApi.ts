/**
 * Issue #6870 (Epic #6853, Slice 4B — Catalog, Broker Limits & Data Providers APIs):
 * Stateless Worker router for `/api/catalog/*`, `/api/broker/limits`, and
 * `/api/data-providers*` backed by D1 (`AGENT_DB`) via `buildDataProviderPorts`
 * and `D1McpStore`.
 */
import type { Env } from "../../types";
import { buildDataProviderPorts } from "../../data/buildDataProviderPorts";
import { createD1McpStore, MCP_GLOBAL_SCOPE_ID } from "../../data/d1McpStore";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "./workerApiDispatch";
import { handleCatalogRoutes } from "../../agents/routes/catalog";
import { handleBrokerLimitRoutes } from "../../agents/routes/brokerLimits";
import { handleDataProviderRoutes } from "../../agents/routes/dataProviders";

const OPS_DATA_PREFIXES = [
  "/api/catalog/",
  "/api/broker/limits",
  "/api/data-providers",
] as const;

export function isOpsDataWorkerApiPath(path: string): boolean {
  return OPS_DATA_PREFIXES.some(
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
    // Degrade gracefully when D1 settings table is unavailable.
  }
  return map;
}

export async function handleOpsDataWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response | null> {
  if (!isOpsDataWorkerApiPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const audit = createWorkerAuditFn(env, userLogin, executionWaiter);
  const subUrl = new URL(normalizedRequest.url);

  if (path.startsWith("/api/catalog/")) {
    const res = await handleCatalogRoutes(
      normalizedRequest,
      subUrl,
      subPath,
      userLogin,
      {
        env,
        getScreenerExecutionContext: async () => ({ userLogin }),
      },
    );
    if (res) return res;
  }

  if (path === "/api/broker/limits") {
    const settingsMap = await loadWorkerSettingsMap(env, userLogin);
    const res = await handleBrokerLimitRoutes(
      normalizedRequest,
      subUrl,
      subPath,
      {
        env,
        readSettingRaw: (key) => settingsMap.get(key) ?? null,
        audit,
      },
    );
    if (res) return res;
  }

  if (path === "/api/data-providers" || path.startsWith("/api/data-providers/")) {
    const ports = await buildDataProviderPorts(env);
    const res = await handleDataProviderRoutes(
      normalizedRequest,
      subUrl,
      subPath,
      userLogin,
      {
        env,
        configPort: ports.config,
        capturePort: ports.captures,
        userLogin,
        recordAudit: async (type, agent, payload) => {
          audit(type, agent, payload);
        },
      },
    );
    if (res) return res;
  }

  return null;
}
