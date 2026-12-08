/**
 * Platform-wide unified OpenAPIHono aggregator & document generator
 * (#7347 / #7352 Wave 3B).
 *
 * Composes `/api/v2/*` + `/mcp/v2` (`app.ts`) together with the domain
 * `OpenAPIHono` route modules under `src/api/v2/routes/*.ts`, giving one
 * authoritative OpenAPI 3.1 schema surface across every migrated domain.
 */
import type { Env } from "../../types";
import { getV2FoundationConfig } from "../../config/v2Config";
import { getV2OpenApiDocument } from "./app";
import { createDomainOpenApiApp } from "./routes/domainBridge";
import { registerMcpMountRoutes, handleUnifiedMcpRoutes } from "./routes/mcpMountRoutes";
import { registerMarketDataRoutes, handleUnifiedMarketDataRoutes } from "./routes/marketDataRoutes";
import { registerSchedulesRunsRoutes, handleUnifiedSchedulesRunsRoutes } from "./routes/schedulesRunsRoutes";
import { registerIaaaRoutes, handleUnifiedIaaaRoutes } from "./routes/iaaaRoutes";

const unifiedDomainSpecApp = createDomainOpenApiApp();
registerMcpMountRoutes(unifiedDomainSpecApp);
registerMarketDataRoutes(unifiedDomainSpecApp);
registerSchedulesRunsRoutes(unifiedDomainSpecApp);
registerIaaaRoutes(unifiedDomainSpecApp);

/** Dispatches a Worker HTTP request through the migrated OpenAPIHono domain modules. */
export async function handleUnifiedDomainRoutes(
  request: Request,
  env: Env,
  path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  const url = new URL(request.url);
  const mcpRes = await handleUnifiedMcpRoutes(request, env, url, path, ctx);
  if (mcpRes) return mcpRes;
  const marketRes = await handleUnifiedMarketDataRoutes(request, env, url, path, ctx);
  if (marketRes) return marketRes;
  const schedulesRes = await handleUnifiedSchedulesRunsRoutes(request, env, url, path, ctx);
  if (schedulesRes) return schedulesRes;
  const iaaaRes = await handleUnifiedIaaaRoutes(request, env, url, path, ctx);
  if (iaaaRes) return iaaaRes;
  return null;
}

/** Returns the combined OpenAPI 3.1 document spanning `/api/v2/*` and migrated domain routes. */
export function getPlatformOpenApiDocument() {
  const cfg = getV2FoundationConfig();
  const v2Doc = getV2OpenApiDocument() as unknown as Record<string, unknown>;
  const domainDoc = unifiedDomainSpecApp.getOpenAPI31Document({
    openapi: "3.1.0",
    info: {
      title: cfg.openApiTitle,
      version: cfg.openApiVersion,
      description: "Unified OpenAPIHono + @hono/mcp + SupraFlo platform API.",
    },
  }) as unknown as Record<string, unknown>;

  const v2Paths = (v2Doc.paths ?? {}) as Record<string, unknown>;
  const domainPaths = (domainDoc.paths ?? {}) as Record<string, unknown>;
  const v2Components = (v2Doc.components ?? {}) as Record<string, Record<string, unknown>>;
  const domainComponents = (domainDoc.components ?? {}) as Record<string, Record<string, unknown>>;

  return {
    ...v2Doc,
    paths: {
      ...domainPaths,
      ...v2Paths,
    },
    components: {
      ...v2Components,
      schemas: {
        ...(domainComponents.schemas ?? {}),
        ...(v2Components.schemas ?? {}),
      },
    },
  };
}
