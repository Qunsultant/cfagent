/**
 * Issue #995: E*TRADE options route sub-domain module, split out of
 * src/agents/routes/etradeOptions.ts to restore the #359 <50 KB route
 * module target. Pure move — no behavior change.
 *
 * The dispatcher in etradeOptions.ts owns every route condition (the
 * #359 extraction pins and the thin-router inventory anchor the
 * conditions, the schema-parse calls, and the ETradeService
 * construction sites to that file); this module owns the manual options screen and unified options execution (post-parse tails)
 * handler bodies it delegates to. Each function is invoked only after
 * its route condition has matched, and returns the Response the
 * original inline block returned.
 */

import { deliverGatedSlack, createLazySupraPubSuppressor } from "@supra/pub";
import { unauthenticatedResponse } from "./routeIdentity";
import {
  DynamicOptionsScreener,
  UnifiedOptionsService,
  parseOptionsScreenRequest,
  buildOpportunityScanSummary,
  bodyPresentFields,
  OptionsDataAgent,
  RecommendationAgent,
  StrategyRiskAgent,
  resolveStrategyMode,
  type OpportunityScanResult,
} from "../../../trading";
import { buildStrategyReportInput, strategyReportArtifactLinks } from "@supra/doc";
// Issue #7213: the options report adapter is imported directly, not through
// the trading barrel — the barrel no longer re-exports it.
import { adaptOpportunityScanToOptionScreenResult } from "@supra/doc";
import {
  createScannerScreenPorts,
  type ScannerPipelineRequest,
} from "../../../supra/supraflo/workflows/strategyScreenPorts";
import { buildOptionsDiscoveryPorts } from "../../../data/createOptionsDiscoveryPorts";
import { isDemoCalibratedChainsEnabled } from "../../../config/demoMode";
import { buildDataProviderPorts } from "../../../data/buildDataProviderPorts";
import {
  recordOptionsRunOutcome,
  storeOptionsCanonicalReport,
} from "../../../services/optionsServeRecord";
import { resolveTenantProviders, type BrokerId } from "../../../services/tenantProviders";
import type { Env } from "../../../types";
import {
  resolveTenantProviderContext,
  withProviderProvenance,
} from "../../../services/optionsProviderContext";
import {
  resolveUnifiedScanHostDispatch,
  runUnifiedScanViaHost,
} from "../../../services/unifiedScanHostDispatch";
import { getEventCalendarCoverage, toEventCalendarInfo } from "../../../services/eventCalendar";
import type { EtradeOptionsRouteDeps } from "./etradeOptions";
import {
  createOptionsScreenPorts,
  optionsArtifactKey,
} from "../../../supra/supraflo/workflows/optionsScreenPorts";
import { createManualOptionsCanonicalLeg } from "../../../supra/supraflo/workflows/optionsCanonicalLeg";
import {
  optionsEngineStoresFromEnv,
  optionsEngineStoresIfAvailable,
  optionsEngineStoresInMemory,
  optionsStageStorageFromArtifacts,
  runOptionsScreenViaEngine,
} from "../../../supra/supraflo/workflows/optionsScreenEngine";
import type { OptionsStageStorage } from "../../../supra/supraflo/workflows/optionsScreenPortTypes";
import {
  awaitOptionsWorkflowRun,
  optionsWorkflowRunDepsFromEnv,
  startOptionsScreenWorkflow,
} from "../../../supra/supraflo/adapters/optionsWorkflowHost";
import {
  createManualOptionsRecordBuilder,
  createManualOptionsScreenDelivery,
} from "../../../supra/supraflo/workflows/manualOptionsScreen";
import { createD1StageClaimStore } from "../../../data/stageClaimsStore";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { getOtelJobPipelineObservers } from "../../../observability/otelJobPipelineObservers";
import { generationId, newRunId } from "../../../services/executionTreeIds";
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/routes/etradeOptionsScreen",
});

/**
 * Issue #8483 — stage checkpoint storage for the sync/unified
 * screen legs. On the DO mount the agent context storage is the
 * checkpoint home, unchanged. On the Worker mount there is no
 * agentCtx: checkpoints land in the D1 job-artifact store scoped
 * by the run id (the same artifact home the workflow-host leg
 * reads back through optionsStageStorageFromArtifacts), so the
 * read-back below resolves the artifacts the stages wrote.
 * Unbound AGENT_DB (local/ephemeral runs) keeps the checkpoints
 * in an in-memory map for this request only — the read-back is
 * same-request, and the durable record is the canonical write.
 */
function optionsStageStorage(ctx: EtradeOptionsRouteDeps, runId: string): OptionsStageStorage {
  const doStorage = ctx.agentCtx?.storage as OptionsStageStorage | undefined;
  if (doStorage) return doStorage;
  const stores = optionsEngineStoresIfAvailable(ctx.env);
  if (stores) return optionsStageStorageFromArtifacts(stores.stores.artifacts, runId);
  const memory = new Map<string, unknown>();
  return {
    put: async (key, value) => {
      memory.set(key, value);
    },
    get: async <T>(key: string): Promise<T | undefined> => memory.get(key) as T | undefined,
  };
}

type OptionsScreenValue = Extract<
  ReturnType<typeof parseOptionsScreenRequest>,
  { ok: true }
>["value"];

/**
 * Issue #4450 — the manual route's dispatch decision: the host path
 * only when all three gates hold, else the unchanged sync dispatch.
 * A gate that fails is not an error — the sync path is the same
 * pipeline, and the run's behaviour is unchanged. No gate decision
 * is logged: the serving residency is observable from the run's job
 * record (a host run's job is defined in the D1 residency).
 */
export interface ManualScreenDispatchDecision {
  route: "host" | "sync";
  reason: string;
}

