/**
 * Unified OpenAPIHono Saga & Metering routes
 * (Domain #8 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono } from "@hono/zod-openapi";
import { createIngressThrottle } from "../../ingress";
import { handleMessagingSagaRoutes } from "../../../server/routes/messaging";
import type { Env } from "../../../types";
import { GenericDomainRecordSchema } from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "Saga (paid screener-to-trade)";

const wrapSaga: DomainHandlerFn = (req, env, url, path) =>
  handleMessagingSagaRoutes(req, env, url, path, createIngressThrottle(req));

export function registerSagaRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes = [
    { method: "get" as const, path: "/api/saga/journey-gates", summary: "Read saga journey payment/readiness gates", handler: wrapSaga },
    { method: "get" as const, path: "/api/saga/journey-decision", summary: "Evaluate saga journey gate decision", handler: wrapSaga },
    { method: "get" as const, path: "/api/saga/start", summary: "Start paid screener-to-trade saga", handler: wrapSaga },
    { method: "post" as const, path: "/api/saga/start", summary: "Start paid screener-to-trade saga", handler: wrapSaga },
    { method: "get" as const, path: "/api/saga/{id}/status", summary: "Read saga run status", handler: wrapSaga },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: GenericDomainRecordSchema });
  }
}

const sagaApp = createDomainOpenApiApp();
registerSagaRoutes(sagaApp);

export async function handleUnifiedSagaRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(sagaApp, request, env, ctx);
}
