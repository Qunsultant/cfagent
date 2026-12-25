/**
 * Issue #6920 — broker order routes as explicit Worker routes.
 * Issue #8559 — executed in the Worker: order drafts live in D1
 * (mas_trades via the D1 trades port, #7221 — the same handler
 * already serves /api/broker/orders in the Worker), so the stub
 * dispatch is retired. Every money-path gate is preserved
 * exactly (session identity, account binding, HITL execute
 * gate, autopilot envelope): the deps below are the Worker's
 * real legs — D1 audit, D1 settings (MCP map + SupraSet
 * broker-environment reader, the tradingBrokerApi construction),
 * the autopilot policy service over env+audit, and the SupraTik
 * Worker runtime's D1 schedule/cancel for the draft-expiry arm.
 * Session scope is the verified login (the brokerScreener
 * Worker precedent); the execute gate's scope set includes the
 * login, so drafts previewed here execute here.
 */
import type { Env } from "../../types";
import { readLoginSetting, resolveSupraSetSettings } from "@supra/set";
import {
  AUTOPILOT_STATE_KEY,
  evaluateAndRecordAutopilotVerdict,
  getAutopilotState,
  incrementAutopilotOrdersToday,
} from "../../services/autopilotPolicy";
import { createWorkerScheduledRuntime } from "../../supra/supratik/adapters/workerHost";
import { handleBrokerOrderRoutes } from "./handlers/brokerOrders";
import { loadWorkerSettingsMap } from "./tradingBrokerApi";
import { authenticateWorkerApiRequest, createWorkerAuditFn } from "./workerApiDispatch";

/**
 * Explicit routes only (#6924): this module answers exactly these
 * method+path pairs; anything else returns null and fails closed
 * by name in the core router.
 */
export const BROKER_ORDER_ROUTES = [
  { method: "POST", path: "/api/broker/order/preview" },
  { method: "POST", path: "/api/broker/order/execute" },
  { method: "POST", path: "/api/broker/order/cancel" },
] as const;

function matchBrokerOrderRoute(
  method: string,
  path: string,
): (typeof BROKER_ORDER_ROUTES)[number] | null {
  return (
    BROKER_ORDER_ROUTES.find((route) => route.method === method && route.path === path) ?? null
  );
}

export async function handleBrokerOrderWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
): Promise<Response | null> {
  const route = matchBrokerOrderRoute(request.method, path);
  if (!route) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const audit = createWorkerAuditFn(env, userLogin);
  const settingsMap = await loadWorkerSettingsMap(env, userLogin);
  const d1Settings = resolveSupraSetSettings(env);
  const autopilotDeps = { env, audit };
  const runtime = createWorkerScheduledRuntime(env);
  return handleBrokerOrderRoutes(
    normalizedRequest,
    new URL(normalizedRequest.url),
    subPath,
    userLogin,
    {
      env,
      audit,
      readSettingRaw: (key: string) => settingsMap.get(key) ?? null,
      readSettingRawD1: d1Settings
        ? (key: string) => readLoginSetting(d1Settings, userLogin, key)
        : undefined,
      evaluateAndRecordAutopilotVerdict: (params: never) =>
        evaluateAndRecordAutopilotVerdict(
          undefined,
          undefined,
          autopilotDeps,
          AUTOPILOT_STATE_KEY,
          params,
        ),
      getAutopilotState: () =>
        getAutopilotState(undefined, undefined, autopilotDeps, AUTOPILOT_STATE_KEY),
      incrementAutopilotOrdersToday: () =>
        incrementAutopilotOrdersToday(undefined, undefined, autopilotDeps, AUTOPILOT_STATE_KEY),
      schedule: (when: number, callback: string, payload: unknown) =>
        runtime.schedule(when, callback, payload),
      cancelSchedule: (id: string) => runtime.cancelSchedule(id),
    } as never,
  );
}