export function manualScreenDispatchRoute(input: {
  broker: BrokerId;
  filter: { underlyingSymbols?: unknown };
  env: Env;
}): ManualScreenDispatchDecision {
  // Gate 1 — the residency binds one broker directly, so a screen
  // for any other resolved broker would fetch the wrong broker's
  // chains (#3960 owns carrying broker+mode as a stage input).
  if (input.broker !== "etrade") {
    return {
      route: "sync",
      reason:
        "the resolved broker is not the residency's bound broker; broker+mode as a stage input is #3960's to carry",
    };
  }
  // Gate 2 — universe deps do not travel as a stage input (#4473),
  // so a discovery-mode screen (no explicit symbols) would fail at
  // the screen stage in the residency. The same check shape as the
  // goal seam's dispatch-time validation.
  const symbols = input.filter.underlyingSymbols;
  const symbolScoped =
    Array.isArray(symbols) &&
    symbols.some((symbol) => typeof symbol === "string" && symbol.trim().length > 0);
  if (!symbolScoped) {
    return {
      route: "sync",
      reason:
        "the filter carries no explicit underlyingSymbols; universe deps as a stage input is #4473's to carry",
    };
  }
  // Gate 3 — the residency bindings. The start seam re-checks
  // anyway (defense in depth); the gate keeps an unconfigured
  // deployment on the sync path instead of failing the request.
  const workflow = input.env.JOB_PIPELINE_WORKFLOW;
  if (!input.env.AGENT_DB || !workflow || typeof workflow.create !== "function") {
    return {
      route: "sync",
      reason: "the workflow residency bindings are not configured in this deployment",
    };
  }
  return {
    route: "host",
    reason: "symbol-scoped, residency-bound broker, bindings configured",
  };
}

/**
 * Issue #4450 — the manual screen's response body, shared by the
 * sync and host paths: the screen result plus the report keys. One
 * builder, so the two dispatches can never drift in what the caller
 * receives.
 */
export function manualScreenResponseBody(
  result: Record<string, unknown>,
  report: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...result,
    pdfKey: report["pdfKey"],
    reportUrl: report["reportUrl"],
    xlsxKey: report["xlsxKey"],
    xlsxUrl: report["xlsxUrl"],
    csvKey: report["csvKey"],
    csvUrl: report["csvUrl"],
  };
}

export interface ExecuteOptionsScreenArgs {
  ctx: EtradeOptionsRouteDeps;
  userLogin: string;
  screener: DynamicOptionsScreener;
  screenFilter: OptionsScreenValue["filter"];
  screenPushToSlack: OptionsScreenValue["pushToSlack"];
  screenSlackChannel: OptionsScreenValue["slackChannel"];
  screenUniverseLabel: OptionsScreenValue["universe"];
  screenEmailTo: OptionsScreenValue["emailTo"];
  /** Issue #1123: when the screen runs as a tracked job, the follow-up
   *  pipeline owns delivery — skip the inline Slack delivery. */
  deferDelivery?: boolean;
  /** Issue #4450: the resolved broker for this tenant — the dispatch
   *  gate's first input (the caller already resolves it). */
  broker: BrokerId;
}

export async function executeOptionsScreen(args: ExecuteOptionsScreenArgs): Promise<Response> {
  // Issue #3186 (step 3d): the run id IS the route's generation id
  // (options_scanner:manual:<iso>), so the pipeline's canonical row
  // is the route's row - no duplicate. Both dispatches use it.
  const generationId = `options_scanner:manual:${new Date().toISOString()}`;
  // Issue #4450: the gated cutover — a symbol-scoped screen for the
  // residency's bound broker, on a configured deployment, dispatches
  // through the workflow host; everything else keeps the unchanged
  // sync dispatch below.
  const decision = manualScreenDispatchRoute({
    broker: args.broker,
    filter: args.screenFilter,
    env: args.ctx.env,
  });
  if (decision.route === "host") {
    return executeOptionsScreenViaHost(args, generationId);
  }
  return executeOptionsScreenViaSync(args, generationId);
}

async function executeOptionsScreenViaSync(
  args: ExecuteOptionsScreenArgs,
  generationId: string,
): Promise<Response> {
  const {
    ctx,
    userLogin,
    screener,
    screenFilter,
    screenPushToSlack,
    screenSlackChannel,
    screenUniverseLabel,
    screenEmailTo,
    deferDelivery,
  } = args;
  // Issue #3186 (step 3d): the manual screen runs the one options
  // pipeline instead of the registry provider.
  // The report + delivery blocks live in the manual delivery module
  // (workflows/manualOptionsScreen.ts) as the pipeline's shapeReport
  // / deliver stages; the #3072 end-of-run emitter retires for this
  // entry (the pipeline publishes per-stage messages instead - and
  // this was its only caller, so the legacy phases retire with it).
  const claims = createD1StageClaimStore(resolveAgentDbBinding(ctx.env));
  // Issue #4060: the manual entry's canonical write rides the
  // engine's tenant-aware leg (the orchestrator door) — the route no
  // longer writes mas_reports directly. One seam instance serves
  // the persist stage and the shapeReport re-record, so the row has
  // one transport.
  const canonicalLeg = createManualOptionsCanonicalLeg(ctx.env);
  const stageStorage = optionsStageStorage(ctx, generationId);
  const ports = createOptionsScreenPorts({
    screener,
    storage: stageStorage,
    canonicalLeg,
    ...createManualOptionsScreenDelivery({
      ctx: ctx as never,
      screenFilter,
      screenPushToSlack,
      screenSlackChannel,
      screenUniverseLabel,
      screenEmailTo,
      deferDelivery,
      canonicalLeg,
      // Issue #4064: the durable duplicate-delivery suppressor
      // for this entry — the ONE module, backed by D1
      // mas_delivery_claims (#7893/#7884, lazy + fail-closed; the
      // same table and key space other delivery paths claim into,
      // so a re-run/replay of the same run never re-sends).
      suppressor: createLazySupraPubSuppressor(ctx.env), // #7893 D1 only
    }),
    record: createManualOptionsRecordBuilder(ctx as never),
    demoFallback: isDemoCalibratedChainsEnabled(),
  });
  const outcome = await runOptionsScreenViaEngine(
    {
      runId: generationId,
      userLogin,
      trigger: "manual",
      request: {
        assetClass: "options",
        runIdentity: { runId: generationId },
        trigger: "manual",
        classInput: {
          request: {
            filter: screenFilter,
            pushToSlack: screenPushToSlack,
            slackChannel: screenSlackChannel,
            universe: screenUniverseLabel,
            emailTo: screenEmailTo,
          },
        },
      },
    },
    {
      stages: ports,
      claims,
      queue:
        (ctx.env as { SCREENER_EVENTS?: { send: (body: unknown) => Promise<unknown> } })
          .SCREENER_EVENTS ?? null,
      // The persistent engine state is shared through D1.
      engineStores: optionsEngineStoresFromEnv(ctx.env),
      // Issue #6179: the OTel observers for this dispatch — the
      // manual run emits job.run.settled like the scheduled runs.
      otel: getOtelJobPipelineObservers(ctx.env),
    },
  );
  if (outcome.outcome === "failed") {
    throw new Error(
      `options screen failed at ${outcome.failedStage}: ${outcome.reason ?? "unknown reason"}`,
    );
  }
  const screened = await stageStorage.get<{ result: Record<string, unknown> }>(
    optionsArtifactKey(generationId, "screen"),
  );
  const shaped = await stageStorage.get<{ report: Record<string, unknown> }>(
    optionsArtifactKey(generationId, "shapeReport"),
  );
  if (!screened || screened.result === undefined || !shaped || shaped.report === undefined) {
    throw new Error(
      `options screen completed but its artifacts are missing for run ${generationId}`,
    );
  }
  const result = screened.result;
  const report = shaped.report;
  return Response.json(manualScreenResponseBody(result, report));
}

