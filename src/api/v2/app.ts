/**
 * Unified v2 composition root (#7347 / #7348 / #7349).
 *
 * ONE `OpenAPIHono` app serving:
 * - Built-in Hono middleware (`secureHeaders`, `cors`, cookie-scoped `csrf`)
 * - Single auth resolution (`attachV2CallerMiddleware`)
 * - Uniform error envelope (`{ ok: false, code, error }`)
 * - Modular domain `createRoute` groups mounted cleanly via registration functions
 * - Auto-generated OpenAPI 3.1 doc (`GET /api/v2/openapi.json`) + Scalar (`GET /api/v2/docs`)
 * - Streamable HTTP MCP mount (`ALL /mcp/v2`) via `@hono/mcp`
 */
import { OpenAPIHono } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { secureHeaders } from "hono/secure-headers";
import { getV2FoundationConfig } from "../../config/v2Config";
import { handleV2McpHonoRequest } from "../../mcps/v2/server";
import type { Env } from "../../types";
import { attachV2CallerMiddleware, type V2HonoEnv } from "./authMiddleware";
import { registerV2IdentityRoutes } from "./routes/identityRoutes";
import { registerV2JobRoutes } from "./routes/jobsRoutes";
import { registerV2OAuthRoutes } from "./routes/oauthRoutes";
import { registerV2SystemRoutes } from "./routes/systemRoutes";

export function createV2App(): OpenAPIHono<V2HonoEnv> {
  const cfg = getV2FoundationConfig();

  const app = new OpenAPIHono<V2HonoEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const firstIssue = result.error.issues[0];
        return c.json(
          {
            ok: false as const,
            code: "invalid_request",
            error: firstIssue ? `${firstIssue.path.join(".") || "request"}: ${firstIssue.message}` : "Validation failed",
            details: result.error.issues,
          },
          400,
        );
      }
      return undefined;
    },
  });

  app.onError((err, c) => {
    const message = err instanceof Error ? err.message : "Unexpected v2 internal error";
    return c.json(
      { ok: false as const, code: "internal_error", error: message },
      500,
    );
  });

  app.notFound((c) =>
    c.json(
      { ok: false as const, code: "route_not_found", error: `No v2 route for ${c.req.path}.` },
      404,
    ),
  );

  app.use("*", secureHeaders());
  app.use(
    "*",
    cors({
      origin: (origin) => {
        if (!origin) return undefined;
        if (cfg.corsAllowedOrigins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
          return origin;
        }
        return undefined;
      },
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-API-Key", "X-CSRF-Token", "Mcp-Session-Id"],
      credentials: true,
    }),
  );

  // Apply Hono CSRF origin protection on cookie-authenticated mutations outside /mcp/.
  const csrfMiddleware = csrf({
    origin: (origin) =>
      cfg.corsAllowedOrigins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin),
  });
  app.use("*", async (c, next) => {
    if (c.req.path.startsWith("/mcp/")) return next();
    const cookie = c.req.header("cookie");
    if (!cookie) return next();
    return csrfMiddleware(c, next);
  });

  app.use("*", attachV2CallerMiddleware);

  // Register domain route modules onto the ONE OpenAPIHono app.
  registerV2SystemRoutes(app);
  registerV2IdentityRoutes(app);
  registerV2OAuthRoutes(app);
  registerV2JobRoutes(app);

  // OpenAPI 3.1 JSON + Scalar API Reference
  app.doc31(cfg.openApiPath, {
    openapi: "3.1.0",
    info: {
      title: cfg.openApiTitle,
      version: cfg.openApiVersion,
      description: "Unified OpenAPIHono + @hono/mcp + SupraFlo v2 foundation.",
    },
  });

  app.get(
    cfg.docsPath,
    Scalar({
      url: cfg.openApiPath,
      pageTitle: cfg.openApiTitle,
    }),
  );

  // Single MCP Streamable HTTP endpoint mounted inside Hono via @hono/mcp
  app.all(cfg.mcpPath, handleV2McpHonoRequest);

  return app;
}

const v2App = createV2App();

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

/** Worker integration hook: claims `/api/v2/*` and `/mcp/v2*`; returns null otherwise. */
export async function handleV2HttpRequest(
  request: Request,
  env: Env,
  path: string,
): Promise<Response | null> {
  const cfg = getV2FoundationConfig();
  if (
    !path.startsWith(`${cfg.apiPrefix}/`) &&
    path !== cfg.apiPrefix &&
    path !== cfg.mcpPath &&
    !path.startsWith(`${cfg.mcpPath}/`)
  ) {
    return null;
  }
  return v2App.fetch(request, env);
}
