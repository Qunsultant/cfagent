/**
 * Unified OpenAPIHono Privacy, User & Personal routes
 * (Domain #10 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 *
 * #7388 slice 3: every route carries strict per-field z.object
 * schemas (src/api/v2/domainSchemas.ts), derived from the handlers.
 * Auth-first rule (slice 1): route schemas document field
 * names/types but do NOT enforce presence — presence stays with
 * the handler, so POST bodies whose handler 400s a missing field
 * with its own message are `.partial()` at the route site.
 *
 * Verified correction in this slice: POST /api/privacy/export was
 * a dead declaration — the handler (src/privacy/privacyRoutes.ts
 * handlePrivacyExportRoute) gates to GET only and 405s any other
 * method, and no POST export branch exists anywhere in src/server.
 * The route is declared GET, the method the handler serves.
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
import { ROUTE_SCHEMAS } from "../domainSchemas";
import {
  EmailDestinationBodySchema,
  EmailDestinationResponseSchema,
  FeaturesResponseSchema,
  MemoryListQuerySchema,
  MemoryListResponseSchema,
  MemorySearchBodySchema,
  MemorySearchResponseSchema,
  PrivacyErasureResponseSchema,
  PrivacyExportResponseSchema,
  PrivacyPreferencesBodySchema,
  PrivacyPreferencesResponseSchema,
  PrivacyStatusResponseSchema,
  QaInvestigateBodySchema,
  QaInvestigateResponseSchema,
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
    method: "get" | "post" | "put" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestBody?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/api/me",
      summary: "Current session identity",
      handler: wrapMe,
      responseSchema: ROUTE_SCHEMAS.MeResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/features",
      summary: "List evaluated feature flags",
      handler: wrapFeatures,
      responseSchema: FeaturesResponseSchema,
    },
    {
      method: "get",
      path: "/api/user/email-destination",
      summary: "Read email delivery destination",
      handler: wrapUserEmail,
      responseSchema: EmailDestinationResponseSchema,
    },
    {
      method: "post",
      path: "/api/user/email-destination",
      summary: "Update email delivery destination",
      handler: wrapUserEmail,
      // Auth-first: the handler 400s an invalid/missing email with
      // its own message (src/server/routes/auth.ts).
      requestBody: EmailDestinationBodySchema.partial(),
      responseSchema: EmailDestinationResponseSchema,
    },
    {
      method: "get",
      path: "/api/privacy/status",
      summary: "Read privacy & consent status",
      handler: wrapPrivacy,
      responseSchema: PrivacyStatusResponseSchema,
    },
    {
      method: "get",
      path: "/api/privacy/preferences",
      summary: "Read privacy preferences",
      handler: wrapPrivacy,
      responseSchema: PrivacyPreferencesResponseSchema,
    },
    {
      method: "post",
      path: "/api/privacy/preferences",
      summary: "Update privacy preferences",
      handler: wrapPrivacy,
      // Both fields optional by handler semantics: only boolean
      // fields are accepted, anything absent keeps the stored value.
      requestBody: PrivacyPreferencesBodySchema,
      responseSchema: PrivacyPreferencesResponseSchema,
    },
    {
      method: "get",
      path: "/api/privacy/export",
      summary: "Export user data (GDPR/CCPA)",
      handler: wrapPrivacy,
      responseSchema: PrivacyExportResponseSchema,
    },
    {
      method: "post",
      path: "/api/privacy/erasure",
      summary: "Request GDPR/CCPA account erasure",
      handler: wrapPrivacy,
      responseSchema: PrivacyErasureResponseSchema,
    },
    {
      method: "post",
      path: "/api/qa/investigate",
      summary: "Run supervised QA diagnostic query",
      handler: wrapQaMemory,
      // Auth-first: the handler 400s a missing operation /
      // errorClass / detail with its own message
      // (src/server/routes/messaging.ts).
      requestBody: QaInvestigateBodySchema.partial(),
      responseSchema: QaInvestigateResponseSchema,
    },
    {
      method: "post",
      path: "/api/memory/search",
      summary: "Search semantic user memory",
      handler: wrapQaMemory,
      // Auth-first: the handler 400s a missing query with its own
      // message (src/server/routes/messaging.ts).
      requestBody: MemorySearchBodySchema.partial(),
      responseSchema: MemorySearchResponseSchema,
    },
    {
      method: "get",
      path: "/api/memory",
      summary: "List stored semantic memory entries",
      handler: (req, env, url, path) => handleOpsAuditWorkerRoutes(req, env, url, path),
      requestQuery: MemoryListQuerySchema,
      responseSchema: MemoryListResponseSchema,
    },
    { method: "delete", path: "/api/user/email-destination", summary: "Clear email delivery destination", handler: wrapUserEmail, responseSchema: EmailDestinationResponseSchema },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG });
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