/**
 * Issue #4450 — the manual screen through the workflow host: define
 * the per-run job in the D1 residency, create the workflow
 * instance, await settlement, and read the screen + report
 * artifacts back through the artifact-store adapter. The stored
 * request carries the same envelope the sync dispatch builds
 * (filter + delivery prefs), plus deferDelivery — the residency
 * delivery builders read it from the stored request. The await is
 * bounded at five minutes (sync parity for a chain-fetching
 * screen); the timeout error names the job id and the read-back
 * path, and the run may still be in flight. A failed run throws
 * the same shape the sync path throws (`options screen failed at
 * <stage>: <reason>`), so the caller's failure handling is
 * unchanged.
 */
async function executeOptionsScreenViaHost(
  args: ExecuteOptionsScreenArgs,
  generationId: string,
): Promise<Response> {
  const {
    ctx,
    userLogin,
    screenFilter,
    screenPushToSlack,
    screenSlackChannel,
    screenUniverseLabel,
    screenEmailTo,
    deferDelivery,
  } = args;
  const request = {
    assetClass: "options",
    runIdentity: { runId: generationId },
    trigger: "manual",
    classInput: {
      request: {
        filter: screenFilter,
        pushToSlack: screenPushToSlack,
        slackChannel: screenSlackChannel,
        universe: screenUniverseLabel,
        emailTo: screenEmailTo,
        deferDelivery,
      },
    },
  };
  const { jobId } = await startOptionsScreenWorkflow(ctx.env, {
    runId: generationId,
    request,
    userLogin,
    trigger: "manual",
  });
  const deps = optionsWorkflowRunDepsFromEnv(ctx.env);
  const view = await awaitOptionsWorkflowRun(deps, jobId, { timeoutMs: 300_000 });
  if (view.state === "failed") {
    const failed = view.stages.find((stage) => stage.status === "failed");
    throw new Error(
      `options screen failed at ${failed?.stageId ?? "unknown"}: ${failed?.error ?? "unknown reason"}`,
    );
  }
  if (view.state !== "completed") {
    throw new Error(
      `options screen run ${jobId} ended ${view.state}; the run record carries the stages`,
    );
  }
  if (!view.engineRunId) {
    throw new Error(
      `options screen completed but its engine run id is missing for run ${generationId}`,
    );
  }
  const stageStorage = optionsStageStorageFromArtifacts(deps.stores.artifacts, view.engineRunId);
  const screened = await stageStorage.get<{ result: Record<string, unknown> }>(
    optionsArtifactKey(generationId, "screen"),
  );
  const shaped = await stageStorage.get<{ report: Record<string, unknown> }>(
    optionsArtifactKey(generationId, "shapeReport"),
  );
  if (!screened || screened.result === undefined || !shaped || shaped.report === undefined) {
    throw new Error(
      `options screen completed but its artifacts are missing for run ${generationId}`,
    );
  }
  return Response.json(manualScreenResponseBody(screened.result, shaped.report));
}

/**
 * Issue #3186 step 3e - the unified handler's opportunities action
 * through the one scanner pipeline. Mirrors
 * UnifiedOptionsService.execute()'s opportunities case field for
 * field: template, scan options (profile merge included), request
 * record (caller-sent fields only, targetDate resolved), platform
 * run id via classInput. A failed profile resolution returns the
 * same error RESPONSE execute() returns (never a throw, never a
 * profile-less run). A failed pipeline outcome throws, exactly as
 * an execute() throw surfaces on this route. Deliberate difference:
 * MEMORY_CACHE is bypassed (60s chain TTL; a rapid re-click
 * re-scans instead of re-serving - the honest behavior for a manual
 * trigger-now).
 */
