/**
 * Issue #7838 — screen run/read, extracted from
 * handleMarketDataCompareScreenRoutes' screen branch
 * (marketDataResearch.ts) into the SupraRes service home,
 * transport stripped: typed input + the resolved userLogin
 * parameter. No Request, no path, no header — the x-user-login
 * read the handler performed is gone; identity is the caller's
 * resolved login, so a spoofed header can never name another
 * user.
 *
 * The run executes through the ONE stock pipeline: tenant-
 * resolved provider (#4431), the shared spec builder (#2809
 * dual-mode admission + #959 strict schema), the paid seam
 * (#2373), the async workflow broker (#2827), and the engine
 * seam (#4278). MCP input fields are honored here, not dropped
 * in translation: structured filters merge over the resolved
 * preset's criteria (#4434, explicit filters win field by
 * field), presetId resolves against the caller's own D1 presets
 * with presetRef provenance, executionMode is validated
 * (#4363) and carried onto the spec/command (delivery "async"
 * enqueues), receiptEmail is the paid path's checkout contact
 * (#4435), and screenMode/screenIntent go through the spec
 * builder's admission (#2530).
 */
import type { AgentName, Env } from "../../../types";
import type { JobExecutionMode } from "../../../data/jobPipelinePorts";
import { workflowAcceptedResponse } from "../../supraflo/workflows/screenerWorkflowRoutes";
import { submitPaidStockScreenOrNull } from "../../../server/routes/handlers/paidStockScreenSeam";
import { startStockScreenWorkflowOrNull } from "../../supraflo/workflows/screenExecutionBroker";
import { runStockScreenViaEngine } from "../../supraflo/workflows/runStockScreenViaEngine";
import { persistThenDeliverAll } from "../../supraflo/workflows/screenRunFinalize";
import { buildStockScreenRunSpec } from "../../supraflo/workflows/stockScreenRunSpec";
import {
  specCanonicalFields,
  withRunProvenance,
} from "../../supraflo/workflows/stockScreenSpecTypes";
import { screenAlreadyRunningDetails } from "../../../services/screenInFlight";
import { quotaExceededDetails } from "@supra/sec/throttle/userRequestQuota";
import {
  assertExecutionModeSupported,
  resolveExecutionMode,
} from "../../supraflo/core/jobPipelineConfig";
import { ScreenerServiceError } from "./screenerServiceError";
import type { ScreenerPresetService } from "./screenerPresetService";

export interface ScreenRunInput {
  /** REST body (the filter object + envelope) or MCP structured filters. */
  filters?: Record<string, unknown>;
  universe?: string;
  async?: boolean;
  /** Checkout contact for the paid path (REST `email`). */
  email?: string;
  /** Checkout contact for the paid path (MCP `receiptEmail`, #4435). */
  receiptEmail?: string;
  /** A stored preset of the caller's own (#4434). */
  presetId?: string;
  /** The run's execution mode (#4363); delivery "async" enqueues. */
  executionMode?: Partial<JobExecutionMode>;
  screenMode?: "deterministic" | "non-deterministic";
  screenIntent?: string;
  /** GET query params the spec builder reads (screen_read). */
  query?: Record<string, string>;
  method?: "POST" | "GET";
}

/** GET screen_read query — every param arrives as a string. */
export interface ScreenReadInput {
  sector?: string;
  search?: string;
  maxRsi?: string;
  minRsi?: string;
  maxPeRatio?: string;
  gainersOnly?: string;
  losersOnly?: string;
  universe?: string;
  async?: string;
  email?: string;
}

export interface ScreenRunOutcome {
  status: number;
  body: Record<string, unknown>;
}

