/**
 * Unified OpenAPIHono Market Data, Screens, Reports & Retrieval routes
 * (Domain #1 of docs/architecture/application/api-domains.md; #7347 / #7352 Wave 3B).
 */
import { OpenAPIHono, z } from "@hono/zod-openapi";
import {
  handleBrokerScreenerWorkerRoutes,
} from "../../../server/routes/brokerScreenerWorkerApi";
import {
  handleCopilotSchedulesWorkerRoutes,
} from "../../../server/routes/copilotSchedulesWorkerApi";
import {
  handlePlatformRetrievalRoutes,
} from "../../../server/routes/platform";
import {
  handlePrivacyReportsRoutes,
} from "../../../server/routes/privacy";
import {
  handleTradingQuotesRoutes,
} from "../../../server/routes/trading";
import {
  GenericDomainRecordSchema,
  GenericDomainRequestSchema,
  MarketQuotesQuerySchema,
  MarketQuotesResponseSchema,
  ROUTE_SCHEMAS,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";
import type { Env } from "../../../types";

const TAG = "Market data & screens";

const wrapWorkerReports: DomainHandlerFn = (req, env, url, path) =>
  handleCopilotSchedulesWorkerRoutes(req, env, url, path);

const wrapBrokerScreener: DomainHandlerFn = (req, env, url, path) =>
  handleBrokerScreenerWorkerRoutes(req, env, url, path);

export function registerMarketDataRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema?: z.ZodTypeAny;
  }> = [
    {
      method: "post",
      path: "/api/market-data/screen",
      summary: "Run a stock screener scan",
      handler: wrapBrokerScreener,
      requestBody: ROUTE_SCHEMAS.StockScreenRequest as unknown as z.ZodTypeAny,
      responseSchema: ROUTE_SCHEMAS.StockScreenResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/market-data/screen",
      summary: "Run or read latest stock screener scan",
      handler: wrapBrokerScreener,
      responseSchema: ROUTE_SCHEMAS.StockScreenResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/market-data/quotes",
      summary: "Read batch market quotes",
      handler: (req, env, url, path) => handleTradingQuotesRoutes(req, env, url, path),
      requestQuery: MarketQuotesQuerySchema,
      responseSchema: MarketQuotesResponseSchema,
    },
    {
      method: "get",
      path: "/api/market/quotes",
      summary: "Read market quotes",
      handler: (req, env, url, path) => handleTradingQuotesRoutes(req, env, url, path),
      requestQuery: MarketQuotesQuerySchema,
      responseSchema: MarketQuotesResponseSchema,
    },
    {
      method: "get",
      path: "/api/foss/quotes",
      summary: "Read FOSS-sourced market quotes",
      handler: (req, env, url, path) => handleTradingQuotesRoutes(req, env, url, path),
      requestQuery: MarketQuotesQuerySchema,
      responseSchema: MarketQuotesResponseSchema,
    },
    {
      method: "get",
      path: "/api/market/quotes/source",
      summary: "Read configured quote provider source",
      handler: (req, env, url, path) => handleTradingQuotesRoutes(req, env, url, path),
      responseSchema: MarketQuotesResponseSchema,
    },
    {
      method: "post",
      path: "/api/market/quotes/source",
      summary: "Update configured quote provider source",
      handler: (req, env, url, path) => handleTradingQuotesRoutes(req, env, url, path),
      requestBody: GenericDomainRequestSchema,
      responseSchema: MarketQuotesResponseSchema,
    },
    {
      method: "get",
      path: "/api/reports",
      summary: "List screener and research reports",
      handler: wrapWorkerReports,
      responseSchema: ROUTE_SCHEMAS.ReportsListResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/reports/list",
      summary: "List AgentDB projected reports",
      handler: (req, env, url, path) => handlePrivacyReportsRoutes(req, env, url, path),
      responseSchema: ROUTE_SCHEMAS.ReportsListResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "post",
      path: "/api/reports/seed-canonical",
      summary: "Seed canonical operator reports",
      handler: (req, env, url, path) => handlePrivacyReportsRoutes(req, env, url, path),
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/reports/research/browse",
      summary: "Browse stored research reports",
      handler: wrapWorkerReports,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/reports/semantic-search",
      summary: "Semantic search over reports",
      handler: wrapWorkerReports,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/reports/replay",
      summary: "Replay a stored screener report",
      handler: wrapWorkerReports,
      requestBody: ROUTE_SCHEMAS.ReportReplayRequest as unknown as z.ZodTypeAny,
      responseSchema: ROUTE_SCHEMAS.ReportReplayResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/reports/{id}",
      summary: "Read report by ID",
      handler: wrapWorkerReports,
      responseSchema: ROUTE_SCHEMAS.ReportDetailResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/runs",
      summary: "List screener runs",
      handler: wrapWorkerReports,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/runs/details",
      summary: "Read screener run details",
      handler: wrapWorkerReports,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/screener/presets",
      summary: "List saved screener presets",
      handler: wrapBrokerScreener,
      responseSchema: ROUTE_SCHEMAS.ScreenerPresetsListResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "post",
      path: "/api/screener/presets",
      summary: "Create a screener preset",
      handler: wrapBrokerScreener,
      requestBody: ROUTE_SCHEMAS.ScreenerPresetCreateRequest as unknown as z.ZodTypeAny,
      responseSchema: ROUTE_SCHEMAS.ScreenerPresetItemResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "delete",
      path: "/api/screener/presets/{id}",
      summary: "Delete a screener preset",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/screener/report/regenerate",
      summary: "Regenerate screener PDF/XLSX report",
      handler: wrapBrokerScreener,
      responseSchema: ROUTE_SCHEMAS.RegenerateReportResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/research",
      summary: "List research history",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/research/run",
      summary: "Trigger an OODA nightly research run",
      handler: wrapBrokerScreener,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/research/latest",
      summary: "Read latest OODA research run",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/research/history",
      summary: "List OODA research run history",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/research/runs/{runId}/stages",
      summary: "Read OODA research run pipeline stages",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/research/runs/{runId}/stages/{stageId}",
      summary: "Control a single OODA research stage",
      handler: wrapBrokerScreener,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/research/settings",
      summary: "Read canonical OODA research settings",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/research/settings",
      summary: "Update canonical OODA research settings",
      handler: wrapBrokerScreener,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/research/evaluate",
      summary: "Evaluate OODA research candidates and outcomes",
      handler: wrapBrokerScreener,
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/research/track-record",
      summary: "Read OODA research track record",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/research/track-record/calibration",
      summary: "Read OODA research calibration metrics",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/research/report.pdf",
      summary: "Download OODA research PDF report",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/research/report.xlsx",
      summary: "Download OODA research XLSX report",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "get",
      path: "/api/research/report.csv",
      summary: "Download OODA research CSV report",
      handler: wrapBrokerScreener,
      responseSchema: GenericDomainRecordSchema,
    },
    {
      method: "post",
      path: "/api/retrieval/populate-market-graph",
      summary: "Populate D1 market graph entities",
      handler: (req, env, url, path) => handlePlatformRetrievalRoutes(req, env, url, path),
      requestBody: GenericDomainRequestSchema,
      responseSchema: GenericDomainRecordSchema,
    },
  ];

  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG, responseSchema: r.responseSchema ?? GenericDomainRecordSchema });
  }
}

const marketDataApp = createDomainOpenApiApp();
registerMarketDataRoutes(marketDataApp);

export async function handleUnifiedMarketDataRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(marketDataApp, request, env, ctx);
}
