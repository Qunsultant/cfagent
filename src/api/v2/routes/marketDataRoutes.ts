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
  MarketScreenQuerySchema,
  PassthroughResponseSchema,
  PopulateMarketGraphResponseSchema,
  PresetIdParamsSchema,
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
  ScreenerDoorResponseSchema,
  ScreenerRunsResponseSchema,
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
import { createScreenerDoors } from "../../../supra/suprares/doors/screenerDoors";
import { authenticateWorkerApiRequest } from "../../../server/routes/workerApiDispatch";
import { getScreenerConfig } from "../../../trading";
import type { ScreenerRunResult } from "../../../supra/suprares/ports/screenerPorts";

/**
 * #5828/#7146 — screener latest/history/tasks doors: the ONE
 * SupraRes door read path over D1 run records (parent collation
 * rows are runs, child shards absorbed — screenerDoors). The same
 * operations are the A2A/MCP surface; anything the thin agent can
 * do is doable here without it.
 *
 * Contract (the one StockHub/CPO consumes): latest and history
 * answer `{ count, runs, latest, historyLimit, timestamp }` —
 * NOT the { ok, result } envelope this handler once answered,
 * which shadowed the legacy handler StockHub was built against
 * and left the hub permanently empty. Tasks keep the envelope.
 * Authentication is the worker API auth every bridged legacy
 * handler runs; a caller-supplied x-user-login is never trusted.
 */
function screenRunView(run: ScreenerRunResult) {
  return {
    timestamp: run.timestamp,
    ...(run.pdfKey
      ? {
          pdfKey: run.pdfKey,
          reportUrl: `/api/screener/report.pdf?key=${encodeURIComponent(run.pdfKey)}`,
        }
      : {}),
    ...(run.pdfStatus ? { pdfStatus: run.pdfStatus } : {}),
    ...(run.pdfError ? { pdfError: run.pdfError } : {}),
    ...(run.xlsxKey ? { xlsxKey: run.xlsxKey } : {}),
    ...(run.xlsxStatus ? { xlsxStatus: run.xlsxStatus } : {}),
    ...(run.xlsxError ? { xlsxError: run.xlsxError } : {}),
    ...(run.csvKey ? { csvKey: run.csvKey } : {}),
    ...(run.csvStatus ? { csvStatus: run.csvStatus } : {}),
    ...(run.csvError ? { csvError: run.csvError } : {}),
    ...(run.trigger === "manual" || run.trigger === "scheduled"
      ? { trigger: run.trigger }
      : {}),
    ...(run.universe ? { universe: run.universe } : {}),
    sector: typeof run.sector === "string" && run.sector ? run.sector : "ALL",
    success: run.success === true,
    totalScanned: typeof run.totalScanned === "number" ? run.totalScanned : 0,
    matchedCount: typeof run.matchedCount === "number" ? run.matchedCount : 0,
    ...(run.partial ? { partial: run.partial } : {}),
    opportunities: (Array.isArray(run.opportunities) ? run.opportunities : []).map(
      (o) => ({
        symbol: typeof o.symbol === "string" ? o.symbol : "",
        companyName: typeof o.companyName === "string" ? o.companyName : "",
        signal: typeof o.signal === "string" ? o.signal : "",
        momentumScore: typeof o.momentumScore === "number" ? o.momentumScore : 0,
        lastPrice: typeof o.lastPrice === "number" ? o.lastPrice : 0,
        changePercent: typeof o.changePercent === "number" ? o.changePercent : 0,
      }),
    ),
    ...(Array.isArray(run.allStocks) && run.allStocks.length > 0
      ? {
          allStocks: run.allStocks.map((stock) => ({
            symbol: typeof stock.symbol === "string" ? stock.symbol : "",
            companyName: typeof stock.companyName === "string" ? stock.companyName : "",
            signal: typeof stock.signal === "string" ? stock.signal : "",
            momentumScore:
              typeof stock.momentumScore === "number" ? stock.momentumScore : 0,
            lastPrice: typeof stock.lastPrice === "number" ? stock.lastPrice : 0,
            changePercent:
              typeof stock.changePercent === "number" ? stock.changePercent : 0,
            rsi14: typeof stock.rsi14 === "number" ? stock.rsi14 : null,
            source: typeof stock.source === "string" ? stock.source : "",
          })),
        }
      : {}),
    ...(run.error ? { error: run.error } : {}),
  };
}

