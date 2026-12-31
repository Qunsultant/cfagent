/**
 * Unified v2 composition root (#7347 / #7348 / #7349).
 *
 * ONE `OpenAPIHono` app serving:
 * - Built-in Hono middleware (`secureHeaders`, `cors`) — `csrf` is
 *   applied once by the ingress app below (one application point,
 *   #7387), not here, so every surface shares the one gate.
 * - Single auth resolution (`attachV2CallerMiddleware`)
 * - Uniform error envelope (`{ ok: false, code, error }`)
 * - Modular domain `createRoute` groups mounted cleanly via registration functions
 * - Auto-generated OpenAPI 3.1 doc (`GET /api/v2/openapi.json`) + Scalar (`GET /api/v2/docs`)
 * - Streamable HTTP MCP mount (`ALL /mcp/v2`) via `@hono/mcp`
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { Hono, type Context, type MiddlewareHandler, type Next } from "hono";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { secureHeaders } from "hono/secure-headers";
import { getV2FoundationConfig, type V2FoundationConfig } from "../../config/v2Config";
import { COOKIE_NAME } from "@supra/sec";
import { buildUnifiedV2McpCatalog, handleV2McpHonoRequest } from "../../mcps/v2/server";
import type { Env } from "../../types";
import { attachV2CallerMiddleware, type V2HonoEnv } from "@supra/sec/gateway/callerMiddleware";
import { createUnifiedOpenApiHono, mountUnifiedScalarDocs } from "./openApiFactory";
import { registerV2IdentityRoutes } from "@supra/sec/gateway/identityRoutes";
import { registerV2JobRoutes } from "./routes/jobsRoutes";
import { registerV2OAuthRoutes } from "@supra/sec/gateway/oauthRoutes";
import { registerV2SystemRoutes } from "./routes/systemRoutes";
import { registerV2SupraViaRoutes } from "./routes/supraviaRoutes";
import { registerV2SupraPubRoutes } from "./routes/suprapubRoutes";
import { registerV2SupraTikRoutes } from "./routes/supratikRoutes";
import { registerV2SupraTapRoutes } from "./routes/supratapRoutes";
import { registerV2SupraPayRoutes } from "@supra/pay";
import { registerV2SupraFloOperationRoutes } from "@supra/flo/operations";
import { registerV2SupraDocRoutes } from "@supra/doc";
import { registerV2SupraSocRoutes } from "@supra/soc";
import { registerV2SupraSetRoutes } from "./routes/suprasetRoutes";
import { registerV2SupraSetRoutes as registerV2SupraSetSettingsRoutes } from "./routes/settingsRoutes";
import { registerV2SupraSecRoutes } from "@supra/sec/gateway/securitySettingsRoutes";
import { registerV2SupraLinRoutes } from "./routes/supralinRoutes";
import { registerV2PlatformRoutes } from "./routes/platformRoutes";
import { V2ErrorSchema } from "./schemas";

export function createV2App(): OpenAPIHono<V2HonoEnv> {
  const cfg = getV2FoundationConfig();

  const app = createUnifiedOpenApiHono<V2HonoEnv>({
    // Issue #7800: SupraDoc coded outcomes, never generic invalid_request.
    validationCodeFor: (path) =>
      path.startsWith("/api/v2/supradoc/") ? "SUPRADOC_INPUT_INVALID" : "invalid_request",
    notFoundCode: "route_not_found",
    notFoundPrefix: "No v2 route",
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
      allowHeaders: ["Content-Type", "Authorization", "X-API-Key", "Mcp-Session-Id"],
      credentials: true,
    }),
  );

  // Issue #7387: no csrf application here — the ingress app below is
  // the ONE application point, so v2 routes share the gate with every
  // other surface instead of carrying a second copy of it.
  app.use("*", attachV2CallerMiddleware);

  // Register domain route modules onto the ONE OpenAPIHono app.
  registerV2SystemRoutes(app);
  registerV2SupraViaRoutes(app);
  // GET /api/v2/flo/async-jobs is generated from the SupraFlo
  // async_jobs_catalogue operation (#8141), registered below.
  registerV2SupraPubRoutes(app);
  registerV2SupraTikRoutes(app);
  registerV2SupraTapRoutes(app);
  registerV2SupraPayRoutes(app, V2ErrorSchema);
  registerV2SupraFloOperationRoutes(app, V2ErrorSchema);
  registerV2SupraSocRoutes(app, V2ErrorSchema);
  registerV2SupraDocRoutes(app);
  registerV2SupraSetRoutes(app);
  registerV2SupraSetSettingsRoutes(app);
  registerV2SupraSecRoutes(app);
  registerV2SupraLinRoutes(app);
  registerV2PlatformRoutes(app);
  registerV2IdentityRoutes(app);
  registerV2OAuthRoutes(app);
  registerV2JobRoutes(app);

  // Unified MCP catalog endpoint spanning `/mcp/v2`, `/mcp`, and `/mcp/scanner`.
  const V2McpCatalogResponseSchema = z.object({
    server: z.object({
      name: z.string(),
      title: z.string(),
      version: z.string(),
      protocolVersion: z.string(),
    }),
    tools: z.array(z.record(z.string(), z.unknown())),
    resources: z.array(z.unknown()),
    prompts: z.array(z.unknown()),
    legacyRegistrationError: z.string().nullable(),
  });

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/mcp/catalogs",
      tags: ["MCP, agents & chat"],
      summary: "Unified v2 MCP catalog spanning /mcp/v2, /mcp, and /mcp/scanner",
      responses: {
        200: {
          description: "Unified MCP server, tool, resource, and prompt catalog",
          content: {
            "application/json": { schema: V2McpCatalogResponseSchema },
          },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    }),
    async (c) => {
      if (!c.get("caller")) {
        return c.json(
          {
            ok: false as const,
            code: "unauthenticated",
            error: "Authentication required.",
          },
          401,
        );
      }
      const catalog = await buildUnifiedV2McpCatalog(c.env, c.get("caller") ?? undefined);
      return c.json(catalog as unknown as z.infer<typeof V2McpCatalogResponseSchema>, 200);
    },
  );

  // OpenAPI 3.1 JSON (serves combined `/api/v2/*` + all 11 migrated domains in Worker,
  // or falls back to core `/api/v2/*` spec in bare Node without Cloudflare shims)
  app.get(cfg.openApiPath, async (c) => {
    const v2Doc = getV2OpenApiDocument() as unknown as Record<string, unknown>;
    try {
      const { getPlatformOpenApiDocument } = await import("./platformApp");
      return c.json(getPlatformOpenApiDocument(v2Doc));
    } catch {
      return c.json(v2Doc);
    }
  });

  mountUnifiedScalarDocs(app, {
    path: cfg.docsPath,
    specUrl: cfg.openApiPath,
    title: cfg.openApiTitle,
  });

  for (const method of ["get", "post"] as const) {
    app.openAPIRegistry.registerPath({
      method,
      path: cfg.mcpPath,
      tags: ["MCP, agents & chat"],
      summary: "Unified v2 + legacy MCP Streamable HTTP endpoint (`@hono/mcp`)",
      responses: {
        200: { description: "MCP JSON-RPC 2.0 / Streamable HTTP response" },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: V2ErrorSchema } },
        },
      },
    });
  }

  // Single MCP Streamable HTTP endpoint mounted inside Hono via @hono/mcp
  app.all(cfg.mcpPath, handleV2McpHonoRequest);

  return app;
}

const v2App = createV2App();

/**
 * Issue #7387 — the ONE CSRF mechanism, applied once at the Worker
 * ingress (the front gateway). Hono's built-in `csrf` middleware is the
 * only gate: the retired custom #3113 double-submit gate
 * (`archive/src/supra/suprasec/core/throttle/csrf.deprecated.ts`) is gone, and the v2 app carries
 * no second copy of this middleware.
 *
 * Application scope mirrors the retired gate's contract, so no surface
 * is left unprotected when the custom gate is removed:
 * - Only cookie-authenticated requests are gated: the session cookie
 *   (`session_id`) is the one ambient credential. Requests without it
 *   (Bearer/API-key/MCP callers) pass — the auth layer still rejects
 *   unauthenticated callers downstream.
 * - Exempt paths pass: login/callback (no session exists yet when the
 *   flow starts; the OAuth `state` parameter covers the callback leg),
 *   HMAC webhooks, token-authenticated /mcp and /a2a, and
 *   signature-verified Slack events.
 * - Safe methods pass inside the framework middleware itself
 *   (GET/HEAD/OPTIONS), and `application/json` mutations are not
 *   checked by it — browser protection for those rides on the CORS
 *   preflight (the v2 `cors()` middleware allows only
 *   `corsAllowedOrigins`).
 * - The app's own origin is in `corsAllowedOrigins`
 *   (`defaults.v2Foundation` in `src/config/environment.config.json`:
 *   `https://agent.openaimp.com`, `https://api.openaimp.com`), so
 *   legitimate same-origin mutations are never blocked by this gate.
 */

