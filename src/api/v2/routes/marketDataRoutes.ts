/**
 * Unified OpenAPIHono Market Data, Reports & Retrieval routes (stock-screener operations: SupraRes gateway, #7835)
 * (Domain #1 of docs/architecture/domains/application/api-domains.md; #7347 / #7352 Wave 3B).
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
  MarketDataBarsQuerySchema,
  MarketDataBarsResponseSchema,
  MarketDataCompareBodySchema,
  MarketDataCompareQuerySchema,
  MarketDataCompareResponseSchema,
  MarketDataFundamentalsQuerySchema,
  MarketDataFundamentalsResponseSchema,
  MarketDataProvidersResponseSchema,
  MarketDataQuoteQuerySchema,
  MarketDataQuoteResponseSchema,
  MarketDataResearchQuerySchema,
  MarketDataResearchResponseSchema,
  MarketQuotesQuerySchema,
  MarketQuotesResponseSchema,
  PassthroughResponseSchema,
  PopulateMarketGraphResponseSchema,
  QuoteSourceBodySchema,
  QuoteSourceResponseSchema,
  ReportDownloadQuerySchema,
  ReportIdParamsSchema,
  ReportsListProjectionQuerySchema,
  ReportsListProjectionResponseSchema,
  ReportsQuerySchema,
  ResearchBrowseQuerySchema,
  ResearchBrowseResponseSchema,
  ResearchCalibrationResponseSchema,
  ResearchConfigSchema,
  ResearchEvaluateBodySchema,
  ResearchEvaluateResponseSchema,
  ResearchHistoryResponseSchema,
  ResearchLatestResponseSchema,
  ResearchRunBodySchema,
  ResearchRunResponseSchema,
  ResearchRunStagesParamsSchema,
  ResearchSettingsResponseSchema,
  ResearchStageControlBodySchema,
  ResearchStageControlParamsSchema,
  ResearchStageControlResponseSchema,
  ResearchStagesQuerySchema,
  ResearchStagesResponseSchema,
  ResearchTrackRecordResponseSchema,
  ROUTE_SCHEMAS,
  RunDetailResponseSchema,
  RunDetailsQuerySchema,
  RunsListQuerySchema,
  RunsListResponseSchema,
  SeedCanonicalTombstoneResponseSchema,
  SemanticSearchQuerySchema,
  SemanticSearchResponseSchema,
} from "../domainSchemas";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";
import type { Env } from "../../../types";
import { registerScreenerRoutes } from "../../../supra/suprares/gateway/screenerRoutes";
import { registerOptionsRoutes } from "../../../supra/suprares/gateway/optionsRoutes";

const TAG = "Market data & screens";

const wrapWorkerReports: DomainHandlerFn = (req, env, url, path) =>
  handleCopilotSchedulesWorkerRoutes(req, env, url, path);

const wrapBrokerResearchRoutes: DomainHandlerFn = (req, env, url, path) =>
  handleBrokerScreenerWorkerRoutes(req, env, url, path);

export function registerMarketDataRoutes(app: OpenAPIHono<DomainHonoEnv>): void {
  const routes: Array<{
    method: "get" | "post" | "delete";
    path: string;
    summary: string;
    handler: DomainHandlerFn;
    requestParams?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
  }> = [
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
      responseSchema: QuoteSourceResponseSchema,
    },
    {
      method: "post",
      path: "/api/market/quotes/source",
      summary: "Update configured quote provider source",
      handler: (req, env, url, path) => handleTradingQuotesRoutes(req, env, url, path),
      requestBody: QuoteSourceBodySchema,
      responseSchema: QuoteSourceResponseSchema,
    },
    // #7706: live legacy market-data research routes registered in
    // the platform document (handlers marketDataResearch.ts via
    // wrapBrokerResearchRoutes; auth-first, fields optional).
    {
      method: "get",
      path: "/api/market-data/quote",
      summary: "Read a single-symbol market quote",
      handler: wrapBrokerResearchRoutes,
      requestQuery: MarketDataQuoteQuerySchema,
      responseSchema: MarketDataQuoteResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/fundamentals",
      summary: "Read company fundamentals and valuation metrics",
      handler: wrapBrokerResearchRoutes,
      requestQuery: MarketDataFundamentalsQuerySchema,
      responseSchema: MarketDataFundamentalsResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/bars",
      summary: "Read historical OHLCV bars",
      handler: wrapBrokerResearchRoutes,
      requestQuery: MarketDataBarsQuerySchema,
      responseSchema: MarketDataBarsResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/research",
      summary: "Generate a single-symbol equity research report",
      handler: wrapBrokerResearchRoutes,
      requestQuery: MarketDataResearchQuerySchema,
      responseSchema: MarketDataResearchResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/compare",
      summary: "Compare valuation across tickers",
      handler: wrapBrokerResearchRoutes,
      requestQuery: MarketDataCompareQuerySchema,
      responseSchema: MarketDataCompareResponseSchema,
    },
    {
      method: "post",
      path: "/api/market-data/compare",
      summary: "Compare valuation across tickers",
      handler: wrapBrokerResearchRoutes,
      requestBody: MarketDataCompareBodySchema,
      responseSchema: MarketDataCompareResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/providers",
      summary: "Read market-data provider statuses",
      handler: wrapBrokerResearchRoutes,
      responseSchema: MarketDataProvidersResponseSchema,
    },
    // GET /api/market-data/snapshot is a dead route (#7706 census):
    // the snapshot handler exists but no Worker router
    // reaches it, so it answers 404 today. Declared passthrough so
    // the spec keeps the path; resurrection is a behavior change
    // flagged for the owner, not this slice.
    {
      method: "get",
      path: "/api/market-data/snapshot",
      summary: "Read market snapshot and NBBO spread",
      handler: wrapBrokerResearchRoutes,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/reports",
      summary: "List screener and research reports",
      handler: wrapWorkerReports,
      requestQuery: ReportsQuerySchema,
      responseSchema: ROUTE_SCHEMAS.ReportsListResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/reports/list",
      summary: "List AgentDB projected reports",
      handler: (req, env, url, path) => handlePrivacyReportsRoutes(req, env, url, path),
      requestQuery: ReportsListProjectionQuerySchema,
      responseSchema: ReportsListProjectionResponseSchema,
    },
    // POST /api/reports/seed-canonical is a RETIRED 410 Gone tombstone
    // (#6101 step 8). The handler reads no body, so no requestBody is
    // declared — auth/admin gating still runs first (401), then 410.
    {
      method: "post",
      path: "/api/reports/seed-canonical",
      summary: "Seed canonical operator reports",
      handler: (req, env, url, path) => handlePrivacyReportsRoutes(req, env, url, path),
      responseSchema: SeedCanonicalTombstoneResponseSchema,
    },
    {
      method: "get",
      path: "/api/reports/research/browse",
      summary: "Browse stored research reports",
      handler: wrapWorkerReports,
      requestQuery: ResearchBrowseQuerySchema,
      responseSchema: ResearchBrowseResponseSchema,
    },
    // POST /api/reports/semantic-search was a dead declaration: the
    // handler serves GET only and no POST semantic-search handler
    // exists anywhere in src/server; both UI callers GET it. The route
    // is corrected to GET here — a spec correction, not a behavior
    // change (POST was never served).
    {
      method: "get",
      path: "/api/reports/semantic-search",
      summary: "Semantic search over reports",
      handler: wrapWorkerReports,
      requestQuery: SemanticSearchQuerySchema,
      responseSchema: SemanticSearchResponseSchema,
    },
    {
      method: "post",
      path: "/api/reports/replay",
      summary: "Replay a stored screener report",
      handler: wrapWorkerReports,
      requestBody: ROUTE_SCHEMAS.ReplayRequest as unknown as z.ZodTypeAny,
      responseSchema: ROUTE_SCHEMAS.ReplayResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/reports/{id}",
      summary: "Read report by ID",
      handler: wrapWorkerReports,
      requestParams: ReportIdParamsSchema,
      responseSchema: ROUTE_SCHEMAS.ReportDetailResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "get",
      path: "/api/runs",
      summary: "List screener runs",
      handler: wrapWorkerReports,
      requestQuery: RunsListQuerySchema,
      responseSchema: RunsListResponseSchema,
    },
    {
      method: "get",
      path: "/api/runs/details",
      summary: "Read screener run details",
      handler: wrapWorkerReports,
      requestQuery: RunDetailsQuerySchema,
      responseSchema: RunDetailResponseSchema,
    },
    // GET /api/research is a dead route: no handler branch serves it
    // anywhere in src/server, so it answers 404. It declares the
    // passthrough response (slice-1 pattern — no GenericDomain
    // fallback remains in this file) and is documented as a
    // passthrough in the #7388 pin test — the route stays declared so
    // the spec keeps the path, and the dead route itself is a later
    // slice's decision, not this slice's deletion.
    {
      method: "get",
      path: "/api/research",
      summary: "List research history",
      handler: wrapBrokerResearchRoutes,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/api/research/run",
      summary: "Trigger an OODA nightly research run",
      handler: wrapBrokerResearchRoutes,
      requestBody: ResearchRunBodySchema,
      responseSchema: ResearchRunResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/latest",
      summary: "Read latest OODA research run",
      handler: wrapBrokerResearchRoutes,
      responseSchema: ResearchLatestResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/history",
      summary: "List OODA research run history",
      handler: wrapBrokerResearchRoutes,
      responseSchema: ResearchHistoryResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/runs/{runId}/stages",
      summary: "Read OODA research run pipeline stages",
      handler: wrapBrokerResearchRoutes,
      requestParams: ResearchRunStagesParamsSchema,
      requestQuery: ResearchStagesQuerySchema,
      responseSchema: ResearchStagesResponseSchema,
    },
    {
      method: "post",
      path: "/api/research/runs/{runId}/stages/{stageId}",
      summary: "Control a single OODA research stage",
      handler: wrapBrokerResearchRoutes,
      requestParams: ResearchStageControlParamsSchema,
      requestBody: ResearchStageControlBodySchema,
      responseSchema: ResearchStageControlResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/settings",
      summary: "Read canonical OODA research settings",
      handler: wrapBrokerResearchRoutes,
      responseSchema: ResearchSettingsResponseSchema,
    },
    // ResearchConfigSchema is used with all fields optional (#7388
    // slice 1 auth-first rule): the settings handler authenticates
    // first (401) and 400s an unknown universe with its own message.
    // A required route field would newly 400 an unauthenticated call.
    {
      method: "post",
      path: "/api/research/settings",
      summary: "Update canonical OODA research settings",
      handler: wrapBrokerResearchRoutes,
      requestBody: ResearchConfigSchema.partial(),
      responseSchema: ResearchSettingsResponseSchema,
    },
    // ResearchEvaluateBodySchema is used with runId optional (#7388
    // slice 1 auth-first rule): the handler 400s "runId is required"
    // with its own message after authenticating (401).
    {
      method: "post",
      path: "/api/research/evaluate",
      summary: "Evaluate OODA research candidates and outcomes",
      handler: wrapBrokerResearchRoutes,
      requestBody: ResearchEvaluateBodySchema.partial(),
      responseSchema: ResearchEvaluateResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/track-record",
      summary: "Read OODA research track record",
      handler: wrapBrokerResearchRoutes,
      responseSchema: ResearchTrackRecordResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/track-record/calibration",
      summary: "Read OODA research calibration metrics",
      handler: wrapBrokerResearchRoutes,
      responseSchema: ResearchCalibrationResponseSchema,
    },
    // The three research report downloads answer binary (PDF, XLSX,
    // CSV), not JSON, so no JSON responseSchema can describe them.
    // The `key` query param is documented; the response declares the
    // passthrough (slice-1 pattern) and is a documented passthrough
    // in the #7388 pin test.
    {
      method: "get",
      path: "/api/research/report.pdf",
      summary: "Download OODA research PDF report",
      handler: wrapBrokerResearchRoutes,
      requestQuery: ReportDownloadQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/report.xlsx",
      summary: "Download OODA research XLSX report",
      handler: wrapBrokerResearchRoutes,
      requestQuery: ReportDownloadQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/report.csv",
      summary: "Download OODA research CSV report",
      handler: wrapBrokerResearchRoutes,
      requestQuery: ReportDownloadQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    // POST /api/retrieval/populate-market-graph reads no body, so no
    // requestBody is declared — platform-admin gating runs first
    // (401 unauthenticated, 403 non-admin), then population runs.
    {
      method: "post",
      path: "/api/retrieval/populate-market-graph",
      summary: "Populate D1 market graph entities",
      handler: (req, env, url, path) => handlePlatformRetrievalRoutes(req, env, url, path),
      responseSchema: PopulateMarketGraphResponseSchema,
    },
  ];

  // #7835: the 12 stock-screener operations are defined once in
  // SupraRes gateway and registered from that definition — no
  // bridged wrapper or prefix dispatch serves them here.
  registerScreenerRoutes(app);
  // #8031: options operations defined once in SupraRes gateway.
  registerOptionsRoutes(app);
  for (const r of routes) {
    registerBridgedDomainRoute(app, { ...r, tag: TAG });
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
