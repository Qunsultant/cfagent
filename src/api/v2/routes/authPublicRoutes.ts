/**
 * Unified OpenAPIHono Auth & Public OAuth routes
 * (Domain #4 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { publicClientMetadataDocument } from "../../../security/publicOAuth";
import { handleAuthLoginRoutes } from "../../../server/routes/auth";
import type { Env } from "../../../types";
import { GenericDomainRecordSchema, GenericDomainRequestSchema } from "../domainSchemas";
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
  const routes: Array<{
    method: "get" | "post" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestBody?: z.ZodTypeAny;
  }> = [
    {
      method: "get",
      path: "/.well-known/oauth-client-id-metadata-document",
      summary: "RFC Client ID Metadata Document for public OAuth resource clients",
      handler: wrapPublicMetadata,
    },
    { method: "get", path: "/login", summary: "Render interactive login page", handler: wrapAuthLogin },
    { method: "get", path: "/auth/logout", summary: "Clear authenticated session", handler: wrapAuthLogin },
    { method: "post", path: "/auth/logout", summary: "Clear authenticated session", handler: wrapAuthLogin },
    { method: "get", path: "/auth/login/{provider}", summary: "Begin OIDC/OAuth provider login flow", handler: wrapAuthLogin },
    { method: "get", path: "/auth/callback/{provider}", summary: "Complete OIDC/OAuth provider callback", handler: wrapAuthLogin },
    { method: "post", path: "/api/public/connect", summary: "Connect public API provider", handler: wrapAuthLogin, requestBody: GenericDomainRequestSchema },
    { method: "get", path: "/api/public/callback", summary: "Complete public OAuth PKCE callback", handler: wrapAuthLogin },
    { method: "get", path: "/api/public/status", summary: "Read public provider connection status", handler: wrapAuthLogin },
    { method: "post", path: "/api/public/disconnect", summary: "Disconnect public provider", handler: wrapAuthLogin },
    { method: "get", path: "/auth/public/start", summary: "Begin public OAuth PKCE flow", handler: wrapAuthLogin },
    { method: "get", path: "/auth/public/callback", summary: "Complete public OAuth PKCE browser callback", handler: wrapAuthLogin },
    { method: "get", path: "/auth/etrade/start", summary: "Begin E*TRADE OAuth flow", handler: wrapAuthLogin },
    { method: "get", path: "/auth/etrade/callback", summary: "Complete E*TRADE OAuth callback", handler: wrapAuthLogin },
    { method: "get", path: "/api/etrade/oauth/start", summary: "Begin E*TRADE OAuth flow (API)", handler: wrapAuthLogin },
    { method: "get", path: "/api/etrade/oauth/status", summary: "Read E*TRADE OAuth connection status", handler: wrapAuthLogin },
    { method: "get", path: "/api/etrade/diagnostics", summary: "Inspect E*TRADE OAuth connectivity diagnostics", handler: wrapAuthLogin },
    { method: "post", path: "/api/etrade/oauth/verifier", summary: "Submit E*TRADE OAuth verifier code", handler: wrapAuthLogin, requestBody: GenericDomainRequestSchema },
    { method: "post", path: "/api/etrade/oauth/renew", summary: "Renew E*TRADE OAuth access token", handler: wrapAuthLogin },
    { method: "post", path: "/api/etrade/oauth/revoke", summary: "Revoke E*TRADE OAuth session token", handler: wrapAuthLogin },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: GenericDomainRecordSchema });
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