/** Exact paths exempt from the gate (mirror of the retired gate). */
const CSRF_EXEMPT_PATHS = new Set([
  "/nlq/webhook",
  "/api/nlq/webhook",
  "/api/trading/nlq/webhook",
  "/mcp",
  "/slack/events",
]);

/** Path prefixes exempt from the gate (mirror of the retired gate). */
const CSRF_EXEMPT_PREFIXES = ["/auth/", "/mcp/", "/a2a/"];

function parseIngressCookies(header: string | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (name && !out.has(name)) out.set(name, value);
  }
  return out;
}

function isCsrfExemptPath(path: string): boolean {
  if (CSRF_EXEMPT_PATHS.has(path)) return true;
  return CSRF_EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function isAllowedIngressOrigin(origin: string, cfg: V2FoundationConfig): boolean {
  return (
    cfg.corsAllowedOrigins.includes(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  );
}

/** The one `csrf` middleware instance factory — one definition. */
export function createCsrfMiddleware(): MiddlewareHandler {
  const cfg = getV2FoundationConfig();
  return csrf({
    origin: (origin) => isAllowedIngressOrigin(origin, cfg),
  });
}

/**
 * The one application of the framework gate: exempt paths and
 * requests without a session cookie pass through; everything else
 * runs the framework middleware.
 */
export function csrfIngressMiddleware(csrfMiddleware: MiddlewareHandler): MiddlewareHandler {
  return async (c: Context, next: Next) => {
    if (isCsrfExemptPath(c.req.path)) return next();
    const cookies = parseIngressCookies(c.req.header("cookie"));
    if (!cookies.has(COOKIE_NAME)) return next();
    return csrfMiddleware(c, next);
  };
}

/** The legacy route dispatcher the ingress app delegates to. */
export type LegacyDispatch = (
  request: Request,
  env: Env,
  ctx?: ExecutionContext,
) => Promise<Response>;

/**
 * The Worker front gateway: one Hono app that runs the one CSRF gate,
 * then delegates every request to the legacy dispatcher. v2 routes
 * are reached through it (ingress → legacy chain →
 * `handleV2HttpRequest` → v2 app), so the gate covers the v2 app
 * and the main route table alike.
 */
export function createIngressApp(dispatch: LegacyDispatch): Hono<{ Bindings: Env }> {
  const app = new Hono<{ Bindings: Env }>();
  app.use("*", csrfIngressMiddleware(createCsrfMiddleware()));
  app.all("*", async (c) => {
    // Hono's `c.executionCtx` getter throws when the app was invoked
    // without an ExecutionContext — the unit-test harness calls
    // worker.fetch with no ctx, while the production runtime always
    // passes one. The legacy dispatcher already tolerates an
    // undefined ctx, so preserve exactly that (never a fake object).
    // The cast is honest at runtime: the value IS the platform's
    // ExecutionContext; Hono's type for it is just narrower.
    let executionCtx: ExecutionContext | undefined;
    try {
      executionCtx = c.executionCtx as unknown as ExecutionContext;
    } catch {
      executionCtx = undefined;
    }
    return dispatch(c.req.raw, c.env, executionCtx);
  });
  return app;
}

export type V2AppType = typeof v2App;

export function getV2OpenApiDocument() {
  const cfg = getV2FoundationConfig();
  return v2App.getOpenAPI31Document({
    openapi: "3.1.0",
    info: {
      title: cfg.openApiTitle,
      version: cfg.openApiVersion,
      description: "Unified OpenAPIHono + @hono/mcp + SupraFlo v2 foundation.",
    },
  });
}

/** Worker integration hook: claims `/api/v2/*`, `/mcp/v2*`, and migrated OpenAPIHono domains; returns null otherwise. */
export async function handleV2HttpRequest(
  request: Request,
  env: Env,
  path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  const cfg = getV2FoundationConfig();
  if (path === cfg.mcpPath || path.startsWith(`${cfg.mcpPath}/`)) {
    return v2App.fetch(request, env, ctx);
  }
  if (path.startsWith(`${cfg.apiPrefix}/`) || path === cfg.apiPrefix) {
    // Domain gateway also live under /api/v2/* but are registered by
    // the unified domain apps, not the v2 foundation app
    // (/api/v2/sec/* #7780, /api/v2/screener/* #7838,
    // /api/v2/broker/positions in tradingRoutes). One mechanism,
    // no per-prefix carve-outs: a foundation route_not_found falls
    // through to the domain dispatch; a domain miss returns the
    // foundation 404 unchanged. Matched foundation routes (incl.
    // their 400/401/404 handler answers) never fall through.
    const domainRequest = request.clone() as unknown as Request;
    const res = await v2App.fetch(request, env, ctx);
    if (res.status !== 404) return res;
    const body = (await res
      .clone()
      .json()
      .catch(() => null)) as {
      code?: unknown;
    } | null;
    if (body?.code !== "route_not_found") return res;
    try {
      const { handleUnifiedDomainRoutes } = await import("./platformApp");
      return (await handleUnifiedDomainRoutes(domainRequest, env, path, ctx)) ?? res;
    } catch {
      return res;
    }
  }
  try {
    const { handleUnifiedDomainRoutes } = await import("./platformApp");
    return await handleUnifiedDomainRoutes(request, env, path, ctx);
  } catch {
    return null;
  }
}