async function runUnifiedOpportunitiesViaPipeline(args: {
  ctx: EtradeOptionsRouteDeps;
  service: UnifiedOptionsService;
  reqData: any;
  userLogin: string;
  discoveryPorts: Awaited<ReturnType<typeof buildOptionsDiscoveryPorts>>;
}) {
  const { ctx, service, reqData, userLogin, discoveryPorts } = args;
  const symbols =
    reqData.symbols && reqData.symbols.length > 0
      ? reqData.symbols
      : reqData.symbol
        ? [reqData.symbol.toUpperCase()]
        : [];
  if (symbols.length === 0) {
    throw new Error(
      "Provide explicit symbols or a live universe for options screening; no static symbols are substituted.",
    );
  }
  const targetDate =
    reqData.targetDate || new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0];
  const { profile: strategyProfile, error: profileError } =
    await service.resolveStrategyProfile(reqData);
  if (profileError) {
    return service.formatResponse(reqData, { error: profileError }, profileError, false);
  }
  const { engineClient, platformRunId } = await service.resolveEngineClient();
  // Issue #5175 slice 3: the unified screen's run id mints through the
  // one leaf minter. The thesis + timestamp payload rides the request
  // (template.thesis) and the engine job id is opaque
  // (`options-screen:run:<body>`), so nothing is lost.
  const runId = newRunId();
  // Issue #4893 — the scan envelope, extracted verbatim so the host
  // dispatch and the sync dispatch below serve the same request.
  const request = {
    assetClass: "options",
    runIdentity: { runId },
    trigger: "manual",
    classInput: {
      scan: {
        symbols,
        template: {
          thesis: reqData.thesis || "bullish",
          targetDate,
          expectedIvDirection: reqData.expectedIvDirection || "unchanged",
          maxPlannedLoss: reqData.maxPlannedLoss || 1000,
          minRewardRisk: reqData.minRewardRisk || 1.5,
          allowedStrategies:
            reqData.allowedStrategies && reqData.allowedStrategies.length > 0
              ? reqData.allowedStrategies
              : ["all"],
          optimizationBias: reqData.optimizationBias,
          ...(reqData.perSymbol ? { perSymbol: reqData.perSymbol } : {}),
          ...(reqData.statedTarget ? { statedTarget: reqData.statedTarget } : {}),
          ...(reqData.minDte !== undefined ? { minDte: reqData.minDte } : {}),
          ...(reqData.maxDte !== undefined ? { maxDte: reqData.maxDte } : {}),
          strategyMode: resolveStrategyMode(reqData),
          ...(resolveStrategyMode(reqData) === "all" ? { evaluateAllStrategies: true } : {}),
          ...(reqData.farDated !== undefined ? { farDated: reqData.farDated } : {}),
        },
        options: {
          riskProfile: reqData.riskProfile || "balanced",
          ...(reqData.mode ? { mode: reqData.mode } : {}),
          ...(reqData.limit !== undefined ? { limit: reqData.limit } : {}),
          ...(reqData.candidateLimit !== undefined
            ? { candidateLimit: reqData.candidateLimit }
            : {}),
          ...(reqData.maxSymbols !== undefined ? { maxSymbols: reqData.maxSymbols } : {}),
          ...(reqData.eventCalendarBySymbol
            ? { eventCalendarBySymbol: reqData.eventCalendarBySymbol }
            : {}),
          ...(reqData.offset !== undefined ? { offset: reqData.offset } : {}),
          ...(strategyProfile
            ? { profile: strategyProfile, explicitFields: bodyPresentFields(reqData, true) }
            : {}),
        },
      },
      // Issue #103: the caller's original request, recorded
      // BEFORE the save - only fields the caller sent, with
      // symbols/targetDate the resolved values the scan ran
      // under - exactly as execute() built it.
      requestRecord: {
        symbols,
        targetDate,
        ...(reqData.thesis !== undefined ? { thesis: reqData.thesis } : {}),
        ...(reqData.riskProfile !== undefined ? { riskProfile: reqData.riskProfile } : {}),
        ...(reqData.mode !== undefined ? { mode: reqData.mode } : {}),
        ...(reqData.profileId !== undefined ? { profileId: reqData.profileId } : {}),
        ...(reqData.profileName !== undefined ? { profileName: reqData.profileName } : {}),
        ...(reqData.limit !== undefined ? { limit: reqData.limit } : {}),
        ...(reqData.offset !== undefined ? { offset: reqData.offset } : {}),
        ...(reqData.expectedIvDirection !== undefined
          ? { expectedIvDirection: reqData.expectedIvDirection }
          : {}),
        ...(reqData.optimizationBias !== undefined
          ? { optimizationBias: reqData.optimizationBias }
          : {}),
        ...(reqData.maxPlannedLoss !== undefined ? { maxPlannedLoss: reqData.maxPlannedLoss } : {}),
        ...(reqData.minRewardRisk !== undefined ? { minRewardRisk: reqData.minRewardRisk } : {}),
        ...(reqData.allowedStrategies !== undefined
          ? { allowedStrategies: reqData.allowedStrategies }
          : {}),
        ...(reqData.perSymbol !== undefined ? { perSymbol: reqData.perSymbol } : {}),
        ...(reqData.statedTarget !== undefined ? { statedTarget: reqData.statedTarget } : {}),
        ...(reqData.minDte !== undefined ? { minDte: reqData.minDte } : {}),
        ...(reqData.maxDte !== undefined ? { maxDte: reqData.maxDte } : {}),
        ...(reqData.strategyMode !== undefined || reqData.evaluateAllStrategies !== undefined
          ? { strategyMode: resolveStrategyMode(reqData) }
          : {}),
        ...(reqData.farDated !== undefined ? { farDated: reqData.farDated } : {}),
        ...(reqData.candidateLimit !== undefined ? { candidateLimit: reqData.candidateLimit } : {}),
      },
      ...(platformRunId ? { platformRunId } : {}),
    },
  } as ScannerPipelineRequest;
  // Issue #4893 — the gated cutover: the host serves this scan only
  // when the leg's (broker, mode) pair derives from the tenant
  // selection and the residency bindings are configured; the
  // engine-client resolution above still runs on the host path (it
  // mints the platform run id the host-side save records under, and
  // performs the platform bootstrap). Anything else falls through to
  // the unchanged sync dispatch below.
  const { decision: dispatchDecision, broker: dispatchBroker } =
    await resolveUnifiedScanHostDispatch(ctx.env, ctx.requestedEnv);
  if (dispatchDecision.route === "host" && dispatchBroker) {
    const shaped = await runUnifiedScanViaHost({
      env: ctx.env,
      request,
      runId,
      userLogin,
      broker: dispatchBroker,
      ...(platformRunId ? { platformRunId } : {}),
      scanRunStore: discoveryPorts.scanRuns,
    });
    return service.formatResponse(reqData, shaped, buildOpportunityScanSummary(shaped), false);
  }
  const stageStorage = optionsStageStorage(ctx, runId);
  const outcome = await runOptionsScreenViaEngine(
    {
      runId,
      userLogin,
      trigger: "manual",
      request,
    },
    {
      stages: createScannerScreenPorts({
        agents: {
          data: new OptionsDataAgent(new DynamicOptionsScreener(engineClient)),
          risk: new StrategyRiskAgent(),
          recommender: new RecommendationAgent(),
        },
        storage: stageStorage,
        scanRunStore: discoveryPorts.scanRuns,
      }),
      claims: createD1StageClaimStore(resolveAgentDbBinding(ctx.env)),
      queue:
        (ctx.env as { SCREENER_EVENTS?: { send: (body: unknown) => Promise<unknown> } })
          .SCREENER_EVENTS ?? null,
      // Issue #4068 (fix): the engine's SQL stores run DDL (sql.exec) at
      // defineJob time, and SqlStorage declares exec — a handle without it
      // (a test double, or a host that bound no SQL) cannot host the
      // engine's tables, so the run rides in-memory engine stores (the
      // #4069 accepted-absent discipline: the durable record is the
      // canonical write + downstream record). A real DO handle always
      // takes the D1 path; unbound local runs stay in-memory.
      engineStores: ctx.env?.AGENT_DB
        ? optionsEngineStoresFromEnv(ctx.env)
        : optionsEngineStoresInMemory(),
      // Issue #6179: the OTel observers for this dispatch — the
      // unified scan emits job.run.settled like the scheduled runs.
      otel: getOtelJobPipelineObservers(ctx.env),
    },
  );
  if (outcome.outcome !== "completed") {
    throw new Error(`Unified options scan failed at ${outcome.failedStage}: ${outcome.reason}`);
  }
  const shaped = await stageStorage.get<
    OpportunityScanResult & { scanRunId?: string; persisted?: boolean }
  >(optionsArtifactKey(runId, "shapeReport"));
  if (!shaped) {
    throw new Error(
      "Unified options scan completed without a report artifact; refusing to answer from nothing.",
    );
  }
  // The shaped result already carries its save receipt (scanRunId /
  // persisted) from the persist stage; the summary is the shared
  // opportunities-case summary.
  return service.formatResponse(reqData, shaped, buildOpportunityScanSummary(shaped), false);
}

