/**
 * Issue #1170 (E3 of epic #1116): data-provider provisioning
 * lifecycle routes, extracted-style sibling of routes/audit.ts and
 * routes/schedules.ts — invoked from OrchestratorAgent.routeRequest
 * in the sequential path.endsWith matching sequence (after the audit
 * handler). Returns a Response on match, null when no data-provider
 * path matches.
 *
 *   GET  /data-providers                              configs + routes + servability (+ per-provider capture health, E6 #1235; + feed-job status, #3530 S1)
 *   GET  /data-providers/:id                          one config + its routes
 *   GET  /data-providers/:id/feed                     feed-job status + the local-copy read (#3530 S1)
 *   POST /data-providers/:id/feed-run                 run the provider's feed job now (#3530 S1; dispatched through the pipeline host door since #3578)
 *   GET  /data-providers/:id/feed-jobs                the provider's feed jobs as pipeline jobs (#3535)
 *   POST /data-providers/:id/feed-jobs/:jobId/:action run|pause|resume|cancel|retry a feed job (#3535)
 *   POST /data-providers/:id/feed-jobs/:jobId/schedule configure a feed job's stored schedule (#3530)
 *   GET  /data-providers/:id/enrich-jobs              the provider's enrich jobs as pipeline jobs (#3536)
 *   POST /data-providers/:id/enrich-jobs/:jobId/:action run|pause|resume|cancel|retry an enrich job (#3536)
 *   GET  /data-providers/:id/analyze-jobs             the provider's analyze jobs as pipeline jobs (#3537)
 *   POST /data-providers/:id/analyze-jobs/:jobId/:action run|pause|resume|cancel|retry an analyze job (#3537)
 *   GET  /data-providers/:id/generate-jobs            the provider's generate jobs as pipeline jobs (#3538)
 *   POST /data-providers/:id/generate-jobs/:jobId/:action run|pause|resume|cancel|retry a generate job (#3538)
 *   GET  /data-providers/:id/deliver-jobs             the provider's deliver jobs as pipeline jobs (#3539)
 *   POST /data-providers/:id/deliver-jobs/:jobId/:action run|pause|resume|cancel|retry a deliver job (#3539)
 *   GET  /data-providers/:id/pipeline-chains          the provider's composed pipeline chains with their end-to-end roll-ups (#3540)
 *   POST /data-providers/:id/pipeline-chains/:jobId/:action run|pause|resume|cancel|retry a chain, or stage_pause|stage_resume|stage_cancel one of its stages (stage in the JSON body) (#3540)
 *   POST /data-providers/:id/register|configure|verify|enable|disable|deprovision
 *
 * (Paths are the DO-internal spellings: src/server.ts strips the
 * /api prefix when forwarding, so externally these are
 * /api/data-providers*.)
 *
 * SESSION GATE (#1156 mechanism): production traffic reaches this
 * DO only through src/server.ts's generic /api/ forwarder, which
 * runs requireAuth on EVERY /api/* request before forwarding and
 * sets the x-user-login header from the verified session — the
 * same gate #1156 applied to /api/schedule/*. Mutations here
 * additionally refuse to run without that verified login in the
 * route context (401, #1156's body), so a caller that somehow
 * reached the DO without a session can read nothing and change
 * nothing. The login doubles as the audit actor.
 *
 * SERVABILITY IS THE REGISTRY'S OWN RULE: the GET surface builds
 * the platform registry from the built-in adapters and reports,
 * per capability route, whether registry.resolveRoute resolves —
 * this module invents no second servability definition (epic
 * #1116: config enabled + flag on + adapter registered +
 * capability declared, enforced in registry.ts).
 *
 * VERIFY BINDING: deps.buildVerifier supplies the real check per
 * provider. The orchestrator binds etrade (the vertical's
 * reference provider), public (#1247), and yahoo (#1317) through
 * buildDataProviderVerifier below — etrade's is the adapter's own
 * status (isConfigured defers to ETradeService.getStatus) plus the
 * P1 conformance kit over the live adapter; public's resolves the
 * record's configured credential reference to the user's stored
 * token, then runs the same kit; yahoo's is the market-data provider's own
 * isConfigured plus the same kit over the yahoo adapter. A provider
 * with no bound verifier gets an honest failure ("no adapter…"),
 * never a rubber stamp: provisioning is configuration, and a config
 * for an adapter-less id may exist but can never become
 * verified/enabled into servability.
 */

import { createETradeDataProviderFromEnv, verifyETradeDataProvider } from "@supra/tap";
import { createETradeService } from "../../../services/etrade";
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "../../../supra/supraflo/core/pipelineDispatcher";
import { DEPLOYMENT_DEFAULT_TENANT_ID } from "../../../config/tenantDefaults";
import {
  AlpacaMarketDataProvider,
  YahooFinanceProvider,
} from "../../../services/marketDataResearch";
import {
  createPublicDataProviderFromEnv,
  verifyPublicDataProvider,
  verifyYahooDataProvider,
  verifyNasdaqDataProvider,
  verifyAlpacaDataProvider,
  createNasdaqDataProvider,
  createYahooDataProvider,
  createAlpacaDataProvider,
  DataProviderRegistry,
  DataProviderNotFoundError,
  aggregateProviderHealthViaPort,
  getVerificationEvidence,
  transitionProviderViaPort,
  ProviderLifecycleError,
  type DataProviderId,
  type ProviderConfigRecord,
  type ProviderConfigureInput,
  type ProviderLifecycleAction,
  type ProviderLifecycleAuditEvent,
  type ProviderVerifier,
  type FetchOutcomeRecorder,
} from "../../../trading";
import type { ProviderConfigStore } from "../../../data/providerConfigPorts";
import type { ProviderCaptureStore } from "../../../data/providerCapturePorts";
import { buildDataProviderPorts } from "../../../data/buildDataProviderPorts";
import type { FeedDatasetArtifact, FeedDatasetStore } from "@supra/tap";
import { createFeedDatasetAdapter } from "@supra/tap";
import {
  buildFeedJobRegistry,
  buildFeedStatus,
  readFeedQuotes,
  FEED_JOB_CODES,
  feedPlatformContextFor,
  validatedClaimsForFeedRun,
  type FeedJobRegistry,
  type FeedRunResult,
} from "@supra/tap";
import {
  FEED_JOB_TIMEOUT_KNOBS,
  FEED_JOB_TIMEOUTS,
  FeedJobTimeoutError,
  resolveFeedJobTimeoutMs,
  withFeedDeadline,
} from "@supra/tap";
import {
  FEED_PIPELINE_CATALOG,
  buildFeedJobSurfaceView,
  type FeedJobSurfaceView,
} from "@supra/tap";
import {
  loadFeedJobConfigSnapshot,
  loadFeedJobConfigSnapshotOrDefaults,
  type ResolvedFeedJobConfig,
} from "@supra/tap";
import { createFeedJobConfigAdapter, ensureFeedJobConfigSchema } from "@supra/tap";
import { assertFeedJobConfigKey, parseFeedJobConfigRow, type FeedJobConfigRow } from "@supra/tap";
import { resolveStoreOperatorAccess } from "@supra/sec/authz/storeOperatorGate";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { wiredAliasKv, wiredMembershipStore } from "@supra/sec";
import type { MembershipStore } from "@supra/sec/authz/authorization";
import type { KvLike } from "@supra/sec/ports/kvResilience";
import { ENRICH_JOB_CODES } from "../../../services/enrichJobs";
import {
  ENRICH_PIPELINE_CATALOG,
  type EnrichJobSurfaceView,
} from "../../../supra/supraflo/adapters/enrichPipelineJobs";
import { ANALYZE_JOB_CODES } from "../../../services/analyzeJobs";
import {
  ANALYZE_PIPELINE_CATALOG,
  type AnalyzeJobSurfaceView,
} from "../../../supra/supraflo/adapters/analyzePipelineJobs";
import { GENERATE_JOB_CODES } from "@supra/doc";

import {
  GENERATE_PIPELINE_CATALOG,
  type GenerateJobSurfaceView,
} from "../../../supra/supraflo/adapters/generatePipelineJobs";
import {
  DELIVER_JOB_CODES,
  DELIVER_PIPELINE_CATALOG,
  type DeliverJobSurfaceView,
} from "@supra/pub/jobs";
import { PIPELINE_CHAIN_CODES } from "../../../supra/supraflo/core/pipelineChains";
import {
  CHAIN_PIPELINE_CATALOG,
  type PipelineChainSurfaceView,
} from "../../../supra/supraflo/adapters/chainPipelineJobs";
import type { JobDefinition, JobInstanceRecord } from "../../../data/jobPipelinePorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { createAsyncJobPorts } from "../../../data/createAsyncJobPorts";
import {
  attachFeedJobDispatch,
  type FeedJobDispatchReadBridge,
} from "../../../supra/supraflo/core/pipelineGatewayOperations";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import { BusinessError } from "../../../outcomes/outcomeAspects";

/** Module logger on the S2 structured-logging seam (#3515 S3 ratchet). */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/routes/dataProviders",
});

export interface DataProviderRoutesDeps {
  env: Env;
  /**
   * #6799 — the resolved feed-job config for this request,
   * memoized by feedJobConfigFor (one D1 read per request).
   * Absent until first read; the route helpers load it lazily.
   */
  feedJobConfig?: ResolvedFeedJobConfig;
  /** Legacy DO handle, retained for caller compatibility; unused (#7530: D1 ports only). */
  sql?: unknown;
  /**
   * Issue #6722 — the mas_async_jobs session (the orchestrator
   * instance id, passed by the route dispatcher alongside the
   * handler). The feed-jobs join reads the running dispatch rows
   * for this session; absent → the views serve unjoined.
   */
  sessionId?: string;
  /**
   * #2303 (#1976 step 1): the data-layer ports. When the host
   * supplies them (production wiring — built from env.AGENT_DB
   * by the composition roots in src/data), config reads/writes,
   * lifecycle transitions and capture health run on D1 through
   * the ports; when absent, the legacy DO-store path above is
   * used unchanged.
   */
  configPort?: ProviderConfigStore | null;
  capturePort?: ProviderCaptureStore | null;
  /**
   * The verified session login (server.ts sets x-user-login only
   * from a verified session; the orchestrator passes it through).
   * "" when absent — mutations are then refused by the gate.
   */
  userLogin: string;
  /** Single owner of audit-row inserts (issue #270), bound by the orchestrator. */
  recordAudit(type: string, agent: string, payload: Record<string, unknown>): Promise<unknown>;
  /**
   * The real verify check for a provider id; undefined = no adapter
   * wired. Optional: when the host binds none, the module default
   * (buildDataProviderVerifier — etrade, this slice's reference
   * provider) applies.
   */
  buildVerifier?(providerId: string): ProviderVerifier | undefined;
  /** #3530 S1 — feed-dataset store override (tests); undefined ⇒ built from the request env (AGENT_DB); explicit null ⇒ none. Since #3578 the store is this surface's READ side (status + the feed-run outcome read); execution wiring lives on the pipeline host. */
  feedDatasetStore?: FeedDatasetStore | null;
  /** #3535 — the pipeline dispatcher override (tests); undefined ⇒ the Worker-side dispatcher from env; explicit null ⇒ no pipeline surface. */
  feedPipelineDoor?: FeedPipelineDoorLike | null;
}

/**
 * #3535 — the pipeline host's RPC surface as the routes consume
 * it (the Worker-side dispatcher, #6796 — the same verbs the
 * ScheduledAgent door used to expose, now without the DO). The
 * default construction builds the dispatcher from the request
 * env; a test door overrides it through deps.feedPipelineDoor.
 */