export interface ScreenerScreenServiceDeps {
  audit(
    type: string,
    agent: AgentName | "judge" | "nlq" | "orchestrator",
    payload: Record<string, unknown>,
  ): void;
  readSettingRaw?: ((key: string) => string | null) | undefined;
  runStockScreenViaEngine?: import("../../supraflo/workflows/runStockScreenViaEngine").RunStockScreenViaEngine;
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

async function outcomeFromResponse(res: Response): Promise<ScreenRunOutcome> {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

export function createScreenerScreenService(
  env: Env,
  deps: ScreenerScreenServiceDeps,
  presets: ScreenerPresetService,
) {
  async function screenRun(input: ScreenRunInput, userLogin: string): Promise<ScreenRunOutcome> {
    if (!userLogin) {
      throw new ScreenerServiceError(401, "An authenticated E*TRADE account is required.", {
        code: "FAILURE_AUTH_NO_SESSION",
        details: { success: false },
      });
    }
    const method = input.method ?? "POST";
    const filters: Record<string, unknown> = { ...(input.filters ?? {}) };
    if (input.universe !== undefined) filters.universe = input.universe;
    if (input.screenMode !== undefined) filters.screenMode = input.screenMode;
    if (input.screenIntent !== undefined) filters.screenIntent = input.screenIntent;

    // #4434: preset criteria are the base; explicit filters win
    // field by field; the run's universe wins over the preset's.
    let presetRef: { presetId: string; resolvedAt: string } | undefined;
    if (input.presetId !== undefined) {
      const presetId = input.presetId.trim();
      if (!presetId) {
        throw new ScreenerServiceError(
          400,
          "presetId was supplied blank — a preset run names a stored preset id. No screen ran.",
          { code: "preset_not_found" },
        );
      }
      const resolved = await presets.resolvePresetForRun(presetId, userLogin);
      if (resolved.assetClass !== "stocks") {
        throw new ScreenerServiceError(
          400,
          `preset "${presetId}" is an options preset and cannot filter a stock screen. No screen ran.`,
          { code: "FAILURE_SCREENER_REQUEST_INVALID" },
        );
      }
      const explicit = { ...filters };
      for (const key of Object.keys(filters)) delete filters[key];
      Object.assign(filters, resolved.criteria, explicit);
      if (input.universe !== undefined) filters.universe = input.universe;
      presetRef = { presetId, resolvedAt: new Date().toISOString() };
    }

    // #4363: validate the execution mode before any run starts.
    let executionMode: JobExecutionMode | undefined;
    if (input.executionMode !== undefined) {
      try {
        executionMode = resolveExecutionMode(input.executionMode);
        assertExecutionModeSupported(executionMode);
      } catch (err) {
        throw new ScreenerServiceError(400, err instanceof Error ? err.message : String(err), {
          code: "FAILURE_SCREENER_REQUEST_INVALID",
        });
      }
    }

    const asyncRequested =
      input.async === true || filters.async === true || executionMode?.delivery === "async";
    delete filters.async;
    // #2373/#4435: the checkout contact, stripped before the
    // strict schema; required only when the paid gate demands it.
    const checkoutEmail = (
      input.receiptEmail ??
      input.email ??
      (typeof filters.email === "string" ? filters.email : "")
    ).trim();
    delete filters.email;

    try {
      // #4431 (S5/N3): providerId/brokerId claims validated
      // against the tenant-resolved values; the tenant-resolved
      // provider rides the spec — never a per-route hardcode.
      const { resolveManualScreenProviders, dataProviderIdentity } =
        await import("../../../services/tenantProviders");
      const screenProviders = await resolveManualScreenProviders(env, {
        providerId: filters.providerId,
        brokerId: filters.brokerId,
        dataMode: filters.dataMode,
      });
      if (!screenProviders.ok) return outcomeFromResponse(screenProviders.response);
      const tenantProvider = screenProviders.provider;
      const tenantProviderLabel =
        dataProviderIdentity(tenantProvider)?.displayName ?? tenantProvider;
      // #2809: dual-mode admission + the ONE shared schema, built
      // once by the single spec builder.
      const specResult = await buildStockScreenRunSpec({
        env,
        method,
        rawFilters: filters,
        query: new URLSearchParams(input.query ?? {}),
        asyncRequested,
        source: "market-data",
        provider: tenantProvider,
        readSettingRaw: deps.readSettingRaw,
      });
      if (!specResult.ok) {
        throw new ScreenerServiceError(400, specResult.error, {
          code: "FAILURE_SCREENER_REQUEST_INVALID",
        });
      }
      const universe = specResult.spec.universe;
      const spec = {
        ...withRunProvenance(specResult.spec, {
          userLogin,
          dataMode: screenProviders.dataMode,
          brokerInvolved: screenProviders.brokerInvolved,
          ...(presetRef ? { presetRef } : {}),
        }),
        ...(executionMode ? { executionMode } : {}),
      };
      // #2373: monetization ON routes through the paid seam;
      // null = flag OFF, broker-or-sync below runs unchanged.
      const paid = await submitPaidStockScreenOrNull({
        env,
        userLogin,
        checkoutEmail,
        spec,
        routeProvider: "yahoo",
        auditType: "market_data.screener.payment_started",
        auditAgent: "research",
        audit: deps.audit,
      });
      if (paid) return outcomeFromResponse(paid);
      // #2827: async path via ScreenExecutionBroker (store only,
      // no deliver). Broker null -> fall through to sync.
      if (asyncRequested) {
        const started = await startStockScreenWorkflowOrNull({
          env,
          spec,
          readSettingRaw: deps.readSettingRaw,
          userLogin,
        });
        if (started) {
          deps.audit("market_data.screener.enqueued", "research", {
            jobId: started.jobId,
            workflowId: started.handle.workflowId,
            universe,
            provider: tenantProvider,
          });
          return outcomeFromResponse(workflowAcceptedResponse(started.handle));
        }
      }
      if (universe === "ALL") {
        // #4278: the sharded sync screen through the one engine
        // seam; FAILED shards keep the #2861 persist-only
        // finalizer (market-data has no deliver step).
        const { results: shards } = await (deps.runStockScreenViaEngine ?? runStockScreenViaEngine)(
          {
            env,
            spec,
            userLogin,
            readSettingRaw: deps.readSettingRaw,
          },
        );
        await persistThenDeliverAll({
          results: shards.filter((r) => !r.success),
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
          throw new ScreenerServiceError(
            502,
            failedShards[0]?.error || `${tenantProviderLabel} unavailable`,
            { code: "FAILURE_SCREEN_RUN_FAILED" },
          );
        }
        return {
          status: 200,
          body: {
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
          },
        };
      }
      let result;
      try {
        const outcome = await (deps.runStockScreenViaEngine ?? runStockScreenViaEngine)({
          env,
          spec,
          userLogin,
          readSettingRaw: deps.readSettingRaw,
        });
        result = outcome.results[0];
      } catch (screenErr) {
        // #832 parity: "already running" is a retryable 429
        // naming the in-flight run (#2840).
        const error = screenErr instanceof Error ? screenErr.message : String(screenErr);
        if (error.includes("already running")) {
          const details = screenAlreadyRunningDetails(screenErr);
          throw new ScreenerServiceError(429, "Screen already running", {
            code: "FAILURE_SCREENER_ALREADY_RUNNING",
            details: {
              message: error,
              retryable: true,
              runId: details?.runId ?? null,
              status: details?.status ?? "running",
            },
          });
        }
        // #2842: quota refusal / counter failure — never a run
        // result, never an uncounted run.
        if (error.includes("quota exceeded")) {
          const details = quotaExceededDetails(screenErr);
          throw new ScreenerServiceError(429, "Request quota exceeded", {
            code: "FAILURE_SCREENER_QUOTA_EXCEEDED",
            details: {
              message: error,
              retryable: true,
              limit: details?.limit ?? null,
              usage: details?.usage ?? null,
              window: details?.window ?? null,
              resetAt: details?.resetAtIso ?? null,
              resetAtMs: details?.resetAtMs ?? null,
            },
          });
        }
        if (error.includes("quota unavailable")) {
          throw new ScreenerServiceError(503, "Request quota unavailable", {
            code: "FAILURE_SCREENER_QUOTA_UNAVAILABLE",
            details: { message: error, retryable: true },
          });
        }
        throw screenErr;
      }
      // #4278: SUCCESS was stored by the workflow's store step;
      // a FAILED result keeps the canonical-copy persist.
      if (!result.success) {
        await persistThenDeliverAll({
          results: [result],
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
        throw new ScreenerServiceError(502, result.error || `${tenantProviderLabel} unavailable`, {
          code: "FAILURE_SCREEN_RUN_FAILED",
        });
      }
      return {
        status: 200,
        body: {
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
        },
      };
    } catch (err) {
      if (err instanceof ScreenerServiceError) throw err;
      throw new ScreenerServiceError(
        500,
        err instanceof Error ? err.message : "Failed to run market-data screener",
        { code: "FAILURE_UNEXPECTED_ERROR" },
      );
    }
  }

  async function screenRead(input: ScreenReadInput, userLogin: string): Promise<ScreenRunOutcome> {
    const filters: Record<string, unknown> = {};
    if (input.sector) filters.sector = input.sector;
    if (input.search) filters.search = input.search;
    if (input.maxRsi) filters.maxRsi = Number(input.maxRsi);
    if (input.minRsi) filters.minRsi = Number(input.minRsi);
    if (input.maxPeRatio) filters.maxPeRatio = Number(input.maxPeRatio);
    if (input.gainersOnly) filters.gainersOnly = input.gainersOnly === "true";
    if (input.losersOnly) filters.losersOnly = input.losersOnly === "true";
    if (input.universe) filters.universe = input.universe;
    const query: Record<string, string> = {};
    for (const [key, value] of Object.entries(input)) {
      if (typeof value === "string") query[key] = value;
    }
    return screenRun(
      {
        filters,
        async: input.async === "1",
        email: input.email,
        query,
        method: "GET",
      },
      userLogin,
    );
  }

  return { screenRun, screenRead };
}

export type ScreenerScreenService = ReturnType<typeof createScreenerScreenService>;
