/**
 * Unified OpenAPIHono Privacy, User & Personal routes
 * (Domain #10 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { handleContractApiRoutes } from "../../honoAdapter";
import { getAllFeatureFlags } from "../../../config/featureFlags";
import { createIngressThrottle } from "../../ingress";
import { requireAuth } from "../../../server/auth";
import { handleAuthMeRoutes } from "../../../server/routes/auth";
import { handleMessagingSagaRoutes } from "../../../server/routes/messaging";
import { handleOpsAuditWorkerRoutes } from "../../../server/routes/opsAuditWorkerApi";
import { handlePrivacyRoutes } from "../../../server/routes/privacy";
import type { Env } from "../../../types";
import {
  GenericDomainRecordSchema,
  GenericDomainRequestSchema,
  ROUTE_SCHEMAS,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

const TAG = "Privacy, user & personal";

const wrapPrivacy: DomainHandlerFn = (req, env, url, path) =>
  handlePrivacyRoutes(req, env, url, path);

const wrapMe: DomainHandlerFn = (req, env, _url, path) =>
  handleContractApiRoutes(req, env, path);

const wrapUserEmail: DomainHandlerFn = (req, env, url, path) =>
  handleAuthMeRoutes(req, env, url, path);

const wrapFeatures: DomainHandlerFn = async (req, env) => {
  const session = await requireAuth(req, env).catch(() => null);
  const features = await getAllFeatureFlags(env, { userLogin: session?.githubLogin });
  return Response.json({ features });
};

const wrapQaMemory: DomainHandlerFn = (req, env, url, path) =>
  handleMessagingSagaRoutes(req, env, url, path, createIngressThrottle(req));

export function registerPrivacyUserRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post" | "put";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestBody?: z.ZodTypeAny;
    responseSchema?: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/api/me",
      summary: "Current session identity",
      handler: wrapMe,
      responseSchema: ROUTE_SCHEMAS.MeResponse as unknown as z.ZodTypeAny,
    },
    { method: "get", path: "/api/features", summary: "List evaluated feature flags", handler: wrapFeatures },
    { method: "get", path: "/api/user/email-destination", summary: "Read email delivery destination", handler: wrapUserEmail },
    { method: "post", path: "/api/user/email-destination", summary: "Update email delivery destination", handler: wrapUserEmail, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/privacy/status", summary: "Read privacy & consent status", handler: wrapPrivacy },
    { method: "get", path: "/api/privacy/preferences", summary: "Read privacy preferences", handler: wrapPrivacy },
    { method: "post", path: "/api/privacy/preferences", summary: "Update privacy preferences", handler: wrapPrivacy, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/privacy/export", summary: "Request GDPR/CCPA user data export", handler: wrapPrivacy },
    { method: "post", path: "/api/privacy/erasure", summary: "Request GDPR/CCPA account erasure", handler: wrapPrivacy },
    { method: "post", path: "/api/qa/investigate", summary: "Run supervised QA diagnostic query", handler: wrapQaMemory, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/memory/search", summary: "Search semantic user memory", handler: wrapQaMemory, requestBody: GenericDomainRequestSchema },
    {
      method: "get",
      path: "/api/memory",
      summary: "List stored semantic memory entries",
      handler: (req, env, url, path) => handleOpsAuditWorkerRoutes(req, env, url, path),
    },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: r.responseSchema ?? GenericDomainRecordSchema });
  }
}

const privacyUserApp = createDomainOpenApiApp();
registerPrivacyUserRoutes(privacyUserApp);

export async function handleUnifiedPrivacyUserRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(privacyUserApp, request, env, ctx);
}
