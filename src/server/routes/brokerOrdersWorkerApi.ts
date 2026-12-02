/**
 * Issue #6920 — broker order routes as explicit Worker routes.
 *
 * POST /api/broker/order/preview|execute|cancel 404'd in production:
 * the handler lives in the Orchestrator DO route chain
 * (src/server/routes/handlers/brokerOrders.ts) and zero-API-in-DO routing
 * (#6858) fails unmatched /api/* closed in the Worker.
 *
 * Order drafts are DO-resident execution state (mas_trades via the
 * sync ORM trades port, ADR D-0) and no D1 trades adapter exists, so
 * the handler cannot execute statelessly in the Worker today. The
 * Worker therefore declares these three routes explicitly (#6924 —
 * no catch-all, no wildcard) and dispatches the authenticated
 * request to the existing handler unchanged: routing only, every
 * money-path gate (session identity, account binding, HITL execute
 * gate, autopilot envelope) preserved exactly. Moving draft state
 * to D1 is the #6609 estate's work; when it lands, this dispatch is
 * replaced by in-Worker execution behind the same explicit routes.
 */
import type { Env } from "../../types";
import { actorGateway } from "../../services/cloudflareActorGateway";
import { authenticateWorkerApiRequest } from "./workerApiDispatch";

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
    BROKER_ORDER_ROUTES.find(
      (route) => route.method === method && route.path === path,
    ) ?? null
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

  // The normalized request carries the server-set session identity
  // (x-user-login / x-principal-kind); the DO handler reads identity
  // from those headers exactly as it did behind the old forwarder.
  return actorGateway.dispatch(
    env.ORCHESTRATOR_AGENT,
    auth.userLogin,
    auth.normalizedRequest,
  );
}
