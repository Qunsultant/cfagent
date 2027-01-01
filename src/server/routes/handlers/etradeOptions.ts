/**
 * Issue #359-11: E*TRADE options routes extracted from
 * OrchestratorAgent.routeRequest (src/agents/orchestrator.ts). Pure move -
 * no behavior change.
 *
 * Owns the contiguous options block (between the E*TRADE broker
 * account-activity delegation and the E*TRADE watchlists block). Its
 * route list and order are pinned by tests/thin_router_inventory.test.ts
 * and tests/etrade_routes_resplit_995.test.ts; the list is not repeated
 * here, so the pins stay the one place a route change is recorded.
 *
 * The blocks were contiguous in routeRequest, so this module exports ONE
 * handler invoked from routeRequest at the EXACT position the original
 * blocks occupied in the sequential matching sequence. It returns a Response
 * when one of its paths matches, or null when none does (the orchestrator
 * then continues its sequential matching).
 *
 * Every handler ends with an explicit `return null` - never undefined.
 *
 * BOUNDARY DISCIPLINE (#290): all trading access goes through the
 * src/trading/index.ts boundary ("../../../trading"), exactly as the inline
 * code did. No direct imports of trading internals.
 *
 * The #314 single-owner handleOptionsStrategyRecommend moved here with its
 * block (slice #359-09 did the same for handleEnvironmentSwitch): it is
 * called only by the two strategy routes owned by this module.
 *
 * Handlers receive OrchestratorAgent state via EtradeOptionsRouteDeps
 * (no new globals; requestedEnv passes through the context).
 */

import type { TradingMode } from "../../../config/modeSwitch";
import { configuredAppBaseUrl } from "../../../config/envBindings";
import { screenerEventsQueue } from "../../../config/screenerEventsQueue";
import { optionsFeedProviderStamp } from "../../../services/optionsProviderContext";
import { unauthenticatedResponse } from "./routeIdentity";
import { executeOptionsRegenerate } from "./optionsRegenerate";
import type { AgentContext } from "agents";
import { ETradeService } from "../../../services/etrade";
import {
  DynamicOptionsScreener,
  createOptionsScreeningProvider,
  OPTIONS_SCREENING_PROVIDER_ID,
  recommendOptionStrategies,
  validateStrategyRequest,
  validateStrategyProfile,
  describeLlmInput,
  OptionsDataAgent,
  RecommendationAgent,
  StrategyRiskAgent,
  TradingPlatformRegistry,
  platformChainSource,
  type RiskProfile,
  type StrategyScreenFilter,
  type StrategyRequest,
} from "../../../trading";
import { buildStrategyReportInput, strategyReportArtifactLinks } from "@supra/doc";
import {
  parseOptionsDiscoveryRequest,
  parseOptionsScreenRequest,
  parseUnifiedOptionsRequest,
  resolvePanelFetchBands,
  normalizeViewedRecommendationBody,
  noViewComparisonError,
  strategyRecordControlFields,
} from "../../../trading";
import { getEtapiConfig, setRuntimeEtapiConfigOverrides } from "../../../config/etapiConfig";
import { resolveAiModelName } from "../../../agents/model";
import type { Env, ETradeOptionChain, ETradeOptionExpireDate } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import type { ScreenerDoors } from "../../../supra/suprares/doors/screenerDoors";
import { deliverGatedSlack } from "@supra/pub";
import { screenerOutcomeFromRunResult } from "@supra/pub/delivery";
import { type PanelDiscoveryResult } from "../../../services/recommendationKernel";
import {
  runComparePanelViaPipeline,
  runManualPanelViaPipeline,
} from "../../../supra/supraflo/workflows/manualPanelScreen";
import {
  buildComparisonQuestion,
  kernelSnapshotFromDataSnapshot,
  listComparisonOutcomes,
  type ProductionComparisonDeps,
} from "../../../services/comparisonRunner";
import { runPanelComparison } from "../../../services/panelComparisonDispatch";
import { getSymbolEventCalendar, toEventCalendarInfo } from "../../../services/eventCalendar";
import {
  handleOptionsLatestRuns,
  handleOptionsScansList,
  handleOptionsScansDiff,
  handleOptionsScanRunById,
  handleOptionsDiscoveryRunsList,
  handleOptionsDiscoveryRunById,
  handleOptionsIvHistory,
} from "./etradeOptionsRuns";
import {
  handleOptionsProfilesList,
  handleOptionsProfilesCreate,
  handleOptionsProfileGet,
  handleOptionsProfileUpdate,
  handleOptionsProfileDelete,
  handleOptionsStrategyReviewsList,
  handleOptionsStrategyReviewsDecide,
} from "./etradeOptionsProfiles";
import { executeLlmIdeasEvaluation, rankOptionsCompareCandidates } from "./etradeOptionsEvaluate";
import { executeOptionsScreen, executeUnifiedOptions } from "./etradeOptionsScreen";
import { runNoViewStrategies } from "./etradeOptionsNoView";
import { serveDiscoveryReport } from "./etradeOptionsDiscoveryReport";
import { recordStrategyScreenRun } from "../../../services/optionsServeRecord";
import { resolveTenantBroker } from "../../../services/tenantProviders";
import { panelAuthResponse } from "../../../services/optionsAuthFreshness";
import { resolveTenantProviders } from "../../../services/tenantProviders";

import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/routes/etradeOptions",
});

