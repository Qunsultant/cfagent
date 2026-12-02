/**
 * Issue #6921 — enrichment routes as explicit Worker routes.
 *
 * GET /api/enrichment/status and POST /api/enrichment/killswitch
 * 404'd in production: the handler lives in the Orchestrator DO
 * route chain (src/server/routes/handlers/enrichment.ts) and zero-API-in-DO
 * routing (#6858) fails unmatched /api/* closed in the Worker.
 *
 * The enrichment store is DO-resident (SqlEnrichmentStore on DO
 * SQLite) and no D1 enrichment adapter exists, so the handler
 * cannot execute statelessly in the Worker today. The Worker
 * therefore declares all six enrichment routes explicitly (#6924 —
 * no catch-all, no prefix wildcard) and dispatches the
 * authenticated request to the existing handler unchanged: routing
 * only, every handler gate (verified login on every path, login
 * as audit actor, killswitch state "halted"|"clear") preserved
 * exactly. Moving the store to D1 is the #6609 estate's work; when
 * it lands, this dispatch is replaced by in-Worker execution
 * behind the same explicit routes.
 */
import type { Env } from "../../types";
import { actorGateway } from "../../services/cloudflareActorGateway";
import { authenticateWorkerApiRequest } from "./workerApiDispatch";

/**
 * Explicit routes only (#6924): this module answers exactly these
 * method+path pairs; anything else returns null and fails closed
 * by name in the core router. `/runs/:id` is an explicit
 * parameterized route — one non-empty id segment, never a prefix
 * wildcard.
 */
export const ENRICHMENT_ROUTES = [
  { method: "GET", path: "/api/enrichment/status" },
  { method: "GET", path: "/api/enrichment/runs" },
  { method: "GET", path: "/api/enrichment/runs/:id" },
  { method: "POST", path: "/api/enrichment/run" },
  { method: "POST", path: "/api/enrichment/killswitch" },
  { method: "GET", path: "/api/enrichment/calibration" },
] as const;

function matchEnrichmentRoute(
  method: string,
  path: string,
): (typeof ENRICHMENT_ROUTES)[number] | null {
  return (
    ENRICHMENT_ROUTES.find((route) => {
      if (route.method !== method) return false;
      if (!route.path.includes(":")) return route.path === path;
      const routeSegments = route.path.split("/");
      const pathSegments = path.split("/");
      if (routeSegments.length !== pathSegments.length) return false;
      return routeSegments.every(
        (segment, index) =>
          segment.startsWith(":")
            ? pathSegments[index].length > 0
            : segment === pathSegments[index],
      );
    }) ?? null
  );
}

export async function handleEnrichmentWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
): Promise<Response | null> {
  const route = matchEnrichmentRoute(request.method, path);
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
