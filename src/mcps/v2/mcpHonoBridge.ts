/**
 * Shared `@hono/mcp` HTTP transport bridge (#7347 / #7351).
 *
 * Replaces duplicate `WebStandardStreamableHTTPServerTransport` + `Accept`
 * normalization across `/mcp/v2`, `/mcp`, `/api/mcp`, and `/mcp/scanner` with
 * ONE Hono + `StreamableHTTPTransport` wrapper.
 */
import { Hono, type Context } from "hono";
import { StreamableHTTPTransport } from "@hono/mcp";
import type { Env } from "../../types";

const MCP_ACCEPT = "application/json, text/event-stream";

export interface McpConnectableServer {
  connect: (transport: StreamableHTTPTransport) => Promise<void>;
  close?: () => Promise<void>;
}

/**
 * Upgrade legacy `Accept` headers that omit `application/json` or
 * `text/event-stream` so browser/explorer clients satisfy Streamable HTTP.
 */
export function normalizeMcpAcceptRequest(request: Request): Request {
  const accept = request.headers.get("Accept") ?? "";
  if (accept.includes("application/json") && accept.includes("text/event-stream")) {
    return request;
  }
  const headers = new Headers(request.headers);
  headers.set("Accept", MCP_ACCEPT);
  return new Request(request, { headers });
}

/** Serve an MCP server directly inside an existing Hono `Context` via `@hono/mcp`. */
export async function serveMcpOnHonoContext(
  server: McpConnectableServer,
  c: Context,
  options: { enableJsonResponse?: boolean } = {},
): Promise<Response | undefined> {
  const transport = new StreamableHTTPTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: options.enableJsonResponse ?? true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(c);
  } finally {
    await server.close?.().catch(() => {});
  }
}

/**
 * Dispatch a Web-standard `Request` to any `@modelcontextprotocol/sdk` `Server`
 * or `McpServer` over `@hono/mcp`'s `StreamableHTTPTransport`.
 */
export async function dispatchHonoMcpRequest(input: {
  server: McpConnectableServer;
  request: Request;
  env?: Env;
  enableJsonResponse?: boolean;
}): Promise<Response> {
  const effectiveRequest = normalizeMcpAcceptRequest(input.request);
  const path = new URL(effectiveRequest.url).pathname;

  const mcpApp = new Hono<{ Bindings: Env }>();
  mcpApp.all(path, async (c) => {
    const response = await serveMcpOnHonoContext(input.server, c, {
      enableJsonResponse: input.enableJsonResponse,
    });
    return response ?? c.text("OK", 200);
  });

  return mcpApp.fetch(effectiveRequest, input.env);
}