/** The subset of OrchestratorAgent surface the E*TRADE options handlers need. */
export interface EtradeOptionsRouteDeps {
  /** Worker environment (owner: OrchestratorAgent - was `this.env`). */
  env: Env;
  /** Issue #1123: set when this request is executed as an async job —
   *  inline deliveries defer to the tracked follow-up pipeline. */
  asyncJobId?: string;
  /** Issue #1123 S5a: bridge a synchronously-completed screen into
   *  the tracked follow-up pipeline. Preferred over inline delivery
   *  whenever the host provides it. */
  scheduleScreenerFollowups?: (
    outcome: import("@supra/pub/delivery").ScreenerRunOutcome,
    userLogin: string,
  ) => Promise<void>;
  /** ORM accessor (owner: OrchestratorAgent - was `this.getOrm()`). */
  getOrm?: () => DatabaseORM;
  /** Durable Object agent context (owner: OrchestratorAgent - was `this.deps`),
   * used for the SqlStorage-backed stores. */
  agentCtx?: AgentContext;
  /** Requested E*TRADE environment (owner: routeRequest local - stays inline,
   * shared with the watchlists module (#359-12); passed through here). */
  requestedEnv?: TradingMode | undefined;
  /** Screener agent (owner: OrchestratorAgent - was `this.getScreenerDoors()`). */
  getScreenerDoors(userLogin?: string): ScreenerDoors;
}

/**
 * Issue #314 — single-owner handler for options strategy discovery
 * (Workflow A2). Both spellings (`/trading/options/recommend` and the
 * advertised `POST /api/etrade/options/strategy`) delegate here, so the
 * strategy request is validated once and evaluated once by the real
 * engine (E*TRADE chain snapshot -> screened contracts ->
 * recommendOptionStrategies), with byte-identical responses.
 *
 * Honest subset vs the docs: the engine computes Black-Scholes Greeks,
 * model-implied probability of profit (N(d2)), expected value, payoff
 * curves, and a volatility-ALIGNMENT score per candidate. It does not
 * compute a standalone "IV rank" field; IV enters through the per-leg
 * impliedVolatility and the volatility-alignment score weight.
 */
export async function handleOptionsStrategyRecommend(
  request: Request,
  deps: {
    orm: any;
    env: Env;
    sessionKey: string;
    requestedEnv: TradingMode | undefined;
    storage?: any;
  },
): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Partial<StrategyRequest> | null;
  // Issue #2600: normalize BEFORE the legacy validator.
  const normalized = normalizeViewedRecommendationBody(body);
  if (normalized.noViewError) {
    return Response.json({ error: normalized.noViewError }, { status: 400 });
  }
  const validationBody = normalized.validationBody as Partial<StrategyRequest>;
  const validationError = validateStrategyRequest(validationBody);
  if (validationError) {
    return Response.json({ error: validationError }, { status: 400 });
  }

  try {
    const strategyRequest = validationBody as StrategyRequest;
    const banded = resolvePanelFetchBands(strategyRequest, normalized.farDated);
    // Issue #16: the event calendar is a server-side fact — a
    // client-supplied one is never trusted. Fetch it for this name and
    // overwrite whatever the body carried. The service never throws;
    // an uncovered result simply keeps event risk unverified.
    strategyRequest.eventCalendar = toEventCalendarInfo(
      await getSymbolEventCalendar(strategyRequest.symbol),
    );
    const userLogin = request.headers.get("x-user-login");
    if (!userLogin) return unauthenticatedResponse();
    const etrade = new ETradeService(deps.orm, deps.env, userLogin, deps.requestedEnv);
    // Issue #1378: the optional call tolerates ETradeService-shaped
    // mocks without getUniverseDeps (single_pdf_path_s4) — undefined
    // degrades to the missing-seam throw at discovery time.
    const screener = new DynamicOptionsScreener(
      etrade.client,
      undefined,
      await etrade.getUniverseDeps?.(deps.storage),
    );
    // Consolidation C1 (issue #1201, epic #1151 R1): the contract
    // screen behind strategy recommendation executes through the
    // Phase 0 ScreeningProvider (same engine, same result) — see
    // executeOptionsScreen in etradeOptionsScreen.ts.
    const provider = createOptionsScreeningProvider(OPTIONS_SCREENING_PROVIDER_ID, screener);
    const provided = await provider.screen({
      assetClass: "options",
      filter: {
        underlyingSymbols: [strategyRequest.symbol.toUpperCase().trim()],
        contractType: "BOTH",
        minDte: strategyRequest.minDte,
        maxDte: strategyRequest.maxDte,
        ...(banded.request.expirationDteBands
          ? { expirationDteBands: banded.request.expirationDteBands }
          : {}),
        minVolume: strategyRequest.minVolume,
        minOpenInterest: strategyRequest.minOpenInterest,
        maxSpreadPct: strategyRequest.maxSpreadPct,
        maxQuoteAgeSeconds: strategyRequest.maxQuoteAgeSeconds,
        limit: strategyRequest.contractLimit,
      },
    });
    if (provided.assetClass !== "options") {
      throw new Error("Options screening provider returned a non-options result.");
    }
    const screened = provided.result;
    const recommendations = recommendOptionStrategies(
      screened.contracts,
      banded.request,
      normalized.candidateLimitAll ? undefined : strategyRequest.candidateLimit,
    );
    return Response.json({
      ...recommendations,
      contracts: screened.contracts,
      screen: {
        scannedAt: screened.scannedAt,
        underlyingsScanned: screened.totalUnderlyingsScanned,
        contractsEvaluated: screened.totalContractsEvaluated,
        contractsMatched: screened.matchedCount,
        quoteQuality: screened.quoteQuality,
        fetchErrors: screened.fetchErrors,
        warnings: screened.warnings,
        validationError: screened.validationError,
        status: screened.status,
      },
      contractRejections: (screened.rejections || []).slice(0, 50),
    });
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : "Options recommendation failed",
      },
      { status: 400 },
    );
  }
}

/**
 * Handles the E*TRADE options routes (chains / expire-dates / scans /
 * iv-history / profiles / strategy) and the trading/options routes
 * (llm-ideas / compare / recommend / catalog / strategies / screen /
 * unified / config). Returns a Response on match, null when no options path
 * matches (the orchestrator then continues its sequential matching).
 */
