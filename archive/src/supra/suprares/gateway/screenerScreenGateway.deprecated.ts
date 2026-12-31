/**
 * @deprecated Superseded by the SupraRes screener service (src/supra/suprares/core/screenerScreenService.ts) behind the generated gateway in screenerRoutes.ts (#7949 merge reconciliation,
 * 2026-12-18). Archived path-mirrored per gitops §22; zero callers
 * in src at archive time; never imported, never built.
 */
/**
 * Issue #7949 — screener screen gateway (SupraRes capability home).
 *
 * The stock-screen run/read handler logic moved here from the
 * legacy marketDataResearch handler module: the generated gateway
 * binds directly to runScreenerScreen, bindings arrive through
 * the gateway context (store port env), and no Durable Object is in
 * the deterministic path. The deprecated foss/yfinance screen
 * aliases are gone with the legacy branch — no aliases.
 */
import { unauthenticatedResponse } from "../../../server/routes/handlers/routeIdentity";
import { workflowAcceptedResponse } from "../../../workflows/screenerWorkflowRoutes";
import {
  extractCheckoutEmail,
  submitPaidStockScreenOrNull,
} from "../../../server/routes/handlers/paidStockScreenSeam";
import { startStockScreenWorkflowOrNull } from "../../../workflows/screenExecutionBroker";
import { runStockScreenViaEngine } from "../../../workflows/runStockScreenViaEngine";
import { persistThenDeliverAll } from "../../../workflows/screenRunFinalize";
import {
  buildStockScreenRunSpec,
  specCanonicalFields,
  withRunProvenance,
} from "../../../workflows/stockScreenRunSpec";
import { screenAlreadyRunningDetails } from "../../../services/screenInFlight";
import { quotaExceededDetails } from "@supra/sec/throttle/userRequestQuota";
import type { Env } from "../../../types";

export interface ScreenerScreenGatewayDeps {
  env: Env;
  audit: (type: string, agent: string, payload?: Record<string, unknown>) => void;
  readSettingRaw?: ((key: string) => string | null) | undefined;
  runStockScreenViaEngine?: import("../../../workflows/runStockScreenViaEngine").RunStockScreenViaEngine;
  persistScreenerReportCanonical?: (result: {
    timestamp: string;
    universe?: unknown;
    sector?: unknown;
    provider?: unknown;
    success: boolean;
    totalScanned: number;
    matchedCount: number;
    opportunities: unknown[];
    allStocks: unknown[];
    pdfKey?: string;
    error?: string;
    trigger?: unknown;
    userLogin?: string;
    criteria?: unknown;
    patternRef?: unknown;
    presetRef?: unknown;
    pareto?: unknown;
  }) => Promise<void>;
}