export interface FeedPipelineDoorLike {
  listFeedJobSurfaceStatuses(): Promise<FeedJobSurfaceView[]>;
  getFeedJobSurfaceStatus(jobId: string): Promise<FeedJobSurfaceView>;
  // #3536: the enrich jobs' surface reads on the same dispatcher.
  listEnrichJobSurfaceStatuses(): Promise<EnrichJobSurfaceView[]>;
  getEnrichJobSurfaceStatus(jobId: string): Promise<EnrichJobSurfaceView>;
  // #3537: the analyze jobs' surface reads on the same dispatcher.
  listAnalyzeJobSurfaceStatuses(): Promise<AnalyzeJobSurfaceView[]>;
  getAnalyzeJobSurfaceStatus(jobId: string): Promise<AnalyzeJobSurfaceView>;
  // #3538: the generate jobs' surface reads on the same dispatcher.
  listGenerateJobSurfaceStatuses(): Promise<GenerateJobSurfaceView[]>;
  getGenerateJobSurfaceStatus(jobId: string): Promise<GenerateJobSurfaceView>;
  // #3539: the deliver jobs' surface reads on the same dispatcher.
  listDeliverJobSurfaceStatuses(): Promise<DeliverJobSurfaceView[]>;
  getDeliverJobSurfaceStatus(jobId: string): Promise<DeliverJobSurfaceView>;
  // #3540: the composed chains' surface reads + dispatches +
  // per-stage operations on the same dispatcher.
  listPipelineChainSurfaceStatuses(): Promise<PipelineChainSurfaceView[]>;
  getPipelineChainSurfaceStatus(jobId: string): Promise<PipelineChainSurfaceView>;
  runPipelineChain(
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  resumePipelineChain(
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  retryPipelineChain(
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  stopPipelineChainStage(jobId: string, stage: string): Promise<JobInstanceRecord>;
  resumePipelineChainStage(
    jobId: string,
    stage: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  cancelPipelineChainStage(jobId: string, stage: string): Promise<JobInstanceRecord>;
  runPipelineJob(
    jobId: string,
    opts?: { userLogin?: string; runInputs?: Record<string, unknown> },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  pausePipelineJob(jobId: string): Promise<JobInstanceRecord>;
  resumePipelineJob(
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  cancelPipelineJob(jobId: string): Promise<JobInstanceRecord>;
  retryPipelineJob(
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  // #6715: queued delivery starts the feed dispatch in the
  // configured residency before the async wrapper is claimed,
  // then the wrapper awaits that dispatch. Optional so
  // existing test doors keep the settled dispatch.
  startFeedPipelineJobDispatch?(
    jobId: string,
    opts?: {
      operation?: "run" | "resume" | "retry";
      userLogin?: string;
      runInputs?: Record<string, unknown>;
    },
  ): Promise<{ jobId: string; dispatchId: string; residency: string }>;
  awaitFeedPipelineJobDispatch?(
    jobId: string,
    dispatchId: string,
    residency?: string,
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  // #3530 (scheduling-config): reconfigure one job through the
  // engine (the schedule write path; returns the stored definition).
  configurePipelineJob(jobId: string, patch: unknown): Promise<JobDefinition>;
}

const LIFECYCLE_ACTIONS: readonly ProviderLifecycleAction[] = [
  "register",
  "configure",
  "verify",
  "enable",
  "disable",
  "deprovision",
];

/** The platform registry over the built-in adapters (servability probes). */
function buildPlatformRegistry(deps: DataProviderRoutesDeps): DataProviderRegistry {
  const registry = new DataProviderRegistry();
  registry.register(
    createETradeDataProviderFromEnv(deps.env, deps.userLogin, {
      etradeServiceFactory: createETradeService,
    }),
  );
  // #1247: the Public adapter is registered AVAILABLE — servability
  // still gates on the config store's lifecycle state, so it serves
  // nothing until an operator configures → verifies → enables it.
  registry.register(createPublicDataProviderFromEnv(deps.env, deps.userLogin));
  registry.register(createYahooDataProvider(new YahooFinanceProvider(deps.env), deps.env));
  registry.register(createAlpacaDataProvider(new AlpacaMarketDataProvider(deps.env), deps.env));
  registry.register(createNasdaqDataProvider());
  return registry;
}

/**
 * The orchestrator's verifier binding: etrade (the #1116 vertical's
 * reference provider), since #1247 public, since #1317 yahoo, since
 * #1368 nasdaq, and since #1385 alpaca. The etrade check is the
 * adapter's own status first — a service that reports itself
 * unconfigured fails with that reason — then the P1 conformance
 * kit against the live adapter. The public check resolves the
 * provider record's configured credential REFERENCE (the caller
 * passes it through) to the user's stored token, then runs the
 * same kit. The yahoo and alpaca checks are the market-data providers'
 * own isConfigured plus the same kit over their adapters. Any
 * other provider id returns undefined (= no adapter wired for
 * verification), and the route substitutes the honest no-adapter
 * failure.
 *
 * E7 (issue #1248): when the caller passes a capture-store
 * fetch-outcome recorder, the probes run through it — a
 * failed verify leaves a fetch_failed row under the provider
 * (visible in its health block) instead of vanishing.
 */
export function buildDataProviderVerifier(
  env: Env,
  userLogin: string,
  providerId: string,
  credentialRef?: string | null,
  outcomeRecorderOverride?: FetchOutcomeRecorder,
): ProviderVerifier | undefined {
  const outcomeRecorder = outcomeRecorderOverride;
  if (providerId === "etrade") {
    return async () =>
      verifyETradeDataProvider(env, userLogin, {
        outcomeRecorder,
        etradeServiceFactory: createETradeService,
      });
  }
  if (providerId === "public") {
    return async () =>
      verifyPublicDataProvider(env, userLogin, credentialRef ?? null, {
        outcomeRecorder,
      });
  }
  if (providerId === "yahoo") {
    return async () => verifyYahooDataProvider(env, { outcomeRecorder });
  }
  if (providerId === "nasdaq") {
    return async () => verifyNasdaqDataProvider({ outcomeRecorder });
  }
  if (providerId === "alpaca") {
    return async () => verifyAlpacaDataProvider(env, { outcomeRecorder });
  }
  return undefined;
}

/** The verifier used when deps binds none for a provider: an honest failure. */
function noAdapterVerifier(providerId: string): ProviderVerifier {
  return async () => ({
    ok: false,
    summary: `no adapter is registered for provider "${providerId}" in this build; a provider without an adapter cannot be verified.`,
  });
}

function routeServability(
  registry: DataProviderRegistry,
  configs: ProviderConfigRecord[],
  routes: Awaited<ReturnType<ProviderConfigStore["listCapabilityRoutes"]>>,
) {
  return routes.map((route) => {
    try {
      const assignment = registry.resolveRoute(route.capability, configs, routes);
      return {
        capability: route.capability,
        primaryProviderId: route.primaryProviderId,
        gapFillProviderId: route.gapFillProviderId,
        minTier: route.minTier,
        resolves: true,
        resolvedPrimaryId: assignment.primary.id,
        resolvedGapFillId: assignment.gapFill?.id ?? null,
      };
    } catch (err) {
      return {
        capability: route.capability,
        primaryProviderId: route.primaryProviderId,
        gapFillProviderId: route.gapFillProviderId,
        minTier: route.minTier,
        resolves: false,
        resolvedPrimaryId: null,
        resolvedGapFillId: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });
}

async function providerView(
  registry: DataProviderRegistry,
  record: ProviderConfigRecord,
  routeViews: ReturnType<typeof routeServability>,
  capturePort?: ProviderCaptureStore | null,
  feed?: unknown,
  feedJobs?: unknown,
  enrichJobs?: unknown,
  analyzeJobs?: unknown,
  generateJobs?: unknown,
  deliverJobs?: unknown,
  pipelineChains?: unknown,
) {
  const adapter = registry.get(record.id);
  const serving = routeViews.some(
    (r) => r.resolves && (r.resolvedPrimaryId === record.id || r.resolvedGapFillId === record.id),
  );
  return {
    id: record.id,
    // #3751: the registry adapter's display name, projected for the
    // panel heading (null when no adapter is registered for the
    // record — the panel falls back to the id, never a guess).
    name: adapter?.name ?? null,
    adapterKind: record.adapterKind,
    lifecycleState: record.lifecycleState,
    enabled: record.enabled,
    precedence: record.precedence,
    credentialRef: record.credentialRef,
    config: record.config,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    declaredCapabilities: adapter ? [...adapter.capabilities] : [],
    verification: getVerificationEvidence(record),
    serving,
    // E6 (#1235): health + usage metering derived from this
    // provider's stored capture records (providerHealth.ts). The
    // capture reads are tenant-scoped; captures are attributed to
    // the platform's default tenant scope ("default" —
    // captureStore's resolveRunContext), which is the scope this
    // DO's platform paths write under. A provider with no captures
    // reports status "no-data" with zeroed aggregates — never an
    // invented green.
    // #2303: when the host wires the capture port, the same
    // derivation runs over the D1 capture log through the port.
    health: capturePort
      ? await aggregateProviderHealthViaPort(capturePort, CAPTURE_TENANT_ID, record.id)
      : {
          status: "no-data" as const,
          totalCaptures: 0,
          recentSuccesses: 0,
          recentFailures: 0,
          lastCaptureAt: null,
        },
    // #3530 (S1): feed-job status for this provider's dataset —
    // the job's last run outcome, rows persisted, snapshot age,
    // and the never-run state before the first run. Null when no
    // feed job is registered for the provider.
    feed: feed ?? null,
    // #3535: every feed job for this provider as a pipeline job —
    // the merged surface views (dataset copy + pipeline state +
    // next scheduled run) the panel renders. Empty when the
    // provider has no feed jobs or the pipeline host is unbound.
    feedJobs: feedJobs ?? [],
    // #3536: every enrich job for this provider as a pipeline
    // job — the merged surface views (enriched copy + pipeline
    // state + lineage + next scheduled run). Same rule as
    // feedJobs: empty when none or the host is unbound.
    enrichJobs: enrichJobs ?? [],
    // #3537: every analyze job for this provider as a pipeline
    // job — the merged surface views (analyzed copy + pipeline
    // state + lineage + next scheduled run). Same rule.
    analyzeJobs: analyzeJobs ?? [],
    // #3538: every generate job for this provider as a pipeline
    // job — the merged surface views (generated copy + pipeline
    // state + lineage + next scheduled run). Same rule.
    generateJobs: generateJobs ?? [],
    // #3539: every deliver job for this provider as a pipeline
    // job — the merged surface views (delivery copy + pipeline
    // state + lineage + next scheduled run). Same rule.
    deliverJobs: deliverJobs ?? [],
    // #3540: every composed pipeline chain for this provider —
    // the end-to-end roll-ups (per-stage states + frontier +
    // chain run state + next scheduled run). Same rule.
    pipelineChains: pipelineChains ?? [],
  };
}

/**
 * The tenant scope capture reads use on this surface: the
 * platform's single deployment-default tenant (reconciled with
 * captureStore.resolveRunContext, #5039).
 */
const CAPTURE_TENANT_ID = DEPLOYMENT_DEFAULT_TENANT_ID;

/* ------------------------------------------------------------------ */
/* #3530 S1 — feed jobs: registry/wiring resolution + status view      */
/* ------------------------------------------------------------------ */

async function feedRegistryFor(deps: DataProviderRoutesDeps): Promise<FeedJobRegistry> {
  const feedJobConfig = await feedJobConfigFor(deps);
  const knobs: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(deps.env as unknown as Record<string, unknown>)) {
    if (typeof value === "string") knobs[key] = value;
  }
  return buildFeedJobRegistry(feedJobConfig.mergedKnobs(knobs));
}

/**
 * #6799 — the per-job rows the config route serves: the feed-job
 * registry plus the pipeline universe jobs (wikipedia / holdings /
 * listings). The universe jobs are pipeline jobs, not feed-registry
 * entries — but their cadences ARE feed-job config (the snapshot
 * resolves cadenceMinutes for any job id), so the route and the UX
 * must list them or their cadences are not manageable through the
 * one surface. Values always come from the snapshot, never from a
 * stale registry: the GET registry is built from the same snapshot,
 * and the POST registry predates the writes.
 */
function feedJobConfigJobs(snapshot: ResolvedFeedJobConfig, registry: FeedJobRegistry) {
  const rows = registry.list().map((def) => ({
    id: def.id,
    sourceId: def.sourceId,
    dataset: def.dataset,
    cadenceMinutes: snapshot.cadenceMinutes(def.id),
    staleAfterMinutes: snapshot.staleAfterMinutes(def.id),
    cadenceSource: snapshot.cadenceSource(def.id),
    staleSource: snapshot.staleSource(def.id),
    // #7416 — the per-job options-chains shard count (the route
    // write path and the UX edit opened in the same change).
    optionsChainsShards: snapshot.optionsChainsShards(def.id),
    optionsChainsShardsSource: snapshot.optionsChainsShardsSource(def.id),
  }));
  for (const entry of FEED_PIPELINE_CATALOG) {
    if (entry.dataset !== "universe") continue;
    rows.push({
      id: entry.jobId,
      sourceId: entry.sourceId,
      dataset: entry.dataset,
      cadenceMinutes: snapshot.cadenceMinutes(entry.jobId),
      staleAfterMinutes: snapshot.staleAfterMinutes(entry.jobId),
      cadenceSource: snapshot.cadenceSource(entry.jobId),
      staleSource: snapshot.staleSource(entry.jobId),
      optionsChainsShards: snapshot.optionsChainsShards(entry.jobId),
      optionsChainsShardsSource: snapshot.optionsChainsShardsSource(entry.jobId),
    });
  }
  return rows;
}

/**
 * #6799 — the store-operator gate for the feed-job config route,
 * through the one helper (#6180, the dlq.ts shape). The membership
 * is the gate; the deprecated login list is the lossless fallback
 * (logged). No founding bypass: this is steady-state config.
 * A store failure degrades to the legacy list — never a 500, never
 * a lockout — exactly as before.
 */
async function isFeedJobConfigOperator(env: unknown, login: string | null): Promise<boolean> {
  if (!login) return false;
  const tenantId = resolveIaaaTenant(env as Partial<Env> | null | undefined);
  let kv: KvLike | undefined;
  let membershipStore: MembershipStore | undefined;
  try {
    kv = wiredAliasKv(env as Env);
    membershipStore = wiredMembershipStore(env as Env);
  } catch {
    kv = undefined;
    membershipStore = undefined;
  }
  const access = await resolveStoreOperatorAccess({
    login,
    tenantId,
    nowMs: Date.now(),
    kv,
    membershipStore,
    env: env as Record<string, unknown>,
  });
  if (access.via === "legacy-list") {
    structuredLog.warn("data_providers.feed_job_config_legacy_fallback", {
      login,
    });
  }
  return access.allowed;
}

/**
 * #6799 — the resolved feed-job config for this request,
 * loaded once (memoized on the deps) through the degrade path:
 * a transport failure reading the D1 rows falls back to env +
 * file defaults (logged, never fails the request); an invalid
 * stored row still throws, by name.
 */
async function feedJobConfigFor(deps: DataProviderRoutesDeps): Promise<ResolvedFeedJobConfig> {
  if (!deps.feedJobConfig) {
    deps.feedJobConfig = await loadFeedJobConfigSnapshotOrDefaults(deps.env, (err) =>
      structuredLog.warn("data_providers.feed_job_config_load_failed", {
        message: `[data-providers] feed-job config could not be read — serving this request on env + file defaults: ${err instanceof Error ? err.message : String(err)}`,
      }),
    );
  }
  return deps.feedJobConfig;
}

function feedDatasetStoreFor(deps: DataProviderRoutesDeps): FeedDatasetStore | null {
  if (deps.feedDatasetStore !== undefined) return deps.feedDatasetStore;
  return createFeedDatasetAdapter(deps.env);
}

/**
 * The provider's feed block for the list/detail views: null when
 * no job is registered for the provider; a "not-configured"
 * state when no dataset store is wired; otherwise the live
 * status view (last run, rows persisted, snapshot age, the
 * never-run state before the first run).
 */
async function feedViewFor(
  deps: DataProviderRoutesDeps,
  providerId: DataProviderId,
): Promise<unknown> {
  const def = (await feedRegistryFor(deps)).forSource(providerId);
  if (!def) return null;
  const store = feedDatasetStoreFor(deps);
  if (!store) {
    return {
      jobId: def.id,
      sourceId: def.sourceId,
      dataset: def.dataset,
      elements: [...def.elements],
      universeLabel: def.universe.label,
      cadenceMinutes: def.cadenceMinutes,
      staleAfterMinutes: def.staleAfterMinutes,
      state: "not-configured",
      lastRun: null,
      snapshot: null,
    };
  }
  return buildFeedStatus(store, def, Date.now());
}

/* ------------------------------------------------------------------ */
/* #3535 — the pipeline host door + the per-provider feed-jobs view    */
/* ------------------------------------------------------------------ */

function feedPipelineDoorFor(deps: DataProviderRoutesDeps): FeedPipelineDoorLike | null {
  if (deps.feedPipelineDoor !== undefined) return deps.feedPipelineDoor;
  // Issue #6796 — the default is the Worker-side dispatcher,
  // not the ScheduledAgent DO stub. The dispatcher already
  // implements the interface's verbs; only the two feed
  // start/await seams need mapping onto the generic pair
  // (the feed start's { jobId, dispatchId, residency } shape
  // is preserved for the queued-delivery callers).
  const dispatcher = getPipelineDispatcher(deps.env);
  return {
    ...dispatcher,
    startFeedPipelineJobDispatch: async (jobId, opts) => {
      const started = await dispatcher.startPipelineJobDispatch(jobId, opts);
      return {
        jobId,
        dispatchId: started.dispatchId,
        residency: started.residency,
      };
    },
    awaitFeedPipelineJobDispatch: (jobId, dispatchId, residency) =>
      dispatcher.awaitPipelineJobDispatchOutcome(jobId, dispatchId, residency),
  };
}

/**
 * Issue #6705 — the panel read bound. The Data Providers panel's
 * one read (GET /data-providers) awaits host-door list RPCs; a
 * bare await on a host that never answers hangs the route and
 * the panel spins forever (the try/catch around the reads only
 * handles a rejected RPC, never an unsettled one). Every door
 * list read therefore races this bound — the feed deadline
 * idiom (withFeedDeadline) with its own externalized knob — and
 * a timed-out read degrades to the existing honest fallbacks
 * (feed catalog #6046, empty family lists) with the timeout
 * logged by name. Basis for the default: a status list is a
 * seconds-scale D1 read; 10s sits far above it and far below
 * any operator's patience for a settings panel.
 */
const PANEL_READ_TIMEOUT_CODE = "DATA_PROVIDERS_PANEL_READ_TIMEOUT";
const PANEL_READ_KNOB = "DATA_PROVIDERS_PANEL_READ_MS";
const PANEL_READ_DEFAULT_MS = 10_000;

function panelReadBoundMs(deps: DataProviderRoutesDeps): number {
  return resolveFeedJobTimeoutMs(
    deps.env as unknown as Record<string, unknown>,
    PANEL_READ_KNOB,
    PANEL_READ_DEFAULT_MS,
  );
}

/**
 * One bounded door list read: the list, or null when the read
 * failed or exceeded the panel read bound. Never throws — the
 * callers' existing fallbacks decide what a null means.
 */
async function boundedDoorList<T>(
  deps: DataProviderRoutesDeps,
  label: string,
  work: () => Promise<T[]>,
): Promise<T[] | null> {
  try {
    return await withFeedDeadline(work(), panelReadBoundMs(deps), PANEL_READ_TIMEOUT_CODE);
  } catch (error) {
    structuredLog.warn("data_providers.panel_read_failed", {
      message: `[data-providers] ${label} status read failed: ${error instanceof Error ? error.message : String(error)}`,
      label,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * Issue #6710 — one bounded feed dispatch at the caller. The
 * 270s door bound lives inside the pipeline host, so it only
 * starts once the RPC enters the host; a host that never
 * answers (startup gate, wedged instance) left the route's
 * await unsettled until the async executor's 90-minute
 * backstop, with no record and no refusal. The dispatch
 * therefore races the same externalized door bound
 * (execution + capture) at the caller and refuses
 * FEED_DEADLINE_EXCEEDED by name past it — the run itself
 * stays bounded by the engine's own deadline when the host
 * does answer.
 */
async function boundedFeedDispatch<T>(
  deps: DataProviderRoutesDeps,
  jobId: string,
  work: () => Promise<T>,
): Promise<T> {
  const timeouts = (await feedJobConfigFor(deps)).timeouts;
  const boundMs = timeouts.executionMs + timeouts.captureMs;
  try {
    return await withFeedDeadline(work(), boundMs, FEED_JOB_CODES.deadlineExceeded);
  } catch (error) {
    if (error instanceof FeedJobTimeoutError) {
      throw new Error(
        `${FEED_JOB_CODES.deadlineExceeded}: feed job "${jobId}" dispatch did not settle within ${boundMs}ms at the data-providers route (the pipeline host did not answer).`,
      );
    }
    throw error;
  }
}

/**
 * Issue #6715 — internal feed dispatch modes. The DO entry sets
 * start-only after stripping any client-supplied instance id;
 * the async executor sets the instance id from the queued
 * payload. Neither header is a client contract.
 */
const FEED_DISPATCH_START_ONLY_HEADER = "x-feed-dispatch-start-only";
const FEED_DISPATCH_ID_HEADER = "x-feed-dispatch-id";
const FEED_RESIDENCY_HEADER = "x-feed-residency";

function feedDispatchStartOnly(request: Request): boolean {
  return request.headers.get(FEED_DISPATCH_START_ONLY_HEADER) === "1";
}

function feedDispatchId(request: Request): string | null {
  const value = request.headers.get(FEED_DISPATCH_ID_HEADER);
  return value && value.trim() ? value.trim() : null;
}

function feedDispatchResidency(request: Request): string | undefined {
  const value = request.headers.get(FEED_RESIDENCY_HEADER);
  return value && value.trim() ? value.trim() : undefined;
}

function feedStartUnavailableResponse(): Response {
  return Response.json(
    {
      error:
        "The pipeline host does not expose the feed dispatch start seam; the run was refused rather than queued behind an executor that could die before starting it.",
      code: FEED_JOB_CODES.jobNotConfigured,
    },
    { status: 500 },
  );
}

async function awaitFeedOutcome(
  door: FeedPipelineDoorLike,
  jobId: string,
  dispatchId: string,
  residency?: string,
): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
  if (!door.awaitFeedPipelineJobDispatch) {
    throw new Error(
      `${FEED_JOB_CODES.jobNotConfigured}: the pipeline host does not expose the feed dispatch outcome seam; the started run's outcome cannot be read.`,
    );
  }
  return door.awaitFeedPipelineJobDispatch(jobId, dispatchId, residency);
}

/* ------------------------------------------------------------------ */
/* #3578 — the feed-run route's convergence onto the door above:      */
/* the outcome read + the refusal mapping onto S1's shapes            */
/* ------------------------------------------------------------------ */

/**
 * The stable code a door-side failure carries, read off either
 * the error's own `code` property (JobPipelineError / FeedJobError
 * in-process) or the leading "CODE:" prefix of its message (the
 * plain coded Errors the host door throws, and the only part an
 * RPC-crossed error guarantees). Null when the failure is uncoded.
 */
function codedErrorOf(error: unknown): string | null {
  if (error !== null && typeof error === "object") {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && code.length > 0) return code;
  }
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/^([A-Za-z][A-Za-z0-9_]*):/);
  if (match) return match[1];
  // Issue #6235 — the engine's live-state dispatch refusal
  // (`job_already_running`) crosses the RPC boundary as a plain
  // message with no code prefix; recover its code from the
  // refusal's own wording so a paused/running/queued job refuses
  // by name instead of under the generic action-refused code.
  if (/Job "[^"]+" is (paused|running|queued) \(run /.test(message)) {
    return "job_already_running";
  }
  return null;
}

/**
 * The refusal code a SETTLED outcome's error carries. The stage
 * runner wraps a step's thrown error ("Step "feed.pull" of node
 * "root" (kind "feed") failed: <the step's coded error>"), so the
 * code is the first of this route's mapped codes appearing in the
 * message — not a prefix. Only the codes feedRunRefusalResponse
 * maps specially are extracted; anything else stays uncoded and
 * lands in the 409 shape.
 */
function outcomeRefusalCode(error: string | undefined): string | null {
  if (!error) return null;
  for (const code of [FEED_JOB_CODES.jobNotConfigured, FEED_JOB_CODES.jobNotFound]) {
    if (new RegExp(`\\b${code}\\b`).test(error)) return code;
  }
  return null;
}

/**
 * Map a door-side refusal onto the feed-run route's existing
 * refusal shapes (the S1 contract — no new shape, no new code for
 * an old condition): not-configured ⇒ the 500 FEED_JOB_NOT_CONFIGURED
 * refusal; job-not-found ⇒ the 404 FEED_JOB_NOT_FOUND; anything
 * else ⇒ the 409 FEED_JOB_ACTION_REFUSED the sibling feed-job
 * action route already answers control-plane refusals with.
 */
/**
 * Issue #6682 — the dispatch run inputs a feed-run request carries:
 * the JSON body object verbatim (the carrier's binder validates and
 * refuses undeclared keys by name). No body / a non-object body ⇒ no
 * inputs, and the job's own definition runs.
 */
async function readRunInputs(request: Request): Promise<Record<string, unknown> | undefined> {
  const body = (await request.json().catch(() => undefined)) as unknown;
  return typeof body === "object" && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : undefined;
}

function feedRunRefusalResponse(code: string | null, message: string): Response {
  if (
    code === FEED_JOB_CODES.jobNotConfigured ||
    code === "feed_job_in_memory_residency_unavailable"
  ) {
    return Response.json(
      { error: message, code: FEED_JOB_CODES.jobNotConfigured },
      { status: 500 },
    );
  }
  if (code === FEED_JOB_CODES.jobNotFound || code === "job_not_found") {
    return Response.json({ error: message, code: FEED_JOB_CODES.jobNotFound }, { status: 404 });
  }
  // Issue #6235 — live-state and cancelled outcomes keep the
  // engine's own codes; collapsing them into the generic refusal
  // is what left a paused/cancelled feed run with no reason shown.
  // Issue #6710 — the deadline refusal keeps its code for the
  // same reason: the job outcome and the panel name the bound
  // that fired, never a generic action refusal.
  if (
    code === "job_already_running" ||
    code === "job_cancelled" ||
    code === FEED_JOB_CODES.deadlineExceeded
  ) {
    return Response.json({ error: message, code }, { status: 409 });
  }
  return Response.json({ error: message, code: "FEED_JOB_ACTION_REFUSED" }, { status: 409 });
}

/**
 * Rebuild the S1 run view (FeedRunResult) from the dataset
 * artifacts ONE pipeline run stored (newest first). The feed
 * step runs the #3530 service under the pipeline run id, so the
 * run's artifacts ARE its records — the route performs one read
 * of them after the door settles, never a second fetch. The
 * run's recorded outcome is its NEWEST artifact: a step retry
 * re-runs the pull under the same run id and stores a fresh
 * artifact, so earlier artifacts under the id are superseded
 * attempts, and the newest is the attempt the run settled on —
 * the same record buildFeedStatus renders as the job's lastRun.
 * Null when the run stored nothing — it settled before the pull
 * recorded an outcome, and the caller maps its coded refusal
 * instead.
 */
function feedRunViewFromArtifacts(
  runId: string,
  artifacts: FeedDatasetArtifact[],
): FeedRunResult | null {
  const newest = artifacts[0];
  if (!newest) return null;
  const run = newest.run;
  return {
    platformContext: feedPlatformContextFor(
      { id: newest.jobId, sourceId: newest.sourceId, dataset: newest.dataset },
      { runId },
    ),
    jobId: newest.jobId,
    runId,
    status: run.status,
    artifactId: newest.id,
    requested: run.requested,
    received: run.received,
    failed: run.failed,
    missingSymbols: [...run.missingSymbols],
    codedError: run.codedError,
    errorMessage: run.errorMessage,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
  };
}

/**
 * Every feed job for one provider, as merged surface views from
 * the pipeline host. The door is best-effort for READS: an
 * unreachable host yields an empty list (the S1 `feed` block
 * still reports the dataset state) — never a fabricated status.
 */
async function feedJobsViewFor(
  deps: DataProviderRoutesDeps,
  providerId: DataProviderId,
): Promise<FeedJobSurfaceView[]> {
  const door = feedPipelineDoorFor(deps);
  const all = door
    ? await boundedDoorList(deps, "feed-jobs", () => door.listFeedJobSurfaceStatuses())
    : null;
  return feedJobsFromList(deps, providerId, all);
}

/**
 * One provider's feed jobs from an already-fetched door list
 * (null = the read failed or timed out). Issue #6046 — an
 * unbound, empty, or timed-out door read must not render "no
 * jobs": the catalog is the truth of which jobs exist, and the
 * dataset store is the truth of what each stored. Pipeline-only
 * fields stay honestly null.
 */
async function feedJobsFromList(
  deps: DataProviderRoutesDeps,
  providerId: DataProviderId,
  all: FeedJobSurfaceView[] | null,
): Promise<FeedJobSurfaceView[]> {
  let rows: FeedJobSurfaceView[];
  if (all) {
    const mine = all.filter((v) => v.sourceId === providerId);
    if (mine.length > 0) {
      rows = mine;
    } else {
      rows = await catalogFeedJobSurfaceViews(deps, providerId);
    }
  } else {
    rows = await catalogFeedJobSurfaceViews(deps, providerId);
  }
  // Issue #6722 — join the running dispatch rows into the served
  // views so a stuck dispatch reads "running" with its stuck flag
  // instead of the engine's "idle". Best-effort: no session id (or
  // a failed read) serves the views unjoined; catalog-fallback rows
  // (pipeline null) are returned unchanged by the join.
  const bridge: FeedJobDispatchReadBridge | undefined =
    deps.sessionId && deps.env?.AGENT_DB
      ? { ports: createAsyncJobPorts(deps.env), sessionId: deps.sessionId }
      : undefined;
  return Promise.all(rows.map((view) => attachFeedJobDispatch(deps.env, view, bridge)));
}

async function catalogFeedJobSurfaceViews(
  deps: DataProviderRoutesDeps,
  providerId: DataProviderId,
): Promise<FeedJobSurfaceView[]> {
  const rows = await buildCatalogFeedJobSurfaceViews({
    providerId,
    registry: await feedRegistryFor(deps),
    datasetStore: feedDatasetStoreFor(deps),
    nowMs: Date.now(),
  });
  if (rows.length > 0) {
    structuredLog.info("data_providers.feed_jobs_catalog_fallback", {
      message: `[data-providers] feed-jobs list for "${providerId}" served from the catalog (${rows.length} jobs); the pipeline door returned no statuses.`,
      providerId,
      jobs: rows.length,
    });
  }
  return rows;
}

/**
 * The catalog's feed jobs for one provider, joined with the dataset read
 * only (no pipeline door). This is the honest fallback for #6046: every
 * registered job is listed, `feed` is the real stored status, and the
 * pipeline-only fields are null (unknown) rather than fabricated.
 */
export async function buildCatalogFeedJobSurfaceViews(input: {
  providerId: DataProviderId;
  registry: FeedJobRegistry;
  datasetStore: FeedDatasetStore | null;
  nowMs: number;
}): Promise<FeedJobSurfaceView[]> {
  const rows: FeedJobSurfaceView[] = [];
  for (const entry of FEED_PIPELINE_CATALOG) {
    if (entry.sourceId !== input.providerId) continue;
    rows.push(
      await buildFeedJobSurfaceView({
        entry,
        datasetStore: input.datasetStore,
        registry: input.registry,
        pipeline: null,
        nowMs: input.nowMs,
      }),
    );
  }
  return rows;
}

/**
 * Every enrich job for one provider, as merged surface views
 * from the pipeline host (#3536). Same best-effort read rule as
 * feedJobsViewFor: an unreachable host yields an empty list —
 * never a fabricated status.
 */
async function enrichJobsViewFor(
  deps: DataProviderRoutesDeps,
  providerId: DataProviderId,
): Promise<EnrichJobSurfaceView[]> {
  const door = feedPipelineDoorFor(deps);
  if (!door) return [];
  const all = await boundedDoorList(deps, "enrich-jobs", () => door.listEnrichJobSurfaceStatuses());
  return all ? all.filter((v) => v.sourceId === providerId) : [];
}

/**
 * Every analyze job for one provider, as merged surface views
 * from the pipeline host (#3537). Same best-effort read rule as
 * enrichJobsViewFor: an unreachable host yields an empty list —
 * never a fabricated status.
 */
async function analyzeJobsViewFor(
  deps: DataProviderRoutesDeps,
  providerId: DataProviderId,
): Promise<AnalyzeJobSurfaceView[]> {
  const door = feedPipelineDoorFor(deps);
  if (!door) return [];
  const all = await boundedDoorList(deps, "analyze-jobs", () =>
    door.listAnalyzeJobSurfaceStatuses(),
  );
  return all ? all.filter((v) => v.sourceId === providerId) : [];
}

/**
 * Every generate job for one provider, as merged surface views
 * from the pipeline host (#3538). Same best-effort read rule as
 * analyzeJobsViewFor: an unreachable host yields an empty list —
 * never a fabricated status.
 */
async function generateJobsViewFor(
  deps: DataProviderRoutesDeps,
  providerId: DataProviderId,
): Promise<GenerateJobSurfaceView[]> {
  const door = feedPipelineDoorFor(deps);
  if (!door) return [];
  const all = await boundedDoorList(deps, "generate-jobs", () =>
    door.listGenerateJobSurfaceStatuses(),
  );
  return all ? all.filter((v) => v.sourceId === providerId) : [];
}

/**
 * Every deliver job for one provider, as merged surface views
 * from the pipeline host (#3539). Same best-effort read rule as
 * generateJobsViewFor: an unreachable host yields an empty
 * list — never a fabricated status.
 */
async function deliverJobsViewFor(
  deps: DataProviderRoutesDeps,
  providerId: DataProviderId,
): Promise<DeliverJobSurfaceView[]> {
  const door = feedPipelineDoorFor(deps);
  if (!door) return [];
  const all = await boundedDoorList(deps, "deliver-jobs", () =>
    door.listDeliverJobSurfaceStatuses(),
  );
  return all ? all.filter((v) => v.sourceId === providerId) : [];
}

/**
 * Every composed pipeline chain for one provider, as end-to-end
 * roll-up views from the pipeline host (#3540). Same best-effort
 * read rule as deliverJobsViewFor: an unreachable host yields
 * an empty list — never a fabricated status.
 */
async function pipelineChainsViewFor(
  deps: DataProviderRoutesDeps,
  providerId: DataProviderId,
): Promise<PipelineChainSurfaceView[]> {
  const door = feedPipelineDoorFor(deps);
  if (!door) return [];
  const all = await boundedDoorList(deps, "pipeline-chains", () =>
    door.listPipelineChainSurfaceStatuses(),
  );
  return all ? all.filter((v) => v.sourceId === providerId) : [];
}

/**
 * Issue #6048 - a bounded preview of one persisted feed artifact. The page
 * renders this; it never reads a provider and never ships the whole dataset.
 */
export function previewFeedArtifact(
  artifact: FeedDatasetArtifact,
  limit: number,
): { dataset: string; rows: number; sample: unknown[] } {
  const cap = Math.max(1, Math.min(Math.floor(limit), 100));
  if (artifact.quotes.length > 0) {
    return {
      dataset: "quotes",
      rows: artifact.quotes.length,
      sample: artifact.quotes.slice(0, cap),
    };
  }
  if (artifact.fundamentals?.length) {
    return {
      dataset: "fundamentals",
      rows: artifact.fundamentals.length,
      sample: artifact.fundamentals.slice(0, cap),
    };
  }
  if (artifact.bars?.length) {
    return {
      dataset: "technicals",
      rows: artifact.bars.length,
      sample: artifact.bars.slice(0, cap),
    };
  }
  if (artifact.sentiment?.length) {
    return {
      dataset: "sentiment",
      rows: artifact.sentiment.length,
      sample: artifact.sentiment.slice(0, cap),
    };
  }
  if (artifact.chains?.length) {
    return {
      dataset: "options-chains",
      rows: artifact.chains.length,
      sample: artifact.chains.slice(0, cap),
    };
  }
  return { dataset: artifact.dataset, rows: 0, sample: [] };
}

export async function handleDataProviderRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: DataProviderRoutesDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  void sessionId;
  // #7530: provider config/capture compose over D1 (AGENT_DB)
  // when the host did not supply ports; unbound fails closed.
  let providerPortsPromise:
    | Promise<{
        config: ProviderConfigStore;
        captures: ProviderCaptureStore | null;
      }>
    | undefined;
  const providerPorts = () => {
    providerPortsPromise ??= (async () => {
      if (deps.configPort && deps.capturePort) {
        return { config: deps.configPort, captures: deps.capturePort };
      }
      const built = await buildDataProviderPorts(deps.env);
      const config = deps.configPort ?? built.config;
      if (!config) {
        throw new BusinessError("Data provider config requires the D1 AGENT_DB binding (#7530)");
      }
      return { config, captures: deps.capturePort ?? built.captures };
    })();
    return providerPortsPromise;
  };
  const isList = path === "/data-providers" || path === "/data-providers/";
  const oneMatch = path.match(/^\/data-providers\/([^/]+)$/);
  const actionMatch = path.match(/^\/data-providers\/([^/]+)\/([a-z]+)$/);
  // #3530 S1: the feed-run action carries a hyphen, so it needs
  // its own match (the lifecycle action regex is [a-z]+ only).
  const feedRunMatch = path.match(/^\/data-providers\/([^/]+)\/feed-run$/);
  // #3535: the pipeline feed-jobs surface (list + per-job actions).
  const feedJobsMatch = path.match(/^\/data-providers\/([^/]+)\/feed-jobs$/);
  // #6799 — the feed-job config route (operator-only read/write).
  // A literal path: "feed-jobs" would otherwise parse as a provider
  // id with action "config" under the generic action match below.
  const feedJobsConfigMatch = path === "/data-providers/feed-jobs/config";
  // #6048 - the bounded artifact preview (the page's Output action).
  const feedArtifactMatch = path.match(/^\/data-providers\/([^/]+)\/feed-artifact$/);
  const feedJobActionMatch = path.match(
    /^\/data-providers\/([^/]+)\/feed-jobs\/([^/]+)\/([a-z]+)$/,
  );
  // #3530 (scheduling-config): the schedule route — its own match,
  // handled BEFORE the generic action match ("schedule" would
  // otherwise parse as an action name).
  const feedJobScheduleMatch = path.match(
    /^\/data-providers\/([^/]+)\/feed-jobs\/([^/]+)\/schedule$/,
  );
  // #3536: the pipeline enrich-jobs surface (list + per-job actions).
  const enrichJobsMatch = path.match(/^\/data-providers\/([^/]+)\/enrich-jobs$/);
  const enrichJobActionMatch = path.match(
    /^\/data-providers\/([^/]+)\/enrich-jobs\/([^/]+)\/([a-z]+)$/,
  );
  // #3537: the pipeline analyze-jobs surface (list + per-job actions).
  const analyzeJobsMatch = path.match(/^\/data-providers\/([^/]+)\/analyze-jobs$/);
  const analyzeJobActionMatch = path.match(
    /^\/data-providers\/([^/]+)\/analyze-jobs\/([^/]+)\/([a-z]+)$/,
  );
  // #3538: the pipeline generate-jobs surface (list + per-job actions).
  const generateJobsMatch = path.match(/^\/data-providers\/([^/]+)\/generate-jobs$/);
  const generateJobActionMatch = path.match(
    /^\/data-providers\/([^/]+)\/generate-jobs\/([^/]+)\/([a-z]+)$/,
  );
  // #3539: the pipeline deliver-jobs surface (list + per-job actions).
  const deliverJobsMatch = path.match(/^\/data-providers\/([^/]+)\/deliver-jobs$/);
  const deliverJobActionMatch = path.match(
    /^\/data-providers\/([^/]+)\/deliver-jobs\/([^/]+)\/([a-z]+)$/,
  );
  // #3540: the composed pipeline-chains surface (list + per-chain
  // actions; the stage actions carry an underscore, hence [a-z_]+).
  const pipelineChainsMatch = path.match(/^\/data-providers\/([^/]+)\/pipeline-chains$/);
  const pipelineChainActionMatch = path.match(
    /^\/data-providers\/([^/]+)\/pipeline-chains\/([^/]+)\/([a-z_]+)$/,
  );
  if (
    !isList &&
    !oneMatch &&
    !actionMatch &&
    !feedRunMatch &&
    !feedJobsMatch &&
    !feedJobsConfigMatch &&
    !feedArtifactMatch &&
    !feedJobActionMatch &&
    !enrichJobsMatch &&
    !enrichJobActionMatch &&
    !analyzeJobsMatch &&
    !analyzeJobActionMatch &&
    !generateJobsMatch &&
    !generateJobActionMatch &&
    !deliverJobsMatch &&
    !deliverJobActionMatch &&
    !pipelineChainsMatch &&
    !pipelineChainActionMatch
  )
    return null;

  try {
    // #6799 — GET/POST /data-providers/feed-jobs/config
    // (operator-only feed-job config read/write; externally
    // /api/data-providers/feed-jobs/config through the Worker
    // mount). GET returns the effective values + their source
    // (env / d1 / file). POST validates each entry fail-closed
    // (unknown key / mistyped / out-of-range → 400 naming the
    // key) and writes the D1 rows, then returns the fresh view.
    // Handled before the generic action match (see above).
    if (feedJobsConfigMatch && (request.method === "GET" || request.method === "POST")) {
      const login = deps.userLogin;
      if (!login) {
        return Response.json({ error: "Unauthorized: verified login required." }, { status: 401 });
      }
      if (!(await isFeedJobConfigOperator(deps.env, login))) {
        return Response.json(
          {
            error: "Forbidden: only a store operator may read or set feed-job config.",
          },
          { status: 403 },
        );
      }
      if (request.method === "GET") {
        let snapshot;
        try {
          // One memoized load (feedJobConfigFor), shared with the
          // registry below: the view and the jobs array come from
          // the same snapshot. A stored row that fails validation
          // throws FEED_JOB_CONFIG_INVALID → 500 (fail-closed);
          // a transport failure degrades to env+file defaults.
          snapshot = await feedJobConfigFor(deps);
        } catch (err) {
          if (err instanceof Error && err.message.startsWith("FEED_JOB_CONFIG_INVALID")) {
            return Response.json({ error: err.message }, { status: 500 });
          }
          return Response.json({ error: "Feed-job config store unavailable." }, { status: 503 });
        }
        const registry = await feedRegistryFor(deps);
        return Response.json({
          config: snapshot.view(),
          jobs: feedJobConfigJobs(snapshot, registry),
        });
      }
      const adapter = createFeedJobConfigAdapter(deps.env);
      if (!adapter) {
        return Response.json(
          {
            error: "Feed-job config store unavailable: AGENT_DB is not bound.",
          },
          { status: 503 },
        );
      }
      try {
        await ensureFeedJobConfigSchema(adapter.db);
      } catch {
        return Response.json({ error: "Feed-job config store unavailable." }, { status: 503 });
      }
      const body = (await request.json().catch(() => ({}))) as unknown;
      const values = (body as { values?: unknown })?.values;
      if (!values || typeof values !== "object" || Array.isArray(values)) {
        return Response.json(
          { error: 'POST body must be { values: { "<key>": <value>, ... } }.' },
          { status: 400 },
        );
      }
      const rows: FeedJobConfigRow[] = [];
      const deleted: string[] = [];
      try {
        for (const [key, value] of Object.entries(values as Record<string, unknown>)) {
          // A null value clears the override: the D1 row is
          // deleted and the value returns to env / file. The key
          // shape is validated (same single grammar as the value
          // validator); a delete of a missing row is a no-op.
          if (value === null) {
            assertFeedJobConfigKey(key);
            deleted.push(key);
            continue;
          }
          const row: FeedJobConfigRow = {
            key,
            valueJson: JSON.stringify(value),
            updatedAtMs: Date.now(),
          };
          parseFeedJobConfigRow(row);
          rows.push(row);
        }
        // Per-job keys name a registered job: a cadence/stale
        // override for an unregistered job id is a typo, not
        // config — refuse it by name before writing anything.
        // (Applies to deletes too: clearing a row for a job that
        // was never registered is the same typo.) Registered =
        // the feed-job registry plus the pipeline universe jobs
        // (#6799: their cadences are feed-job config too, and the
        // route lists them — refusing them here would make the
        // universe cadences unwritable through the one surface).
        const registry = await feedRegistryFor(deps);
        const universeJobIds = new Set(
          FEED_PIPELINE_CATALOG.filter((e) => e.dataset === "universe").map((e) => e.jobId),
        );
        for (const key of [...rows.map((row) => row.key), ...deleted]) {
          const m = key.match(/^feedJob:(.+):(cadenceMinutes|staleAfterMinutes)$/);
          if (m && !registry.get(m[1]) && !universeJobIds.has(m[1])) {
            throw new Error(
              `FEED_JOB_CONFIG_INVALID: unknown feed job "${m[1]}" — no such feed job is registered.`,
            );
          }
        }
      } catch (err) {
        return Response.json(
          { error: err instanceof Error ? err.message : String(err) },
          { status: 400 },
        );
      }
      for (const row of rows) await adapter.set(row.key, row.valueJson);
      for (const key of deleted) await adapter.delete(key);
      await deps.recordAudit("data_provider.feed_job_config_set", "orchestrator", {
        actor: login,
        keys: rows.map((row) => row.key),
        ...(deleted.length > 0 ? { deleted } : {}),
      });
      const snapshot = await loadFeedJobConfigSnapshot(deps.env);
      const registry = await feedRegistryFor(deps);
      return Response.json({
        config: snapshot.view(),
        // Job ids / source / dataset come from the registry plus
        // the universe jobs (feedJobConfigJobs); the cadence /
        // stale VALUES come from the fresh snapshot, not the
        // registry — the memoized registry predates the writes
        // above and would report the old values.
        jobs: feedJobConfigJobs(snapshot, registry),
        updated: rows.map((row) => row.key),
        ...(deleted.length > 0 ? { deleted } : {}),
      });
    }
    // ---- reads ----
    // #7530: reads run on D1 through the config port only.
    const readConfigs = async (): Promise<ProviderConfigRecord[]> =>
      (await providerPorts()).config.listProviderConfigs();
    const readRoutes = async () => (await providerPorts()).config.listCapabilityRoutes();
    const readConfig = async (id: DataProviderId) =>
      (await providerPorts()).config.getProviderConfig(id);
    if (request.method === "GET" && isList) {
      const configs = await readConfigs();
      const routes = await readRoutes();
      const registry = buildPlatformRegistry(deps);
      const routeViews = routeServability(registry, configs, routes);
      // Issue #6705 — each door list is fetched once per request
      // (in parallel, each under the panel read bound), never
      // once per provider: the per-provider repeats multiplied
      // both the host load and the hang surface.
      const door = feedPipelineDoorFor(deps);
      const [feedAll, enrichAll, analyzeAll, generateAll, deliverAll, chainsAll] = door
        ? await Promise.all([
            boundedDoorList(deps, "feed-jobs", () => door.listFeedJobSurfaceStatuses()),
            boundedDoorList(deps, "enrich-jobs", () => door.listEnrichJobSurfaceStatuses()),
            boundedDoorList(deps, "analyze-jobs", () => door.listAnalyzeJobSurfaceStatuses()),
            boundedDoorList(deps, "generate-jobs", () => door.listGenerateJobSurfaceStatuses()),
            boundedDoorList(deps, "deliver-jobs", () => door.listDeliverJobSurfaceStatuses()),
            boundedDoorList(deps, "pipeline-chains", () => door.listPipelineChainSurfaceStatuses()),
          ])
        : [null, null, null, null, null, null];
      return Response.json({
        providers: await Promise.all(
          configs.map(async (c) =>
            providerView(
              registry,
              c,
              routeViews,
              (await providerPorts()).captures,
              await feedViewFor(deps, c.id),
              await feedJobsFromList(deps, c.id, feedAll),
              (enrichAll ?? []).filter((v) => v.sourceId === c.id),
              (analyzeAll ?? []).filter((v) => v.sourceId === c.id),
              (generateAll ?? []).filter((v) => v.sourceId === c.id),
              (deliverAll ?? []).filter((v) => v.sourceId === c.id),
              (chainsAll ?? []).filter((v) => v.sourceId === c.id),
            ),
          ),
        ),
        routes: routeViews,
      });
    }
    if (request.method === "GET" && oneMatch) {
      const id = decodeURIComponent(oneMatch[1]);
      const record = await readConfig(id as DataProviderId);
      if (!record) {
        return Response.json({ error: `Unknown data provider "${id}".` }, { status: 404 });
      }
      const configs = await readConfigs();
      const routes = await readRoutes();
      const registry = buildPlatformRegistry(deps);
      const routeViews = routeServability(registry, configs, routes);
      return Response.json({
        provider: await providerView(
          registry,
          record,
          routeViews,
          (await providerPorts()).captures,
          await feedViewFor(deps, record.id),
          await feedJobsViewFor(deps, record.id),
          await enrichJobsViewFor(deps, record.id),
          await analyzeJobsViewFor(deps, record.id),
          await generateJobsViewFor(deps, record.id),
          await deliverJobsViewFor(deps, record.id),
          await pipelineChainsViewFor(deps, record.id),
        ),
        routes: routeViews.filter((r) => r.primaryProviderId === id || r.gapFillProviderId === id),
      });
    }

    // #3530 S1 — the local-copy read: the persisted dataset, with
    // age + provenance. Served ONLY from the store; a read never
    // fetches (the read path has no provider in its inputs).
    if (request.method === "GET" && actionMatch && actionMatch[2] === "feed") {
      const id = decodeURIComponent(actionMatch[1]) as DataProviderId;
      const def = (await feedRegistryFor(deps)).forSource(id);
      if (!def) {
        return Response.json(
          {
            error: `No feed job is registered for provider "${id}".`,
            code: FEED_JOB_CODES.jobNotFound,
          },
          { status: 404 },
        );
      }
      const feed = await feedViewFor(deps, id);
      const store = feedDatasetStoreFor(deps);
      const symbolsParam = url.searchParams.get("symbols");
      let quotes: unknown = null;
      if (store && symbolsParam !== null) {
        const maxAgeRaw = url.searchParams.get("maxAgeSeconds");
        const maxAgeSeconds =
          maxAgeRaw !== null && Number.isFinite(Number(maxAgeRaw)) ? Number(maxAgeRaw) : undefined;
        quotes = await readFeedQuotes(store, {
          sourceId: def.sourceId,
          dataset: def.dataset,
          symbols: symbolsParam
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s.length > 0),
          ...(maxAgeSeconds !== undefined ? { maxAgeSeconds } : {}),
          nowMs: Date.now(),
        });
      }
      return Response.json({ feed, quotes });
    }

    // Issue #6048 - the Output action's bounded artifact read. Served from the
    // persisted copy only; a missing copy is a coded 404, never a fetch.
    if (request.method === "GET" && feedArtifactMatch) {
      const id = decodeURIComponent(feedArtifactMatch[1]) as DataProviderId;
      const def = (await feedRegistryFor(deps)).forSource(id);
      if (!def) {
        return Response.json(
          {
            error: `No feed job is registered for provider "${id}".`,
            code: FEED_JOB_CODES.jobNotFound,
          },
          { status: 404 },
        );
      }
      const store = feedDatasetStoreFor(deps);
      if (!store) {
        return Response.json(
          {
            error: "No feed-dataset store is wired on this deployment.",
            code: FEED_JOB_CODES.jobNotConfigured,
          },
          { status: 500 },
        );
      }
      let artifact: FeedDatasetArtifact | undefined;
      try {
        artifact = await store.latest(def.sourceId, def.dataset);
      } catch (error) {
        return Response.json(
          {
            error: error instanceof Error ? error.message : String(error),
            code: "FEED_ARTIFACT_READ_FAILED",
          },
          { status: 500 },
        );
      }
      if (!artifact) {
        return Response.json(
          {
            error: `No persisted "${def.dataset}" copy exists for "${def.id}" yet.`,
            code: "FEED_ARTIFACT_MISSING",
          },
          { status: 404 },
        );
      }
      const limitRaw = Number(url.searchParams.get("limit") ?? "20");
      const limit = Number.isFinite(limitRaw) ? limitRaw : 20;
      return Response.json({
        jobId: def.id,
        dataset: def.dataset,
        artifactId: artifact.id,
        asOf: artifact.asOf,
        universe: artifact.universe,
        run: artifact.run,
        preview: previewFeedArtifact(artifact, limit),
      });
    }

    // #3530 S1 — run the provider's feed job now. #3578: the run
    // is dispatched through the pipeline host door (the same
    // control-plane dispatch the feed-job action route below and
    // the copilot tools make), NOT run directly from this
    // residency — a run started here is a pipeline run (pipeline
    // run id end to end, stage addressing, checkpoint, uniform
    // stage control, the standard completion → enrich chaining).
    // The door settles the run; the response's run view is then
    // rebuilt from the run's own dataset artifact(s) and the
    // feed block from the same store read as before, so the S1
    // response contract ({ run, feed }) is unchanged. A mutation:
    // same session gate as the lifecycle actions below.
    if (request.method === "POST" && feedRunMatch) {
      if (!deps.userLogin) {
        return Response.json(
          { error: "A verified session is required to run a feed job." },
          { status: 401 },
        );
      }
      const id = decodeURIComponent(feedRunMatch[1]) as DataProviderId;
      const registry = await feedRegistryFor(deps);
      const def = registry.forSource(id);
      if (!def) {
        return Response.json(
          {
            error: `No feed job is registered for provider "${id}".`,
            code: FEED_JOB_CODES.jobNotFound,
          },
          { status: 404 },
        );
      }
      const door = feedPipelineDoorFor(deps);
      if (!door) {
        return Response.json(
          {
            error:
              "The pipeline host is not bound on this deployment; the run was refused rather than dispatched through an unwired path.",
            code: FEED_JOB_CODES.jobNotConfigured,
          },
          { status: 500 },
        );
      }
      const store = feedDatasetStoreFor(deps);
      if (!store) {
        return Response.json(
          {
            error:
              "Feed-job wiring is incomplete on this host (the dataset store the run's outcome is read from is missing); the run was refused rather than dispatching a run this surface cannot report.",
            code: FEED_JOB_CODES.jobNotConfigured,
          },
          { status: 500 },
        );
      }
      // Slice D consumer wiring: a feed run crosses the capability
      // boundary on validated claims, never the composed context
      // object. Claims are derived and validated fail-closed
      // before any dispatch; an invalid claims boundary refuses
      // the run by name and dispatches nothing.
      try {
        validatedClaimsForFeedRun(def, { userLogin: deps.userLogin });
      } catch (error) {
        return Response.json(
          {
            error:
              error instanceof Error
                ? error.message
                : "Validated claims for this feed run are invalid.",
            code: "FAILURE_SUPRATAP_CLAIMS_INVALID",
          },
          { status: 409 },
        );
      }
      if (feedDispatchStartOnly(request)) {
        if (!door.startFeedPipelineJobDispatch) {
          return feedStartUnavailableResponse();
        }
        try {
          const runInputs = await readRunInputs(request);
          const started = await boundedFeedDispatch(deps, def.id, () =>
            door.startFeedPipelineJobDispatch!(def.id, {
              operation: "run",
              userLogin: deps.userLogin,
              runInputs,
            }),
          );
          return Response.json(
            {
              jobId: def.id,
              dispatchId: started.dispatchId,
              residency: started.residency,
              status: "queued",
            },
            { status: 202 },
          );
        } catch (error) {
          return feedRunRefusalResponse(
            codedErrorOf(error),
            error instanceof Error ? error.message : String(error),
          );
        }
      }
      let outcome: {
        jobId: string;
        runId: string;
        state: string;
        error?: string;
      };
      try {
        const runInputs = await readRunInputs(request);
        const dispatchId = feedDispatchId(request);
        outcome = await boundedFeedDispatch(deps, def.id, () =>
          dispatchId
            ? awaitFeedOutcome(door, def.id, dispatchId, feedDispatchResidency(request))
            : door.runPipelineJob(def.id, {
                userLogin: deps.userLogin,
                // Issue #6682 — the request body carries the run inputs
                // (universe/symbols/sources/…); the carrier binds them and
                // refuses undeclared keys by name. No body ⇒ no inputs.
                runInputs,
              }),
        );
      } catch (error) {
        // The control plane refuses by name (already running, not
        // defined on the host, an unsupported execution mode) —
        // mapped onto this route's refusal shapes, never a
        // success shape.
        return feedRunRefusalResponse(
          codedErrorOf(error),
          error instanceof Error ? error.message : String(error),
        );
      }
      const artifacts = (await store.listRuns(def.sourceId, def.dataset, 50)).filter(
        (artifact) => artifact.run.runId === outcome.runId,
      );
      const run = feedRunViewFromArtifacts(outcome.runId, artifacts);
      if (!run) {
        // The run produced no feed artifact — it failed, paused,
        // or was cancelled before the pull recorded an outcome.
        // Map its coded refusal onto this route's shapes; a paused
        // run is named as paused (it has not settled), and a
        // cancelled run keeps the engine's job_cancelled reason
        // (#6235).
        const code =
          outcome.state === "paused"
            ? "job_already_running"
            : outcome.state === "cancelled"
              ? "job_cancelled"
              : outcomeRefusalCode(outcome.error);
        const message =
          outcome.error ??
          (outcome.state === "paused"
            ? `Pipeline run ${outcome.runId} for feed job "${def.id}" is paused before the feed pull recorded an outcome; resume or cancel it before dispatching a new run.`
            : outcome.state === "cancelled"
              ? `Pipeline run ${outcome.runId} for feed job "${def.id}" was cancelled before the feed pull recorded an outcome (job_cancelled).`
              : `Pipeline run ${outcome.runId} for feed job "${def.id}" settled as "${outcome.state}" before the feed pull recorded an outcome.`);
        return feedRunRefusalResponse(code, message);
      }
      await deps.recordAudit("data_provider.feed_run", "orchestrator", {
        actor: deps.userLogin,
        providerId: id,
        jobId: def.id,
        runId: run.runId,
        status: run.status,
        requested: run.requested,
        received: run.received,
        failed: run.failed,
        codedError: run.codedError,
      });
      return Response.json({
        run,
        feed: await buildFeedStatus(store, def, Date.now()),
      });
    }

    // #3535 — the provider's feed jobs as pipeline surface views
    // (the same merged views the copilot tools return).
    if (request.method === "GET" && feedJobsMatch) {
      const id = decodeURIComponent(feedJobsMatch[1]) as DataProviderId;
      return Response.json({ jobs: await feedJobsViewFor(deps, id) });
    }

    // #3530 (scheduling-config) — configure one feed job's stored
    // schedule through the pipeline host's control plane. A
    // mutation under the SAME session discipline as the action
    // route below (verified login or 401; catalog + provider match
    // or 404; audited). The request body is the operator's shape —
    // { enabled?, intervalMinutes?, cron? } — validated typed here
    // (400 FEED_JOB_SCHEDULE_INVALID, before any door call) and
    // mapped onto the engine's native JobScheduleConfig; the patch
    // MERGES over the stored schedule the surface view reports, so
    // a disable never loses the cadence and a cadence change never
    // flips the enablement. The engine's resolution remains the
    // second gate; its refusals map through feedRunRefusalResponse.
    if (request.method === "POST" && feedJobScheduleMatch) {
      if (!deps.userLogin) {
        return Response.json(
          { error: "A verified session is required to manage a feed job." },
          { status: 401 },
        );
      }
      const id = decodeURIComponent(feedJobScheduleMatch[1]) as DataProviderId;
      const jobId = decodeURIComponent(feedJobScheduleMatch[2]);
      const entry = FEED_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
      if (!entry || entry.sourceId !== id) {
        return Response.json(
          {
            error: `No feed job "${jobId}" is registered for provider "${id}".`,
            code: FEED_JOB_CODES.jobNotFound,
          },
          { status: 404 },
        );
      }
      const invalid = (message: string): Response =>
        Response.json({ error: message, code: "FEED_JOB_SCHEDULE_INVALID" }, { status: 400 });
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return invalid("The schedule patch must be a JSON object.");
      }
      if (body === null || typeof body !== "object" || Array.isArray(body)) {
        return invalid("The schedule patch must be a JSON object.");
      }
      const patch = body as Record<string, unknown>;
      const keys = Object.keys(patch);
      if (keys.length === 0) {
        return invalid("The schedule patch is empty — name enabled, intervalMinutes, or cron.");
      }
      for (const key of keys) {
        if (!["enabled", "intervalMinutes", "cron"].includes(key)) {
          return invalid(`Unknown schedule field "${key}".`);
        }
      }
      if (patch.enabled !== undefined && typeof patch.enabled !== "boolean") {
        return invalid('Schedule field "enabled" must be a boolean.');
      }
      if (
        patch.intervalMinutes !== undefined &&
        (typeof patch.intervalMinutes !== "number" ||
          !Number.isInteger(patch.intervalMinutes) ||
          patch.intervalMinutes <= 0)
      ) {
        return invalid(
          'Schedule field "intervalMinutes" must be a positive whole number of minutes.',
        );
      }
      if (patch.cron !== undefined && (typeof patch.cron !== "string" || !patch.cron.trim())) {
        return invalid('Schedule field "cron" must be a non-empty string.');
      }
      if (patch.intervalMinutes !== undefined && patch.cron !== undefined) {
        return invalid(
          "Name either intervalMinutes or cron, not both — a schedule carries one cadence mechanism.",
        );
      }
      const door = feedPipelineDoorFor(deps);
      if (!door) {
        return Response.json(
          {
            error:
              "The pipeline host is not bound on this deployment; the action was refused rather than dispatched through an unwired path.",
            code: FEED_JOB_CODES.jobNotConfigured,
          },
          { status: 500 },
        );
      }
      try {
        const status = await door.getFeedJobSurfaceStatus(jobId);
        const current = status.schedule;
        const interval =
          patch.intervalMinutes !== undefined
            ? `every ${patch.intervalMinutes} minutes`
            : patch.cron !== undefined
              ? null
              : (current?.interval ?? null);
        const cron =
          patch.cron !== undefined
            ? (patch.cron as string).trim()
            : patch.intervalMinutes !== undefined
              ? null
              : (current?.cron ?? null);
        const schedule = {
          enabled: (patch.enabled as boolean | undefined) ?? current?.enabled ?? true,
          ...(interval ? { interval } : {}),
          ...(cron ? { cron } : {}),
        };
        await door.configurePipelineJob(jobId, { root: { schedule } });
        const next = await door.getFeedJobSurfaceStatus(jobId);
        await deps.recordAudit("data_provider.feed_job_schedule", "orchestrator", {
          actor: deps.userLogin,
          providerId: id,
          jobId,
          enabled: next.schedule?.enabled ?? schedule.enabled,
          interval: next.schedule?.interval ?? null,
          cron: next.schedule?.cron ?? null,
        });
        return Response.json({ jobId, schedule: next.schedule, status: next });
      } catch (error) {
        return feedRunRefusalResponse(
          codedErrorOf(error),
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    // #3535 — run / pause / resume / cancel / retry one feed job
    // through the pipeline host's control plane (the ScheduledAgent
    // door). A mutation: same session gate as the other actions.
    // The control plane's own refusals surface as 409 with their
    // message — never converted into a success shape.
    if (request.method === "POST" && feedJobActionMatch) {
      if (!deps.userLogin) {
        return Response.json(
          { error: "A verified session is required to manage a feed job." },
          { status: 401 },
        );
      }
      const id = decodeURIComponent(feedJobActionMatch[1]) as DataProviderId;
      const jobId = decodeURIComponent(feedJobActionMatch[2]);
      const action = feedJobActionMatch[3];
      const entry = FEED_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
      if (!entry || entry.sourceId !== id) {
        return Response.json(
          {
            error: `No feed job "${jobId}" is registered for provider "${id}".`,
            code: FEED_JOB_CODES.jobNotFound,
          },
          { status: 404 },
        );
      }
      if (!["run", "pause", "resume", "cancel", "retry"].includes(action)) {
        return Response.json({ error: `Unknown feed-job action "${action}".` }, { status: 404 });
      }
      const door = feedPipelineDoorFor(deps);
      if (!door) {
        return Response.json(
          {
            error:
              "The pipeline host is not bound on this deployment; the action was refused rather than dispatched through an unwired path.",
            code: FEED_JOB_CODES.jobNotConfigured,
          },
          { status: 500 },
        );
      }
      try {
        const isDispatchAction = action === "run" || action === "resume" || action === "retry";
        if (isDispatchAction && feedDispatchStartOnly(request)) {
          if (!door.startFeedPipelineJobDispatch) {
            return feedStartUnavailableResponse();
          }
          const started = await boundedFeedDispatch(deps, jobId, async () =>
            door.startFeedPipelineJobDispatch!(jobId, {
              operation: action as "run" | "resume" | "retry",
              userLogin: deps.userLogin,
              ...(action === "run" ? { runInputs: await readRunInputs(request) } : {}),
            }),
          );
          return Response.json(
            {
              jobId,
              action,
              dispatchId: started.dispatchId,
              residency: started.residency,
              status: "queued",
            },
            { status: 202 },
          );
        }
        // Issue #6710 — the dispatch ops (run/resume/retry) race
        // the caller-side door bound like the feed-run route;
        // pause/cancel are control ops and keep their direct
        // door await. Issue #6715 — a stamped dispatch id awaits
        // that dispatch instead of starting a second one.
        const dispatchId = isDispatchAction ? feedDispatchId(request) : null;
        const result = dispatchId
          ? await boundedFeedDispatch(deps, jobId, () =>
              awaitFeedOutcome(door, jobId, dispatchId, feedDispatchResidency(request)),
            )
          : action === "run"
            ? await boundedFeedDispatch(deps, jobId, async () =>
                door.runPipelineJob(jobId, {
                  userLogin: deps.userLogin,
                  runInputs: await readRunInputs(request),
                }),
              )
            : action === "pause"
              ? await door.pausePipelineJob(jobId)
              : action === "resume"
                ? await boundedFeedDispatch(deps, jobId, () =>
                    door.resumePipelineJob(jobId, {
                      userLogin: deps.userLogin,
                    }),
                  )
                : action === "cancel"
                  ? await door.cancelPipelineJob(jobId)
                  : await boundedFeedDispatch(deps, jobId, () =>
                      door.retryPipelineJob(jobId, {
                        userLogin: deps.userLogin,
                      }),
                    );
        await deps.recordAudit("data_provider.feed_job_action", "orchestrator", {
          actor: deps.userLogin,
          providerId: id,
          jobId,
          action,
        });
        return Response.json({
          jobId,
          action,
          result,
          status: await door.getFeedJobSurfaceStatus(jobId),
        });
      } catch (error) {
        // Issue #6235 — the same refusal mapping as the feed-run
        // route, so a paused job's run refusal keeps the engine's
        // job_already_running code instead of the generic one.
        return feedRunRefusalResponse(
          codedErrorOf(error),
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    // #3536 — the provider's enrich jobs as pipeline surface
    // views (the same merged views the copilot tools return).
    if (request.method === "GET" && enrichJobsMatch) {
      const id = decodeURIComponent(enrichJobsMatch[1]) as DataProviderId;
      return Response.json({ jobs: await enrichJobsViewFor(deps, id) });
    }

    // #3536 — run / pause / resume / cancel / retry one enrich
    // job through the pipeline host's control plane (the same
    // door + gates as the feed-job actions above, transposed).
    if (request.method === "POST" && enrichJobActionMatch) {
      if (!deps.userLogin) {
        return Response.json(
          { error: "A verified session is required to manage an enrich job." },
          { status: 401 },
        );
      }
      const id = decodeURIComponent(enrichJobActionMatch[1]) as DataProviderId;
      const jobId = decodeURIComponent(enrichJobActionMatch[2]);
      const action = enrichJobActionMatch[3];
      const entry = ENRICH_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
      if (!entry || entry.sourceId !== id) {
        return Response.json(
          {
            error: `No enrich job "${jobId}" is registered for provider "${id}".`,
            code: ENRICH_JOB_CODES.jobNotFound,
          },
          { status: 404 },
        );
      }
      if (!["run", "pause", "resume", "cancel", "retry"].includes(action)) {
        return Response.json({ error: `Unknown enrich-job action "${action}".` }, { status: 404 });
      }
      const door = feedPipelineDoorFor(deps);
      if (!door) {
        return Response.json(
          {
            error:
              "The pipeline host is not bound on this deployment; the action was refused rather than dispatched through an unwired path.",
            code: "ENRICH_JOB_NOT_CONFIGURED",
          },
          { status: 500 },
        );
      }
      try {
        const result =
          action === "run"
            ? await door.runPipelineJob(jobId, { userLogin: deps.userLogin })
            : action === "pause"
              ? await door.pausePipelineJob(jobId)
              : action === "resume"
                ? await door.resumePipelineJob(jobId, {
                    userLogin: deps.userLogin,
                  })
                : action === "cancel"
                  ? await door.cancelPipelineJob(jobId)
                  : await door.retryPipelineJob(jobId, {
                      userLogin: deps.userLogin,
                    });
        await deps.recordAudit("data_provider.enrich_job_action", "orchestrator", {
          actor: deps.userLogin,
          providerId: id,
          jobId,
          action,
        });
        return Response.json({
          jobId,
          action,
          result,
          status: await door.getEnrichJobSurfaceStatus(jobId),
        });
      } catch (error) {
        return Response.json(
          {
            error: error instanceof Error ? error.message : String(error),
            code: "ENRICH_JOB_ACTION_REFUSED",
          },
          { status: 409 },
        );
      }
    }

    // #3537 — the provider's analyze jobs as pipeline surface
    // views (the same merged views the copilot tools return).
    if (request.method === "GET" && analyzeJobsMatch) {
      const id = decodeURIComponent(analyzeJobsMatch[1]) as DataProviderId;
      return Response.json({ jobs: await analyzeJobsViewFor(deps, id) });
    }

    // #3537 — run / pause / resume / cancel / retry one analyze
    // job through the pipeline host's control plane (the same
    // door + gates as the enrich-job actions above, transposed).
    if (request.method === "POST" && analyzeJobActionMatch) {
      if (!deps.userLogin) {
        return Response.json(
          { error: "A verified session is required to manage an analyze job." },
          { status: 401 },
        );
      }
      const id = decodeURIComponent(analyzeJobActionMatch[1]) as DataProviderId;
      const jobId = decodeURIComponent(analyzeJobActionMatch[2]);
      const action = analyzeJobActionMatch[3];
      const entry = ANALYZE_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
      if (!entry || entry.sourceId !== id) {
        return Response.json(
          {
            error: `No analyze job "${jobId}" is registered for provider "${id}".`,
            code: ANALYZE_JOB_CODES.jobNotFound,
          },
          { status: 404 },
        );
      }
      if (!["run", "pause", "resume", "cancel", "retry"].includes(action)) {
        return Response.json({ error: `Unknown analyze-job action "${action}".` }, { status: 404 });
      }
      const door = feedPipelineDoorFor(deps);
      if (!door) {
        return Response.json(
          {
            error:
              "The pipeline host is not bound on this deployment; the action was refused rather than dispatched through an unwired path.",
            code: "ANALYZE_JOB_NOT_CONFIGURED",
          },
          { status: 500 },
        );
      }
      try {
        const result =
          action === "run"
            ? await door.runPipelineJob(jobId, { userLogin: deps.userLogin })
            : action === "pause"
              ? await door.pausePipelineJob(jobId)
              : action === "resume"
                ? await door.resumePipelineJob(jobId, {
                    userLogin: deps.userLogin,
                  })
                : action === "cancel"
                  ? await door.cancelPipelineJob(jobId)
                  : await door.retryPipelineJob(jobId, {
                      userLogin: deps.userLogin,
                    });
        await deps.recordAudit("data_provider.analyze_job_action", "orchestrator", {
          actor: deps.userLogin,
          providerId: id,
          jobId,
          action,
        });
        return Response.json({
          jobId,
          action,
          result,
          status: await door.getAnalyzeJobSurfaceStatus(jobId),
        });
      } catch (error) {
        return Response.json(
          {
            error: error instanceof Error ? error.message : String(error),
            code: "ANALYZE_JOB_ACTION_REFUSED",
          },
          { status: 409 },
        );
      }
    }

    // #3538 — the provider's generate jobs as pipeline surface
    // views (the same merged views the copilot tools return).
    if (request.method === "GET" && generateJobsMatch) {
      const id = decodeURIComponent(generateJobsMatch[1]) as DataProviderId;
      return Response.json({ jobs: await generateJobsViewFor(deps, id) });
    }

    // #3538 — run / pause / resume / cancel / retry one generate
    // job through the pipeline host's control plane (the same
    // door + gates as the analyze-job actions above, transposed).
    if (request.method === "POST" && generateJobActionMatch) {
      if (!deps.userLogin) {
        return Response.json(
          { error: "A verified session is required to manage a generate job." },
          { status: 401 },
        );
      }
      const id = decodeURIComponent(generateJobActionMatch[1]) as DataProviderId;
      const jobId = decodeURIComponent(generateJobActionMatch[2]);
      const action = generateJobActionMatch[3];
      const entry = GENERATE_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
      if (!entry || entry.sourceId !== id) {
        return Response.json(
          {
            error: `No generate job "${jobId}" is registered for provider "${id}".`,
            code: GENERATE_JOB_CODES.jobNotFound,
          },
          { status: 404 },
        );
      }
      if (!["run", "pause", "resume", "cancel", "retry"].includes(action)) {
        return Response.json(
          { error: `Unknown generate-job action "${action}".` },
          { status: 404 },
        );
      }
      const door = feedPipelineDoorFor(deps);
      if (!door) {
        return Response.json(
          {
            error:
              "The pipeline host is not bound on this deployment; the action was refused rather than dispatched through an unwired path.",
            code: "GENERATE_JOB_NOT_CONFIGURED",
          },
          { status: 500 },
        );
      }
      try {
        const result =
          action === "run"
            ? await door.runPipelineJob(jobId, { userLogin: deps.userLogin })
            : action === "pause"
              ? await door.pausePipelineJob(jobId)
              : action === "resume"
                ? await door.resumePipelineJob(jobId, {
                    userLogin: deps.userLogin,
                  })
                : action === "cancel"
                  ? await door.cancelPipelineJob(jobId)
                  : await door.retryPipelineJob(jobId, {
                      userLogin: deps.userLogin,
                    });
        await deps.recordAudit("data_provider.generate_job_action", "orchestrator", {
          actor: deps.userLogin,
          providerId: id,
          jobId,
          action,
        });
        return Response.json({
          jobId,
          action,
          result,
          status: await door.getGenerateJobSurfaceStatus(jobId),
        });
      } catch (error) {
        return Response.json(
          {
            error: error instanceof Error ? error.message : String(error),
            code: "GENERATE_JOB_ACTION_REFUSED",
          },
          { status: 409 },
        );
      }
    }

    // #3539 — the provider's deliver jobs as pipeline surface
    // views (the same merged views the copilot tools return).
    if (request.method === "GET" && deliverJobsMatch) {
      const id = decodeURIComponent(deliverJobsMatch[1]) as DataProviderId;
      return Response.json({ jobs: await deliverJobsViewFor(deps, id) });
    }

    // #3539 — run / pause / resume / cancel / retry one deliver
    // job through the pipeline host's control plane (the same
    // door + gates as the generate-job actions above, transposed).
    if (request.method === "POST" && deliverJobActionMatch) {
      if (!deps.userLogin) {
        return Response.json(
          { error: "A verified session is required to manage a deliver job." },
          { status: 401 },
        );
      }
      const id = decodeURIComponent(deliverJobActionMatch[1]) as DataProviderId;
      const jobId = decodeURIComponent(deliverJobActionMatch[2]);
      const action = deliverJobActionMatch[3];
      const entry = DELIVER_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
      if (!entry || entry.sourceId !== id) {
        return Response.json(
          {
            error: `No deliver job "${jobId}" is registered for provider "${id}".`,
            code: DELIVER_JOB_CODES.jobNotFound,
          },
          { status: 404 },
        );
      }
      if (!["run", "pause", "resume", "cancel", "retry"].includes(action)) {
        return Response.json({ error: `Unknown deliver-job action "${action}".` }, { status: 404 });
      }
      const door = feedPipelineDoorFor(deps);
      if (!door) {
        return Response.json(
          {
            error:
              "The pipeline host is not bound on this deployment; the action was refused rather than dispatched through an unwired path.",
            code: "DELIVER_JOB_NOT_CONFIGURED",
          },
          { status: 500 },
        );
      }
      try {
        const result =
          action === "run"
            ? await door.runPipelineJob(jobId, { userLogin: deps.userLogin })
            : action === "pause"
              ? await door.pausePipelineJob(jobId)
              : action === "resume"
                ? await door.resumePipelineJob(jobId, {
                    userLogin: deps.userLogin,
                  })
                : action === "cancel"
                  ? await door.cancelPipelineJob(jobId)
                  : await door.retryPipelineJob(jobId, {
                      userLogin: deps.userLogin,
                    });
        await deps.recordAudit("data_provider.deliver_job_action", "orchestrator", {
          actor: deps.userLogin,
          providerId: id,
          jobId,
          action,
        });
        return Response.json({
          jobId,
          action,
          result,
          status: await door.getDeliverJobSurfaceStatus(jobId),
        });
      } catch (error) {
        return Response.json(
          {
            error: error instanceof Error ? error.message : String(error),
            code: "DELIVER_JOB_ACTION_REFUSED",
          },
          { status: 409 },
        );
      }
    }

    // #3540 — the provider's composed pipeline chains as
    // end-to-end roll-up views (the same views the copilot
    // tools return).
    if (request.method === "GET" && pipelineChainsMatch) {
      const id = decodeURIComponent(pipelineChainsMatch[1]) as DataProviderId;
      return Response.json({ jobs: await pipelineChainsViewFor(deps, id) });
    }

    // #3540 — run / pause / resume / cancel / retry one composed
    // chain, or stop / resume / cancel one of its stages,
    // through the pipeline host's control plane (the same door
    // + gates as the deliver-job actions above, transposed to
    // the composition). The stage actions name their stage in
    // the JSON body ({ "stage": "deliver" }).
    if (request.method === "POST" && pipelineChainActionMatch) {
      if (!deps.userLogin) {
        return Response.json(
          {
            error: "A verified session is required to manage a pipeline chain.",
          },
          { status: 401 },
        );
      }
      const id = decodeURIComponent(pipelineChainActionMatch[1]) as DataProviderId;
      const jobId = decodeURIComponent(pipelineChainActionMatch[2]);
      const action = pipelineChainActionMatch[3];
      const entry = CHAIN_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
      if (!entry || entry.sourceId !== id) {
        return Response.json(
          {
            error: `No pipeline chain "${jobId}" is registered for provider "${id}".`,
            code: PIPELINE_CHAIN_CODES.chainNotFound,
          },
          { status: 404 },
        );
      }
      const CHAIN_ACTIONS = [
        "run",
        "pause",
        "resume",
        "cancel",
        "retry",
        "stage_pause",
        "stage_resume",
        "stage_cancel",
      ];
      if (!CHAIN_ACTIONS.includes(action)) {
        return Response.json(
          { error: `Unknown pipeline-chain action "${action}".` },
          { status: 404 },
        );
      }
      const door = feedPipelineDoorFor(deps);
      if (!door) {
        return Response.json(
          {
            error:
              "The pipeline host is not bound on this deployment; the action was refused rather than dispatched through an unwired path.",
            code: PIPELINE_CHAIN_CODES.chainNotConfigured,
          },
          { status: 500 },
        );
      }
      try {
        let stage: string | undefined;
        if (action.startsWith("stage_")) {
          const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          stage =
            typeof body?.stage === "string" && body.stage.trim()
              ? body.stage.trim().toLowerCase()
              : undefined;
          if (!stage) {
            return Response.json(
              {
                error: `The ${action} action on pipeline chain "${jobId}" requires a stage in the request body (feed, enrich, analyze, generate, or deliver).`,
                code: "PIPELINE_CHAIN_STAGE_REQUIRED",
              },
              { status: 400 },
            );
          }
        }
        const result =
          action === "run"
            ? await door.runPipelineChain(jobId, { userLogin: deps.userLogin })
            : action === "pause"
              ? await door.pausePipelineJob(jobId)
              : action === "resume"
                ? await door.resumePipelineChain(jobId, {
                    userLogin: deps.userLogin,
                  })
                : action === "cancel"
                  ? await door.cancelPipelineJob(jobId)
                  : action === "retry"
                    ? await door.retryPipelineChain(jobId, {
                        userLogin: deps.userLogin,
                      })
                    : action === "stage_pause"
                      ? await door.stopPipelineChainStage(jobId, stage!)
                      : action === "stage_resume"
                        ? await door.resumePipelineChainStage(jobId, stage!, {
                            userLogin: deps.userLogin,
                          })
                        : await door.cancelPipelineChainStage(jobId, stage!);
        await deps.recordAudit("data_provider.pipeline_chain_action", "orchestrator", {
          actor: deps.userLogin,
          providerId: id,
          jobId,
          action,
          ...(stage ? { stage } : {}),
        });
        return Response.json({
          jobId,
          action,
          ...(stage ? { stage } : {}),
          result,
          status: await door.getPipelineChainSurfaceStatus(jobId),
        });
      } catch (error) {
        return Response.json(
          {
            error: error instanceof Error ? error.message : String(error),
            code: "PIPELINE_CHAIN_ACTION_REFUSED",
          },
          { status: 409 },
        );
      }
    }

    // ---- mutations ----
    if (request.method === "POST" && actionMatch) {
      const id = decodeURIComponent(actionMatch[1]);
      const action = actionMatch[2] as ProviderLifecycleAction;
      if (!LIFECYCLE_ACTIONS.includes(action)) return null;

      // Session gate (#1156 mechanism — see the module header): the
      // login arrives only from a verified session; without it the
      // mutation is refused before any state is read or written.
      if (!deps.userLogin) {
        return Response.json({ error: "Unauthorized: Please log in." }, { status: 401 });
      }

      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (body !== null && (typeof body !== "object" || Array.isArray(body))) {
        return Response.json({ error: "A JSON object body is required" }, { status: 400 });
      }
      const input = (body ?? {}) as Record<string, unknown>;

      // #2303: with the config port wired, the transition runs
      // over the port (D1; configure/deprovision apply their
      // write phase as one transactional unit — see
      // lifecycle.ts). The audit sink and verifier binding are
      // the same either way.
      const transitionDeps = {
        // #6102: the lifecycle sink is sync ((event) => void) and
        // recordAudit is async (D1) — fire-and-forget with a warn on
        // failure, never blocking the transition.
        audit: (event: ProviderLifecycleAuditEvent) => {
          void Promise.resolve(
            deps.recordAudit("data_provider.lifecycle", "orchestrator", {
              actor: event.actor,
              providerId: event.providerId,
              action: event.action,
              from: event.from,
              to: event.to,
              outcome: event.outcome,
              ...(event.reason ? { reason: event.reason } : {}),
              ...(event.routeTiers ? { routeTiers: event.routeTiers } : {}),
            }),
          ).catch((err) => {
            structuredLog.warn("data_providers.lifecycle_audit_failed", {
              message: `[data-providers] lifecycle audit for "${event.providerId}" failed: ${err instanceof Error ? err.message : String(err)}`,
              providerId: event.providerId,
              error: err instanceof Error ? err.message : String(err),
            });
          });
        },
        verifier:
          action === "verify"
            ? ((deps.buildVerifier
                ? deps.buildVerifier(id)
                : buildDataProviderVerifier(
                    deps.env,
                    deps.userLogin,
                    id,
                    // #1247: verifiers that resolve a configured
                    // credential reference (public) get the record's
                    // own reference; etrade's ignores it.
                    (await (await providerPorts()).config.getProviderConfig(id as DataProviderId))
                      ?.credentialRef ?? null,
                    // E7 (#1248): probe outcomes land in the D1
                    // capture log through the capture port.
                    (await providerPorts()).captures?.createFetchOutcomeRecorder(),
                  )) ?? noAdapterVerifier(id))
            : undefined,
        // #4304 — the verify probe's bound, resolved from the
        // FEED_JOB_VERIFY_MS knob (120s default) for the verify
        // action only: an invalid knob must not break other
        // actions, so it is resolved here and never touched
        // otherwise. Raw Env has no index signature, hence the
        // cast through unknown (the asyncJobs.ts idiom for
        // reading a named knob off raw Env).
        verifyTimeoutMs:
          action === "verify"
            ? resolveFeedJobTimeoutMs(
                deps.env as unknown as Record<string, unknown>,
                FEED_JOB_TIMEOUT_KNOBS.verifyMs,
                FEED_JOB_TIMEOUTS.verifyMs,
              )
            : undefined,
        configure:
          action === "configure"
            ? {
                credentialRef: input.credentialRef as string | null | undefined,
                displayName: input.displayName as string | undefined,
                metadata: input.metadata as Record<string, unknown> | undefined,
                routeTiers: input.routeTiers as ProviderConfigureInput["routeTiers"] | undefined,
              }
            : undefined,
        register:
          action === "register"
            ? {
                adapterKind: input.adapterKind as string | undefined,
                precedence: input.precedence as number | undefined,
                credentialRef: input.credentialRef as string | null | undefined,
                displayName: input.displayName as string | undefined,
              }
            : undefined,
      };
      const record = await transitionProviderViaPort(
        (await providerPorts()).config,
        id,
        action,
        deps.userLogin,
        transitionDeps,
      );
      return Response.json({ provider: record }, { status: action === "register" ? 201 : 200 });
    }

    return null;
  } catch (err) {
    if (err instanceof ProviderLifecycleError) {
      return Response.json(
        {
          error: err.message,
          code: err.code,
          action: err.action,
          from: err.from,
          to: err.to,
        },
        { status: err.code === "unknown_provider" ? 404 : 409 },
      );
    }
    if (err instanceof DataProviderNotFoundError) {
      return Response.json({ error: err.message }, { status: 409 });
    }
    return Response.json(
      {
        error: err instanceof Error ? err.message : "Data provider route failed",
        // Issue #2624 fix-up: a 500 must name what failed, so the panel can
        // show a diagnosable message instead of a bare status.
        code: "DATA_PROVIDER_ROUTE_FAILED",
      },
      { status: 500 },
    );
  }
}
