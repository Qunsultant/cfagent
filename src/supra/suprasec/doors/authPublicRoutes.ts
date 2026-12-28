/**
 * Unified OpenAPIHono Auth & Public OAuth routes
 * (Domain #4 of docs/architecture/domains/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { publicClientMetadataDocument } from "@supra/sec/identity/publicOAuth";
import { handleAuthLoginRoutes } from "./authHandlers";
import type { Env } from "../../../types";
import {
  AuthProviderParamsSchema,
  ETradeCallbackQuerySchema,
  ETradeDiagnosticsQuerySchema,
  ETradeDiagnosticsResponseSchema,
  ETradeRequestTokenResponseSchema,
  ETradeStartQuerySchema,
  PassthroughResponseSchema,
  PublicCallbackQuerySchema,
  PublicClientMetadataResponseSchema,
} from "../../../api/v2/domainSchemas";
import {
  SUPRASEC_DOOR_OPERATIONS,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
} from "./operations";
import { supraSecDoorHandlerFor } from "./operationHandlers";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "../../../api/v2/routes/domainBridge";

const TAG = "Auth & public";

const wrapAuthLogin: DomainHandlerFn = (req, env, url, path) =>
  handleAuthLoginRoutes(req, env, url, path);

const wrapPublicMetadata: DomainHandlerFn = async (req) =>
  new Response(JSON.stringify(publicClientMetadataDocument(new URL(req.url).origin)), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });

export function registerAuthPublicRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  // #7388 slice 1: strict per-field schemas. Redirect / HTML routes
  // (login page, provider login/callback, logout, public/etrade
  // callbacks, public start) carry the passthrough response — no JSON
  // body to document. Query/params
  // schemas document the inputs the handlers actually read.
  const routes: Array<{
    method: "get" | "post" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestParams?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/.well-known/oauth-client-id-metadata-document",
      summary: "RFC Client ID Metadata Document for public OAuth resource clients",
      handler: wrapPublicMetadata,
      responseSchema: PublicClientMetadataResponseSchema,
    },
    {
      method: "post",
      path: "/api/auth/dev-seed",
      summary: "Seed local development test account session",
      handler: wrapAuthLogin,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/login",
      summary: "Render interactive login page",
      handler: wrapAuthLogin,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/auth/logout",
      summary: "Clear authenticated session",
      handler: wrapAuthLogin,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/auth/logout",
      summary: "Clear authenticated session",
      handler: wrapAuthLogin,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/auth/login/{provider}",
      summary: "Begin OIDC/OAuth provider login flow",
      handler: wrapAuthLogin,
      requestParams: AuthProviderParamsSchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/auth/callback/{provider}",
      summary: "Complete OIDC/OAuth provider callback",
      handler: wrapAuthLogin,
      requestParams: AuthProviderParamsSchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/auth/public/start",
      summary: "Begin public OAuth PKCE flow",
      handler: wrapAuthLogin,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/auth/public/callback",
      summary: "Complete public OAuth PKCE browser callback",
      handler: wrapAuthLogin,
      requestQuery: PublicCallbackQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/auth/etrade/start",
      summary: "Begin E*TRADE OAuth flow",
      handler: wrapAuthLogin,
      requestQuery: ETradeStartQuerySchema,
      responseSchema: ETradeRequestTokenResponseSchema,
    },
    {
      method: "get",
      path: "/auth/etrade/callback",
      summary: "Complete E*TRADE OAuth callback",
      handler: wrapAuthLogin,
      requestQuery: ETradeCallbackQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/etrade/diagnostics",
      summary: "Inspect E*TRADE OAuth connectivity diagnostics",
      handler: wrapAuthLogin,
      requestQuery: ETradeDiagnosticsQuerySchema,
      responseSchema: ETradeDiagnosticsResponseSchema,
    },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG });
  }
  // #7877: /api/v2/sec/* public/etrade operations generate from
  // the registry (derived path + api_sec_* operationId, same
  // schemas/handler as the hand table carried). Browser and
  // callback paths above stay canonical hand-listed routes —
  // they are not /api/v2/sec/* operations.
  for (const op of SUPRASEC_DOOR_OPERATIONS) {
    if (op.registrar !== "auth-public") continue;
    registerBridgedDomainRoute(app, {
      method: op.method,
      path: deriveSupraSecApiPath(op.name),
      operationId: deriveSupraSecApiName(op.name),
      tag: TAG,
      summary: op.description,
      handler: supraSecDoorHandlerFor(op.handlerRef!),
      ...(op.apiRequest?.params ? { requestParams: op.apiRequest.params } : {}),
      ...(op.apiRequest?.query ? { requestQuery: op.apiRequest.query } : {}),
      ...(op.apiRequest?.body ? { requestBody: op.apiRequest.body } : {}),
      responseSchema: op.outputSchema,
    });
  }
}

const authPublicApp = createDomainOpenApiApp();
registerAuthPublicRoutes(authPublicApp);

export async function handleUnifiedAuthPublicRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(authPublicApp, request, env, ctx);
}
