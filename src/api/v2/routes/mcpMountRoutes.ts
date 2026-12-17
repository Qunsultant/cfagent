/**
 * Unified `@hono/zod-openapi` + `@hono/mcp` mount for `/api/mcp/catalog`,
 * `/mcp`, `/api/mcp`, `/mcp/scanner`, and `/mcp/scanner/*` (#7347 / #7352 Wave 3B).
 *
 * Consolidates the legacy imperative `handlePlatformMcpRoutes` split in
 * `src/server/routes/platform.ts` into one declarative `OpenAPIHono` sub-app
 * while preserving exact session / `cfk_` API-key auth, CORS, and x402 headers.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { Env } from "../../../types";
import { buildMcpCatalog } from "../../../mcps/openaimp/catalog";
import { handleWorkerOpenaimpMcpRequest } from "../../../mcps/openaimp/workerHandler";
import { handleWorkerScannerMcpRequest } from "../../../mcps/scanner/workerScannerHandler";
import { bearerKeyFromRequest, verifyApiKey } from "@supra/sec/identity/apiKeys";
import { requireAuth } from "@supra/sec/doors/auth";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  type DomainHonoEnv,
} from "./domainBridge";

export const McpCatalogResponseSchema = z.object({
  server: z.record(z.string(), z.unknown()),
  tools: z.array(z.record(z.string(), z.unknown())),
  resources: z.array(z.record(z.string(), z.unknown())),
  prompts: z.array(z.record(z.string(), z.unknown())),
});

const McpErrorSchema = z.object({
  error: z.string(),
});

const MCP_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const SCANNER_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, PAYMENT-SIGNATURE, PAYMENT-REQUIRED, x-scanner-receipt",
  "Access-Control-Expose-Headers":
    "PAYMENT-REQUIRED, PAYMENT-RESPONSE, Payment-Receipt",
};

function withMergedHeaders(resp: Response, extra: Record<string, string>): Response {
  const headers = new Headers(resp.headers);
  for (const [k, v] of Object.entries(extra)) {
    headers.set(k, v);
  }
  return new Response(resp.body, { status: resp.status, headers });
}

function executionWaiterOf(c: Context<DomainHonoEnv>): ((p: Promise<unknown>) => void) | undefined {
  return (p) => {
    try {
      c.executionCtx.waitUntil(p);
    } catch {
      // No ExecutionContext in direct unit tests.
    }
  };
}

async function handleMainMcpDispatch(c: Context<DomainHonoEnv>): Promise<Response> {
  if (c.req.method === "OPTIONS") {
    return new Response(null, { headers: MCP_CORS_HEADERS });
  }
  const session = await requireAuth(c.req.raw, c.env);
  let userLogin = session?.githubLogin;
  if (!userLogin) {
    const verified = await verifyApiKey(c.env, bearerKeyFromRequest(c.req.raw));
    userLogin = verified?.login;
  }
  if (!userLogin) {
    return Response.json(
      { error: "Unauthorized: an app session or a valid API key is required." },
      { status: 401, headers: MCP_CORS_HEADERS },
    );
  }
  const resp = await handleWorkerOpenaimpMcpRequest({
    request: c.req.raw,
    env: c.env,
    userLogin,
    principalKind: session ? "session" : "api-key",
    executionWaiter: executionWaiterOf(c),
  });
  return withMergedHeaders(resp, MCP_CORS_HEADERS);
}

async function handleScannerMcpDispatch(c: Context<DomainHonoEnv>): Promise<Response> {
  if (c.req.method === "OPTIONS") {
    return new Response(null, { headers: SCANNER_CORS_HEADERS });
  }
  let callerLogin: string | undefined;
  const bearer = bearerKeyFromRequest(c.req.raw);
  if (bearer && bearer.startsWith("cfk_")) {
    const verified = await verifyApiKey(c.env, bearer);
    callerLogin = verified?.login;
  } else if (c.req.header("cookie")) {
    const session = await requireAuth(c.req.raw, c.env);
    callerLogin = session?.githubLogin;
  }
  const resp = await handleWorkerScannerMcpRequest({
    request: c.req.raw,
    env: c.env,
    callerLogin,
    executionWaiter: executionWaiterOf(c),
  });
  return withMergedHeaders(resp, SCANNER_CORS_HEADERS);
}

export function registerMcpMountRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  app.openapi(
    createRoute({
      method: "get",
      path: "/api/mcp/catalog",
      tags: ["MCP, agents & chat"],
      summary: "Served live MCP server, tool, resource, and prompt catalog",
      responses: {
        200: {
          description: "Live MCP catalogue",
          content: { "application/json": { schema: McpCatalogResponseSchema } },
        },
        401: { description: "Unauthorized", content: { "application/json": { schema: McpErrorSchema } } },
        405: { description: "Method not allowed", content: { "application/json": { schema: McpErrorSchema } } },
      },
    }),
    async (c) => {
      const session = await requireAuth(c.req.raw, c.env);
      let userLogin = session?.githubLogin;
      if (!userLogin) {
        const verified = await verifyApiKey(c.env, bearerKeyFromRequest(c.req.raw));
        userLogin = verified?.login;
      }
      if (!userLogin) {
        return c.json(
          { error: "Unauthorized: an app session or a valid API key is required." },
          401,
        );
      }
      return c.json(buildMcpCatalog() as unknown as z.infer<typeof McpCatalogResponseSchema>, 200);
    },
  );

  app.all("/api/mcp/catalog", async (c) => {
    if (c.req.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
      });
    }
    const session = await requireAuth(c.req.raw, c.env);
    let userLogin = session?.githubLogin;
    if (!userLogin) {
      const verified = await verifyApiKey(c.env, bearerKeyFromRequest(c.req.raw));
      userLogin = verified?.login;
    }
    if (!userLogin) {
      return c.json(
        { error: "Unauthorized: an app session or a valid API key is required." },
        401,
      );
    }
    return c.json({ error: "Method not allowed" }, 405);
  });

  for (const endpoint of [
    { path: "/mcp", summary: "Main Platform MCP Streamable HTTP endpoint (`@hono/mcp`)" },
    { path: "/api/mcp", summary: "Platform MCP Streamable HTTP endpoint alias (`@hono/mcp`)" },
    { path: "/mcp/scanner", summary: "Public x402 Paid Options Scanner MCP endpoint (`@hono/mcp`)" },
  ]) {
    for (const method of ["get", "post"] as const) {
      app.openAPIRegistry.registerPath({
        method,
        path: endpoint.path,
        tags: ["MCP, agents & chat"],
        summary: endpoint.summary,
        responses: {
          200: { description: "MCP Streamable HTTP / JSON-RPC response" },
          401: { description: "Unauthorized", content: { "application/json": { schema: McpErrorSchema } } },
        },
      });
    }
  }

  app.all("/mcp", handleMainMcpDispatch);
  app.all("/api/mcp", handleMainMcpDispatch);
  app.all("/mcp/scanner", handleScannerMcpDispatch);
  app.all("/mcp/scanner/*", handleScannerMcpDispatch);
}

const mcpMountApp = createDomainOpenApiApp();
registerMcpMountRoutes(mcpMountApp);

/** Unified `@hono/mcp` Worker dispatch for `/mcp`, `/api/mcp`, `/api/mcp/catalog`, and `/mcp/scanner*`. */
export async function handleUnifiedMcpRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(mcpMountApp, request, env, ctx);
}
