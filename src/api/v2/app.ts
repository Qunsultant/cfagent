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
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { secureHeaders } from "hono/secure-headers";
import { getV2FoundationConfig } from "../../config/v2Config";
import { buildUnifiedV2McpCatalog, handleV2McpHonoRequest } from "../../mcps/v2/server";
import type { Env } from "../../types";
import { attachV2CallerMiddleware, type V2HonoEnv } from "./authMiddleware";
import { createUnifiedOpenApiHono, mountUnifiedScalarDocs } from "./openApiFactory";
import { registerV2IdentityRoutes } from "./routes/identityRoutes";
import { registerV2JobRoutes } from "./routes/jobsRoutes";
import { registerV2OAuthRoutes } from "./routes/oauthRoutes";
import { registerV2SystemRoutes } from "./routes/systemRoutes";
import { V2ErrorSchema } from "./schemas";

export function createV2App(): OpenAPIHono<V2HonoEnv> {
  const cfg = getV2FoundationConfig();

  const app = createUnifiedOpenApiHono<V2HonoEnv>({
    notFoundCode: "route_not_found",
    notFoundPrefix: "No v2 route",
  });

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

  // Unified MCP catalog endpoint spanning `/mcp/v2`, `/mcp`, and `/mcp/scanner`.
  const V2McpCatalogResponseSchema = z.object({
    endpoints: z.array(z.record(z.string(), z.unknown())),
    v2Tools: z.array(z.record(z.string(), z.unknown())),
    platformTools: z.array(z.record(z.string(), z.unknown())),
    scannerTools: z.array(z.record(z.string(), z.unknown())),
    resources: z.array(z.unknown()),
    prompts: z.array(z.unknown()),
    totalTools: z.number(),
  });

  app.openapi(
    createRoute({
      method: "get",
      path: "/api/v2/mcp/catalog",
      tags: ["MCP, agents & chat"],
      summary: "Unified v2 MCP catalog spanning /mcp/v2, /mcp, and /mcp/scanner",
      responses: {
        200: {
          description: "Unified MCP server, tool, resource, and prompt catalog",
          content: { "application/json": { schema: V2McpCatalogResponseSchema } },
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
          { ok: false as const, code: "unauthenticated", error: "Authentication required." },
          401,
        );
      }
      const catalog = await buildUnifiedV2McpCatalog();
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
        401: { description: "Authentication required", content: { "application/json": { schema: V2ErrorSchema } } },
      },
    });
  }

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

/** Worker integration hook: claims `/api/v2/*`, `/mcp/v2*`, and migrated OpenAPIHono domains; returns null otherwise. */
export async function handleV2HttpRequest(
  request: Request,
  env: Env,
  path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  const cfg = getV2FoundationConfig();
  if (
    path.startsWith(`${cfg.apiPrefix}/`) ||
    path === cfg.apiPrefix ||
    path === cfg.mcpPath ||
    path.startsWith(`${cfg.mcpPath}/`)
  ) {
    return v2App.fetch(request, env, ctx);
  }
  try {
    const { handleUnifiedDomainRoutes } = await import("./platformApp");
    return await handleUnifiedDomainRoutes(request, env, path, ctx);
  } catch {
    return null;
  }
}
