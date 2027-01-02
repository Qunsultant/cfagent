/**
 * Issue #6699 — the screener stage services for workflow
 * residency: the ScreenerStagePort stage bodies (feed, gather,
 * analysis, store, serve, deliver, goal quota, goal artifacts)
 * computed in the workflow runtime over D1/R2 ports instead of
 * the ScreenerDoors DO. Stage bodies mirror the agent's
 * (src/agents/screener-agent.ts) over the same service cores;
 * the residency differences are named, never silent:
 *
 * - run state is rebuilt per stage from the hand-off (the
 *   workflow journal is the durable state; no DO state map);
 * - the scheduled-slot claim is a D1 first-wins claim;
 * - the task ledger is the D1 ledger (#6072);
 * - applied learnings read as [] with a named log (the
 *   learnings table is DO-resident until the #6609 estate
 *   moves it);
 * - universe resolution runs the D1-ports route bundle
 *   (#4473);
 * - store generates artifacts through the one generation
 *   module with in-residency PDF and writes no DO
 *   LATEST/HISTORY caches (canonical D1 is the read surface,
 *   as on the generic market path);
 * - serve verifies artifact keys against R2;
 * - the legacy goal dispatch (screenGoalStage / runGoalScreen
 *   / goal legs) refuses by name: goal composition on generic
 *   nodes is the production path (#6072–#6074).
 */
import type { Env } from "../types";
import type {
  ScreenerStagePort,
  ScreenerAnalysisStageInput,
  ScreenerAnalysisStageOutput,
  ScreenerDeliverStageInput,
  ScreenerDeliverStageOutput,
  ScreenerFeedStageInput,
  ScreenerFeedStageOutput,
  ScreenerGatherStageInput,
  ScreenerGatherStageOutput,
  ScreenerRunRequest,
  ScreenerRunResult,
  ScreenerServeStageInput,
  ScreenerServeStageOutput,
  ScreenerStoreStageInput,
  ScreenerStoreStageOutput,
} from "../supra/suprares/ports/screenerPorts";

import { loadPortfolioBook } from "./portfolioBook";
import { planStockScreenRun } from "../workflows/stockScreenPlanner";
import { paretoFrontierForScreen } from "../workflows/paretoFrontier";
import {
  acquireUniverse,
  attachFactorGrades,
  attachPersistedSentiment,
  attachTechnicals,
  bindNasdaqUniverseDeps,
  buildAllStocks,
  getScreenerConfig,
  DynamicMarketScreener,
  fetchPlatformTechnicalsBatch,
  nasdaqUniverseProviderFromRoute,
  nasdaqUniverseRouteBundle,
  resolveUniverse,
  screenUniverse,
  selectStandouts,
  toOpportunityStock,
  UNIVERSES,
  withPersistedBarsFirst,
} from "../trading";
import { buildDataProviderPorts } from "@supra/tap";
import { createFeedDatasetAdapter } from "@supra/tap";
import { createD1ScreenerTaskStore } from "../data/d1ScreenerTaskStoreAdapter";
import { createD1DeliveryClaims } from "@supra/pub";
import { createD1QuotaPort } from "@supra/sec";
import {
  buildFeedJobRegistry,
  readPersistedSentiment,
  readPersistedTechnicalsBars,
  YAHOO_SENTIMENT_JOB_ID,
  YAHOO_TECHNICALS_JOB_ID,
  type PersistedSentimentRead,
} from "@supra/tap";
import { ScreenerTaskLedger, evaluateScreenerOutcome } from "./screenerTaskLedger";
import { applyPortfolioContextToOpportunities } from "./portfolioContextRanking";
import { generateStockReportArtifacts } from "@supra/doc";
import { generateAndStoreGoalScreenArtifacts } from "@supra/doc";
import { getReportPdf } from "@supra/doc/storage";
import { ETradeService } from "./etrade";
import { createD1McpStore } from "../data/d1McpStore";
import {
  checkAndChargeUserRequestQuotaAsync,
  resolveUserRequestQuota,
} from "@supra/sec/throttle/userRequestQuota";
import { readUserRequestQuotaSettingsFromStore } from "@supra/set";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import type { GoalDrivenScreenResult } from "./goalDrivenScreen";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/screenerStageServices",
});