const screenerDoorHandler =
  (op: "latest" | "history" | "tasks"): DomainHandlerFn =>
  async (req, env, url, path) => {
    const auth = await authenticateWorkerApiRequest(req, env, url, path);
    if (!auth.ok) return auth.response;
    const userLogin = auth.userLogin;
    const doors = createScreenerDoors(env as never, { userLogin });
    const limitParam = url.searchParams.get("limit");
    const limit = limitParam ? Number(limitParam) : undefined;
    try {
      if (op === "tasks") {
        const result = await doors.listScreenerTasks(userLogin, limit);
        return Response.json({ ok: true, result });
      }
      const historyLimit = getScreenerConfig(env as never).acquisition.historyLimit;
      const wanted =
        op === "history" && limit !== undefined && Number.isFinite(limit)
          ? Math.max(1, Math.min(Math.floor(limit), historyLimit))
          : historyLimit;
      const runs = (await doors.getHistory(userLogin, wanted)).map(screenRunView);
      return Response.json({
        count: runs.length,
        runs,
        latest: runs[0] ?? null,
        historyLimit,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load screener runs";
      const unavailable = /AGENT_DB|SUPRADOC_NOT_CONFIGURED/.test(message);
      return Response.json(
        { error: message, runs: [] },
        { status: unavailable ? 503 : 500 },
      );
    }
  };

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
    requestParams?: z.ZodTypeAny;
    requestQuery?: z.ZodTypeAny;
    requestBody?: z.ZodTypeAny;
    responseSchema: z.ZodTypeAny;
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
      requestQuery: MarketScreenQuerySchema,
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
    // wrapBrokerScreener; auth-first, fields optional).
    {
      method: "get",
      path: "/api/market-data/quote",
      summary: "Read a single-symbol market quote",
      handler: wrapBrokerScreener,
      requestQuery: MarketDataQuoteQuerySchema,
      responseSchema: MarketDataQuoteResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/fundamentals",
      summary: "Read company fundamentals and valuation metrics",
      handler: wrapBrokerScreener,
      requestQuery: MarketDataFundamentalsQuerySchema,
      responseSchema: MarketDataFundamentalsResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/bars",
      summary: "Read historical OHLCV bars",
      handler: wrapBrokerScreener,
      requestQuery: MarketDataBarsQuerySchema,
      responseSchema: MarketDataBarsResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/research",
      summary: "Generate a single-symbol equity research report",
      handler: wrapBrokerScreener,
      requestQuery: MarketDataResearchQuerySchema,
      responseSchema: MarketDataResearchResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/compare",
      summary: "Compare valuation across tickers",
      handler: wrapBrokerScreener,
      requestQuery: MarketDataCompareQuerySchema,
      responseSchema: MarketDataCompareResponseSchema,
    },
    {
      method: "post",
      path: "/api/market-data/compare",
      summary: "Compare valuation across tickers",
      handler: wrapBrokerScreener,
      requestBody: MarketDataCompareBodySchema,
      responseSchema: MarketDataCompareResponseSchema,
    },
    {
      method: "get",
      path: "/api/market-data/providers",
      summary: "Read market-data provider statuses",
      handler: wrapBrokerScreener,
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
      handler: wrapBrokerScreener,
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
    {
      method: "get",
      path: "/api/screener/presets",
      summary: "List saved screener presets",
      handler: wrapBrokerScreener,
      responseSchema: ROUTE_SCHEMAS.PresetsListResponse as unknown as z.ZodTypeAny,
    },
    // PresetCreateRequest is used with all fields optional (#7388
    // slice 1 auth-first rule): the preset handler authenticates
    // first (401) and enforces name/assetClass/criteria presence with
    // its own 400s. A required route field would newly 400 an
    // unauthenticated call.
    {
      method: "post",
      path: "/api/screener/presets",
      summary: "Create a screener preset",
      handler: wrapBrokerScreener,
      requestBody: (ROUTE_SCHEMAS.PresetCreateRequest as unknown as { partial: () => z.ZodTypeAny }).partial(),
      responseSchema: ROUTE_SCHEMAS.PresetCreateResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "delete",
      path: "/api/screener/presets/{id}",
      summary: "Delete a screener preset",
      handler: wrapBrokerScreener,
      requestParams: PresetIdParamsSchema,
      responseSchema: ROUTE_SCHEMAS.PresetDeleteResponse as unknown as z.ZodTypeAny,
    },
    {
      method: "post",
      path: "/api/screener/report/regenerate",
      summary: "Regenerate screener PDF/XLSX report",
      handler: wrapBrokerScreener,
      responseSchema: ROUTE_SCHEMAS.RegenerateReportResponse as unknown as z.ZodTypeAny,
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
      handler: wrapBrokerScreener,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "post",
      path: "/api/research/run",
      summary: "Trigger an OODA nightly research run",
      handler: wrapBrokerScreener,
      requestBody: ResearchRunBodySchema,
      responseSchema: ResearchRunResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/latest",
      summary: "Read latest OODA research run",
      handler: wrapBrokerScreener,
      responseSchema: ResearchLatestResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/history",
      summary: "List OODA research run history",
      handler: wrapBrokerScreener,
      responseSchema: ResearchHistoryResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/runs/{runId}/stages",
      summary: "Read OODA research run pipeline stages",
      handler: wrapBrokerScreener,
      requestParams: ResearchRunStagesParamsSchema,
      requestQuery: ResearchStagesQuerySchema,
      responseSchema: ResearchStagesResponseSchema,
    },
    {
      method: "post",
      path: "/api/research/runs/{runId}/stages/{stageId}",
      summary: "Control a single OODA research stage",
      handler: wrapBrokerScreener,
      requestParams: ResearchStageControlParamsSchema,
      requestBody: ResearchStageControlBodySchema,
      responseSchema: ResearchStageControlResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/settings",
      summary: "Read canonical OODA research settings",
      handler: wrapBrokerScreener,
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
      handler: wrapBrokerScreener,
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
      handler: wrapBrokerScreener,
      requestBody: ResearchEvaluateBodySchema.partial(),
      responseSchema: ResearchEvaluateResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/track-record",
      summary: "Read OODA research track record",
      handler: wrapBrokerScreener,
      responseSchema: ResearchTrackRecordResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/track-record/calibration",
      summary: "Read OODA research calibration metrics",
      handler: wrapBrokerScreener,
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
      handler: wrapBrokerScreener,
      requestQuery: ReportDownloadQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/report.xlsx",
      summary: "Download OODA research XLSX report",
      handler: wrapBrokerScreener,
      requestQuery: ReportDownloadQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/research/report.csv",
      summary: "Download OODA research CSV report",
      handler: wrapBrokerScreener,
      requestQuery: ReportDownloadQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    // #7706: screener report downloads (binary, passthrough like
    // the research downloads above).
    {
      method: "get",
      path: "/api/screener/report.pdf",
      summary: "Download screener PDF report",
      handler: wrapBrokerScreener,
      requestQuery: ReportDownloadQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/screener/report.xlsx",
      summary: "Download screener XLSX report",
      handler: wrapBrokerScreener,
      requestQuery: ReportDownloadQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/screener/report.csv",
      summary: "Download screener CSV report",
      handler: wrapBrokerScreener,
      requestQuery: ReportDownloadQuerySchema,
      responseSchema: PassthroughResponseSchema,
    },
    {
      method: "get",
      path: "/api/screener/latest",
      summary: "Read latest screener runs (SupraRes door, StockHub contract)",
      handler: screenerDoorHandler("latest"),
      responseSchema: ScreenerRunsResponseSchema,
    },
    {
      method: "get",
      path: "/api/screener/history",
      summary: "Read screener run history (SupraRes door, D1 run records)",
      handler: screenerDoorHandler("history"),
      responseSchema: ScreenerRunsResponseSchema,
    },
    {
      method: "get",
      path: "/api/screener/tasks",
      summary: "List screener tasks (SupraRes door, D1 task ledger)",
      handler: screenerDoorHandler("tasks"),
      responseSchema: ScreenerDoorResponseSchema,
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
