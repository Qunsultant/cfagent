/**
 * SecHub standalone Worker entry (#7781, SupraSec extraction PR 3).
 *
 * The independently deployable security platform: this entry serves
 * ONLY the existing SupraSec doors — browser auth (`/login`,
 * `/auth/*`, `/.well-known/oauth-client-id-metadata-document`),
 * security JSON (`/api/v2/sec/*`: iaaa, pdp/pep/pip, api-keys,
 * admin/service-user, public, broker oauth, governance, door,
 * idp-profile), identity (`/api/v2/me`, `/api/v2/tokens/*`,
 * `/api/v2/auth/oauth/*`), the internal session-resolve door the
 * SupraHub client port calls, and `/healthz`. Everything else is
 * 404. No new capability and no new library: the same doors code
 * SupraHub dispatches in-process, composed alone.
 *
 * Zero Durable Object exports and zero DO bindings
 * (`wrangler.sechub.jsonc` declares only its own D1, `sechubdb`,
 * bound as AGENT_DB so the existing doors read/write it unchanged).
 * Deterministic only: no agent class, no chat/turn logic.
 *
 * Trust boundary: when SECHUB_INTERNAL_TOKEN is configured, every
 * non-health request must present it as `x-sechub-internal-token`
 * (the SupraHub proxy injects it; direct callers without it are
 * refused 403, fail-closed). The session-resolve door is
 * internal-only and refuses 503 when no token is configured at
 * all. Browser CSRF protection mirrors the SupraHub ingress gate
 * (#7387): Hono `csrf`, cookie-authenticated requests only,
 * `/auth/*` exempt (OAuth state covers the callback leg).
 */
import { Hono, type MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { secureHeaders } from "hono/secure-headers";
import { getV2FoundationConfig } from "./config/v2Config";
import { registerServerPortBuilders } from "./data/registerServerPortBuilders";
import { aspectTransactionRunner } from "./data/transactionRunner";
import { registerTransactionRunner   } from "@supra/tap/data/core/transactionRunnerProvider";
import type { Env } from "./types";
import { createUnifiedOpenApiHono } from "./api/v2/openApiFactory";
import { establishApiRequestContext } from "@supra/sec/doors/apiRequestContext";
import { handleUnifiedAuthPublicRoutes } from "@supra/sec/doors/authPublicRoutes";
import {
  attachV2CallerMiddleware,
  type V2HonoEnv,
} from "@supra/sec/doors/callerMiddleware";
import { handleUnifiedIaaaRoutes } from "@supra/sec/doors/iaaaRoutes";
import { registerV2IdentityRoutes } from "@supra/sec/doors/identityRoutes";
import { registerV2OAuthRoutes } from "@supra/sec/doors/oauthRoutes";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import { registerV2SupraSecRoutes } from "@supra/sec/doors/securitySettingsRoutes";
import { withErrorBoundary } from "@supra/sec/doors/workerErrorBoundary";
import { COOKIE_NAME } from "@supra/sec";
import { sechubInternalTokenMatches } from "@supra/sec/doors/sechubClient";

// Same server-only registrations the SupraHub entry performs, so
// doors that resolve data/transaction ports behave identically.
registerServerPortBuilders();
registerTransactionRunner(aspectTransactionRunner);

/** Paths the standalone SecHub serves; everything else 404s. */
export const SECHUB_SERVED_PREFIXES = [
  "/login",
  "/auth/",
  "/.well-known/oauth-client-id-metadata-document",
  "/api/v2/sec/",
  "/api/v2/me",
  "/api/v2/tokens/",
  "/api/v2/auth/",
] as const;

export function isSechubServedPath(path: string): boolean {
  return SECHUB_SERVED_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix),
  );
}

function refuse(status: number, code: string): Response {
  return Response.json({ ok: false, code, error: code }, { status });
}

function configuredInternalToken(env: Env): string | undefined {
  const raw = (env as unknown as Record<string, unknown>)
    .SECHUB_INTERNAL_TOKEN;
  return typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
}

/**
 * Internal session-resolve door (POST /api/v2/sec/session/resolve):
 * the SupraHub client port forwards the caller's cookie/authorization
 * and receives the resolved caller identity — session state itself
 * never leaves SecHub's own D1. Unauthenticated is a 200 with
 * `authenticated: false` (a verdict, not an error); the caller
 * decides the refusal.
 */
async function handleSessionResolve(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method !== "POST") return refuse(405, "method_not_allowed");
  let body: { cookie?: unknown; authorization?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return refuse(400, "invalid_request");
  }
  const headers = new Headers();
  if (typeof body.cookie === "string" && body.cookie) {
    headers.set("cookie", body.cookie);
  }
  if (typeof body.authorization === "string" && body.authorization) {
    headers.set("authorization", body.authorization);
  }
  // #8463: carry the already-validated internal token so session
  // resolution stays on the authority side (local sechubdb) instead
  // of recursing through the standalone remote verdict.
  const internalToken = request.headers.get("x-sechub-internal-token");
  if (internalToken) headers.set("x-sechub-internal-token", internalToken);
  const synthetic = new Request(new URL("/api/v2/sec/session/resolve", request.url), {
    method: "GET",
    headers,
  });
  const caller = await resolveApiCaller(synthetic, env).catch(() => null);
  if (!caller) {
    return Response.json({
      ok: true,
      authenticated: false,
      userLogin: null,
      principalKind: null,
      sessionId: null,
      session: null,
    });
  }
  const s = caller.session;
  return Response.json({
    ok: true,
    authenticated: true,
    userLogin: caller.userLogin,
    principalKind: caller.principalKind,
    sessionId: caller.sessionId ?? null,
    session: s
      ? {
          githubLogin: s.githubLogin,
          githubName: s.githubName,
          githubAvatar: s.githubAvatar,
          // #8463: carry the real SessionData fields verbatim so
          // SupraHub maps the verdict without inventing values.
          createdAt: s.createdAt,
          ...(s.firstCreatedAt !== undefined ? { firstCreatedAt: s.firstCreatedAt } : {}),
          ...(s.internalUserId ? { internalUserId: s.internalUserId } : {}),
          ...(s.providerIssuer ? { providerIssuer: s.providerIssuer } : {}),
          ...(s.providerSubject ? { providerSubject: s.providerSubject } : {}),
          ...(s.authTimeMs ? { authTimeMs: s.authTimeMs } : {}),
          ...(s.lastActivityMs !== undefined ? { lastActivityMs: s.lastActivityMs } : {}),
          ...(s.sessionVersion !== undefined ? { sessionVersion: s.sessionVersion } : {}),
        }
      : null,
  });
}