interface StageState {
  userLogin: string;
  plan: ReturnType<typeof planStockScreenRun>;
  platformRunId: string;
  taskId: string | null;
  appliedLearnings: string[];
}

function d1TaskLedger(env: Env): ScreenerTaskLedger | null {
  const d1 = (env as { AGENT_DB?: D1Database }).AGENT_DB;
  if (!d1) return null;
  return new ScreenerTaskLedger(createD1ScreenerTaskStore(d1));
}

async function ensureStageState(
  env: Env,
  boundUserLogin: string,
  req: ScreenerRunRequest,
  timestamp: string,
  restore?: { platformRunId?: string; taskId?: string | null; appliedLearnings?: string[] },
): Promise<StageState> {
  const plan = planStockScreenRun(req, timestamp);
  const userLogin = req.userLogin || boundUserLogin;
  const state: StageState = {
    userLogin,
    plan,
    platformRunId: restore?.platformRunId ?? crypto.randomUUID(),
    taskId: restore?.taskId ?? null,
    appliedLearnings: restore?.appliedLearnings ?? [],
  };
  if (restore?.platformRunId !== undefined || restore?.taskId !== undefined) {
    return state;
  }
  structuredLog.info("screenerStageServices.learnings_skipped", {
    message:
      "[screenerStageServices] applied learnings skipped in workflow residency (learnings table is DO-resident until the #6609 estate moves it)",
    userLogin,
  });
  try {
    const ledger = d1TaskLedger(env);
    if (!ledger) throw new Error("AGENT_DB unbound: screener task ledger unavailable");
    const created = await ledger.create({
      trigger: req.trigger,
      universe: plan.universe,
      sector: plan.sector,
      userLogin,
      idempotencyKey: plan.idempotencyKey,
    });
    state.taskId = created.task.id;
    if (created.task.status === "queued") {
      await ledger.claim(state.taskId);
      await ledger.start(state.taskId);
    }
  } catch (err) {
    structuredLog.warn("screenerStageServices.task_ledger_create_unavailable", {
      message: `[screenerStageServices] Screener task ledger unavailable (create/begin): ${err instanceof Error ? err.message : String(err)}`,
      error: err instanceof Error ? err.message : String(err),
    });
    state.taskId = null;
  }
  return state;
}

/** Scheduled-slot claim door (#5828 audit: claimScheduledExecution preserved). */
export async function claimScheduledExecution(
  env: Env,
  userLogin: string,
  jobKey: string,
  environment?: string,
): Promise<boolean> {
  return claimScheduledSlot(env, userLogin, jobKey, environment);
}

async function claimScheduledSlot(
  env: Env,
  userLogin: string,
  jobKey: string,
  environment?: string,
): Promise<boolean> {
  const d1 = (env as { AGENT_DB?: D1Database }).AGENT_DB;
  if (!d1) {
    throw new Error(
      "SCREENER_SCHEDULED_CLAIM_D1_UNBOUND: AGENT_DB is not bound, so the scheduled-slot claim cannot be made durably in workflow residency",
    );
  }
  const slot = new Date().toISOString().slice(0, 16);
  const key = `screening:scheduled:last-slot:${userLogin}:${environment || "PROD"}:${jobKey}:${slot}`;
  // Issue #6117 (S3 key atomization) — mas_delivery_claims is keyed by
  // (run_id, destination); the scheduled-slot claim carries the whole slot
  // key as the run id and "scheduled-slot" as the destination. First-wins,
  // exactly as the single-key claim was.
  return createD1DeliveryClaims(d1).claim(key, "scheduled-slot", new Date().toISOString());
}

function envStrings(env: Env): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env as unknown as Record<string, unknown>)) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