/** POST|GET /api/v2/screener/screens — run or read a stock screen. */
export async function runScreenerScreen(
  deps: ScreenerScreenGatewayDeps,
  request: Request,
  url: URL,
): Promise<Response> {
  // Dedicated Yahoo Finance Market Screener
  // Issue #1007 (consolidation S3): this route no longer runs a second
  // screening engine. It executes through the ONE stock pipeline via
  // ScreenerGateways with the tenant-resolved provider (issue #4431,
  // S5/N3 — the route no longer hardcodes "yahoo"; the hub reaches
  // this route only for yahoo tenants, and any other tenant-resolved
  // provider screens through its own adapter), so scoring, result
  // shape and persistence are the pipeline's — identical to the
  // E*TRADE screen — and the run stores a canonical mas_reports
  // report in the REST idiom (persistScreenerReportCanonical, the
  // seam the /etrade/screen route uses), with provider provenance
  // in the body. Provider unavailable → the run fails visibly
  // (502, the REST screen idiom); no fallback to another
  // provider's data, no fabricated rows.
  try {
    const filters =
      request.method === "POST" ? ((await request.json().catch(() => ({}))) as any) : {};
    if (request.method === "GET") {
      if (url.searchParams.get("sector")) filters.sector = url.searchParams.get("sector");
      if (url.searchParams.get("search")) filters.search = url.searchParams.get("search");
      if (url.searchParams.get("maxRsi")) filters.maxRsi = Number(url.searchParams.get("maxRsi"));
      if (url.searchParams.get("minRsi")) filters.minRsi = Number(url.searchParams.get("minRsi"));
      if (url.searchParams.get("maxPeRatio"))
        filters.maxPeRatio = Number(url.searchParams.get("maxPeRatio"));
      if (url.searchParams.get("gainersOnly"))
        filters.gainersOnly = url.searchParams.get("gainersOnly") === "true";
      if (url.searchParams.get("losersOnly"))
        filters.losersOnly = url.searchParams.get("losersOnly") === "true";
      if (url.searchParams.get("universe")) filters.universe = url.searchParams.get("universe");
    }
    // Issue #1737: the async flag rides the POST body or the
    // GET query; stripped before schema validation.
    const asyncRequested =
      request.method === "POST"
        ? (filters as { async?: unknown }).async === true
        : url.searchParams.get("async") === "1";
    if (request.method === "POST") delete (filters as { async?: unknown }).async;
    // Issue #2373 (Slice A): the checkout contact for the paid
    // path only, read before spec building (the seam module
    // strips it like `async` so the strict schema never sees
    // it). Required when monetization is ON; ignored OFF.
    const checkoutEmail = extractCheckoutEmail(request.method, filters, url.searchParams);
    // Issue #4431 (S5/N3): the run body's providerId/brokerId
    // claims are validated against the tenant-resolved values,
    // and the tenant-resolved provider rides the spec — never a
    // per-route hardcode. A mismatch, or a tenant data provider
    // that is not a stock-screen provider, refuses here with
    // nothing started.
    const { resolveManualScreenProviders, dataProviderIdentity } =
      await import("../../../services/tenantProviders");
    const screenProviders = await resolveManualScreenProviders(deps.env, {
      providerId: (filters as { providerId?: unknown }).providerId,
      brokerId: (filters as { brokerId?: unknown }).brokerId,
    });
    if (!screenProviders.ok) return screenProviders.response;
    const tenantProvider = screenProviders.provider;
    const tenantProviderLabel = dataProviderIdentity(tenantProvider)?.displayName ?? tenantProvider;
    // Issue #2809: dual-mode admission (#2530) and the ONE shared
    // stock-screen schema (#959) are built once here by the
    // single spec builder — ND refuses 400 before any execution
    // path, sync included (never a silent deterministic
    // substitution); the universe/minScore envelope fields are
    // accepted and split out by the builder's parse step.
    const specResult = await buildStockScreenRunSpec({
      env: deps.env,
      method: request.method,
      rawFilters: filters,
      query: url.searchParams,
      asyncRequested,
      source: "market-data",
      provider: tenantProvider,
      readSettingRaw: deps.readSettingRaw,
    });
    if (!specResult.ok) {
      return Response.json({ error: specResult.error }, { status: 400 });
    }
    const universe = specResult.spec.universe;
    const userLogin = request.headers.get("x-user-login");
    if (!userLogin) return unauthenticatedResponse();
    // Issue #2908 (G1): the builder runs before auth here, so
    // the login is overlaid after it (same spec, no rebuild).
    const spec = withRunProvenance(specResult.spec, { userLogin });
    // Issue #2373 (Slice A): monetization ON routes the
    // screen through the paid seam (sibling module); null =
    // flag OFF, so the broker-or-sync path below runs
    // unchanged.
    const paid = await submitPaidStockScreenOrNull({
      env: deps.env,
      userLogin,
      checkoutEmail,
      spec,
      // Issue #4431 (S5/N3): the route's implied provider for the
      // paid seam's F9 route-vs-selection check.
      routeProvider: "yahoo",
      auditType: "market_data.screener.payment_started",
      auditAgent: "research",
      audit: deps.audit,
    });
    if (paid) return paid;
    // Issue #2827: async path via ScreenExecutionBroker
    // (store only, no deliver — the market-data route has
    // no deliver step). Broker null -> fall through to sync.
    // ND throw propagates (fail-closed).
    if (asyncRequested) {
      const started = await startStockScreenWorkflowOrNull({
        env: deps.env,
        spec,
        readSettingRaw: deps.readSettingRaw,
        // Market-data previously passed no environment /
        // portfolioContext keys; broker omits them here.
        userLogin,
      });
      if (started) {
        deps.audit("market_data.screener.enqueued", "research", {
          jobId: started.jobId,
          workflowId: started.handle.workflowId,
          universe,
          provider: tenantProvider,
        });
        return workflowAcceptedResponse(started.handle);
      }
    }
    if (universe === "ALL") {
      // Issue #4278: the sharded sync screen runs through the
      // one engine seam (was agent.runShardedRetired5828). The workflow's
      // own store step owns every SUCCESS shard; a FAILED shard
      // never reached it, so it keeps the #2861 persist-only
      // finalizer (market-data has no deliver step).
      const { results: shards } = await (deps.runStockScreenViaEngine ?? runStockScreenViaEngine)({
        env: deps.env,
        spec,
        userLogin,
        readSettingRaw: deps.readSettingRaw,
      });
      await persistThenDeliverAll({
        results: shards.filter((r) => !r.success),
        // Issue #2863: record the run's criteria with each shard's canonical copy.
        persist: (r) =>
          deps.persistScreenerReportCanonical
            ? deps.persistScreenerReportCanonical({
                ...r,
                userLogin,
                criteria: spec.filters,
                ...specCanonicalFields(spec),
              })
            : Promise.resolve(),
      });
      const failedShards = shards.filter((r) => !r.success);
      deps.audit("market_data.screener.executed", "research", {
        filterSummary: `ALL (sharded: ${shards.length} universes)`,
        count: shards.reduce((n, r) => n + r.allStocks.length, 0),
        provider: tenantProvider,
        success: failedShards.length < shards.length,
      });
      if (failedShards.length === shards.length) {
        return Response.json(
          { error: failedShards[0]?.error || `${tenantProviderLabel} unavailable` },
          { status: 502 },
        );
      }
      return Response.json({
        sharded: true,
        provider: tenantProvider,
        universes: shards.map((r) => ({
          universe: r.universe,
          provider: r.provider,
          totalScanned: r.totalScanned,
          matchedCount: r.matchedCount,
          opportunities: r.opportunities,
          stocks: r.allStocks,
          results: r.allStocks,
          discoveryMessage: r.discoveryMessage,
          scannedAt: r.timestamp,
          reportUrl: r.pdfKey
            ? `/api/v2/screener/reports.pdf?key=${encodeURIComponent(r.pdfKey)}`
            : undefined,
          success: r.success,
          error: r.error,
        })),
      });
    }
    let result;
    try {
      // Issue #4278: the sync screen runs through the one engine
      // seam (was agent.runScreen) — same spec (the provider
      // rides the command), same agent, same throw contract
      // below (429s, quota, rethrow).
      const outcome = await (deps.runStockScreenViaEngine ?? runStockScreenViaEngine)({
        env: deps.env,
        spec,
        userLogin,
        readSettingRaw: deps.readSettingRaw,
      });
      result = outcome.results[0];
    } catch (screenErr) {
      // Issue #832 parity with /etrade/screen: "already running" is
      // not a failure — a 429 the client can retry.
      // #2840: the 429 also names the in-flight run (id + status).
      const error = screenErr instanceof Error ? screenErr.message : String(screenErr);
      if (error.includes("already running")) {
        const details = screenAlreadyRunningDetails(screenErr);
        return Response.json(
          {
            error: "Screen already running",
            message: error,
            retryable: true,
            runId: details?.runId ?? null,
            status: details?.status ?? "running",
          },
          { status: 429 },
        );
      }
      // Issue #2842: quota refusal (429 with limit/usage/reset)
      // and counter failure (fail-closed 503) — never a run
      // result, never an uncounted run.
      if (error.includes("quota exceeded")) {
        const details = quotaExceededDetails(screenErr);
        return Response.json(
          {
            error: "Request quota exceeded",
            message: error,
            retryable: true,
            limit: details?.limit ?? null,
            usage: details?.usage ?? null,
            window: details?.window ?? null,
            resetAt: details?.resetAtIso ?? null,
            resetAtMs: details?.resetAtMs ?? null,
          },
          { status: 429 },
        );
      }
      if (error.includes("quota unavailable")) {
        return Response.json(
          { error: "Request quota unavailable", message: error, retryable: true },
          { status: 503 },
        );
      }
      throw screenErr;
    }
    // Issue #4278: a SUCCESS result was already stored by the
    // workflow's own store step — persisting it here would twin
    // the row. A FAILED result never reached that step, so it
    // keeps the #307/#308 + #1007 canonical-copy persist (one
    // row per generation, provider provenance in the body).
    if (!result.success) {
      await persistThenDeliverAll({
        results: [result],
        // Issue #2863: record the run's criteria with the canonical copy.
        persist: (r) =>
          deps.persistScreenerReportCanonical
            ? deps.persistScreenerReportCanonical({
                ...r,
                userLogin,
                criteria: spec.filters,
                ...specCanonicalFields(spec),
              })
            : Promise.resolve(),
      });
    }
    deps.audit("market_data.screener.executed", "research", {
      filterSummary: result.filterSummary,
      count: result.allStocks.length,
      provider: tenantProvider,
      success: result.success,
    });
    if (!result.success) {
      return Response.json(
        { error: result.error || `${tenantProviderLabel} unavailable` },
        { status: 502 },
      );
    }
    return Response.json({
      universe: result.universe,
      provider: tenantProvider,
      totalScanned: result.totalScanned,
      matchedCount: result.matchedCount,
      opportunities: result.opportunities,
      stocks: result.allStocks,
      results: result.allStocks,
      filterApplied: spec.filters,
      filterSummary: result.filterSummary,
      discoveryMessage: result.discoveryMessage,
      scannedAt: result.timestamp,
      pdfKey: result.pdfKey,
      pdfStatus: result.pdfStatus,
      pdfError: result.pdfError,
      reportUrl: result.pdfKey
        ? `/api/v2/screener/reports.pdf?key=${encodeURIComponent(result.pdfKey)}`
        : undefined,
      xlsxKey: result.xlsxKey,
      xlsxStatus: result.xlsxStatus,
      xlsxUrl: result.xlsxKey
        ? `/api/v2/screener/reports.xlsx?key=${encodeURIComponent(result.xlsxKey)}`
        : undefined,
    });
  } catch (err) {
    // Issue #4431 (S5/N3): the catch cannot see the resolved provider (resolution itself may
    // have thrown), so the message stays provider-neutral instead of naming a guessed provider.
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to run market-data screener" },
      { status: 500 },
    );
  }
}
