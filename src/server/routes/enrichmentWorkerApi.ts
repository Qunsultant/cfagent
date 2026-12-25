/**
 * Issue #6921 — enrichment routes as explicit Worker routes.
 * Issue #8559 — executed in the Worker: the enrichment store is
 * D1 (`D1EnrichmentStore`, #7530) and the handler
 * (handlers/enrichment.ts) needs only env + verified login + an
 * audit funnel, so the stub dispatch is retired. Routing and
 * every handler gate (verified login on every path, login as
 * audit actor, killswitch state "halted"|"clear") are preserved
 * exactly; the handler receives the /api-stripped sub-path it
 * always matched on.
 */
import type { Env } from "../../types";
import { handleEnrichmentRoutes } from "./handlers/enrichment";
import { authenticateWorkerApiRequest, createWorkerAuditFn } from "./workerApiDispatch";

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
      return routeSegments.every((segment, index) =>
        segment.startsWith(":") ? pathSegments[index].length > 0 : segment === pathSegments[index],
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

  const audit = createWorkerAuditFn(env, auth.userLogin);
  return handleEnrichmentRoutes(
    undefined,
    undefined,
    {
      env,
      userLogin: auth.userLogin,
      recordAudit: async (type, agent, payload) => audit(type, agent, payload),
    },
    auth.normalizedRequest,
    new URL(auth.normalizedRequest.url),
    auth.subPath,
    auth.userLogin,
  );
}