/**
 * The v2-JSON slice of the doors: security settings, identity, and
 * OAuth-start route registrations on one OpenAPIHono app with the
 * same caller middleware SupraHub's v2 app uses. Built once.
 */
function createSechubV2App() {
  const cfg = getV2FoundationConfig();
  const app = createUnifiedOpenApiHono<V2HonoEnv>({
    notFoundCode: "route_not_found",
    notFoundPrefix: "No SecHub route",
  });
  app.use("*", secureHeaders());
  app.use(
    "*",
    cors({
      origin: (origin) => {
        if (!origin) return undefined;
        if (
          cfg.corsAllowedOrigins.includes(origin) ||
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
        ) {
          return origin;
        }
        return undefined;
      },
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-API-Key"],
      credentials: true,
    }),
  );
  app.use("*", attachV2CallerMiddleware);
  registerV2SupraSecRoutes(app);
  registerV2IdentityRoutes(app);
  registerV2OAuthRoutes(app);
  return app;
}

const sechubV2App = createSechubV2App();

const V2_APP_PREFIXES = [
  "/api/v2/sec/",
  "/api/v2/me",
  "/api/v2/tokens/",
  "/api/v2/auth/",
] as const;

async function dispatchSechub(
  request: Request,
  env: Env,
  ctx?: ExecutionContext,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/healthz") {
    return Response.json({
      ok: true,
      service: "sechub",
      mode: "standalone",
      d1Bound: Boolean((env as unknown as Record<string, unknown>).AGENT_DB),
    });
  }
  if (!isSechubServedPath(path)) return refuse(404, "route_not_found");

  // Internal-token gate, fail-closed when configured. The
  // session-resolve door additionally refuses when unconfigured:
  // it must never answer an unauthenticated internal caller.
  const expected = configuredInternalToken(env);
  if (path === "/api/v2/sec/session/resolve" && !expected) {
    return refuse(503, "SECHUB_UNCONFIGURED");
  }
  if (
    expected &&
    !sechubInternalTokenMatches(request.headers.get("x-sechub-internal-token"), expected)
  ) {
    return refuse(403, "SECHUB_INTERNAL_TOKEN_REQUIRED");
  }
  if (path === "/api/v2/sec/session/resolve") {
    return handleSessionResolve(request, env);
  }

  // Same request execution-context establishment as SupraHub ingress.
  const { refusal } = await establishApiRequestContext(request, env);
  if (refusal) return refusal;

  const authPublic = await handleUnifiedAuthPublicRoutes(
    request,
    env,
    url,
    path,
    ctx,
  );
  if (authPublic) return authPublic;

  const iaaa = await handleUnifiedIaaaRoutes(request, env, url, path, ctx);
  if (iaaa) return iaaa;

  if (V2_APP_PREFIXES.some((p) => path === p || path.startsWith(p))) {
    return sechubV2App.fetch(request, env, ctx);
  }
  return refuse(404, "route_not_found");
}

/**
 * CSRF gate mirroring the SupraHub ingress contract (#7387): only
 * cookie-authenticated requests are gated; `/auth/*` is exempt.
 * Applied here because proxied requests bypass SupraHub's ingress.
 */
function sechubCsrfMiddleware(): MiddlewareHandler {
  const cfg = getV2FoundationConfig();
  const gate = csrf({
    origin: (origin) =>
      cfg.corsAllowedOrigins.includes(origin) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin),
  });
  return async (c, next) => {
    if (c.req.path.startsWith("/auth/")) return next();
    const cookie = c.req.header("cookie") ?? "";
    const hasSession = cookie
      .split(";")
      .some((part) => part.trim().startsWith(`${COOKIE_NAME}=`));
    if (!hasSession) return next();
    return gate(c, next);
  };
}

const sechubApp = new Hono<{ Bindings: Env }>();
sechubApp.use("*", sechubCsrfMiddleware());
sechubApp.all("*", async (c) => {
  let executionCtx: ExecutionContext | undefined;
  try {
    executionCtx = c.executionCtx as unknown as ExecutionContext;
  } catch {
    executionCtx = undefined;
  }
  return dispatchSechub(c.req.raw, c.env, executionCtx);
});

export default {
  fetch: withErrorBoundary(
    async (request: Request, env: Env, ctx?: ExecutionContext) =>
      sechubApp.fetch(request, env, ctx),
  ),
} satisfies ExportedHandler<Env>;
