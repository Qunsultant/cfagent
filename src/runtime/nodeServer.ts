/**
 * Portable Node.js / Docker runtime entrypoint using `@hono/node-server`
 * (#7347 / #7348). Runs the exact same `v2` OpenAPIHono + `@hono/mcp` app
 * outside Cloudflare Workers.
 */
import { serve } from "@hono/node-server";
import { createV2App } from "../api/v2/app";
import { getV2FoundationConfig } from "../config/v2Config";
import type { Env } from "../types";

export interface V2NodeServerOptions {
  port?: number;
  hostname?: string;
  envBindings?: Partial<Env>;
}

/** Start the v2 Hono + MCP HTTP server on Node/Docker via `@hono/node-server`. */
export function startV2NodeServer(options: V2NodeServerOptions = {}) {
  const cfg = getV2FoundationConfig();
  const app = createV2App();
  const port = options.port ?? (Number(process.env.PORT) || cfg.defaultNodePort);
  const envFromProcess = {
    ...(process.env as unknown as Partial<Env>),
    ...(options.envBindings ?? {}),
  } as Env;

  return serve({
    port,
    ...(options.hostname ? { hostname: options.hostname } : {}),
    fetch: (request: Request) => app.fetch(request, envFromProcess),
  });
}
