/**
 * Unified OpenAPIHono Saga & Metering routes
 * (Domain #8 of docs/architecture/domains/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { createIngressThrottle } from "../../ingress";
import { handleMessagingSagaRoutes } from "../../../server/routes/messaging";
import type { Env } from "../../../types";
import {
  JourneyGatesResponseSchema,
  PassthroughResponseSchema,
  SagaEntryBodySchema,
  SagaStartResponseSchema,
  SagaStatusParamsSchema,
  SagaStatusResponseSchema,
  JourneyDecisionBodySchema, JourneyDecisionResponseSchema,
  MeterEventBodySchema, MeterEventResponseSchema,
} from "../domainSchemas";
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
  // #7388 slice 1: strict per-field schemas. GET journey-decision and
  // GET start are registered but the handler serves POST only (GET
  // falls through to the bridge 404), so they carry the passthrough
  // response — no JSON body to document. POST journey-decision is not
  // declared in the v2 app (served by the legacy chain); its body
  // schema lands with that route.
  const routes: Array<{
    method: "get" | "post";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestParams?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
    { method: "get", path: "/api/saga/journey-gates", summary: "Read saga journey payment/readiness gates", handler: wrapSaga, responseSchema: JourneyGatesResponseSchema },
    { method: "get", path: "/api/saga/start", summary: "Start paid screener-to-trade saga", handler: wrapSaga, responseSchema: PassthroughResponseSchema },
    { method: "post", path: "/api/saga/start", summary: "Start paid screener-to-trade saga", handler: wrapSaga, requestBody: SagaEntryBodySchema, responseSchema: SagaStartResponseSchema },
    { method: "get", path: "/api/saga/{id}/status", summary: "Read saga run status", handler: wrapSaga, requestParams: SagaStatusParamsSchema, responseSchema: SagaStatusResponseSchema },
    // #7706: POST journey-decision registered; the dead GET spelling
    // retired. Meter event is DO-internal only — declared with a
    // null handler (unmatched falls through to legacy 401/404);
    // wiring a forwarding wrap would expose trusted-body metering.
    { method: "post", path: "/api/saga/journey-decision", summary: "Answer a saga journey gate decision", handler: wrapSaga, requestBody: JourneyDecisionBodySchema.partial(), responseSchema: JourneyDecisionResponseSchema },
    { method: "post", path: "/api/meter/event", summary: "Record a saga meter usage event (internal)", handler: async () => null, requestBody: MeterEventBodySchema.partial(), responseSchema: MeterEventResponseSchema },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG });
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