/**
 * Issue #2180: serve a discovery run report by its stored key.
 * Owner-scoped exactly like every other discovery read (a key without the
 * owner resolves to nothing), and 404 — never a guess — when the key is
 * absent or unknown.
 */
export async function handleEtradeOptionsRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: EtradeOptionsRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;

  // Issue #223: latest autonomous options-analysis runs. Results were only
  // ever visible in the live broadcast; the scheduler now keeps the last 20
  // runs in DO storage so the panel can render what actually ran.
  // server.ts strips the /api prefix, so the DO sees /options/latest.
  if (path.endsWith("/options/latest") && request.method === "GET") {
    return handleOptionsLatestRuns(deps, request);
  }

  // Real E*TRADE REST API: Option Chains
  if (path.endsWith("/etrade/options/chains") && request.method === "GET") {
    try {
      const symbol = (url.searchParams.get("symbol") || "NVDA").toUpperCase().trim();
      const expiryYear = url.searchParams.get("expiryYear")
        ? Number(url.searchParams.get("expiryYear"))
        : undefined;
      const expiryMonth = url.searchParams.get("expiryMonth")
        ? Number(url.searchParams.get("expiryMonth"))
        : undefined;
      const expiryDay = url.searchParams.get("expiryDay")
        ? Number(url.searchParams.get("expiryDay"))
        : undefined;
      const strikePrice = url.searchParams.get("strikePrice")
        ? Number(url.searchParams.get("strikePrice"))
        : undefined;
      const noOfStrikes = url.searchParams.get("noOfStrikes")
        ? Number(url.searchParams.get("noOfStrikes"))
        : undefined;
      const chainType =
        (url.searchParams.get("chainType") as "CALL" | "PUT" | "CALLPUT") || undefined;
      const userLogin = request.headers.get("x-user-login");
      if (!userLogin) return unauthenticatedResponse();
      // #291 T5c: resolved through the platform registry (the chains
      // read is a verbatim client passthrough on the platform contract);
      // one instance serves the call and its #155 error read.
      const broker = await resolveTenantBroker(deps.env);
      const etrade = TradingPlatformRegistry.getPlatform(
        broker,
        deps.env,
        deps.getOrm?.() as DatabaseORM,
        userLogin,
        deps.requestedEnv,
      );
      const chain = await etrade.getOptionChains?.({
        symbol,
        expiryYear,
        expiryMonth,
        expiryDay,
        strikePrice,
        noOfStrikes,
        chainType,
      });
      if (!chain) {
        // Issue #155: a null chain with a recorded client error is an
        // upstream failure (expired OAuth, missing credentials,
        // network), not an empty chain — surface it as a 502 naming
        // the cause instead of a fabricated 200 empty payload.
        const upstreamError = etrade.getLastError?.();
        if (upstreamError) {
          return Response.json({ error: upstreamError, symbol }, { status: 502 });
        }
      }
      return Response.json(chain || { symbol, underlyingPrice: 0, pairs: [] });
    } catch (err) {
      return Response.json(
        {
          error: err instanceof Error ? err.message : "Failed to fetch option chains",
        },
        { status: 500 },
      );
    }
  }

  // Issue #314: the advertised POST /api/etrade/options/strategy spelling
  // (docs/architecture/domains/business/analysis-and-execution-workflows.md, Workflow A2) delegates to
  // the same single-owner strategy-discovery handler as
  // /trading/options/recommend — one logic owner, byte-identical contract.
  if (path.endsWith("/etrade/options/strategy") && request.method === "POST") {
    return handleOptionsStrategyRecommend(request, {
      orm: deps.getOrm?.() as DatabaseORM,
      env: deps.env,
      sessionKey: sessionId,
      requestedEnv: deps.requestedEnv,
      // Issue #1661: DO blob handle for full capture on this leg.
      storage: deps.agentCtx?.storage,
    });
  }

  // Real E*TRADE REST API: Option Expire Dates
  if (path.endsWith("/etrade/options/expire-dates") && request.method === "GET") {
    try {
      const symbol = (url.searchParams.get("symbol") || "NVDA").toUpperCase().trim();
      const expiryType = url.searchParams.get("expiryType") || undefined;
      const userLogin = request.headers.get("x-user-login");
      if (!userLogin) return unauthenticatedResponse();
      // #291 T5c: registry-resolved platform (verbatim passthrough
      // reads); the #155 error read stays on this same instance.
      const broker = await resolveTenantBroker(deps.env);
      const etrade = TradingPlatformRegistry.getPlatform(
        broker,
        deps.env,
        deps.getOrm?.() as DatabaseORM,
        userLogin,
        deps.requestedEnv,
      );
      const dates = (await etrade.getOptionExpireDates?.(symbol, expiryType)) ?? [];
      if (dates.length === 0) {
        // Issue #155: distinguish an upstream failure (client error
        // recorded) from a symbol that genuinely has no expirations —
        // only the genuine empty keeps the 200 empty payload.
        const upstreamError = etrade.getLastError?.();
        if (upstreamError) {
          return Response.json({ error: upstreamError, symbol }, { status: 502 });
        }
      }
      return Response.json({ count: dates.length, dates });
    } catch (err) {
      return Response.json(
        {
          error: err instanceof Error ? err.message : "Failed to fetch option expire dates",
        },
        { status: 500 },
      );
    }
  }

  // Persisted opportunity scan runs (issue #27): list -> diff -> by-id
  if (path.endsWith("/etrade/options/scans") && request.method === "GET") {
    return handleOptionsScansList(request, url, sessionId, deps);
  }

  if (path.endsWith("/etrade/options/scans/diff") && request.method === "GET") {
    return handleOptionsScansDiff(request, url, sessionId, deps);
  }

  const scanRunIdMatch = path.match(/\/etrade\/options\/scans\/([^/]+)$/);
  if (scanRunIdMatch && request.method === "GET") {
    return handleOptionsScanRunById(request, sessionId, scanRunIdMatch, deps);
  }

  // Issue #2180: discovery run report downloads (keys recorded on the
  // canonical row by the publish seam).
  if (path.endsWith("/discovery/report.pdf") && request.method === "GET") {
    return serveDiscoveryReport(request, deps, "pdf");
  }
  if (path.endsWith("/discovery/report.xlsx") && request.method === "GET") {
    return serveDiscoveryReport(request, deps, "xlsx");
  }
  if (path.endsWith("/discovery/report.csv") && request.method === "GET") {
    return serveDiscoveryReport(request, deps, "csv");
  }

  // Persisted scheduled-discovery runs (issue #126, PR-E)
  if (path.endsWith("/etrade/options/discovery-runs") && request.method === "GET") {
    return handleOptionsDiscoveryRunsList(request, url, sessionId, deps);
  }

  const discoveryRunIdMatch = path.match(/\/etrade\/options\/discovery-runs\/([^/]+)$/);
  if (discoveryRunIdMatch && request.method === "GET") {
    return handleOptionsDiscoveryRunById(request, sessionId, discoveryRunIdMatch, deps);
  }

  // IV history (issue #15)
  if (path.endsWith("/etrade/options/iv-history") && request.method === "GET") {
    return handleOptionsIvHistory(url, deps);
  }

  // Saved strategy profiles (issue #28)
  if (path.endsWith("/etrade/options/profiles") && request.method === "GET") {
    return handleOptionsProfilesList(request, sessionId, deps.env);
  }

  if (path.endsWith("/etrade/options/profiles") && request.method === "POST") {
    return handleOptionsProfilesCreate(request, sessionId, deps.env);
  }

  const profileIdMatch = path.match(/\/etrade\/options\/profiles\/([^/]+)$/);
  if (profileIdMatch && request.method === "GET") {
    return handleOptionsProfileGet(request, sessionId, profileIdMatch, deps.env);
  }
  if (profileIdMatch && request.method === "PUT") {
    return handleOptionsProfileUpdate(request, sessionId, profileIdMatch, deps.env);
  }
  if (profileIdMatch && request.method === "DELETE") {
    return handleOptionsProfileDelete(request, sessionId, profileIdMatch, deps.env);
  }

  // ==========================================
  // Dynamic Options Screener Engine Endpoint
  // ==========================================
  if (path.endsWith("/trading/options/llm-ideas") && request.method === "POST") {
    const body = (await request.json().catch(() => null)) as {
      symbol?: unknown;
      question?: unknown;
      refresh?: unknown;
    } | null;
    const symbol = typeof body?.symbol === "string" ? body.symbol.trim().toUpperCase() : "";
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    const forceRefresh = body?.refresh === true;
    if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)) {
      return Response.json({ error: "Provide a valid stock ticker symbol." }, { status: 400 });
    }
    if (!question || question.length > 4000) {
      return Response.json(
        {
          error: "Provide a natural-language question up to 4,000 characters.",
        },
        { status: 400 },
      );
    }

    const retrievedChains: ETradeOptionChain[] = [];
    const state: {
      retrievedExpirations: ETradeOptionExpireDate[];
      usedSyntheticChains: boolean;
    } = {
      retrievedExpirations: [],
      usedSyntheticChains: false,
    };
    const orm = deps.getOrm?.() as DatabaseORM;
    const cached = !forceRefresh ? await orm.getOptionsChain(symbol) : null;

    try {
      const userLogin = request.headers.get("x-user-login");
      if (!userLogin) return unauthenticatedResponse();
      const etrade = new ETradeService(orm, deps.env, userLogin, deps.requestedEnv);
      return await executeLlmIdeasEvaluation({
        ctx: deps,
        orm,
        etrade,
        userLogin,
        symbol,
        question,
        cached,
        retrievedChains,
        state,
      });
    } catch (err) {
      const error =
        err instanceof Error ? err.message : "Failed to retrieve complete E*TRADE option data.";
      const failedContractCount = retrievedChains.reduce(
        (count, chain) =>
          count +
          chain.pairs.reduce(
            (pairCount, pair) => pairCount + Number(Boolean(pair.call)) + Number(Boolean(pair.put)),
            0,
          ),
        0,
      );
      const fallbackLlmInput =
        retrievedChains.length > 0
          ? {
              id: "all",
              label: "All Expirations",
              symbol,
              question,
              expirations: state.retrievedExpirations,
              optionChains: retrievedChains.map((chain) => chain.raw ?? chain),
              systemPrompt: "Normalized options contract dataset",
              userPrompt: question,
              selection: {
                contractsAvailable: failedContractCount,
                contractsIncluded: failedContractCount,
                truncated: false,
              },
            }
          : undefined;
      return Response.json(
        {
          error,
          mode: "llm_evaluation_of_quant_candidates",
          llm: { status: "error", model: resolveAiModelName(deps.env), error },
          llmInput: fallbackLlmInput,
          retrievedData: {
            symbol,
            question,
            dataSource: state.usedSyntheticChains
              ? "synthetic option chains (TEST environment)"
              : "E*TRADE option chains",
            expirations: state.retrievedExpirations,
            optionChains: retrievedChains.map((chain) => chain.raw ?? chain),
          },
          dataCoverage: {
            expirationCount: state.retrievedExpirations.length,
            chainCount: retrievedChains.length,
            contractCount: failedContractCount,
            sentContractCount: 0,
            estimatedInputTokens: 0,
            inputTruncated: false,
          },
        },
        { status: 502 },
      );
    }
  }

  if (path.endsWith("/trading/options/compare") && request.method === "POST") {
    const body = (await request.json().catch(() => null)) as
      | (Partial<StrategyRequest> & {
          riskProfile?: RiskProfile;
          alternatives?: number;
        })
      | null;
    const validationError = validateStrategyRequest(body);
    if (validationError || !body) {
      return Response.json(
        { error: validationError || "Invalid strategy request." },
        { status: 400 },
      );
    }
    if (
      body.riskProfile !== undefined &&
      !["conservative", "balanced", "aggressive"].includes(body.riskProfile)
    ) {
      return Response.json(
        { error: "riskProfile must be conservative, balanced, or aggressive." },
        { status: 400 },
      );
    }

    try {
      const strategyRequest = body as StrategyRequest;
      const userLogin = request.headers.get("x-user-login");
      if (!userLogin) return unauthenticatedResponse();
      const etrade = new ETradeService(
        deps.getOrm?.() as DatabaseORM,
        deps.env,
        userLogin,
        deps.requestedEnv,
      );
      // Issue #3186 step 3e: the compare route runs through the one panel pipeline.
      const result = await runComparePanelViaPipeline({
        userLogin,
        strategyRequest,
        riskProfile: body.riskProfile,
        alternatives: body.alternatives,
        dataAgent: new OptionsDataAgent(
          new DynamicOptionsScreener(
            etrade.client,
            undefined,
            await etrade.getUniverseDeps?.(deps.agentCtx?.storage),
          ),
        ),
        // Issue #6101: thread deps.env so the engine run record lands in D1 — without it
        // the settlement gets the fail-closed unbound recorder and the route answers 500.
        env: deps.env,
        queue: screenerEventsQueue(deps.env),
      });
      const poolByType = new Map<
        string,
        { type: string; label: string; generated: number; bestScore: number }
      >();
      for (const c of result.strategies.candidates) {
        const e = poolByType.get(c.type) || {
          type: c.type,
          label: c.label,
          generated: 0,
          bestScore: 0,
        };
        e.generated += 1;
        e.bestScore = Math.max(e.bestScore, c.score);
        poolByType.set(c.type, e);
      }
      const common = {
        llmInput: describeLlmInput(
          strategyRequest,
          body.riskProfile || "balanced",
          result.snapshot.contracts,
          result.ranked.slice(0, 20).map((ranked) => ranked.candidate),
        ),
        quantStrategyPool: [...poolByType.values()],
        screen: result.snapshot.screen,
        contracts: result.snapshot.contracts,
        contractRejections: result.snapshot.rejections,
      };

      if (path.endsWith("/trading/options/compare")) {
        return rankOptionsCompareCandidates(deps, strategyRequest, body, result, common);
      }
    } catch (err) {
      return Response.json(
        {
          error: err instanceof Error ? err.message : "Options candidate generation failed.",
        },
        { status: 500 },
      );
    }
  }

  // Consolidation C5 (#1361): 3-way comparison outcomes
  if (path.endsWith("/trading/options/comparison/outcomes") && request.method === "GET") {
    const runId = url.searchParams.get("runId");
    if (!runId) {
      return Response.json({ error: "runId query parameter is required." }, { status: 400 });
    }
    try {
      const outcomes = await listComparisonOutcomes(undefined as never, runId, deps.env);
      return Response.json({ runId, outcomes });
    } catch (err) {
      return Response.json(
        {
          error: err instanceof Error ? err.message : "Failed to read comparison outcomes.",
        },
        { status: 500 },
      );
    }
  }

  if (path.endsWith("/trading/options/comparison") && request.method === "POST") {
    const body = (await request.json().catch(() => null)) as
      | (Partial<StrategyRequest> & {
          strategyFilter?: StrategyScreenFilter;
          riskProfile?: RiskProfile;
          alternatives?: number;
        })
      | null;
    const parsedDiscovery = parseOptionsDiscoveryRequest(body);
    if (!parsedDiscovery.ok) {
      return Response.json({ error: parsedDiscovery.error }, { status: 400 });
    }
    // Issue #2600: comparison is viewed-only (no-view refused).
    const noViewComparison = noViewComparisonError(parsedDiscovery.value.strategyMode);
    if (noViewComparison) {
      return Response.json({ error: noViewComparison }, { status: 400 });
    }
    try {
      const userLogin = request.headers.get("x-user-login");
      if (!userLogin) return unauthenticatedResponse();
      const etrade = new ETradeService(
        deps.getOrm?.() as DatabaseORM,
        deps.env,
        userLogin,
        deps.requestedEnv,
      );
      const dataAgent = new OptionsDataAgent(
        new DynamicOptionsScreener(
          etrade.client,
          undefined,
          await etrade.getUniverseDeps?.(deps.agentCtx?.storage),
        ),
      );
      const banded = resolvePanelFetchBands(
        parsedDiscovery.value.request,
        parsedDiscovery.value.farDated,
      );
      const s = await dataAgent.loadSnapshot(banded.request);
      // The shared snapshot mapping (comparisonRunner.ts), without
      // calling discoverPanel.
      const snapshot = kernelSnapshotFromDataSnapshot(s);
      if ((snapshot.contracts ?? []).length === 0) {
        return Response.json({
          status: "no_candidates",
          reason: "snapshot has no screened contracts",
          symbol: s.symbol,
          dataSource: s.dataSource,
          screen: s.screen,
          contractRejections: s.rejections,
          snapshotError: s.validationError,
        });
      }
      const riskAgent = new StrategyRiskAgent();
      const recommender = new RecommendationAgent();
      const req = parsedDiscovery.value.request;
      const question = buildComparisonQuestion(req);
      const coreArgs: ProductionComparisonDeps = {
        snapshot,
        request: req,
        question,
        riskProfile: parsedDiscovery.value.riskProfile ?? "balanced",
        strategyFilter: parsedDiscovery.value.strategyFilter,
        buildFn: (contracts, request) =>
          riskAgent.buildStrategies(contracts, request as StrategyRequest),
        rankFn: (candidates, request, profile) =>
          recommender.rank(candidates, request as unknown as StrategyRequest, profile),
        screenFn: (candidates, filter) => riskAgent.screenStrategies(candidates, filter),
        env: deps.env,
        ledgerSql: resolveAgentDbBinding(deps.env) ?? null,
      };
      // Issue #4896: the comparison dispatches through the
      // shared panel dispatch — the workflow host when the
      // gate resolves to it, else the sync engine dispatch
      // (#4399) or the direct core call (#4069), exactly as
      // before. The dispatch lives in the shared module so
      // this route stays under its size ratchet (#359); the
      // local fetch above stays on every path, since the
      // response envelope needs the snapshot's fields.
      const comparison = await runPanelComparison({
        env: deps.env,
        requestedEnv: deps.requestedEnv,
        userLogin,
        brokerId: "etrade",
        request: banded.request,
        riskProfile: parsedDiscovery.value.riskProfile ?? "balanced",
        strategyFilter: parsedDiscovery.value.strategyFilter,
        coreArgs,
      });
      const { artifact, generationNotes } = comparison;
      return Response.json({
        status: "compared",
        artifact,
        generationNotes,
        symbol: s.symbol,
        dataSource: s.dataSource,
        screen: s.screen,
        contractRejections: s.rejections,
        snapshotError: s.validationError,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return Response.json(
        {
          error: err instanceof Error ? err.message : "Options comparison failed.",
        },
        { status: 502 },
      );
    }
  }

  if (path.endsWith("/trading/options/recommend") && request.method === "POST") {
    return handleOptionsStrategyRecommend(request, {
      orm: deps.getOrm?.() as DatabaseORM,
      env: deps.env,
      sessionKey: sessionId,
      requestedEnv: deps.requestedEnv,
      // Issue #1661: DO blob handle for full capture on this leg.
      storage: deps.agentCtx?.storage,
    });
  }

  // Strategy screener (capability 2) and best-trade picker (capability 3) over the options data agent (capability 1)
  // Issue #1334: the second /trading/options/catalog handler below
  // (ex-#275, label shape) was dead — the first matching if above
  // always returned first — and its existence masked the missing
  // `label` on the live shape. Removed; the live handler above now
  // emits both name and label.
  if (
    (path.endsWith("/trading/options/strategies") ||
      path.endsWith("/trading/options/best-trade")) &&
    request.method === "POST"
  ) {
    const isBestTrade = path.endsWith("/best-trade");
    const body = (await request.json().catch(() => null)) as
      | (Partial<StrategyRequest> & {
          strategyFilter?: StrategyScreenFilter;
          riskProfile?: RiskProfile;
          alternatives?: number;
        })
      | null;
    // Issue #2600: no-view bodies run in the sibling module (null = viewed).
    const noViewResponse = await runNoViewStrategies(
      deps,
      request,
      body as Record<string, unknown> | null,
      path,
      isBestTrade,
    );
    if (noViewResponse) return noViewResponse;
    // Issue #959: the discovery request validates through the ONE
    // shared schema (src/trading/screeningSchemas.ts) — the request
    // fields and the route envelope (strategyFilter / riskProfile /
    // alternatives) are checked together, and a mis-shape is a 400
    // naming the offending field.
    const parsedDiscovery = parseOptionsDiscoveryRequest(body);
    if (!parsedDiscovery.ok) {
      return Response.json({ error: parsedDiscovery.error }, { status: 400 });
    }
    try {
      const userLogin = request.headers.get("x-user-login");
      if (!userLogin) return unauthenticatedResponse();
      const blocked = await panelAuthResponse(deps.env, userLogin, deps.requestedEnv);
      if (blocked) return blocked;
      const etrade = new ETradeService(
        deps.getOrm?.() as DatabaseORM,
        deps.env,
        userLogin,
        deps.requestedEnv,
      );
      // Consolidation C4 (#1329): Recommendation Kernel facade
      const dataAgent = new OptionsDataAgent(
        new DynamicOptionsScreener(
          etrade.client,
          undefined,
          await etrade.getUniverseDeps?.(deps.agentCtx?.storage),
        ),
      );
      const banded = resolvePanelFetchBands(
        parsedDiscovery.value.request,
        parsedDiscovery.value.farDated,
      );
      const t0 = Date.now();
      // Issue #3186 step 3e: the manual panel route runs through the
      // one panel pipeline (manualPanelScreen.ts); the shaped artifact
      // is the discoverPanel result, so downstream reads it unchanged.
      const result = await runManualPanelViaPipeline({
        userLogin,
        strategyRequest: banded.request,
        strategyFilter: parsedDiscovery.value.strategyFilter,
        riskProfile: parsedDiscovery.value.riskProfile,
        alternatives: parsedDiscovery.value.alternatives,
        dataAgent,
        env: deps.env,
        queue: screenerEventsQueue(deps.env),
      });
      const discoverPanelDurationMs = Date.now() - t0;
      const common = {
        screen: result.snapshot.screen,
        contracts: result.snapshot.contracts,
        contractRejections: result.snapshot.rejections,
        dataSource: result.snapshot.dataSource,
        snapshotError: result.snapshot.validationError,
      };
      const strategyReportInput = buildStrategyReportInput({
        action: isBestTrade ? "best-trade" : "strategies",
        request: banded.request as unknown as Record<string, any>,
        data: {
          ranked: result.ranked,
          bestTrade: result.bestTrade,
          screenedOut: result.screenedOut,
          symbol: result.snapshot.contracts?.[0]?.symbol,
        },
        symbol: result.snapshot.contracts?.[0]?.symbol,
        summary: `${result.ranked.length} ranked strateg${result.ranked.length === 1 ? "y" : "ies"} for ${parsedDiscovery.value.request.symbol}.`,
        generatedAt: new Date().toISOString(),
      });
      const t1 = Date.now();
      const strategyArtifacts = await deps
        .getScreenerDoors?.(userLogin)
        .generateAndStoreStrategyReport(strategyReportInput);
      const artifactLinks = strategyReportArtifactLinks(strategyArtifacts);
      // Slice 1: stamp tenant provider/broker into provenance (fail-open etrade/etrade).
      await recordStrategyScreenRun(
        deps.getOrm?.() as DatabaseORM,
        {
          ...strategyArtifacts,
          ...optionsFeedProviderStamp(await resolveTenantProviders(deps.env)),
          userLogin,
          symbol: parsedDiscovery.value.request.symbol,
          trigger: "manual",
          mode: isBestTrade ? "best-trade" : "strategies",
          ranked: result.ranked,
          bestTrade: result.bestTrade,
          riskReports: result.riskReports,
          screenedOut: result.screenedOut,
          screen: result.snapshot.screen,
          contracts: result.snapshot.contracts,
          dataSource: result.snapshot.dataSource,
          asyncJobId: deps.asyncJobId,
          // Issue #2600: run record carries all four controls.
          ...strategyRecordControlFields({
            strategyMode: parsedDiscovery.value.strategyMode,
            riskProfile: parsedDiscovery.value.riskProfile,
            candidateLimit: parsedDiscovery.value.candidateLimit,
            farDated: parsedDiscovery.value.farDated,
            alternatives: parsedDiscovery.value.alternatives,
            request: parsedDiscovery.value.request as Record<string, any>,
            bands: banded.bands,
            horizonLimited: banded.horizonLimited,
          }),
          submittedVia: `ui — POST ${path} (options-strategy-panel)`,
          generationDurationMs: Date.now() - t1,
          discoverPanelDurationMs,
        },
        // Issue #6101 — the strategy outcome folds onto D1.
        { env: deps.env, userLogin },
      );
      if (isBestTrade) {
        return Response.json({
          bestTrade: result.bestTrade,
          evaluations: result.legacy?.evaluations,
          nameLedger: result.legacy?.nameLedger,
          ...common,
          ...artifactLinks,
        });
      }
      return Response.json({
        status: result.ranked.length > 0 ? "ranked_candidates" : "no_candidates",
        ranked: result.ranked,
        riskReports: result.riskReports,
        screenedOut: result.screenedOut.slice(0, 50),
        excluded: result.legacy?.excluded,
        ...common,
        ...artifactLinks,
      });
    } catch (err) {
      return Response.json(
        {
          error: err instanceof Error ? err.message : "Options strategy pipeline failed",
        },
        { status: 400 },
      );
    }
  }

  if (
    path.endsWith("/trading/options/screen") &&
    (request.method === "POST" || request.method === "GET")
  ) {
    let filter: any = {};
    const userLogin = request.headers.get("x-user-login");
    if (!userLogin) return unauthenticatedResponse();
    try {
      if (request.method === "POST") {
        filter = (await request.json().catch(() => ({}))) as any;
      } else {
        // Parse GET query params
        filter = {
          sector: url.searchParams.get("sector") || undefined,
          contractType: url.searchParams.get("contractType") || undefined,
          minDelta: url.searchParams.get("minDelta")
            ? Number(url.searchParams.get("minDelta"))
            : undefined,
          maxDelta: url.searchParams.get("maxDelta")
            ? Number(url.searchParams.get("maxDelta"))
            : undefined,
          minGamma: url.searchParams.get("minGamma")
            ? Number(url.searchParams.get("minGamma"))
            : undefined,
          maxGamma: url.searchParams.get("maxGamma")
            ? Number(url.searchParams.get("maxGamma"))
            : undefined,
          minTheta: url.searchParams.get("minTheta")
            ? Number(url.searchParams.get("minTheta"))
            : undefined,
          maxTheta: url.searchParams.get("maxTheta")
            ? Number(url.searchParams.get("maxTheta"))
            : undefined,
          minImpliedVolatility: url.searchParams.get("minIv")
            ? Number(url.searchParams.get("minIv"))
            : undefined,
          maxImpliedVolatility: url.searchParams.get("maxIv")
            ? Number(url.searchParams.get("maxIv"))
            : undefined,
          minVolume: url.searchParams.get("minVolume")
            ? Number(url.searchParams.get("minVolume"))
            : undefined,
          minOpenInterest: url.searchParams.get("minOi")
            ? Number(url.searchParams.get("minOi"))
            : undefined,
          maxSpreadPct: url.searchParams.get("maxSpreadPct")
            ? Number(url.searchParams.get("maxSpreadPct"))
            : undefined,
          maxQuoteAgeSeconds: url.searchParams.get("maxQuoteAgeSeconds")
            ? Number(url.searchParams.get("maxQuoteAgeSeconds"))
            : undefined,
          minDte: url.searchParams.get("minDte")
            ? Number(url.searchParams.get("minDte"))
            : undefined,
          maxDte: url.searchParams.get("maxDte")
            ? Number(url.searchParams.get("maxDte"))
            : undefined,
          moneyness: url.searchParams.get("moneyness") || undefined,
          underlyingSymbols: url.searchParams.get("symbols")
            ? url.searchParams
                .get("symbols")!
                .split(",")
                .map((s) => s.trim())
            : undefined,
          maxUnderlyings: url.searchParams.get("maxUnderlyings")
            ? Number(url.searchParams.get("maxUnderlyings"))
            : undefined,
          limit: url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : undefined,
        };
      }

      // Issue #959: the assembled filter (POST body or GET params)
      // validates through the ONE shared options-screen schema — a
      // mis-shaped filter is a 400 naming the field, and the engine
      // receives exactly the validated filter (its internal sanitizer
      // no longer silently drops unknown keys or enum values).
      const parsedScreen = parseOptionsScreenRequest(filter);
      if (!parsedScreen.ok) {
        return Response.json({ error: parsedScreen.error }, { status: 400 });
      }
      const screenFilter = parsedScreen.value.filter;
      const screenPushToSlack = parsedScreen.value.pushToSlack;
      const screenSlackChannel = parsedScreen.value.slackChannel;
      const screenUniverseLabel = parsedScreen.value.universe;
      const screenEmailTo = parsedScreen.value.emailTo;

      const broker = await resolveTenantBroker(deps.env);
      const brokerPlatform =
        broker !== "etrade"
          ? TradingPlatformRegistry.getPlatform(
              broker,
              deps.env,
              deps.getOrm?.() as DatabaseORM,
              userLogin,
              deps.requestedEnv,
            )
          : null;
      const chainSource = brokerPlatform ? platformChainSource(brokerPlatform) : null;
      const etrade = new ETradeService(
        deps.getOrm?.() as DatabaseORM,
        deps.env,
        userLogin,
        deps.requestedEnv,
      );
      const universeDeps = await etrade.getUniverseDeps?.(deps.agentCtx?.storage);
      const screener = new DynamicOptionsScreener(
        chainSource ?? etrade.client,
        undefined,
        universeDeps,
      );
      return await executeOptionsScreen({
        ctx: deps,
        userLogin,
        screener,
        screenFilter,
        screenPushToSlack,
        screenSlackChannel,
        screenUniverseLabel,
        screenEmailTo,
        deferDelivery: Boolean(deps.asyncJobId),
        broker,
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : "Options screening failed";
      if (
        !deps.asyncJobId &&
        (filter.pushToSlack === true || filter.pushToSlack === "true" || filter.pushToSlack === "1")
      ) {
        if (deps.scheduleScreenerFollowups) {
          // Issue #1123 S5a: the failure joins the tracked pipeline
          // (failed main-job record + failed notifications).
          await deps.scheduleScreenerFollowups(
            screenerOutcomeFromRunResult(
              "options",
              { success: false, error, thesis: filter.universe },
              configuredAppBaseUrl(deps.env),
            ),
            request.headers.get("x-user-login") as string,
          );
        } else {
          const sent = await deliverGatedSlack(deps.env, {
            userLogin,
            channel: filter.slackChannel,
            text: `⚠️ Options Contract Screen FAILED — ${(filter.underlyingSymbols || []).join(", ") || filter.universe || "selected underlyings"}\nError: ${error}`,
          });
          if (!sent.ok)
            structuredLog.warn("etradeOptions.slack_failure_notification_failed", {
              message: "[Orchestrator] Slack options contract failure notification failed:",
              error: sent.error ?? "unknown error",
            });
        }
      }
      return Response.json({ error }, { status: 500 });
    }
  }

  // Issue #2603: regenerate a stored options run. Sibling of the unified
  // route: the request is rebuilt server-side from the stored record.
  if (path.endsWith("/trading/options/regenerate") && request.method === "POST") {
    return executeOptionsRegenerate({ request, sessionId, ctx: deps });
  }

  // Omnichannel Unified Options Intelligence Endpoint
  if (
    path.endsWith("/trading/options/unified") &&
    (request.method === "POST" || request.method === "GET")
  ) {
    try {
      let reqData: any = {};
      if (request.method === "POST") {
        reqData = (await request.json().catch(() => ({}))) as any;
      } else {
        reqData = {
          action: url.searchParams.get("action") || "screen",
          symbol: url.searchParams.get("symbol") || undefined,
          symbols: url.searchParams.get("symbols")
            ? url.searchParams
                .get("symbols")!
                .split(",")
                .map((s) => s.trim())
            : undefined,
          thesis: url.searchParams.get("thesis") || undefined,
          targetPrice: url.searchParams.get("targetPrice")
            ? Number(url.searchParams.get("targetPrice"))
            : undefined,
          riskProfile: url.searchParams.get("riskProfile") || undefined,
          channel: url.searchParams.get("channel") || "ui",
          limit: url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : undefined,
        };
      }

      // Issue #959: unified request validation
      const parsedUnified = parseUnifiedOptionsRequest(reqData);
      if (!parsedUnified.ok) {
        return Response.json({ error: parsedUnified.error }, { status: 400 });
      }
      reqData = {
        ...parsedUnified.value.request,
        ...(parsedUnified.value.pushToSlack !== undefined
          ? { pushToSlack: parsedUnified.value.pushToSlack }
          : {}),
        ...(parsedUnified.value.slackChannel !== undefined
          ? { slackChannel: parsedUnified.value.slackChannel }
          : {}),
      };

      return await executeUnifiedOptions({
        request,
        sessionId,
        ctx: deps,
        reqData,
      });
    } catch (err) {
      return Response.json(
        {
          error: err instanceof Error ? err.message : "Unified options query failed",
        },
        { status: 500 },
      );
    }
  }

  // Dynamic ETAPI Options Configuration & Tuning Endpoint
  if (
    path.endsWith("/trading/options/config") &&
    (request.method === "POST" || request.method === "GET")
  ) {
    try {
      if (request.method === "POST") {
        const body = (await request.json().catch(() => ({}))) as any;
        if (body.reset) {
          setRuntimeEtapiConfigOverrides(null);
        } else if (body.overrides) {
          setRuntimeEtapiConfigOverrides(body.overrides);
        }
        return Response.json({
          success: true,
          environment: deps.requestedEnv,
          config: getEtapiConfig(deps.env, deps.requestedEnv),
          message: body.reset
            ? "Reset configuration to environment defaults"
            : "Runtime configuration overrides applied",
        });
      }
      return Response.json({
        success: true,
        environment: deps.requestedEnv,
        config: getEtapiConfig(deps.env, deps.requestedEnv),
      });
    } catch (err) {
      return Response.json(
        {
          error: err instanceof Error ? err.message : "Failed to access options configuration",
        },
        { status: 500 },
      );
    }
  }

  // Issue #653: strategy candidate review endpoints.
  if (path.endsWith("/options/strategy-reviews") && request.method === "GET") {
    return handleOptionsStrategyReviewsList(url, deps);
  }
  if (path.endsWith("/options/strategy-reviews/decide") && request.method === "POST") {
    return handleOptionsStrategyReviewsDecide(request, deps);
  }

  return null;
}
