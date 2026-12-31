/**
 * Platform-wide unified OpenAPIHono aggregator & document generator
 * (#7347 / #7352 Wave 3B).
 *
 * Composes `/api/v2/*` + `/mcp/v2` (`app.ts`) together with ALL 11 API domain
 * modules (`docs/architecture/domains/application/api-domains.md`) and unified MCP mounts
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
import { registerIaaaRoutes, handleUnifiedIaaaRoutes } from "@supra/sec/gateway/iaaaRoutes";
import { registerAuthPublicRoutes, handleUnifiedAuthPublicRoutes } from "@supra/sec/gateway/authPublicRoutes";
import { registerSupraSkuCommercialRoutes } from "@supra/sku";
import { registerSupraSubCommercialRoutes } from "@supra/sub";
import { registerSupraPayCommercialRoutes } from "@supra/pay";
import { registerSupraSocCommercialRoutes } from "@supra/soc";
import { registerSupraMktCommercialRoutes } from "@supra/mkt";
import { registerSupraRevCommercialRoutes } from "@supra/rev";
import { registerSupraSecCommercialRoutes } from "@supra/sec/gateway/commercialRoutes"; // not via barrel: client-reachable, see suprasec/index.ts
import { dispatchOpenApiDomainApp } from "./routes/domainBridge";
import { registerDataProvidersRoutes, handleUnifiedDataProvidersRoutes } from "./routes/dataProvidersRoutes";
import { registerTradingRoutes, handleUnifiedTradingRoutes } from "./routes/tradingRoutes";
import { registerAgentsChatRoutes, handleUnifiedAgentsChatRoutes } from "./routes/agentsChatRoutes";
import { registerSagaRoutes, handleUnifiedSagaRoutes } from "./routes/sagaRoutes";
import { registerMessagingSocialRoutes, handleUnifiedMessagingSocialRoutes } from "./routes/messagingSocialRoutes";
import { registerPrivacyUserRoutes, handleUnifiedPrivacyUserRoutes } from "./routes/privacyUserRoutes";
import { registerOpsRoutes, handleUnifiedOpsRoutes } from "./routes/opsRoutes";
import { registerCatalogRoutes, handleUnifiedCatalogRoutes } from "@supra/reg";
import { GENERATED_OPERATION_GATEWAYS } from "../../supra/suprareg/operations.generated";

/** Phase B batch 1 (#7388): commercial family gateway in their capability homes. */
function registerCommercialGatewayRoutes(app: ReturnType<typeof createDomainOpenApiApp>) {
  registerSupraSkuCommercialRoutes(app);
  registerSupraSubCommercialRoutes(app);
  registerSupraPayCommercialRoutes(app);
  registerSupraSocCommercialRoutes(app);
  registerSupraMktCommercialRoutes(app);
  registerSupraRevCommercialRoutes(app);
  registerSupraSecCommercialRoutes(app);
}

const commercialGatewayApp = createDomainOpenApiApp();
registerCommercialGatewayRoutes(commercialGatewayApp);

async function handleUnifiedCommercialRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(commercialGatewayApp, request, env, ctx);
}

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
    registerCommercialGatewayRoutes(app);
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
    // Scalar Try-It executes same-origin against the serving host.
    servers: [{ url: "/", description: "Same origin (local Docker / production Worker)" }],
    paths: {
      ...domainPaths,
      ...v2Paths,
    },
    components: {
      ...v2Components,
      // The two credentials attachV2CallerMiddleware/resolveApiCaller
      // actually resolve. Without schemes Scalar cannot prompt for or
      // attach either, so authenticated Try-It calls fail 401.
      // No global `security`: public operations (login, health,
      // webhooks) must not claim auth they do not require.
      securitySchemes: {
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "session_id",
          description: "Browser session cookie from sign-in (same-origin Scalar rides it).",
        },
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "cfk_ API key, service token, or v2 JWT as Authorization: Bearer <token>.",
        },
      },
      schemas: {
        ...(domainComponents.schemas ?? {}),
        ...(v2Components.schemas ?? {}),
      },
    },
  };
  // #7793: OpenAPI operationIds for migrated operations derive
  // from the one definitions via the generated gateway manifest —
  // applied directly here, no intermediate catalogue/gateway layer.
  // A disagreeing served id is left untouched and fails the
  // generator parity check by name.
  const paths = document.paths as Record<
    string,
    Record<string, { operationId?: string }>
  >;
  for (const gateway of GENERATED_OPERATION_GATEWAYS) {
    const operation = paths[gateway.api.path]?.[gateway.api.method.toLowerCase()];
    if (operation && !operation.operationId) {
      operation.operationId = gateway.api.name;
    }
  }
  return document;
}
