/**
 * Unified OpenAPIHono Auth & Public OAuth routes
 * (Domain #4 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { publicClientMetadataDocument } from "@supra/sec/identity/publicOAuth";
import { handleAuthLoginRoutes } from "../../../server/routes/auth";
import type { Env } from "../../../types";
import {
  AuthProviderParamsSchema,
  ETradeAuthStatusResponseSchema,
  ETradeCallbackQuerySchema,
  ETradeDiagnosticsQuerySchema,
  ETradeDiagnosticsResponseSchema,
  ETradeRenewResponseSchema,
  ETradeRequestTokenResponseSchema,
  ETradeRevokeResponseSchema,
  ETradeStartQuerySchema,
  ETradeVerifierBodySchema,
  ETradeVerifierResponseSchema,
  PassthroughResponseSchema,
  PublicCallbackQuerySchema,
  PublicClientMetadataResponseSchema,
  PublicConnectBodySchema,
  PublicConnectResponseSchema,
  PublicConnectionStatusResponseSchema,
  PublicDisconnectResponseSchema,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";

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
  // body to document. /api/public/callback has no handler branch
  // anywhere (bridge 404), so it is passthrough too. Query/params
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
    { method: "get", path: "/login", summary: "Render interactive login page", handler: wrapAuthLogin, responseSchema: PassthroughResponseSchema },
    { method: "get", path: "/auth/logout", summary: "Clear authenticated session", handler: wrapAuthLogin, responseSchema: PassthroughResponseSchema },
    { method: "post", path: "/auth/logout", summary: "Clear authenticated session", handler: wrapAuthLogin, responseSchema: PassthroughResponseSchema },
    { method: "get", path: "/auth/login/{provider}", summary: "Begin OIDC/OAuth provider login flow", handler: wrapAuthLogin, requestParams: AuthProviderParamsSchema, responseSchema: PassthroughResponseSchema },
    { method: "get", path: "/auth/callback/{provider}", summary: "Complete OIDC/OAuth provider callback", handler: wrapAuthLogin, requestParams: AuthProviderParamsSchema, responseSchema: PassthroughResponseSchema },
    { method: "post", path: "/api/public/connect", summary: "Connect public API provider", handler: wrapAuthLogin, requestBody: PublicConnectBodySchema, responseSchema: PublicConnectResponseSchema },
    { method: "get", path: "/api/public/callback", summary: "Complete public OAuth PKCE callback", handler: wrapAuthLogin, responseSchema: PassthroughResponseSchema },
    { method: "get", path: "/api/public/status", summary: "Read public provider connection status", handler: wrapAuthLogin, responseSchema: PublicConnectionStatusResponseSchema },
    { method: "post", path: "/api/public/disconnect", summary: "Disconnect public provider", handler: wrapAuthLogin, responseSchema: PublicDisconnectResponseSchema },
    { method: "get", path: "/auth/public/start", summary: "Begin public OAuth PKCE flow", handler: wrapAuthLogin, responseSchema: PassthroughResponseSchema },
    { method: "get", path: "/auth/public/callback", summary: "Complete public OAuth PKCE browser callback", handler: wrapAuthLogin, requestQuery: PublicCallbackQuerySchema, responseSchema: PassthroughResponseSchema },
    { method: "get", path: "/auth/etrade/start", summary: "Begin E*TRADE OAuth flow", handler: wrapAuthLogin, requestQuery: ETradeStartQuerySchema, responseSchema: ETradeRequestTokenResponseSchema },
    { method: "get", path: "/auth/etrade/callback", summary: "Complete E*TRADE OAuth callback", handler: wrapAuthLogin, requestQuery: ETradeCallbackQuerySchema, responseSchema: PassthroughResponseSchema },
    { method: "get", path: "/api/etrade/oauth/start", summary: "Begin E*TRADE OAuth flow (API)", handler: wrapAuthLogin, requestQuery: ETradeStartQuerySchema, responseSchema: ETradeRequestTokenResponseSchema },
    { method: "get", path: "/api/etrade/oauth/status", summary: "Read E*TRADE OAuth connection status", handler: wrapAuthLogin, responseSchema: ETradeAuthStatusResponseSchema },
    { method: "get", path: "/api/etrade/diagnostics", summary: "Inspect E*TRADE OAuth connectivity diagnostics", handler: wrapAuthLogin, requestQuery: ETradeDiagnosticsQuerySchema, responseSchema: ETradeDiagnosticsResponseSchema },
    { method: "post", path: "/api/etrade/oauth/verifier", summary: "Submit E*TRADE OAuth verifier code", handler: wrapAuthLogin, requestBody: ETradeVerifierBodySchema, responseSchema: ETradeVerifierResponseSchema },
    { method: "post", path: "/api/etrade/oauth/renew", summary: "Renew E*TRADE OAuth access token", handler: wrapAuthLogin, responseSchema: ETradeRenewResponseSchema },
    { method: "post", path: "/api/etrade/oauth/revoke", summary: "Revoke E*TRADE OAuth session token", handler: wrapAuthLogin, responseSchema: ETradeRevokeResponseSchema },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG });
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