export function createScreenerStageServices(env: Env): (userLogin: string) => ScreenerStagePort {
  return (boundUserLogin: string): ScreenerStagePort => ({
    async screenFeedStage(
      runId: string,
      input: ScreenerFeedStageInput,
    ): Promise<ScreenerFeedStageOutput> {
      const req = input.request;
      const timestamp = input.timestamp;
      const state = await ensureStageState(env, boundUserLogin, req, timestamp);
      const plan = state.plan;
      const userLogin = state.userLogin;
      const universe = plan.universe;
      const provider = plan.provider;
      const yahooDataMode = plan.yahooDataMode;
      const sector = plan.sector;
      const { QuoteTrace } = await import("../trading");
      const quoteTrace = new QuoteTrace();

      if (
        req.trigger === "scheduled" &&
        !(await claimScheduledSlot(env, userLogin, plan.scheduledClaimKey, req.environment))
      ) {
        const dupResult: ScreenerRunResult = {
          timestamp,
          trigger: req.trigger,
          provider,
          ...(yahooDataMode ? { yahooDataMode } : {}),
          universe,
          sector,
          success: false,
          totalScanned: 0,
          expectedCount: 0,
          matchedCount: 0,
          opportunities: [],
          allStocks: [],
          discoveryMessage:
            "Duplicate scheduled delivery suppressed for this account, environment, universe, and minute.",
          skippedDuplicate: true,
          ...(state.taskId ? { taskId: state.taskId } : {}),
        };
        if (state.taskId) {
          try {
            await d1TaskLedger(env)?.cancel(
              state.taskId,
              "duplicate scheduled delivery suppressed",
            );
          } catch {
            // Ledger is best-effort; the suppression result stands.
          }
        }
        return {
          timestamp,
          userLogin,
          universe,
          sector,
          provider,
          ...(yahooDataMode ? { yahooDataMode } : {}),
          symbols: input.symbols,
          expectedCount: 0,
          acquired: {
            quotes: [],
            discovery: {
              mode: "live_quotes",
              candidateCount: 0,
              listingCount: 0,
              message: dupResult.discoveryMessage,
            },
          },
          platformRunId: state.platformRunId,
          quoteTraceSummary: quoteTrace.complete(),
          taskId: state.taskId,
          appliedLearnings: state.appliedLearnings,
          duplicate: true,
          dupResult,
        };
      }

      if (input.goalScreen) {
        const goalSymbols = (input.goalScreen.symbols ?? []).map((symbol) => ({ symbol }) as never);
        return {
          timestamp,
          userLogin,
          universe,
          sector,
          provider,
          ...(yahooDataMode ? { yahooDataMode } : {}),
          symbols: goalSymbols,
          expectedCount: goalSymbols.length,
          acquired: {
            quotes: [],
            discovery: {
              mode: "live_quotes",
              candidateCount: 0,
              listingCount: 0,
              message: "Goal run — quotes are the goal runner's stock leg.",
            },
          },
          platformRunId: state.platformRunId,
          quoteTraceSummary: quoteTrace.complete(),
          taskId: state.taskId,
          appliedLearnings: state.appliedLearnings,
          goalSymbols: (goalSymbols as Array<{ symbol: string }>).map((s) => s.symbol),
        };
      }
      let symbols = input.symbols;
      if (!symbols?.length && universe !== "ALL") {
        const ports = await buildDataProviderPorts(env);
        if (!ports.config || !ports.captures) {
          throw new Error(
            "SCREENER_UNIVERSE_PORTS_MISSING: the D1 data-provider ports are unbound, so universe resolution cannot run in workflow residency (#4473)",
          );
        }
        const bundle = await nasdaqUniverseRouteBundle({
          env,
          userLogin,
          runId: state.platformRunId,
          configPort: ports.config,
          capturePort: ports.captures,
        });
        const nasdaqProvider = nasdaqUniverseProviderFromRoute(
          bundle.registry,
          bundle.configs,
          bundle.routes,
        );
        const nasdaqUniverseDeps = bindNasdaqUniverseDeps(nasdaqProvider, bundle.runContext);
        const listings = await nasdaqUniverseDeps.fetchListings();
        symbols = resolveUniverse(universe, listings);
      }
      const universeDef = UNIVERSES[universe];
      const requestedMaxSymbols = req.maxSymbols ?? universeDef.defaultMaxSymbols;
      const selectedSymbols = symbols
        ? requestedMaxSymbols > 0
          ? symbols.slice(0, requestedMaxSymbols)
          : symbols
        : [];
      const expectedCount = selectedSymbols.length;
      quoteTrace.setNasdaqSymbols(
        selectedSymbols.map((s) => (typeof s === "string" ? s : s.symbol)),
      );

      const bundle = input.quoteDeps;
      if (!bundle) {
        throw new Error(
          "SCREENER_QUOTE_DEPS_MISSING: no quote deps bound for this run — the feed stage reads through the #3941 capture-wired provider, bound by the step handler (#5823); the agent no longer binds them at stage time.",
        );
      }
      const acquired =
        provider === "yahoo"
          ? await acquireUniverse({
              mode: "yahoo",
              symbols: selectedSymbols,
              maxSymbols: selectedSymbols.length,
              exchange: req.filters?.exchange,
              yahooDeps: req.yahooDeps ?? bundle.yahoo!,
            })
          : provider === "alpaca"
            ? await acquireUniverse({
                mode: "alpaca",
                symbols: selectedSymbols,
                maxSymbols: selectedSymbols.length,
                exchange: req.filters?.exchange,
                quoteDeps:
                  bundle.alpaca ??
                  (() => {
                    throw new Error(
                      "SCREENER_QUOTE_DEPS_MISSING: no Alpaca quote deps bound for this run — the agent's platform binding did not produce an Alpaca leg.",
                    );
                  })(),
              })
            : provider === "public"
              ? await acquireUniverse({
                  mode: "public",
                  symbols: selectedSymbols,
                  maxSymbols: selectedSymbols.length,
                  exchange: req.filters?.exchange,
                  quoteDeps:
                    bundle.public ??
                    (() => {
                      throw new Error(
                        "SCREENER_QUOTE_DEPS_MISSING: no Public quote deps bound for this run — the agent's platform binding did not produce a Public leg.",
                      );
                    })(),
                })
              : await acquireUniverse({
                  mode: "etrade-only",
                  symbols: selectedSymbols,
                  maxSymbols: selectedSymbols.length,
                  exchange: req.filters?.exchange,
                  quoteDeps:
                    bundle.etrade ??
                    (() => {
                      throw new Error(
                        "SCREENER_QUOTE_DEPS_MISSING: no E*TRADE quote deps bound for this run — the agent's platform binding did not produce an E*TRADE leg.",
                      );
                    })(),
                });
      return {
        timestamp,
        userLogin,
        universe,
        sector,
        provider,
        ...(yahooDataMode ? { yahooDataMode } : {}),
        symbols: selectedSymbols,
        expectedCount,
        acquired,
        platformRunId: state.platformRunId,
        quoteTraceSummary: quoteTrace.complete(),
        taskId: state.taskId,
        appliedLearnings: state.appliedLearnings,
        ...(input.goalScreen
          ? { goalSymbols: selectedSymbols.map((s) => (typeof s === "string" ? s : s.symbol)) }
          : {}),
      };
    },

    async screenGatherStage(
      _runId: string,
      input: ScreenerGatherStageInput,
    ): Promise<ScreenerGatherStageOutput> {
      const req = input.request;
      const feedOutput = input.feedOutput;
      let historyDeps = input.historyDeps;
      if (!historyDeps) {
        throw new Error(
          "SCREENER_HISTORY_DEPS_MISSING: no history deps bound for this run — the gather stage reads through the #3941 capture-wired provider, bound by the step handler (#5823); the agent no longer binds them at stage time.",
        );
      }
      try {
        const datasetStore = createFeedDatasetAdapter(env);
        if (datasetStore) {
          const technicalsDef = buildFeedJobRegistry(envStrings(env)).get(YAHOO_TECHNICALS_JOB_ID);
          const persisted = await readPersistedTechnicalsBars(datasetStore, {
            ...(technicalsDef ? { maxAgeSeconds: technicalsDef.staleAfterMinutes * 60 } : {}),
            nowMs: Date.now(),
          });
          if (persisted && !persisted.stale) {
            historyDeps = withPersistedBarsFirst(historyDeps, persisted);
          }
        }
      } catch {
        // Persisted read unavailable — the live fallback stands.
      }
      let persistedSentiment: PersistedSentimentRead | undefined;
      try {
        const datasetStore = createFeedDatasetAdapter(env);
        if (datasetStore) {
          const sentimentDef = buildFeedJobRegistry(envStrings(env)).get(YAHOO_SENTIMENT_JOB_ID);
          const read = await readPersistedSentiment(datasetStore, {
            ...(sentimentDef ? { maxAgeSeconds: sentimentDef.staleAfterMinutes * 60 } : {}),
            nowMs: Date.now(),
          });
          if (read && !read.stale) persistedSentiment = read;
        }
      } catch {
        // Persisted read unavailable — the sentiment column gaps.
      }

      let portfolioBook;
      if (req.portfolioContext === true && !input.goalScreen) {
        const broker =
          feedOutput.provider === "etrade"
            ? new ETradeService(undefined, env, feedOutput.userLogin, req.environment)
            : null;
        portfolioBook = await loadPortfolioBook(feedOutput.provider, broker);
      }

      const technicalsBySymbol = await fetchPlatformTechnicalsBatch(
        historyDeps,
        feedOutput.acquired.quotes.map((q: { symbol: string }) => q.symbol),
        {},
      );
      const technicalsCoverage = {
        symbols: feedOutput.acquired.quotes.length,
        withMacd: [...technicalsBySymbol.values()].filter((t) => t.macdLine != null).length,
        withGap: [...technicalsBySymbol.values()].filter((t) => t.gapPercent != null).length,
        withAtr: [...technicalsBySymbol.values()].filter((t) => t.atr14 != null).length,
      };
      return {
        ...feedOutput,
        technicalsBySymbol: Object.fromEntries(technicalsBySymbol),
        technicalsCoverage,
        ...(portfolioBook ? { portfolioBook } : {}),
        persistedSentiment: persistedSentiment
          ? {
              entries: [...persistedSentiment.sentimentBySymbol.entries()],
              label: persistedSentiment.label,
              asOf: persistedSentiment.asOf,
              universeIndex: persistedSentiment.universeIndex,
              universeLabel: persistedSentiment.universeLabel,
              ageSeconds: persistedSentiment.ageSeconds,
              stale: persistedSentiment.stale,
            }
          : null,
      };
    },

    async screenAnalysisStage(
      _runId: string,
      input: ScreenerAnalysisStageInput,
    ): Promise<ScreenerAnalysisStageOutput> {
      const req = input.request;
      const gatherOutput = input.gatherOutput;
      const technicalsBySymbol = new Map(Object.entries(gatherOutput.technicalsBySymbol));
      const persistedSentiment = gatherOutput.persistedSentiment
        ? {
            sentimentBySymbol: new Map(gatherOutput.persistedSentiment.entries),
            label: gatherOutput.persistedSentiment.label,
          }
        : undefined;

      const screener = new DynamicMarketScreener();
      const acquired = gatherOutput.acquired;
      const screenResult = screenUniverse(screener, acquired, {
        ...(req.filters ?? {}),
        sector: gatherOutput.sector,
      });

      const gradedStocks = attachFactorGrades(buildAllStocks(acquired.quotes, screenResult.stocks));
      const technicalsAttached = attachTechnicals(gradedStocks, technicalsBySymbol);
      const allStocks = persistedSentiment
        ? attachPersistedSentiment(
            technicalsAttached,
            persistedSentiment.sentimentBySymbol,
            persistedSentiment.label,
          )
        : technicalsAttached;
      const sentimentCoverage = {
        symbols: acquired.quotes.length,
        withSentiment: allStocks.filter((s) => s.indicators.sentiment !== null).length,
      };
      const bySymbol = new Map(allStocks.map((s) => [s.symbol, s]));
      let opportunities = selectStandouts(
        screenResult.stocks,
        req.maxItems ?? getScreenerConfig(env).acquisition.defaultMaxItems,
      ).map((s) => {
        const opp = toOpportunityStock(s);
        const graded = bySymbol.get(s.symbol);
        return graded
          ? {
              ...opp,
              factorGrades: graded.factorGrades,
              technicals: graded.technicals,
              indicators: graded.indicators,
            }
          : opp;
      });

      let portfolioContext;
      if (req.portfolioContext === true) {
        const outcome = applyPortfolioContextToOpportunities(
          opportunities,
          gatherOutput.portfolioBook ?? {
            ok: false,
            reason: "positions-unavailable",
          },
        );
        opportunities = outcome.ranked;
        portfolioContext = outcome.marker;
      }
      return {
        ...gatherOutput,
        screenResult: {
          totalScanned: screenResult.totalScanned,
          matchedCount: screenResult.matchedCount,
          filterSummary: screenResult.filterSummary,
          ...(screenResult.ledger?.rejections?.length
            ? { rejections: screenResult.ledger.rejections }
            : {}),
        },
        allStocks,
        opportunities,
        sentimentCoverage,
        ...(portfolioContext ? { portfolioContext } : {}),
      };
    },

    async screenGoalStage(): Promise<ScreenerAnalysisStageOutput> {
      throw new Error(
        "SCREENER_GOAL_STAGE_WORKFLOW_RESIDENCY_AGENT_BOUND: the legacy goal dispatch (screenGoalStage/runGoalScreenOnEngine) runs inside the ScreenerDoors DO; workflow residency runs goal composition on generic nodes (#6072–#6074) and refuses the legacy dispatch by name",
      );
    },

    async screenStoreStage(
      runId: string,
      input: ScreenerStoreStageInput,
    ): Promise<ScreenerStoreStageOutput> {
      const req = input.request;
      const analysisOutput = input.analysisOutput;
      const state = await ensureStageState(env, boundUserLogin, req, analysisOutput.timestamp, {
        platformRunId: analysisOutput.platformRunId,
        taskId: analysisOutput.taskId,
        appliedLearnings: analysisOutput.appliedLearnings,
      });

      if (input.goalScreen) {
        const envelope: Record<string, unknown> = {
          taskId: (analysisOutput.goalTask as { id?: string } | undefined)?.id,
          scenarioSource: input.goalScreen.scenarioSource,
          trigger: req.trigger,
          result: analysisOutput.goalResult,
          ...(runId ? { idempotencyKey: runId } : {}),
          ...(input.goalScreen.provider ? { provider: input.goalScreen.provider } : {}),
        };
        let stored = false;
        let reportId: string | undefined;
        let storeError: string | undefined;
        try {
          const storedId = await input.storeReport(envelope, state.userLogin, {
            goalScreen: input.goalScreen,
          });
          stored = true;
          if (typeof storedId === "string") reportId = storedId;
        } catch (err) {
          stored = false;
          storeError = err instanceof Error ? err.message : String(err);
        }
        return {
          ...analysisOutput,
          goalEnvelope: envelope,
          payload: envelope,
          stored,
          ...(reportId ? { reportId } : {}),
          ...(storeError ? { storeError } : {}),
        };
      }

      const acquired = analysisOutput.acquired;
      const result: ScreenerRunResult = {
        timestamp: analysisOutput.timestamp,
        trigger: req.trigger,
        provider: analysisOutput.provider,
        ...(req.broker ? { broker: req.broker } : {}),
        ...(req.environment ? { environment: req.environment } : {}),
        ...(req.mode ? { mode: req.mode } : {}),
        ...(req.modeSource ? { modeSource: req.modeSource } : {}),
        ...(analysisOutput.yahooDataMode ? { yahooDataMode: analysisOutput.yahooDataMode } : {}),
        universe: analysisOutput.universe as never,
        sector: analysisOutput.sector,
        success: true,
        totalScanned: analysisOutput.screenResult.totalScanned,
        expectedCount: analysisOutput.expectedCount,
        matchedCount: analysisOutput.screenResult.matchedCount,
        opportunities: analysisOutput.opportunities,
        allStocks: analysisOutput.allStocks,
        discoveryMessage: acquired.discovery.message,
        technicalsCoverage: analysisOutput.technicalsCoverage,
        sentimentCoverage: analysisOutput.sentimentCoverage,
        filterSummary: analysisOutput.screenResult.filterSummary as string,
        ...(req.filters ? { criteria: req.filters } : {}),
        ...(acquired.partial ? { partial: acquired.partial } : {}),
        ...(analysisOutput.screenResult.rejections
          ? {
              rejections: analysisOutput.screenResult.rejections as ScreenerRunResult["rejections"],
            }
          : {}),
        ...(analysisOutput.portfolioContext
          ? { portfolioContext: analysisOutput.portfolioContext }
          : {}),
      };
      if (state.taskId) result.taskId = state.taskId;
      if (state.platformRunId) result.runId = state.platformRunId;
      if (state.appliedLearnings.length > 0) result.appliedLearnings = state.appliedLearnings;
      const traceSummary = analysisOutput.quoteTraceSummary;
      result.quoteTrace = {
        traceId: traceSummary.traceId,
        symbolCount: traceSummary.uniqueSymbolCount,
        batchCount: traceSummary.batchesTotal,
        quotesReceived: traceSummary.quotesReceived,
        quotesFailed: traceSummary.quotesFailed,
        failuresByCategory: traceSummary.failuresByCategory as Record<string, number>,
        batches: [],
      };
      result.pareto = paretoFrontierForScreen(result.allStocks);

      await generateStockReportArtifacts({
        env,
        result,
        userLogin: state.userLogin,
        formats: ["pdf", "xlsx", "csv"],
      });
      if (state.taskId) {
        try {
          const evaluation = evaluateScreenerOutcome(
            {
              success: result.success,
              runTimestamp: result.timestamp,
              totalScanned: result.totalScanned,
              matchedCount: result.matchedCount,
              opportunities: result.opportunities.length,
              partial: !!result.partial,
              qualificationPresent: !!result.partial,
              error: result.error ?? null,
            },
            new Date().toISOString(),
          );
          await d1TaskLedger(env)?.complete(state.taskId, {
            runTimestamp: result.timestamp,
            totalScanned: result.totalScanned,
            matchedCount: result.matchedCount,
            opportunitiesCount: result.opportunities.length,
            partial: !!result.partial,
            evaluation,
          });
        } catch (err) {
          structuredLog.warn("screenerStageServices.task_ledger_complete_unavailable", {
            message: `[screenerStageServices] Screener task ledger unavailable (complete): ${err instanceof Error ? err.message : String(err)}`,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      const payload = {
        ...result,
        ...(result.xlsxKey ? { xlsxKey: result.xlsxKey } : {}),
        ...(result.csvKey ? { csvKey: result.csvKey } : {}),
        trigger: req.trigger,
      };
      let stored = false;
      let reportId: string | undefined;
      let storeError: string | undefined;
      try {
        const storedId = await input.storeReport(payload, state.userLogin);
        stored = true;
        if (typeof storedId === "string") reportId = storedId;
      } catch (err) {
        stored = false;
        storeError = err instanceof Error ? err.message : String(err);
      }
      return {
        ...analysisOutput,
        result,
        payload,
        stored,
        ...(reportId ? { reportId } : {}),
        ...(storeError ? { storeError } : {}),
      };
    },

    async screenServeStage(
      runId: string,
      input: ScreenerServeStageInput,
    ): Promise<ScreenerServeStageOutput> {
      const storeOutput = input.storeOutput;
      const result = storeOutput.result;
      const formats: { format: "pdf" | "xlsx" | "csv"; key?: string; status?: string }[] = [];
      if (result) {
        if (result.pdfKey || result.pdfStatus) {
          formats.push({
            format: "pdf",
            ...(result.pdfKey ? { key: result.pdfKey } : {}),
            ...(result.pdfStatus ? { status: result.pdfStatus } : {}),
          });
        }
        if (result.xlsxKey || result.xlsxStatus) {
          formats.push({
            format: "xlsx",
            ...(result.xlsxKey ? { key: result.xlsxKey } : {}),
            ...(result.xlsxStatus ? { status: result.xlsxStatus } : {}),
          });
        }
        if (result.csvKey || result.csvStatus) {
          formats.push({
            format: "csv",
            ...(result.csvKey ? { key: result.csvKey } : {}),
            ...(result.csvStatus ? { status: result.csvStatus } : {}),
          });
        }
        for (const entry of formats) {
          if (!entry.key) continue;
          const artifact = await getReportPdf(env, entry.key);
          if (!artifact) {
            throw new Error(
              `SCREENER_SERVE_ARTIFACT_MISSING: served ${entry.format} artifact "${entry.key}" is absent from agent storage for run ${runId} — refusing to claim it served.`,
            );
          }
        }
      }
      return {
        ...storeOutput,
        servedReport: {
          ...(storeOutput.reportId ? { reportId: storeOutput.reportId } : {}),
          formats,
          servedAt: new Date().toISOString(),
        },
      };
    },

    async screenDeliverStage(
      _runId: string,
      input: ScreenerDeliverStageInput,
    ): Promise<ScreenerDeliverStageOutput> {
      const serveOutput = input.serveOutput;
      if (!input.deliver) {
        return {
          ...serveOutput,
          delivered: false,
          deliverSkipped: true,
          deliverSkipReason: input.deliverSkipReason ?? "delivery_not_requested",
        };
      }
      let delivered = false;
      let deliverError: string | undefined;
      try {
        await input.deliverOutcome(serveOutput.payload, serveOutput.userLogin, {
          ...(input.goalScreen ? { goalScreen: input.goalScreen } : {}),
          deliveryId: input.deliveryId,
          ...(input.delivery ? { delivery: input.delivery } : {}),
          ...(input.stageChain ? { stageChain: input.stageChain } : {}),
          ...(input.chainId ? { chainId: input.chainId } : {}),
          ...(serveOutput.reportId ? { canonicalReportId: serveOutput.reportId } : {}),
        });
        delivered = true;
      } catch (err) {
        delivered = false;
        deliverError = err instanceof Error ? err.message : String(err);
      }
      return {
        ...serveOutput,
        delivered,
        ...(deliverError ? { deliverError } : {}),
      };
    },

    async chargeGoalScreenQuota(input: { userLogin: string; runId: string }): Promise<void> {
      const d1 = (env as { AGENT_DB?: D1Database }).AGENT_DB;
      if (!d1) {
        throw new Error(
          "USER_REQUEST_QUOTA_D1_UNBOUND: AGENT_DB is not bound, so the goal quota cannot be charged durably in workflow residency",
        );
      }
      const policy = resolveUserRequestQuota(
        env,
        await readUserRequestQuotaSettingsFromStore(createD1McpStore(d1), input.userLogin),
      );
      if (policy.invalid.length > 0) {
        structuredLog.warn("screenerStageServices.user_request_quota_policy_invalid", {
          message: `[screenerStageServices] user request quota config error: ${policy.invalid.join(", ")} — falling back to defaults`,
          invalid: policy.invalid,
        });
      }
      await checkAndChargeUserRequestQuotaAsync({
        port: createD1QuotaPort(d1),
        policy,
        tenantId: input.userLogin,
        userLogin: input.userLogin,
        kind: "goalScreen",
        runId: input.runId,
      });
    },

    async generateGoalScreenArtifacts(result: GoalDrivenScreenResult) {
      if (!env.REPORTS_BUCKET) {
        const error =
          "GOAL_ARTIFACT_RESIDENCY_BUCKET_UNBOUND: workflow-residency goal artifacts need the REPORTS_BUCKET binding — refusing to claim artifacts with nowhere durable to store them";
        return {
          pdfStatus: "failed" as const,
          pdfError: error,
          xlsxStatus: "failed" as const,
          xlsxError: error,
          csvStatus: "failed" as const,
          csvError: error,
        };
      }
      return generateAndStoreGoalScreenArtifacts(env, result);
    },
  });
}
