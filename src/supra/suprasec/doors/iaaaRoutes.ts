/**
 * Unified OpenAPIHono Access & Identity (IAAA) & Governance routes
 * (Domain #3 of docs/architecture/domains/application/api-domains.md).
 *
 * #7877 registry completion: this registrar no longer hand-lists
 * routes. Every /api/v2/sec/* operation with registrar "iaaa"
 * (doors/routeOperations.ts) generates its route here — derived
 * path, CFO-standard api_sec_* OpenAPI operationId, the exact
 * request/response schemas the hand table carried (auth-first
 * .partial() bodies: each handler authenticates first and
 * enforces presence with its own statuses/messages) — plus the
 * two named-excluded deprecated role-grants aliases (#6165),
 * which keep serving with no operation/MCP tool. Handlers are
 * the same direct in-process door handlers as before; auth,
 * statuses, and envelopes are byte-identical.
 */
import { OpenAPIHono } from "@hono/zod-openapi";
import type { Env } from "../../../types";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHonoEnv,
} from "../../../api/v2/routes/domainBridge";
import {
  SUPRASEC_DOOR_OPERATIONS,
  SUPRASEC_EXCLUDED_SEC_ROUTES,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
  type SupraSecOperation,
} from "./operations";
import { supraSecDoorHandlerFor } from "./operationHandlers";

const TAG = "Access & identity";

function registerOperation(
  app: OpenAPIHono<DomainHonoEnv>,
  op: SupraSecOperation,
  operationId: string | undefined,
): void {
  registerBridgedDomainRoute(app, {
    method: op.method,
    path: deriveSupraSecApiPath(op.name),
    ...(operationId ? { operationId } : {}),
    tag: TAG,
    summary: op.description,
    handler: supraSecDoorHandlerFor(op.handlerRef!),
    ...(op.apiRequest?.params
      ? { requestParams: op.apiRequest.params }
      : {}),
    ...(op.apiRequest?.query ? { requestQuery: op.apiRequest.query } : {}),
    ...(op.apiRequest?.body ? { requestBody: op.apiRequest.body } : {}),
    responseSchema: op.outputSchema,
  });
}

export function registerIaaaRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  for (const op of SUPRASEC_DOOR_OPERATIONS) {
    if (op.registrar !== "iaaa") continue;
    registerOperation(app, op, deriveSupraSecApiName(op.name));
  }
  for (const excluded of SUPRASEC_EXCLUDED_SEC_ROUTES) {
    if (excluded.operation.registrar !== "iaaa") continue;
    registerOperation(app, excluded.operation, undefined);
  }
}

const iaaaApp = createDomainOpenApiApp();
registerIaaaRoutes(iaaaApp);

export async function handleUnifiedIaaaRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(iaaaApp, request, env, ctx);
}