export async function executeUnifiedOptions(args: {
  request: Request;
  sessionId: string;
  ctx: EtradeOptionsRouteDeps;
  reqData: any;
}): Promise<Response> {
  const { request, sessionId, ctx, reqData } = args;
  const userLogin = request.headers.get("x-user-login");
  if (!userLogin) return unauthenticatedResponse();
  // Provider/broker slice 2 (#2598): stamp the tenant's selections into
  // body.provenance on both canonical writes below — the same two
  // fields the unified record carries, resolved fail-open
  // (etrade/etrade). This runs only after the feed gate passed.
  const unifiedProviderProvenance = withProviderProvenance(
    {},
    resolveTenantProviderContext(await resolveTenantProviders(ctx.env)),
  );
  // #2303: the platform ports for the service's platform block
  // (built from env; nulls when AGENT_DB is unbound).
  const dpPorts = await buildDataProviderPorts(ctx.env);
  const discoveryPorts = await buildOptionsDiscoveryPorts(ctx.env); // #7893 D1
  // Issue #7402 (S3) + #7893: profile store and scanRuns both come
  // from the env-aware D1 build; the sync DO root is retired.
  const profileStore = (await buildOptionsDiscoveryPorts(ctx.env)).strategyProfiles;
  // #8483: Worker mount has no blob handle — capture is outcome-only (#1661 contract).
  const service = new UnifiedOptionsService(
    ctx.env,
    userLogin,
    ctx.requestedEnv,
    ctx.getOrm?.() as any,
    discoveryPorts.scanRuns,
    profileStore,
    { blobStorage: ctx.agentCtx?.storage as any, env: ctx.env, capturePort: dpPorts.captures },
    undefined,
    dpPorts,
  );
  // Issue #16: event calendars are server-side facts — strip any
  // client-supplied calendar, then fetch coverage for the
  // actions that run the strategy engine. The calendar service
  // never throws; uncovered names stay unverified.
  delete reqData.eventCalendarBySymbol;
  delete reqData.eventCalendar;
  // Issue #3264: the run trigger is a server-side fact — a manual
  // client must never stamp its own run "scheduled". This route is
  // the manual entry point (manual runs + user-initiated
  // regenerations of a stored plan), so the trigger is "manual"
  // here; only the scheduled caller passes "scheduled" to the
  // service. Overwrite, never trust a client-supplied value.
  reqData.trigger = "manual";
  if (
    reqData.action === "opportunities" ||
    reqData.action === "strategies" ||
    reqData.action === "best_trade" ||
    reqData.action === "compare" ||
    reqData.action === "llm_ideas" ||
    reqData.action === "llm_evaluate"
  ) {
    const calSymbols =
      reqData.action === "opportunities"
        ? Array.isArray(reqData.symbols) && reqData.symbols.length > 0
          ? reqData.symbols
          : reqData.symbol
            ? [reqData.symbol]
            : []
        : [
            reqData.symbol ||
              (reqData.action === "llm_ideas" || reqData.action === "llm_evaluate"
                ? "NVDA"
                : "SPY"),
          ];
    if (calSymbols.length > 0) {
      const calendarCoverage = await getEventCalendarCoverage(calSymbols);
      reqData.eventCalendarBySymbol = Object.fromEntries(
        Array.from(calendarCoverage.bySymbol, ([sym, cal]) => [sym, toEventCalendarInfo(cal)]),
      );
    }
  }
  // Issue #3186 step 3e - the unified opportunities action runs
  // the one scanner pipeline instead of service.execute() (same
  // engine, staged). Every other action keeps execute() exactly as
  // before; the pipeline's formatted response is the same shape
  // execute() returns, so the report/delivery/response code below
  // reads it unchanged.
  const result =
    reqData.action === "opportunities"
      ? await runUnifiedOpportunitiesViaPipeline({
          ctx,
          service,
          reqData,
          userLogin,
          discoveryPorts,
        })
      : await service.execute(reqData);

  let reportUrl: string | undefined;
  let pdfKey: string | undefined;
  let scannerPdfBytes: Uint8Array | undefined;
  let scannerPdfFileName: string | undefined;
  // Issue #1195 (#1173 R3b): options XLSX for this flow.
  let scannerXlsxKey: string | undefined;
  let scannerXlsxBytes: Uint8Array | undefined;
  let scannerXlsxFileName: string | undefined;
  let scannerXlsxUrl: string | undefined;
  let scannerCsvKey: string | undefined;
  let scannerCsvBytes: Uint8Array | undefined;
  let scannerCsvFileName: string | undefined;
  let scannerCsvUrl: string | undefined;

  if (reqData.action === "opportunities" && result.success) {
    const timestamp = new Date().toISOString();
    // Issue #1023 (S4): the ONE unified report pipeline (delegates
    // to ReportAssetAgent per #680/#914), same idiom as the
    // scheduled path in ScheduledTasksService — no direct-generator
    // fallback; on failure pdfKey/reportUrl stay undefined.
    try {
      const { runReportPipeline } = await import("@supra/doc");
      const pipelineResult = await runReportPipeline(ctx.env as any, {
        type: "options",
        trigger: "manual",
        result: result.data,
        userLogin,
        title: `Options scanner — ${reqData.thesis || "mixed"} (${timestamp.slice(0, 10)})`,
        summary: result.summary,
        timestamp,
      });
      if (pipelineResult.pdfStatus === "generated") {
        pdfKey = pipelineResult.pdfKey;
        const screenerAgent = ctx.getScreenerDoors(userLogin);
        const pdfData = await screenerAgent.getPdfByKey(pdfKey);
        if (pdfData) {
          scannerPdfBytes = pdfData.bytes;
          scannerPdfFileName = pdfData.fileName;
        }
        reportUrl = `/api/options/report.pdf?key=${encodeURIComponent(pdfKey)}`;
      } else {
        structuredLog.warn("etradeOptionsScreen.execute_unified_options_pdf_generation_failed", {
          message: "[Orchestrator] Manual options PDF generation failed:",
          error: pipelineResult.pdfError,
        });
      }
    } catch (pdfErr) {
      structuredLog.warn("etradeOptionsScreen.execute_unified_options_pdf_generation_failed", {
        message: "[Orchestrator] Manual options PDF generation failed:",
        error: pdfErr instanceof Error ? pdfErr.message : String(pdfErr),
      });
    }

    // Issue #1209 (F3 follow-up): the scan row was saved BEFORE this
    // PDF existed (UnifiedOptionsService persists during execute),
    // so its pdfKey is null and the runs-list badge stays dark.
    // Stamp the generated key back onto the saved row; a failed
    // backfill never fails the response — the badge simply stays
    // dark until the next run, exactly as a failed save behaves.
    if (pdfKey) {
      try {
        const scanRunId = (result.data as { scanRunId?: unknown } | null)?.scanRunId;
        if (typeof scanRunId === "string" && scanRunId) {
          const scanStore = (await buildOptionsDiscoveryPorts(ctx.env)).scanRuns;
          await scanStore.updatePdfKey(scanRunId, pdfKey, { userLogin });
        }
      } catch (stampErr) {
        structuredLog.warn("etradeOptionsScreen.execute_unified_options_stamp_pdf_key_failed", {
          message: "[Orchestrator] Failed to stamp PDF key on scan run:",
          error: stampErr instanceof Error ? stampErr.message : String(stampErr),
        });
      }
    }

    // Issue #1195 (#1173 R3b): XLSX from the same result payload.
    // Issue #1570: the unified opportunities payload is an
    // OpportunityScanResult, not the OptionScreenResult the workbook
    // generator reads — adapt at this seam with the #1291 adapter
    // (XLSX only; the CSV call below is untouched by this slice).
    try {
      const agent = ctx.getScreenerDoors(userLogin);
      const stored = await agent.generateAndStoreOptionsXlsx(
        adaptOpportunityScanToOptionScreenResult(result.data),
      );
      scannerXlsxKey = stored.key;
      scannerXlsxFileName = stored.fileName;
      scannerXlsxUrl = `/api/options/report.xlsx?key=${encodeURIComponent(stored.key)}`;
      const data = await agent.getOptionsXlsxByKey(stored.key);
      if (data) scannerXlsxBytes = data.bytes;
    } catch (xlsxErr) {
      structuredLog.warn("etradeOptionsScreen.execute_unified_options_xlsx_generation_failed", {
        message: "[Orchestrator] Manual options XLSX generation failed:",
        error: xlsxErr instanceof Error ? xlsxErr.message : String(xlsxErr),
      });
    }

    // Issue #1346: CSV from the same result payload (own failure
    // domain; recorded in the log, never fatal).
    // Issue #1587: the unified opportunities payload is an
    // OpportunityScanResult, not the OptionScreenResult the CSV
    // generator reads — adapt at this seam with the #1291 adapter
    // (same as the :409 XLSX seam fixed by #1570).
    try {
      const agent = ctx.getScreenerDoors(userLogin);
      const stored = await agent.generateAndStoreOptionsCsv(
        adaptOpportunityScanToOptionScreenResult(result.data),
      );
      scannerCsvKey = stored.key;
      scannerCsvFileName = stored.fileName;
      scannerCsvUrl = `/api/options/report.csv?key=${encodeURIComponent(stored.key)}`;
      const data = await agent.getOptionsCsvByKey(stored.key);
      if (data) scannerCsvBytes = data.bytes;
    } catch (csvErr) {
      structuredLog.warn("etradeOptionsScreen.execute_unified_options_csv_generation_failed", {
        message: "[Orchestrator] Manual options CSV generation failed:",
        error: csvErr instanceof Error ? csvErr.message : String(csvErr),
      });
    }

    // XLSX/CSV twin of the PDF backfill above: the scan row was
    // saved before these artifacts existed, so stamp their keys
    // back onto it now (same non-fatal discipline — a failed stamp
    // never fails the response, the badge simply stays dark).
    if (scannerXlsxKey || scannerCsvKey) {
      try {
        const scanRunId = (result.data as { scanRunId?: unknown } | null)?.scanRunId;
        if (typeof scanRunId === "string" && scanRunId) {
          const scanStore = (await buildOptionsDiscoveryPorts(ctx.env)).scanRuns;
          if (scannerXlsxKey)
            await scanStore.updateXlsxKey(scanRunId, scannerXlsxKey, { userLogin });
          if (scannerCsvKey) await scanStore.updateCsvKey(scanRunId, scannerCsvKey, { userLogin });
        }
      } catch (stampErr) {
        structuredLog.warn(
          "etradeOptionsScreen.execute_unified_options_stamp_xlsx_csv_keys_failed",
          {
            message: "[Orchestrator] Failed to stamp XLSX/CSV keys on scan run:",
            error: stampErr instanceof Error ? stampErr.message : String(stampErr),
          },
        );
      }
    }

    const shouldNotifySlack = reqData.pushToSlack !== false && reqData.pushToSlack !== "false";
    if (shouldNotifySlack) {
      try {
        const slackPayload = result.toSlack();
        const text =
          typeof slackPayload === "string"
            ? slackPayload
            : slackPayload.text || JSON.stringify(slackPayload);
        const matchCount = result.data?.opportunities?.length ?? result.data?.matchedCount ?? 0;
        const sent = await deliverGatedSlack(ctx.env, {
          userLogin,
          text,
          channel: reqData.slackChannel,
          ...(scannerPdfBytes && scannerPdfFileName
            ? {
                pdf: {
                  bytes: scannerPdfBytes,
                  fileName: scannerPdfFileName,
                  title: `Options Scanner Report — manual ${timestamp.slice(0, 10)}`,
                  comment: `📄 Manual options scan PDF — ${matchCount} matches\n\n${text}`,
                },
              }
            : {}),
          ...(scannerXlsxBytes && scannerXlsxFileName
            ? {
                files: [
                  {
                    bytes: scannerXlsxBytes,
                    fileName: scannerXlsxFileName,
                    title: scannerXlsxFileName,
                  },
                ],
              }
            : {}),
          ...(scannerCsvBytes && scannerCsvFileName
            ? {
                files: [
                  {
                    bytes: scannerCsvBytes,
                    fileName: scannerCsvFileName,
                    title: scannerCsvFileName,
                  },
                ],
              }
            : {}),
        });
        if (!sent.ok)
          structuredLog.warn(
            "etradeOptionsScreen.execute_unified_options_slack_pdf_delivery_failed",
            {
              message: "[Orchestrator] Slack PDF delivery (manual options) failed:",
              error: sent.error,
            },
          );
      } catch (slackErr) {
        structuredLog.warn(
          "etradeOptionsScreen.execute_unified_options_slack_notification_failed",
          {
            message: "[Orchestrator] Slack notification (manual options) error:",
            error: slackErr instanceof Error ? slackErr.message : String(slackErr),
          },
        );
      }
    }

    const generatedAt = timestamp;
    // Issue #5175 slice 3: the final scan row's run id + generation
    // mint through the one leaf minter. The timestamp was fresh per
    // execution and the row is stored once per execution, so a fresh
    // canonical id is behavior-identical; the thesis + timestamp
    // payload rides the title + body, unchanged. The outcome id
    // below derives from the generation, as before.
    const runId = newRunId();
    const rowGenerationId = generationId(runId);
    const orm = ctx.getOrm?.() as any;
    await storeOptionsCanonicalReport(
      orm,
      {
        runId,
        generationId: rowGenerationId,
        title: `Options scanner — ${reqData.thesis || "mixed"} (${generatedAt.slice(0, 10)})`,
        source: "options_scanner",
        summary: result.summary,
        body: {
          generatedAt,
          provenance: unifiedProviderProvenance,
          request: reqData,
          report: result.toWebhook(),
          pdfKey,
          pdfStatus: pdfKey ? "generated" : "failed",
          reportUrl,
          xlsxKey: scannerXlsxKey,
          xlsxUrl: scannerXlsxUrl,
          csvKey: scannerCsvKey,
          csvUrl: scannerCsvUrl,
        },
        createdAt: generatedAt,
        // Options run-record fix: owner-scope the row (ownerless rows are invisible to
        // the owner-scoped Reports read).
        userLogin,
      },
      // Issue #1169 S4-1: thread ctx.env so the seam indexes this
      // options_scanner row at write time.
      ctx.env,
    );
    // Options run-record fix: this path has no follow-up bridge, so it owns its run
    // record. Without it the run never appears in Workflow Runs and its
    // artifacts (PDF/XLSX/CSV) have nothing to attach to.
    await recordOptionsRunOutcome(
      {
        id: `options-unified:${rowGenerationId}`,
        trigger: "manual",
        status: "completed",
        scanned:
          typeof result.data?.scanned === "number"
            ? result.data.scanned
            : result.data?.totalScanned,
        matched:
          typeof result.data?.matchedCount === "number"
            ? result.data.matchedCount
            : Array.isArray(result.data?.opportunities)
              ? result.data.opportunities.length
              : undefined,
        reportUrl,
        pdfKey,
        xlsxKey: scannerXlsxKey,
        csvKey: scannerCsvKey,
        origin: "manual-options-unified",
        createdAt: generatedAt,
      },
      // Issue #6006 — fold the outcome facts into the one run source.
      { env: ctx.env, userLogin },
    );
  } else if (result.success) {
    // Strategy screener / AI actions (strategies, best-trade, compare,
    // llm_ideas, llm_evaluate) produce strategy-level results, not a
    // contract screen. Record the run too — both fit directions ("names
    // that fit my strategy", "strategies that fit my name") and the AI
    // evaluation must appear on the Reports tab and in Workflow Runs.
    const generatedAt = new Date().toISOString();
    const action = String(reqData.action || "strategies");
    const symbol = String(reqData.symbol || reqData.symbols?.[0] || "universe").toUpperCase();
    // Issue #5175 slice 3: the strategy run's id + generation mint
    // through the one leaf minter. The timestamp was fresh per
    // execution and the row is stored once per execution, so a fresh
    // canonical id is behavior-identical; the action + symbol +
    // timestamp payload rides the title + body, unchanged. The
    // outcome id below falls back to the generation, as before.
    const strategyRunId = newRunId();
    const strategyGenerationId = generationId(strategyRunId);
    const data = result.data as Record<string, any> | undefined;
    const ranked = Array.isArray(data?.ranked)
      ? data.ranked
      : Array.isArray(data?.quant?.ranked)
        ? data.quant.ranked
        : undefined;
    const matched = ranked?.length ?? (data?.bestTrade ? 1 : undefined);
    const reportInput = buildStrategyReportInput({
      action,
      request: reqData,
      data,
      summary: result.summary,
      generatedAt,
      symbol,
    });
    const artifacts = await ctx
      .getScreenerDoors(userLogin)
      .generateAndStoreStrategyReport(reportInput);
    // Issue #2162: the response carries the same downloads the run records,
    // so the panel can open the report it just generated. A failed leg has
    // no key, so it contributes no link.
    const artifactLinks = strategyReportArtifactLinks(artifacts);
    reportUrl = artifactLinks.reportUrl;
    scannerXlsxKey = artifactLinks.xlsxKey;
    scannerXlsxUrl = artifactLinks.xlsxUrl;
    scannerCsvKey = artifactLinks.csvKey;
    scannerCsvUrl = artifactLinks.csvUrl;
    const orm = ctx.getOrm?.() as any;
    await storeOptionsCanonicalReport(orm, {
      runId: strategyRunId,
      generationId: strategyGenerationId,
      title: `Options strategy ${action === "llm_ideas" || action === "llm_evaluate" ? "AI" : "screener"} — ${symbol} (${action})`,
      source: "options_strategy",
      summary: result.summary,
      body: {
        generatedAt,
        provenance: unifiedProviderProvenance,
        action,
        symbol,
        request: reqData,
        success: true,
        withTrades: matched,
        report: result.toWebhook(),
        ...(artifacts.pdfKey ? { pdfKey: artifacts.pdfKey } : {}),
        ...(artifacts.pdfStatus ? { pdfStatus: artifacts.pdfStatus } : {}),
        ...(artifacts.pdfError ? { pdfError: artifacts.pdfError } : {}),
        ...(artifacts.xlsxKey ? { xlsxKey: artifacts.xlsxKey } : {}),
        ...(artifacts.xlsxStatus ? { xlsxStatus: artifacts.xlsxStatus } : {}),
        ...(artifacts.xlsxError ? { xlsxError: artifacts.xlsxError } : {}),
        ...(artifacts.csvKey ? { csvKey: artifacts.csvKey } : {}),
        ...(artifacts.csvStatus ? { csvStatus: artifacts.csvStatus } : {}),
        ...(artifacts.csvError ? { csvError: artifacts.csvError } : {}),
      },
      createdAt: generatedAt,
      userLogin,
    });
    await recordOptionsRunOutcome(
      {
        id: ctx.asyncJobId ?? strategyGenerationId,
        trigger: "manual",
        status: "completed",
        matched,
        pdfKey: artifacts.pdfKey,
        xlsxKey: artifacts.xlsxKey,
        csvKey: artifacts.csvKey,
        origin: "options-strategy-ai",
        createdAt: generatedAt,
      },
      // Issue #6006 — fold the outcome facts into the one run source.
      { env: ctx.env, userLogin },
    );
  } else if (!result.success && reqData.pushToSlack !== false && reqData.pushToSlack !== "false") {
    const slackPayload = result.toSlack();
    const text =
      typeof slackPayload === "string"
        ? slackPayload
        : slackPayload.text || JSON.stringify(slackPayload);
    const sent = await deliverGatedSlack(ctx.env, {
      userLogin,
      text,
      channel: reqData.slackChannel,
    });
    if (!sent.ok)
      structuredLog.warn(
        "etradeOptionsScreen.execute_unified_options_failed_run_slack_notification_failed",
        {
          message: "[Orchestrator] Slack notification (manual options failed) error:",
          error: sent.error,
        },
      );
  }

  const channel = reqData.channel || "ui";
  if (channel === "slack") {
    return Response.json(result.toSlack());
  }
  if (channel === "email") {
    return Response.json({
      html: result.toEmailHtml(),
      text: result.toEmailText(),
      summary: result.summary,
    });
  }
  if (channel === "voice") {
    return Response.json(result.toVoice());
  }
  if (channel === "webhook") {
    return Response.json({
      ...result.toWebhook(),
      reportUrl,
      xlsxUrl: scannerXlsxUrl,
      csvKey: scannerCsvKey,
      csvUrl: scannerCsvUrl,
    });
  }
  if (channel === "mcp") {
    return Response.json(result.toMcp());
  }
  return Response.json({
    ...result.toUi(),
    reportUrl,
    xlsxUrl: scannerXlsxUrl,
    csvKey: scannerCsvKey,
    csvUrl: scannerCsvUrl,
  });
}
