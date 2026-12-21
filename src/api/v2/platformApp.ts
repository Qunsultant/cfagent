/**
 * Platform-wide unified OpenAPIHono aggregator & document generator
 * (#7347 / #7352 Wave 3B).
 *
 * Composes `/api/v2/*` + `/mcp/v2` (`app.ts`) together with ALL 11 API domain
 * modules (`docs/architecture/application/api-domains.md`) and unified MCP mounts
 * (`src/api/v2/routes/*.ts`), giving one authoritative OpenAPI 3.1 schema and
 * Hono execution plane across the platform.
 */
import type { Env } from "../../types";
import { getV2FoundationConfig } from "../../config/v2Config";
import { getV2OpenApiDocument } from "./app";
import { createDomainOpenApiApp } from "./routes/domainBridge";
import { handleHuntApiRoutes } from "../huntHonoApp";
import { registerMcpMountRoutes, handleUnifiedMcpRoutes } from "./routes/mcpMountRoutes";
import { registerOpportunityHuntRoutes } from "./routes/opportunityHuntRoutes";
import { registerMarketDataRoutes, handleUnifiedMarketDataRoutes } from "./routes/marketDataRoutes";
import { registerIaaaRoutes, handleUnifiedIaaaRoutes } from "@supra/sec/doors/iaaaRoutes";
import { registerAuthPublicRoutes, handleUnifiedAuthPublicRoutes } from "@supra/sec/doors/authPublicRoutes";
import { registerCommercialRoutes, handleUnifiedCommercialRoutes } from "./routes/commercialRoutes";
import { registerDataProvidersRoutes, handleUnifiedDataProvidersRoutes } from "./routes/dataProvidersRoutes";
import { registerTradingRoutes, handleUnifiedTradingRoutes } from "./routes/tradingRoutes";
import { registerAgentsChatRoutes, handleUnifiedAgentsChatRoutes } from "./routes/agentsChatRoutes";
import { registerSagaRoutes, handleUnifiedSagaRoutes } from "./routes/sagaRoutes";
import { registerMessagingSocialRoutes, handleUnifiedMessagingSocialRoutes } from "./routes/messagingSocialRoutes";
import { registerPrivacyUserRoutes, handleUnifiedPrivacyUserRoutes } from "./routes/privacyUserRoutes";
import { registerOpsRoutes, handleUnifiedOpsRoutes } from "./routes/opsRoutes";
import { registerCatalogRoutes, handleUnifiedCatalogRoutes } from "@supra/reg";
import { GENERATED_OPERATION_DOORS } from "../../supra/suprareg/operations.generated";

let cachedSpecApp: ReturnType<typeof createDomainOpenApiApp> | null = null;
function getUnifiedDomainSpecApp() {
  if (!cachedSpecApp) {
    const app = createDomainOpenApiApp();
    registerCatalogRoutes(app);
    registerMcpMountRoutes(app);
    registerOpportunityHuntRoutes(app as never);
    registerMarketDataRoutes(app);
    registerIaaaRoutes(app);
    registerAuthPublicRoutes(app);
    registerCommercialRoutes(app);
    registerDataProvidersRoutes(app);
    registerTradingRoutes(app);
    registerAgentsChatRoutes(app);
    registerSagaRoutes(app);
    registerMessagingSocialRoutes(app);
    registerPrivacyUserRoutes(app);
    registerOpsRoutes(app);
    cachedSpecApp = app;
  }
  return cachedSpecApp;
}

function getDomainDispatchers() {
  return [
    handleUnifiedCatalogRoutes,
    handleUnifiedMcpRoutes,
    handleUnifiedMarketDataRoutes,
    handleUnifiedIaaaRoutes,
    handleUnifiedAuthPublicRoutes,
    handleUnifiedCommercialRoutes,
    handleUnifiedDataProvidersRoutes,
    handleUnifiedTradingRoutes,
    handleUnifiedAgentsChatRoutes,
    handleUnifiedSagaRoutes,
    handleUnifiedMessagingSocialRoutes,
    handleUnifiedPrivacyUserRoutes,
    handleUnifiedOpsRoutes,
  ] as const;
}

/** Dispatches a Worker HTTP request through the migrated OpenAPIHono domain modules. */
export async function handleUnifiedDomainRoutes(
  request: Request,
  env: Env,
  path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  if (path.startsWith("/api/opportunity-hunt/")) {
    const huntRes = await handleHuntApiRoutes(request, env, path);
    if (huntRes) return huntRes;
  }
  const url = new URL(request.url);
  for (const dispatch of getDomainDispatchers()) {
    const res = await dispatch(request, env, url, path, ctx);
    if (res) return res;
  }
  return null;
}

/** Returns the combined OpenAPI 3.1 document spanning `/api/v2/*` and all 11 migrated domain families. */
export function getPlatformOpenApiDocument(baseV2Doc?: Record<string, unknown>) {
  const cfg = getV2FoundationConfig();
  const v2Doc = baseV2Doc ?? (getV2OpenApiDocument() as unknown as Record<string, unknown>);
  const domainDoc = getUnifiedDomainSpecApp().getOpenAPI31Document({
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

  const document = {
    openapi: "3.1.0",
    info: {
      title: cfg.openApiTitle,
      version: cfg.openApiVersion,
      description: "Unified OpenAPIHono + @hono/mcp + SupraFlo platform API.",
    },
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
  // #7793: OpenAPI operationIds for migrated operations derive
  // from the one definitions via the generated doors manifest —
  // applied directly here, no intermediate catalogue/door layer.
  // A disagreeing served id is left untouched and fails the
  // generator parity check by name.
  const paths = document.paths as Record<
    string,
    Record<string, { operationId?: string }>
  >;
  for (const door of GENERATED_OPERATION_DOORS) {
    const operation = paths[door.api.path]?.[door.api.method.toLowerCase()];
    if (operation && !operation.operationId) {
      operation.operationId = door.api.name;
    }
  }
  return document;
}
