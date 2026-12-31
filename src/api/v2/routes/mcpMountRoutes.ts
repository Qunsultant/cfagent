/** Scanner MCP mount only. Legacy /mcp, /api/mcp and /api/mcp/catalog endpoints were removed in #7865; the unified MCP surface is /mcp/v2 with catalogue GET /api/v2/mcp/catalogs. */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { Env } from "../../../types";
import { handleWorkerScannerMcpRequest } from "../../../mcps/scanner/workerScannerHandler";
import { bearerKeyFromRequest, verifyApiKey } from "@supra/sec/identity/apiKeys";
import { requireAuth } from "@supra/sec/gateway/auth";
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
  "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, Payment-Receipt",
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
  for (const method of ["get", "post"] as const) {
    app.openAPIRegistry.registerPath({
      method,
      path: "/mcp/scanner",
      tags: ["MCP, agents & chat"],
      summary: "Public x402 Paid Options Scanner MCP endpoint (`@hono/mcp`)",
      responses: {
        200: { description: "MCP Streamable HTTP / JSON-RPC response" },
        401: {
          description: "Unauthorized",
          content: { "application/json": { schema: McpErrorSchema } },
        },
      },
    });
  }
  app.all("/mcp/scanner", handleScannerMcpDispatch);
  app.all("/mcp/scanner/*", handleScannerMcpDispatch);
}

const mcpMountApp = createDomainOpenApiApp();
registerMcpMountRoutes(mcpMountApp);

/** Scanner MCP Worker dispatch for `/mcp/scanner*` only (#7865). */
export async function handleUnifiedMcpRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(mcpMountApp, request, env, ctx);
}
