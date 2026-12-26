/**
 * Issue #3543 (Pipeline J1 host wiring, consumed by J2 #3535) —
 * the job pipeline's host wiring on the ScheduledAgent, in the
 * scheduledTasksCopilot.ts pattern transposed: this module owns
 * the declaration, the control-plane construction, and the
 * dispatch; the class owns storage.
 *
 * Host decision (recorded on #3543): the ScheduledAgent manages
 * and controls the pipeline; the OrchestratorAgent's doors are
 * invoking surfaces over the same control plane. Concretely:
 *
 * - The control plane is built over the shared D1 AgentDB
 *   (AGENT_DB): definitions, artifacts, journal, run records,
 *   and stage events are D1-resident on this host too (#6609).
 *   An unbound AGENT_DB refuses by name
 *   (`job_stores_unavailable`) — there is no DO SQLite fallback
 *   on the feed path. Status publication rides the
 *   JOB_PIPELINE_EVENTS queue substrate.
 * - getScheduledTasks() declarations are built from the control
 *   plane's registerSchedules output over a recording
 *   JobScheduleHost: each registered (job, node) becomes one
 *   Think scheduled task whose handler dispatches
 *   runJob(jobId, { trigger: "scheduled", scopePath }) — the
 *   same dispatch the UX and copilot doors make (#3514).
 * - The workflow start path dispatches a run as a
 *   JobPipelineWorkflow instance (ids-only payload — the claim-
 *   check discipline): the definition is ensured and read in
 *   the same D1 residency the workflow reads, because a
 *   workflow has no host DO to read it from.
 *
 * Identity: a scheduled firing threads the platform's named
 * service login (SERVICE_USER_LOGIN, #1185) into the per-login
 * provider wiring when configured; with none configured, the
 * per-login providers (E*TRADE, Public) refuse by name on their
 * jobs while the env-credentialed sources (Yahoo, Alpaca) fire
 * unattended. A copilot/UX dispatch threads the acting user's
 * login the same way. No identity is ever fabricated.
 */
import type { AgentContext } from "agents";
import { agentDbBinding } from "../../../config/envBindings";
import type { SqlStorage } from "../../../orm";
import { createFormatAssetStore } from "@supra/doc/storage";
import type { Env } from "../../../types";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import { createD1JobStageEventStore } from "../../../data/d1JobStageEventAdapter";
import type { JobStageEventStore } from "../../../data/jobStageEventPorts";
import type { JobRunTrigger } from "../../../data/jobRunRecordPorts";
import { normalizeJobRunTrigger } from "../../../data/jobRunRecordPorts";
import { createJobPipelineStoresFromD1 } from "../../../data/createJobPipelinePorts";
import type { JobPipelineStores } from "../../../data/jobPipelinePorts";
import {
  readManagedWorkflowStatus,
  startManagedWorkflowInstance,
  type ManagedWorkflowBinding,
  type ManagedWorkflowStatus,
} from "../adapters/workflowInstanceSeam";
import { createD1JobRunRecordDb, D1JobRunRecordStore } from "../../../data/d1JobRunRecordAdapter";
import { recordLedgerRunD1, resolveLedgerAttribution } from "../../../data/createJobRunRecordPorts";
import { createProviderCaptureAdapter } from "../../../data/createProviderCapturePorts";
import { createR2CaptureBlobStorage } from "../../../data/r2CaptureBlobAdapter";
import { createFeedDatasetAdapter } from "@supra/tap";
import { createEnrichedDatasetAdapter } from "../../../data/createEnrichedDatasetPorts";
import { createAnalyzedDatasetPorts } from "../../../data/createAnalyzedDatasetPorts";
import { createGeneratedDatasetPorts } from "../../../data/createGeneratedDatasetPorts";
import { resolveChainSourceForRequest } from "../../../workflows/brokerChainSourceResidency";
import { stageQueueSendFromEnv } from "../adapters/stageQueueTransport";

import { createD1IndexListDb, D1IndexListStore } from "../../../data/d1IndexListAdapter";
import { createJobPipelineMessaging } from "../../../messaging/createJobPipelineMessaging";
import { createDeadLetterStoreAdapter } from "../../../data/createDeadLetterStorePorts";

import { envStrings } from "../core/envStrings";

import { deadLetterRunSink } from "../core/jobPipelineDeadLetter";
import {
  JobPipelineControl,
  resolveRunNowTrigger,
  type JobDispatchResult,
  type JobRunOutcome,
  type JobScheduleHost,
  type JobStagesRead,
  type JobStatusView,
} from "./jobPipelineEngine";
import { JobPipelineError } from "./jobPipelineConfig";
import { assertExecutionModeSupported, resolveExecutionMode } from "./jobPipelineConfig";

import { isJobStageId, jobStageNodePath } from "../ports/stageRunnerPorts";

import { buildJobConfigFromSpec } from "./jobDefinitionSpecBuilder";
import { buildFeedRunInputDefinition } from "../../../services/runInputCarrier";
import { buildJobStatusReport, resolveSubJob } from "../core/jobStageStatus";

import { resolveWorkflowRunsStageReadLimit } from "./workflowRunsStageRead";
import { addressableStages, jobDefinitionSpec } from "../seeds/jobDefinitionSpecs";

import { bindJobDefinitionParams, bindStageOverrides } from "./jobDefinitionParamBinders";
import {
  dispatchCompletionSchedules,
  type CompletionFiringResult,
} from "../../../agents/scheduledTasksCompletion";
import type { CompletionEvent } from "../../../services/completionTrigger";
import type { JobStageEventRecord } from "../../../data/jobStageEventPorts";

import { createJobPipelineControl } from "../core/jobPipelineControlFactory";
import { buildFeedJobRegistry, FEED_JOB_DEFAULTS } from "@supra/tap";
import { FEED_JOB_CODES } from "@supra/tap";
import {
  resolveFeedJobResidency,
  resolveFeedWorkflowPollMs,
  type FeedJobResidency,
} from "@supra/tap";
import { resolvePipelineJobResidency, type PipelineJobResidency } from "./pipelineJobResidency";
import { type ScreenerRunOutcome } from "@supra/pub/delivery";
import { recordPipelineGenerateReportFromEnv } from "@supra/pub/research";
import { createD1DeliverySuppressor } from "@supra/pub/screen";
import {
  buildDeliverJobRegistry,
  createDeliverChannelSenders,
  buildDeliverJobSurfaceView,
  ensureDeliverPipelineJobs,
  readDeliverJobSettings,
  DELIVER_PIPELINE_CATALOG,
  type DeliverJobSurfaceView,
  type DeliverStepDeps,
} from "@supra/pub/jobs";
import { feedRunSettledObserverForEnv } from "@supra/tap";

import type { JobPipelineWorkflowOperation } from "../adapters/jobPipelineWorkflowFlow";
import { FeedJobTimeoutError, resolveFeedJobTimeouts, withFeedDeadline } from "@supra/tap";
import {
  buildSeedingJobDefinition,
  ensureCleanReseedJobDefinition,
  ensureSeedingJobDefinition,
  seedingStepDepsForHost,
} from "@supra/flo";
import { resolveSeedingCadenceMinutes } from "@supra/set";
import {
  buildFeedJobSurfaceView,
  createFileFeedDefinitionsStore,
  ensureFeedPipelineJobs,
  feedFirstPipelineStores,
  optionsChainsShardKeys,
  resolveFeedJob,
  FEED_PIPELINE_CATALOG,
  type FeedJobSurfaceView,
  type FeedStepDeps,
} from "@supra/tap";
import { buildEnrichJobRegistry } from "../../../services/enrichJobs";
import {
  buildEnrichJobSurfaceView,
  createPipelineStepRegistry,
  ensureEnrichPipelineJobs,
  ENRICH_PIPELINE_CATALOG,
  type EnrichJobSurfaceView,
  type EnrichStepDeps,
} from "../adapters/enrichPipelineJobs";
import {
  buildWorkflowDeliverService,
  screenerStepDepsForWorkflow,
  type ScreenerStepDeps,
} from "../adapters/screenerPipelineJobs";

import type { OptionsWorkflowStepDeps } from "../adapters/optionsPipelineJobs";
import {
  optionsChainStepDepsForWorkflow,
  type OptionsChainStepDeps,
} from "../adapters/optionsChainPipelineJobs";
import type { PipelineGenerateReportDoor } from "@supra/doc/storage";
import { createDefaultResearchStepDeps } from "../adapters/researchPipelineJobs";
import { buildAnalyzeJobRegistry } from "../../../services/analyzeJobs";
import {
  buildAnalyzeJobSurfaceView,
  ensureAnalyzePipelineJobs,
  ANALYZE_PIPELINE_CATALOG,
  type AnalyzeJobSurfaceView,
  type AnalyzeStepDeps,
} from "../adapters/analyzePipelineJobs";
import { buildGenerateJobRegistry, createTenantAwareCanonicalReportStore } from "@supra/doc";
import {
  buildGenerateJobSurfaceView,
  ensureGeneratePipelineJobs,
  GENERATE_PIPELINE_CATALOG,
  type GenerateJobSurfaceView,
  type GenerateStepDeps,
} from "../adapters/generatePipelineJobs";
import { createDeliveryDatasetPorts } from "../../../data/createDeliveryDatasetPorts";

import {
  buildPipelineChainRegistry,
  chainStageNodePath,
  PIPELINE_CHAIN_CODES,
  PIPELINE_CHAIN_STAGE_ORDER,
  type PipelineChainStageKind,
} from "./pipelineChains";
import {
  buildChainSurfaceView,
  ensureChainPipelineJobs,
  refreshChainDefinitionFromStoredStages,
  CHAIN_PIPELINE_CATALOG,
  type PipelineChainSurfaceView,
} from "../adapters/chainPipelineJobs";
import { createCaptureWiredFeedProvider } from "@supra/tap";
import { createHoldingsCsvFetcher } from "@supra/tap";
import { fetchWikipediaIndexHtml } from "../../../services/indexListJob";
import type { ResolvedFeedJobConfig } from "@supra/tap";
import {
  createEtfHoldingsIndexMembershipAdapter,
  createIndexMembershipService,
  createListingsDerivedIndexMembershipAdapter,
  createWikipediaIndexMembershipAdapter,
  INDEX_MIN_MEMBERS,
} from "../../../trading";
import { fetchAllUsStockListings } from "@supra/tap";
import type {
  JobDefinition,
  JobInstanceRecord,
  JobRunProvenance,
} from "../../../data/jobPipelinePorts";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

/** Module logger on the S2 structured-logging seam (#3515 S3 ratchet). */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraflo/core/scheduledTasksPipeline",
});

/** The Think task-id prefix for pipeline schedule declarations. */
export const PIPELINE_TASK_ID_PREFIX = "pipeline-job:";

/** The facts one JobPipelineWorkflow start carries (#4171, #6584). */
export interface PipelineWorkflowStartOpts {
  trigger: JobRunTrigger;
  scopePath?: string;
  scheduleId?: string;
  userLogin?: string;
  operation?: JobPipelineWorkflowOperation;
  nodePath?: string;
  replayRunId?: string;
  provenance?: JobRunProvenance;
}

export interface PipelineDoDoors {
  screenerAgentFor?: ScreenerStepDeps["agentFor"];
  storeReport?: ScreenerStepDeps["storeReport"];
  deliverOutcome?: ScreenerStepDeps["deliverOutcome"];
  optionsChainStoreReport?: PipelineGenerateReportDoor["recordPipelineGenerateReport"];
  optionsChainRecordServeReport?: (
    outcome: ScreenerRunOutcome & { userLogin?: string },
  ) => Promise<boolean>;
  optionsChainDeliverOutcome?: (
    payload: unknown,
    userLogin: string,
    deliveryId: string,
    chainId?: string,
  ) => Promise<void>;
}

/** Ports the pipeline declaration receives from the class. */
export interface ScheduledTasksPipelineDeps {
  env: Env;
  /**
   * Issue #6796 — the host DO's agent context. OPTIONAL now: a
   * Worker-side dispatcher builds this context from env alone
   * (no DO), so every use must tolerate its absence. The only
   * consumers are the DO-storage completion log
   * (record/listPipelineCompletions, which refuse by name
   * without it) and the deliver suppressor's lazy DO-SQLite
   * getter (which throws its named error when invoked without
   * it). Everything the dispatcher runs — ensure, dispatch,
   * control verbs, status reads — is D1 + env.
   */
  agentCtx?: AgentContext;
  /** Issue #6928 (S8) — optional DO doors injected only by Agent hosts. */
  doors?: PipelineDoDoors;
  /** Composition seam (tests): a prebuilt control plane. */
  control?: JobPipelineControl;
  /** Composition seam (tests): the workflow starter. */
  startWorkflow?: (
    jobId: string,
    opts: PipelineWorkflowStartOpts,
  ) => Promise<{ instanceId: string }>;
  /** Composition seam (tests): the workflow status reader. */
  workflowStatus?: (instanceId: string) => Promise<ManagedWorkflowStatus>;
  /**
   * #6799 — the resolved feed-job config for this operation,
   * set once by the async entry that built the context (the
   * pipeline tick loads it once per tick). The feed-step deps
   * and the timeout sites read it from here; absent ⇒ env
   * knobs + file defaults, exactly as before.
   */
  feedJobConfig?: ResolvedFeedJobConfig;
}

/**
 * The host DO's SQLite handle. Retained only for the deliver
 * suppressor's lazy claims-store getter until the deliver-stage
 * cutover; the pipeline stores, run records, stage events, and
 * feed capture wiring no longer read it (#6609).
 */
export function pipelineSql(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): SqlStorage {
  void execution;
  void universal;
  const sql = (deps.agentCtx?.storage as unknown as { sql?: SqlStorage } | undefined)?.sql;
  if (!sql) {
    throw new Error(
      "job_pipeline_host_unavailable: the ScheduledAgent host has no DO SQLite storage to build the pipeline stores over.",
    );
  }
  return sql;
}

/** The D1 binding the ScheduledAgent pipeline stores live in (#6609). */
function pipelineDb(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): D1Database {
  void execution;
  void universal;
  if (!deps.env.AGENT_DB) {
    throw new JobPipelineError(
      "job_stores_unavailable",
      "ScheduledAgent pipeline cannot build its stores: the AGENT_DB (D1 AgentDB) binding is not configured.",
    );
  }
  return deps.env.AGENT_DB as D1Database;
}

/**
 * #7422 — the gated stores per deps, memoized while OFF: the
 * factory, the ensures, and shardsFor must all share the ONE
 * memory definitions store, or the ensure would seed a store
 * the control never reads. The record also carries the switch
 * value it was built under, so a deps object whose config
 * resolves differently later gets a fresh composition.
 */
const gatedStoresByDeps = new WeakMap<
  object,
  { useStoredDefinitions: boolean; stores: JobPipelineStores }
>();

/** The ScheduledAgent pipeline stores: D1 only, never a DO fallback (#6609). */
function pipelineStores(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
) {
  void execution;
  void universal;
  // #7422 — the definitions switch gates the store composition
  // once, here: OFF (the default, including an unresolved config)
  // composes the in-memory definitions store; ON keeps the D1
  // stores, built fresh per call as before. Every feed path
  // builds its control and runs its ensures through this one
  // function, so this is the one decision point — no other site
  // chooses the definitions store.
  const useStoredDefinitions = deps.feedJobConfig?.useStoredDefinitions ?? true;
  if (useStoredDefinitions) {
    // Issue #7523 (supratap-SW-1) — DB-first with file fallback: the D1
    // definitions store reads through to the file-composed store
    // for ids D1 does not hold, so an emptied D1 never fails a run.
    // Writes still go to D1 (the seeding job owns them). The
    // seeding job's own definition composes here too, so the
    // monthly SupraTik dispatch resolves from file until the first
    // seed run writes its D1 row.
    return feedFirstPipelineStores(
      createJobPipelineStoresFromD1(pipelineDb(execution, universal, deps)),
      true,
      createFileFeedDefinitionsStore(envStrings(deps.env), deps.feedJobConfig, [
        buildSeedingJobDefinition(resolveSeedingCadenceMinutes(envStrings(deps.env))),
      ]),
    );
  }
  const cached = gatedStoresByDeps.get(deps);
  if (cached && cached.useStoredDefinitions === false) return cached.stores;
  const gated = feedFirstPipelineStores(
    createJobPipelineStoresFromD1(pipelineDb(execution, universal, deps)),
    false,
  );
  gatedStoresByDeps.set(deps, { useStoredDefinitions: false, stores: gated });
  return gated;
}

/** One job's shard keys, read from the same D1 definitions the control executes. */
export async function shardsForPipelineJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<string[]> {
  void execution;
  void universal;
  // #7422 — file-first (switch OFF, the default, including an
  // unresolved config): shards come from the file catalogue, never
  // the D1 definitions store. Only options-chains feed jobs
  // declare processing.shards (see buildFeedPipelineJobDefinition);
  // every other file definition carries none, so [] is exact for
  // them, not a fallback.
  if (deps.feedJobConfig?.useStoredDefinitions === false) {
    const entry = resolveFeedJob(jobId);
    if (!entry || entry.dataset !== "options-chains") return [];
    return optionsChainsShardKeys(
      deps.feedJobConfig?.optionsChainsShards(jobId) ?? FEED_JOB_DEFAULTS.optionsChainsShards,
    );
  }
  const stores = pipelineStores(execution, universal, deps);
  return (await stores.definitions.getDefinition(jobId))?.config.processing.shards ?? [];
}

/** The feed-step wiring for this host residency (D1 stores + R2 capture blobs). */
export function feedStepDepsForScheduledAgent(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  userLogin?: string,
): FeedStepDeps {
  const capturePort = createProviderCaptureAdapter(deps.env) ?? undefined;
  const blobStorage = createR2CaptureBlobStorage(deps.env) ?? undefined;
  // #6799 — the resolved feed-job config for this operation
  // (the tick loads it once); absent ⇒ env knobs + file defaults.
  const feedJobConfig = deps.feedJobConfig;
  const envStringsForCtx = envStrings(deps.env);
  const universeStore = deps.env.AGENT_DB
    ? new D1IndexListStore(
        createD1IndexListDb(deps.env.AGENT_DB as D1Database),
        feedJobConfig ? { keepPerIndex: feedJobConfig.keepPerIndex } : undefined,
      )
    : null;
  return {
    registry: buildFeedJobRegistry(
      feedJobConfig ? feedJobConfig.mergedKnobs(envStringsForCtx) : envStringsForCtx,
    ),
    // Issue #5823: the per-request override rides through to the
    // #3941 factory — the run's own login for the per-login
    // providers (never the host's wiring login) and the Yahoo
    // breaker (screener binds only). The feed step passes no
    // override, so its provider is exactly as before.
    providerFor: (def, opts) =>
      createCaptureWiredFeedProvider(def, {
        env: deps.env,
        blobStorage,
        capturePort,
        ...((opts?.userLogin ?? userLogin)
          ? { userLogin: (opts?.userLogin ?? userLogin) as string }
          : {}),
        ...(opts?.yahooBreaker ? { yahooBreaker: opts.yahooBreaker } : {}),
      }),
    universeStore,
    datasetStore: createFeedDatasetAdapter(deps.env),
    indexRefresh: universeStore
      ? {
          store: universeStore,
          service: createIndexMembershipService({
            wikipedia: createWikipediaIndexMembershipAdapter(
              fetchWikipediaIndexHtml,
              undefined,
              feedJobConfig?.wikipediaLayouts,
            ),
            // #6799 — the holdings fetcher is bound for real (iShares CSV,
            // @supra/tap createHoldingsCsvFetcher): a Russell hydration
            // fetches through it. The URL template, product map, and
            // user agent come from the resolved feed-job config when
            // the operation resolved it; the fetcher's verified file
            // defaults apply otherwise. Never a stub.
            holdings: createEtfHoldingsIndexMembershipAdapter(
              createHoldingsCsvFetcher(
                feedJobConfig
                  ? {
                      template: feedJobConfig.holdingsUrlTemplate,
                      products: feedJobConfig.holdingsProducts,
                      userAgent: feedJobConfig.userAgent,
                    }
                  : {},
              ),
              undefined,
              feedJobConfig?.holdingsEtfByIndex,
            ),
            // #5956 — the listings-derived adapter (tech / etf /
            // lev_etf): bound for real, never a stub — a cold-store
            // hydration for one of those universes calls it.
            listings: createListingsDerivedIndexMembershipAdapter(fetchAllUsStockListings),
            // #6799 — the index → source-family routing, resolved
            // from the feed-job config when present; the literal
            // switch inside the service is the file default.
            ...(feedJobConfig?.indexSourceByIndex
              ? { indexSource: feedJobConfig.indexSourceByIndex }
              : {}),
          }),
          // #7358 — the per-index floors ride the refresh wiring:
          // the resolved snapshot when the operation resolved the
          // config, else the file-default table — production
          // always guards, never runs a refresh unguarded.
          minMembersByIndex: feedJobConfig
            ? feedJobConfig.minMembersByIndex()
            : { ...INDEX_MIN_MEMBERS },
        }
      : null,
    shardsFor: (jobId) => shardsForPipelineJob(execution, universal, deps, jobId),
    ...(userLogin ? { userLogin } : {}),
    // #3932 — the Worker env the sentiment job classifies
    // through (the #132 classifier's AI binding, via the
    // gateway port). The host always has it; without it the
    // sentiment run would persist unassessed rows.
    env: deps.env,
    // #6799 — the resolved timeouts ride with the step deps
    // when the operation resolved the config.
    ...(feedJobConfig ? { feedJobTimeouts: feedJobConfig.timeouts } : {}),
    // #7358 — the resolved freshness budgets ride with the
    // step deps when the operation resolved the config.
    ...(feedJobConfig ? { feedJobMaxAgeDays: feedJobConfig.maxAgeDays } : {}),
  };
}

/**
 * The enrich-step wiring for this host residency (#3536): both
 * of the enrich step's stores are D1-resident (the feed
 * stage's persisted copies and this stage's enriched copies —
 * the analyze stage's readers run in other instances), so the
 * wiring needs no DO-storage seam and the step executes fully
 * in every residency, unlike feed.pull's capture wiring.
 */
export function enrichStepDepsForScheduledAgent(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): EnrichStepDeps {
  void execution;
  void universal;
  return {
    registry: buildEnrichJobRegistry(envStrings(deps.env)),
    datasetStore: createFeedDatasetAdapter(deps.env),
    enrichedStore: createEnrichedDatasetAdapter(deps.env),
    shardsFor: (jobId) => shardsForPipelineJob(execution, universal, deps, jobId),
  };
}

/**
 * The analyze-step wiring for this host residency (#3537): both
 * of the analyze step's stores are D1-resident (the enrich
 * stage's persisted copies and this stage's analyzed copies —
 * the generate stage's readers run in other instances), so the
 * wiring needs no DO-storage seam and the step executes fully
 * in every residency, like enrich.apply.
 */
export function analyzeStepDepsForScheduledAgent(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): AnalyzeStepDeps {
  void execution;
  void universal;
  return {
    registry: buildAnalyzeJobRegistry(envStrings(deps.env)),
    enrichedStore: createEnrichedDatasetAdapter(deps.env),
    analyzedStore: createAnalyzedDatasetPorts(deps.env),
    shardsFor: (jobId) => shardsForPipelineJob(execution, universal, deps, jobId),
  };
}

/**
 * The generate-step wiring for this host residency (#3538,
 * #3940): both of the generate step's dataset stores are
 * D1-resident (the analyze stage's persisted copies and this
 * stage's generated copies — the deliver stage's readers run
 * in other instances), so the wiring needs no DO-storage seam
 * and the step executes fully in every residency, like
 * analyze.apply.
 *
 * The canonical report-store seam (mas_reports) IS wired in
 * this residency — through the tenant-aware leg (#3940,
 * #3550 option (a)): the seam writes through the
 * orchestrator door (recordPipelineGenerateReport on the
 * shared Orchestrator instance), never into this host's own
 * DO storage — writing canonical rows here would strand
 * them where no Reports view reads. The leg resolves the
 * report-owning tenant per job (the job's configured
 * reportOwnerLogin, else this seam's bound owner — the
 * configured service identity); a job with no resolvable
 * tenant records not_wired with its coded reason on the
 * generated artifact — named, never silent
 * (generateJobs.ts carries the full rule).
 */
export function generateStepDepsForScheduledAgent(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): GenerateStepDeps {
  void execution;
  void universal;
  return {
    registry: buildGenerateJobRegistry(envStrings(deps.env)),
    analyzedStore: createAnalyzedDatasetPorts(deps.env),
    generatedStore: createGeneratedDatasetPorts(deps.env),
    canonicalReportStore: createTenantAwareCanonicalReportStore({
      ownerLogin: getServiceUserLogin(deps.env) ?? undefined,
      // Issue #6699 — the canonical write runs through the
      // env-only D1 store seam; the door was transport only.
      record: (input) => recordPipelineGenerateReportFromEnv(deps.env, input),
    }),
    // Issue #6087: format assets persist to R2 where bound.
    formatAssetStore: createFormatAssetStore(deps.env),
    shardsFor: (jobId) => shardsForPipelineJob(execution, universal, deps, jobId),
    // SupraDoc #7152 — the one generate.apply handler writes its
    // canonical row + format blobs through this env (the engine
    // path's writer); the legacy handler ignores it.
    supraDocWriter: { env: deps.env },
  };
}

/**
 * The deliver-step wiring for this host residency (#3539):
 * both of the deliver step's dataset stores are D1-resident
 * (the generate stage's persisted copies and this stage's
 * delivery copies — the status surfaces' readers run in other
 * instances), so the wiring needs no DO-storage seam and the
 * step executes fully in every residency, like generate.apply.
 *
 * The channel senders are built from this host's env through
 * the deliver service's own factory (deliverJobs.ts): the
 * platform's transports behind their existing seams (Slack
 * via the unified screener sender, email via cfpay / the
 * EmailSender port, webhook via the signed outbound
 * dispatch). A transport this deployment does not configure
 * is absent from the senders and named in unconfiguredReasons
 * — each affected channel records not_configured per report,
 * never a fake delivery (the canonical seam's discipline,
 * applied to channels).
 */
export function deliverStepDepsForScheduledAgent(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): DeliverStepDeps {
  void execution;
  void universal;
  const { senders, unconfiguredReasons } = createDeliverChannelSenders(
    deps.env as unknown as Record<string, unknown>,
  );
  return {
    registry: buildDeliverJobRegistry(envStrings(deps.env)),
    generatedStore: createGeneratedDatasetPorts(deps.env),
    deliveryStore: createDeliveryDatasetPorts(deps.env),
    senders,
    unconfiguredReasons,
    // Duplicate-delivery suppression (#3943, #7893, #7884):
    // SupraPub D1 claims only (mas_delivery_claims, every
    // residency) — the DO SQLite claims-store branch and the
    // cross-residency claims-door branch are deleted, no DO
    // fallback. Non-default-host-path only.
    suppressor: createD1DeliverySuppressor(deps.env),
    shardsFor: (jobId) => shardsForPipelineJob(execution, universal, deps, jobId),
    // Issue #6928 (S8): DO-hosted ScheduledAgent injects `deps.doors.deliverOutcome`;
    // Worker/dispatcher paths deliver via D1/R2 without importing DO stubs.
    screenerDeliverOutcome: deps.doors?.deliverOutcome ?? buildWorkflowDeliverService(deps.env),
  };
}

/**
 * The options-step wiring for this host residency (issue #4452):
 * the mirror of optionsStepDepsForWorkflow, over the same D1
 * stores. The definition + artifact stores are the D1 adapters
 * the host control plane itself reads, so the resolving
 * steps read the dispatch request back from the definition the
 * host defined; the chain source resolves per invocation from
 * the run's broker stage input (#3960, the shared residency
 * factory — the same binding as the workflow residency, over
 * this host's env); the stage-message queue is built from env.
 * No scan-run store is bound, by the #4453 decided-not-to: the
 * scan-run family's home is the per-login store every reader
 * reads, not this host's own SQLite — the persist stage's named
 * degradation is the contract.
 */
/**
 * The screener-step wiring for the ScheduledAgent host (moved out of
 * `src/supra/supraflo/adapters/screenerPipelineJobs.ts` under #6930 so services hold
 * zero DO stub calls).
 */
export function screenerStepDepsForScheduledAgent(
  ctx: ScheduledTasksPipelineDeps,
  feedDeps?: FeedStepDeps,
): ScreenerStepDeps {
  const wf = screenerStepDepsForWorkflow(ctx.env, feedDeps as FeedStepDeps);
  return {
    ...wf,
    agentFor: ctx.doors?.screenerAgentFor ?? wf.agentFor,
    storeReport: ctx.doors?.storeReport ?? wf.storeReport,
    deliverOutcome: ctx.doors?.deliverOutcome ?? wf.deliverOutcome,
  };
}

/** The step deps for the options-chain residency (DO doors injected by host when present, D1 workflow services on Worker paths). */
export function optionsChainStepDepsForScheduledAgent(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): OptionsChainStepDeps {
  void execution;
  void universal;
  const wf = optionsChainStepDepsForWorkflow(deps.env);
  return {
    ...wf,
    ...(deps.doors?.optionsChainStoreReport
      ? { storeReport: deps.doors.optionsChainStoreReport }
      : {}),
    ...(deps.doors?.optionsChainRecordServeReport
      ? { recordServeReport: deps.doors.optionsChainRecordServeReport }
      : {}),
    ...(deps.doors?.optionsChainDeliverOutcome
      ? { deliverOutcome: deps.doors.optionsChainDeliverOutcome }
      : {}),
  };
}

export function optionsStepDepsForScheduledAgent(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): OptionsWorkflowStepDeps {
  void execution;
  void universal;
  const stores = pipelineStores(execution, universal, deps);
  return {
    definitions: stores.definitions,
    artifacts: stores.artifacts,
    env: deps.env,
    chainSourceFor: (userLogin, request, runId) =>
      resolveChainSourceForRequest(deps.env, { userLogin, request, runId }),
    queue: stageQueueSendFromEnv(deps.env),
  };
}

/**
 * Build the pipeline control plane over this host. The acting
 * login (when a dispatch carries one) threads into the per-login
 * provider wiring; scheduled firings pass the service login.
 * The step registry is THE composed registry (#3536, #3537,
 * #3538, #3539): the feed steps plus enrich.apply plus
 * analyze.apply plus generate.apply plus deliver.apply — one
 * registry, every residency.
 */
/**
 * The settle observer for this host's control plane (#3530 slice B):
 * a settled feed run's outcome lands in the job-outcome sink the
 * Autopilot Control Center reads. Residency: the sink is
 * per-Orchestrator-instance and the reader is the owning instance's
 * Autopilot Control, so the write doors to the shared Orchestrator
 * instance — the same addressing the tick's corpus/reports riders
 * write through — never into this host's own store (which no
 * Autopilot surface reads). The settled run's counts and status
 * come from its own feed record, read back through the same
 * dataset adapter the surface views use and matched by run id.
 * Best-effort-but-honest: the observer never throws (its failures
 * are logged in src/supra/supratap/feed/pipeline/feedJobOutcomes), so a missing binding or
 * an unreachable instance never fails a feed run.
 */
function feedRunSettledObserverFor(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
) {
  void execution;
  void universal;
  // Issue #4171 — the ONE env wiring both residencies build
  // their observer through (src/supra/supratap/feed/pipeline/feedRunSettledObserverWiring).
  return feedRunSettledObserverForEnv(deps.env);
}

/**
 * Issue #4360 — the host's durable stage-event store. Issue #6101
 * (step 7): D1 `job_stage_events` is the store's home now; the DO
 * leg is deleted. Null when AGENT_DB is unbound — unbound means no
 * stage rows exist anywhere, so callers treat null as "nothing
 * recorded" (record → false, list → []) rather than failing. The
 * queue consumer's persist call lands here through the agent's RPC
 * surface.
 */
export function createScheduledAgentStageEventStore(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): JobStageEventStore | null {
  void execution;
  void universal;
  return agentDbBinding(deps.env)
    ? createD1JobStageEventStore(agentDbBinding(deps.env)!, deps.env)
    : null;
}

/**
 * Issue #6235 / #6609 — the host's run recorder. The run ledger
 * reads D1 only (#6103), and the ScheduledAgent pipeline stores
 * are D1-only, so terminal records go through the same D1
 * adapter the workflow residency uses. An unbound AGENT_DB
 * refuses by name in pipelineDb; there is no DO fallback.
 */
function jobRunRecorderForScheduledAgent(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
) {
  void execution;
  void universal;
  const runs = new D1JobRunRecordStore(
    createD1JobRunRecordDb(pipelineDb(execution, universal, deps), deps.env),
  );
  // S1 (#6115, §4) — the engine's records carry no tenant/platform;
  // the attribution (resolveLedgerAttribution, always total) fills
  // both before the store write, so the NOT NULL columns are never
  // null. A direct store.record here would stamp nulls and violate.
  const attribution = resolveLedgerAttribution(deps.env);
  return {
    recordRun: async (record: Parameters<typeof runs.record>[0]) => {
      await recordLedgerRunD1(runs, record, attribution);
    },
    listRuns: (jobId: string, limit?: number) => runs.listByJob(jobId, limit),
    latestRun: (jobId: string) => runs.latestByJob(jobId),
  };
}

export function createScheduledAgentPipelineControl(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  userLogin?: string,
): JobPipelineControl {
  void execution;
  void universal;
  if (deps.control) return deps.control;
  // #7422 — the stores come gated from pipelineStores: OFF
  // composes the shared in-memory definitions store, ON the D1
  // stores. The gating lives in pipelineStores alone, so the
  // factory and the ensures share the one composition.
  const stores = pipelineStores(execution, universal, deps);
  const messaging = createJobPipelineMessaging(deps.env);
  // Issue #3967 — the one dead-letter store, or null when this deployment
  // has no D1 binding (the run's failure is unchanged either way).
  const deadLetter = createDeadLetterStoreAdapter(deps.env);
  // Issue #5823: the feed deps are built once and shared — the feed
  // steps run through them, and the screener steps bind their
  // quote/history deps over the same #3941 provider construction.
  const feedDeps = feedStepDepsForScheduledAgent(execution, universal, deps, userLogin);
  // Issue #6028 — the D1 stage-event store, shared with the
  // stage-event consumer below (null when AGENT_DB is unbound).
  const stageEvents = createScheduledAgentStageEventStore(execution, universal, deps);
  // Issue #6250 — the OTel J1–J7 logging + metrics + traces stacks
  // are wired by the ONE factory (src/services/jobPipelineControlFactory),
  // not inline here: the feed-run observer stays as the deps'
  // runSettledObserver and the factory chains the OTel observer after
  // it; the journal the factory builds wraps the identity journal
  // (no journal was set here before). Both observers check the
  // per-domain j1j7 switch first and no-op when it is OFF.
  return createJobPipelineControl(
    {
      stores,
      runRecorder: jobRunRecorderForScheduledAgent(execution, universal, deps),
      runSettledObserver: feedRunSettledObserverFor(execution, universal, deps),
      publisher: messaging.ports?.publisher ?? null,
      // Issue #6028 — the stage-level terminal rows land in D1
      // `job_stage_events` (the #6101 step-7 writer), the same store the
      // stage-event consumer writes through this host's RPC surface;
      // absent when AGENT_DB is unbound, and the engine writes nothing then.
      ...(stageEvents ? { stageEvents } : {}),
      // Issue #3967 — a poison run lands in the platform's DLQ, the surface
      // an operator already inspects. Best-effort: an unbound AGENT_DB (or a
      // failing store) leaves the run's own failure exactly as it was.
      ...(deadLetter ? { deadLetterRun: deadLetterRunSink(deadLetter) } : {}),
      // #4312 — the feed execution bound resolves from env here
      // (FEED_JOB_EXECUTION_MS, 240s when no knob is set), so the
      // host's whole-run deadline is operator-configurable.
      // #6799 — the resolved timeouts win when the operation
      // resolved the config.
      feedExecutionDeadlineMs:
        deps.feedJobConfig?.timeouts.executionMs ??
        resolveFeedJobTimeouts(envStrings(deps.env)).executionMs,
      // Issue #6333 (N8): the global stage default resolves through
      // the pipeline policy (settings > STAGE_TIMEOUT_MS > 600s) in
      // the engine — no host-side injection to shadow it.
      steps: createPipelineStepRegistry(
        feedDeps,
        enrichStepDepsForScheduledAgent(execution, universal, deps),
        analyzeStepDepsForScheduledAgent(execution, universal, deps),
        generateStepDepsForScheduledAgent(execution, universal, deps),
        deliverStepDepsForScheduledAgent(execution, universal, deps),
        // Issue #4190 (#3550 S1, wired in #4192; #5823): the screener steps
        // compose here too — their quote/history deps are bound over the
        // #3941 provider from the feed deps, not at stage time.
        screenerStepDepsForScheduledAgent(deps, feedDeps),
        // Issue #4452: the options steps compose here too — the
        // resolving registration over the host's own stores, so a
        // host-dispatched options job executes in this residency.
        optionsStepDepsForScheduledAgent(execution, universal, deps),
        // Issue #4780: the options-chain steps compose here too — the
        // chain job's six steps, resolved per invocation from the chain
        // on the stored definition, so a host-dispatched chain executes
        // in this residency.
        optionsChainStepDepsForScheduledAgent(execution, universal, deps),
        // Issue #5237: research steps (`analyze.ooda` and `evaluate.apply`) compose
        // into the shared registry in the scheduled-agent residency.
        createDefaultResearchStepDeps(),
        undefined,
        // Issue #7523: the seeding step composes here too — over the
        // raw D1 definitions store, so the drift read sees D1 alone.
        seedingStepDepsForHost(
          deps.env,
          createJobPipelineStoresFromD1(pipelineDb(execution, universal, deps)).definitions,
          envStrings(deps.env),
          deps.feedJobConfig,
        ),
      ),
      invocation: "sync",
      // Issue #4782 S3 — the policy resolves from the host env (the
      // platform-default layer). No settings map is passed here:
      // the scheduled host has no per-tenant settings reader, and
      // the shared engine must never read a host-global map — a
      // per-job policy carrier is the follow-up's work (#4782 PR 2).
      env: envStrings(deps.env),
    },
    { env: deps.env },
  );
}

/** Ensure the feed job definitions exist on this host's control plane. */
export async function ensureScheduledAgentFeedJobs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
): Promise<string[]> {
  void execution;
  void universal;
  const stores = pipelineStores(execution, universal, deps);
  return ensureFeedPipelineJobs(control, stores, envStrings(deps.env), deps.feedJobConfig);
}

/** Ensure the enrich job definitions exist on this host's control plane (#3536). */
export async function ensureScheduledAgentEnrichJobs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
): Promise<string[]> {
  void execution;
  void universal;
  const stores = pipelineStores(execution, universal, deps);
  return ensureEnrichPipelineJobs(control, stores, envStrings(deps.env));
}

/** Ensure the analyze job definitions exist on this host's control plane (#3537). */
export async function ensureScheduledAgentAnalyzeJobs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
): Promise<string[]> {
  void execution;
  void universal;
  const stores = pipelineStores(execution, universal, deps);
  return ensureAnalyzePipelineJobs(control, stores, envStrings(deps.env));
}

/** Ensure the generate job definitions exist on this host's control plane (#3538). */
export async function ensureScheduledAgentGenerateJobs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
): Promise<string[]> {
  void execution;
  void universal;
  const stores = pipelineStores(execution, universal, deps);
  return ensureGeneratePipelineJobs(control, stores, envStrings(deps.env));
}

/** Ensure the deliver job definitions exist on this host's control plane (#3539). */
export async function ensureScheduledAgentDeliverJobs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
): Promise<string[]> {
  void execution;
  void universal;
  const stores = pipelineStores(execution, universal, deps);
  // #7885 — SupraSet `pub` family (global scope) over env/default.
  const settings = await readDeliverJobSettings(deps.env);
  return ensureDeliverPipelineJobs(control, stores, envStrings(deps.env), settings);
}

/** Ensure the composed pipeline chain definitions exist on this host's control plane (#3540). */
export async function ensureScheduledAgentChainJobs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
): Promise<string[]> {
  void execution;
  void universal;
  const stores = pipelineStores(execution, universal, deps);
  return ensureChainPipelineJobs(control, stores, envStrings(deps.env));
}

/**
 * Ensure EVERY pipeline job definition this host manages
 * (feed + enrich + analyze + generate + deliver + the composed
 * chains, #3540) — the ensure every host entry point runs, so
 * a job family's definitions exist whichever door arrives
 * first. Chains ensure LAST: their definitions derive from
 * the stage jobs' definitions.
 */
export async function ensureScheduledAgentPipelineJobs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
): Promise<string[]> {
  void execution;
  void universal;
  const feed = await ensureScheduledAgentFeedJobs(execution, universal, deps, control);
  // Issue #7523 (one run place, 2026-12-11) — the seeding job is
  // ensured with every other family on the host, exactly as the
  // workflow flow already ensures it, so the one dispatch door
  // (runPipelineJob) and the Workflows catalogue (listPipelineJobs)
  // carry it like any other seeded definition. File-first this
  // composes in memory; switch ON the layered file fallback already
  // resolves it and the ensure defines nothing (no runtime D1 write).
  const seeding = await ensureSeedingJobDefinition(
    control,
    resolveSeedingCadenceMinutes(envStrings(deps.env)),
  );
  // #8436 — clean+reseed chain ensured like seeding (schedule
  // disabled; the run door platform-admin + confirmation gates it).
  const cleanReseed = await ensureCleanReseedJobDefinition(control);
  const enrich = await ensureScheduledAgentEnrichJobs(execution, universal, deps, control);
  const analyze = await ensureScheduledAgentAnalyzeJobs(execution, universal, deps, control);
  const generate = await ensureScheduledAgentGenerateJobs(execution, universal, deps, control);
  const deliver = await ensureScheduledAgentDeliverJobs(execution, universal, deps, control);
  const chains = await ensureScheduledAgentChainJobs(execution, universal, deps, control);
  return [seeding, cleanReseed, ...feed, ...enrich, ...analyze, ...generate, ...deliver, ...chains];
}

/**
 * Issue #6796 — the ensure the Worker-side operations run: a
 * control built here always ensures (its definitions live in
 * the D1 stores); an injected control (the composition seam)
 * owns its definitions already, and ensuring over the D1
 * stores would read the wrong stores — so it is skipped.
 */
async function ensurePipelineJobs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
): Promise<void> {
  void execution;
  void universal;
  if (deps.control) return;
  await ensureScheduledAgentPipelineJobs(execution, universal, deps, control);
}

/**
 * Issue #6796 — the chain refresh the Worker-side operations
 * run: same seam rule as the ensure — an injected control owns
 * its definitions already (chains included), so the D1-backed
 * refresh is skipped for it.
 */
async function refreshPipelineChainDefinition(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
  jobId: string,
): Promise<void> {
  void execution;
  void universal;
  if (deps.control) return;
  await refreshScheduledAgentChainDefinition(execution, universal, deps, control, jobId);
}

/** Module-level feed-job test: the same registry the DO's isFeedPipelineJob reads. */
export function isFeedPipelineJobId(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): boolean {
  void execution;
  void universal;
  return buildFeedJobRegistry(envStrings(deps.env)).get(jobId) !== undefined;
}

/**
 * Issue #4002: settle the pipeline runs orphaned by a host
 * restart — the host-side half of the recovery. Called from
 * ScheduledAgent.onStart: definitions are ensured first (a
 * settle needs them to exist), then every instance still marked
 * `running` is settled as failed with a named orphan error, so
 * the jobs are dispatchable again. A dispatch forces the host
 * to start, and onStart precedes any dispatch, so a re-armed
 * feed run (see recoverStaleRunningAsyncJobs) never meets a
 * still-wedged instance.
 */
export async function settleOrphanedPipelineRuns(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): Promise<{ settled: string[] }> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensureScheduledAgentPipelineJobs(execution, universal, deps, control);
  return control.settleOrphanedRuns();
}

/**
 * Re-derive one chain's definition from the stage jobs'
 * definitions AS STORED on this host (a stage job reconfigured
 * through the control plane flows into its chain), refusing by
 * name for an unknown chain (#3540). Callers ensure first.
 */
export async function refreshScheduledAgentChainDefinition(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
  jobId: string,
): Promise<void> {
  void execution;
  void universal;
  const chain = buildPipelineChainRegistry(envStrings(deps.env)).forId(jobId);
  if (!chain) {
    throw new Error(
      `${PIPELINE_CHAIN_CODES.chainNotFound}: no pipeline chain with id "${jobId}" exists in the chain catalog.`,
    );
  }
  const stores = pipelineStores(execution, universal, deps);
  await refreshChainDefinitionFromStoredStages(control, stores, chain);
}

/**
 * One chain's end-to-end surface view on this host (#3540):
 * the chain definition is refreshed from the stored stage
 * definitions first, then the roll-up composes the chain job's
 * status view with every stage job's own status view — the
 * one query behind both surfaces' "where is the pipeline?".
 */
export async function buildScheduledAgentChainSurfaceView(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  control: JobPipelineControl,
  jobId: string,
): Promise<PipelineChainSurfaceView> {
  void execution;
  void universal;
  const registry = buildPipelineChainRegistry(envStrings(deps.env));
  const chain = registry.forId(jobId);
  const entry = CHAIN_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
  if (!chain || !entry) {
    throw new Error(
      `${PIPELINE_CHAIN_CODES.chainNotFound}: no pipeline chain with id "${jobId}" exists in the chain catalog.`,
    );
  }
  await refreshScheduledAgentChainDefinition(execution, universal, deps, control, jobId);
  const stagePipelines: Record<string, JobStatusView> = {};
  for (const node of chain.nodes) {
    stagePipelines[node.jobId] = await control.getJob(node.jobId);
  }
  return buildChainSurfaceView({
    entry,
    chain,
    pipeline: await control.getJob(jobId),
    stagePipelines,
    nowMs: Date.now(),
  });
}

/**
 * The node path addressing one stage of one chain on this
 * host (#3540) — the address the uniform stage operations
 * consume. Unknown chains and unknown stage names refuse BY
 * NAME (the chain surface's coded refusals).
 */
export function pipelineChainStageNodePath(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  stage: string,
): string {
  void execution;
  void universal;
  const chain = buildPipelineChainRegistry(envStrings(deps.env)).forId(jobId);
  if (!chain) {
    throw new Error(
      `${PIPELINE_CHAIN_CODES.chainNotFound}: no pipeline chain with id "${jobId}" exists in the chain catalog.`,
    );
  }
  if (!(PIPELINE_CHAIN_STAGE_ORDER as readonly string[]).includes(stage)) {
    throw new Error(
      `${PIPELINE_CHAIN_CODES.stageUnknown}: pipeline chain "${jobId}" has no stage "${stage}" — its stages are ${PIPELINE_CHAIN_STAGE_ORDER.join(", ")}.`,
    );
  }
  return chainStageNodePath(chain, stage as PipelineChainStageKind);
}

/**
 * One scheduled firing: the same dispatch the doors make. The
 * firing is best-effort at the declaration boundary (a throw
 * would invite a scheduler retry double-fire); the run's own
 * record is the failure's durable surface.
 */
export async function dispatchScheduledPipelineJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  scopePath: string,
  scheduleId?: string,
): Promise<JobDispatchResult | null> {
  void execution;
  void universal;
  const serviceLogin = getServiceUserLogin(deps.env) ?? undefined;
  // Issue #4171/#6715 — a scheduled feed firing dispatches to
  // the configured feed residency (workflow/R2 by default).
  // The workflow firing returns once the instance is started;
  // a host/in-memory firing falls through to the control
  // dispatch below, which claims the run durably before it
  // returns.
  if (buildFeedJobRegistry(envStrings(deps.env)).get(jobId)) {
    const residency = resolveFeedJobResidency(envStrings(deps.env));
    if (residency === "workflow") {
      await startPipelineJobWorkflow(execution, universal, deps, jobId, {
        trigger: "scheduled",
        ...(scopePath ? { scopePath } : {}),
        ...(scheduleId ? { scheduleId } : {}),
        ...(serviceLogin ? { userLogin: serviceLogin } : {}),
        operation: "run",
      });
      return null;
    }
    if (residency === "in-memory" && !deps.control) {
      throw new Error(
        "feed_job_in_memory_residency_unavailable: FEED_JOB_RESIDENCY=in-memory requires an explicitly composed in-memory pipeline control; this host composition does not build one, so no run was created.",
      );
    }
  } else {
    // Issue #6796 — a scheduled non-feed firing dispatches to
    // the configured pipeline residency (workflow/R2 by
    // default), the same shape as the feed branch above: the
    // workflow firing returns once the instance is started; a
    // host/in-memory firing falls through to the control
    // dispatch below.
    const residency = resolvePipelineJobResidency(envStrings(deps.env));
    if (residency === "workflow") {
      await startPipelineJobWorkflow(execution, universal, deps, jobId, {
        trigger: "scheduled",
        ...(scopePath ? { scopePath } : {}),
        ...(scheduleId ? { scheduleId } : {}),
        ...(serviceLogin ? { userLogin: serviceLogin } : {}),
        operation: "run",
      });
      return null;
    }
    if (residency === "in-memory" && !deps.control) {
      throw new Error(PIPELINE_DISPATCH_CORE.inMemoryUnavailableMessage);
    }
  }
  const control = createScheduledAgentPipelineControl(execution, universal, deps, serviceLogin);
  await ensurePipelineJobs(execution, universal, deps, control);
  const dispatch = await control.runJob(jobId, {
    trigger: "scheduled",
    ...(scopePath ? { scopePath } : {}),
    // Issue #3310 — the dispatching schedule's id, threaded so the
    // terminal run record joins to it. On the Think path the
    // registration identity is the Think task id.
    ...(scheduleId ? { scheduleId } : {}),
  });
  // Async delivery is the feed jobs' default: the run proceeds on
  // the host's behalf; settle it in the background of the firing
  // so its records/events complete with the agent's lifetime.
  if (dispatch.completion) {
    void dispatch.completion.catch(() => undefined);
  }
  return dispatch;
}

/**
 * The workflow start path: dispatch a run as a JobPipelineWorkflow
 * instance. The payload is ids + trigger only (claim-check); the
 * job's definition is ensured and read in the D1 residency
 * the workflow reads — configuration moves through the
 * control plane's own operation, never through the payload.
 * Refuses by name when the workflow binding is not configured.
 */
export async function startPipelineJobWorkflow(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: {
    trigger?: JobRunTrigger;
    scopePath?: string;
    scheduleId?: string;
    userLogin?: string;
    operation?: JobPipelineWorkflowOperation;
    nodePath?: string;
    replayRunId?: string;
    /** Issue #6584 — the run's facts, when the caller resolved them. */
    provenance?: JobRunProvenance | null;
    /** #8436 — door-stamped run params for the workflow payload. */
    runParams?: Record<string, string>;
  } = {},
): Promise<{ instanceId: string }> {
  void execution;
  void universal;
  // Issue #6584 — one carrier shape for every creator of a
  // JobPipelineWorkflow instance; a caller that resolved no facts
  // passes nothing and the record keeps explicit nulls.
  const provenance = opts.provenance && opts.provenance !== null ? opts.provenance : null;
  if (deps.startWorkflow) {
    return deps.startWorkflow(jobId, {
      // Issue #4767 — the workflow payload's trigger, all five
      // modes, fail-closed through normalize (absent ⇒ "manual").
      trigger: normalizeJobRunTrigger(opts.trigger),
      ...(opts.scopePath ? { scopePath: opts.scopePath } : {}),
      ...(opts.scheduleId ? { scheduleId: opts.scheduleId } : {}),
      ...(opts.userLogin ? { userLogin: opts.userLogin } : {}),
      ...(opts.operation ? { operation: opts.operation } : {}),
      ...(opts.nodePath ? { nodePath: opts.nodePath } : {}),
      ...(opts.replayRunId ? { replayRunId: opts.replayRunId } : {}),
      ...(provenance ? { provenance } : {}),
      ...(opts.runParams ? { runParams: opts.runParams } : {}),
    });
  }
  const workflow = deps.env.JOB_PIPELINE_WORKFLOW;
  if (!workflow || typeof workflow.create !== "function") {
    throw new Error(
      "job_pipeline_workflow_not_configured: the JOB_PIPELINE_WORKFLOW binding is not configured in this deployment; the run was not dispatched.",
    );
  }
  if (!deps.env.AGENT_DB) {
    throw new Error(
      "job_pipeline_workflow_not_configured: the AGENT_DB binding the workflow residency reads is not configured in this deployment.",
    );
  }
  // Ensure and read the definition through the host control — the
  // ONE composition (#7422): a file-first feed definition lives
  // in the in-memory definitions store, never in D1, so reading
  // the raw D1 stores here would refuse a run the host just ensured.
  // The refusal keeps its exact shape: the engine's coded
  // job_not_found becomes this seam's named error.
  const hostControl = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, hostControl);
  // The read is an existence proof only: the workflow instance
  // carries ids, never the definition.
  try {
    await hostControl.getDefinition(jobId);
  } catch (err) {
    if (err instanceof JobPipelineError && err.code === "job_not_found") {
      throw new Error(
        `job_not_found: no pipeline job "${jobId}" is defined on the ScheduledAgent host; nothing was dispatched to the workflow.`,
      );
    }
    throw err;
  }
  const started = await startManagedWorkflowInstance(
    workflow as unknown as ManagedWorkflowBinding,
    {
      id: `${jobId.replace(/[^a-zA-Z0-9_-]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`,
      params: {
        jobId,
        trigger: opts.trigger ?? "manual",
        ...(opts.scopePath ? { scopePath: opts.scopePath } : {}),
        ...(opts.scheduleId ? { scheduleId: opts.scheduleId } : {}),
        ...(opts.userLogin ? { userLogin: opts.userLogin } : {}),
        ...(opts.operation ? { operation: opts.operation } : {}),
        ...(opts.nodePath ? { nodePath: opts.nodePath } : {}),
        ...(opts.replayRunId ? { replayRunId: opts.replayRunId } : {}),
        ...(provenance ? { provenance } : {}),
        ...(opts.runParams ? { runParams: opts.runParams } : {}),
      },
    },
  );
  return { instanceId: started.workflowId };
}

/** The outcome view the feed dispatch door returns (#4171). */
export interface FeedWorkflowDispatchOutcome {
  jobId: string;
  runId: string;
  state: string;
  error?: string;
}

/**
 * Issue #6796 — the dispatch core: the one parameterized shape behind the
 * feed dispatch trio and the pipeline dispatch trio. The two trios differ
 * only in which residency selector validates the dispatch and which noun
 * the refusal strings name — the mechanics (bound, control selection,
 * operation switch, workflow start/await) are identical, so they share
 * one implementation instead of a second copy that would drift. The feed
 * core reproduces the #4171/#6715 behaviour byte-for-byte (same resolver,
 * same strings); the pipeline core resolves PIPELINE_JOB_RESIDENCY and
 * names "pipeline job".
 */
interface PipelineDispatchCore {
  /** The env var this core resolves ("FEED_JOB_RESIDENCY" | "PIPELINE_JOB_RESIDENCY"). */
  envKey: string;
  /** Resolve + validate the residency from env strings (throws on invalid). */
  resolveResidency(env: Record<string, unknown> | undefined | null): PipelineJobResidency;
  /** "feed job" | "pipeline job" — the noun in deadline/outcome errors. */
  jobLabel: string;
  /** Error-code prefix for the unreadable-outcome error. */
  outcomeErrorCode: string;
  /** Error-code prefix for the errored/terminated-instance error. */
  workflowErrorCodePrefix: string;
  /** Full in-memory-unavailable message (names the env var). */
  inMemoryUnavailableMessage: string;
}

const FEED_DISPATCH_CORE: PipelineDispatchCore = {
  envKey: "FEED_JOB_RESIDENCY",
  resolveResidency: (env) => resolveFeedJobResidency(env),
  jobLabel: "feed job",
  outcomeErrorCode: "feed_job_workflow_outcome_unreadable",
  workflowErrorCodePrefix: "feed_job",
  inMemoryUnavailableMessage:
    "feed_job_in_memory_residency_unavailable: FEED_JOB_RESIDENCY=in-memory requires an explicitly composed in-memory pipeline control; this host composition does not build one, so no run was created.",
};

const PIPELINE_DISPATCH_CORE: PipelineDispatchCore = {
  envKey: "PIPELINE_JOB_RESIDENCY",
  resolveResidency: (env) => resolvePipelineJobResidency(env),
  jobLabel: "pipeline job",
  outcomeErrorCode: "pipeline_job_workflow_outcome_unreadable",
  workflowErrorCodePrefix: "pipeline_job",
  inMemoryUnavailableMessage:
    "pipeline_job_in_memory_residency_unavailable: PIPELINE_JOB_RESIDENCY=in-memory requires an explicitly composed in-memory pipeline control; this host composition does not build one, so no run was created.",
};

/** The outcome view the pipeline dispatch door returns (#6796). */
export interface PipelineWorkflowDispatchOutcome {
  jobId: string;
  runId: string;
  state: string;
  error?: string;
}

function parseWorkflowOutcomeFor(
  jobId: string,
  instanceId: string,
  output: unknown,
  core: PipelineDispatchCore,
): FeedWorkflowDispatchOutcome {
  const record =
    output && typeof output === "object" && !Array.isArray(output)
      ? (output as Record<string, unknown>)
      : null;
  if (!record || typeof record.runId !== "string" || typeof record.state !== "string") {
    throw new Error(
      `${core.outcomeErrorCode}: workflow instance "${instanceId}" for ${core.jobLabel} "${jobId}" completed without a readable run outcome.`,
    );
  }
  return {
    jobId,
    runId: record.runId,
    state: record.state,
    ...(typeof record.error === "string" && record.error ? { error: record.error } : {}),
  };
}

function parseWorkflowOutcome(
  jobId: string,
  instanceId: string,
  output: unknown,
): FeedWorkflowDispatchOutcome {
  return parseWorkflowOutcomeFor(jobId, instanceId, output, FEED_DISPATCH_CORE);
}

export interface FeedWorkflowDispatchOptions {
  trigger?: JobRunTrigger;
  scopePath?: string;
  scheduleId?: string;
  userLogin?: string;
  operation?: JobPipelineWorkflowOperation;
  nodePath?: string;
  replayRunId?: string;
  provenance?: JobRunProvenance | null;
  /** #8436 — door-stamped run params (see JobPipelineWorkflowPayload.runParams). */
  runParams?: Record<string, string>;
}

function dispatchBoundFor(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  core: PipelineDispatchCore,
  deadlineMs?: number,
): {
  boundMs: number;
  pollMs: number;
  deadline: number;
  bounded: <T>(work: () => Promise<T>) => Promise<T>;
} {
  void execution;
  void universal;
  const env = envStrings(deps.env);
  core.resolveResidency(env);
  // #6799 — the resolved timeouts win when the operation resolved
  // the config.
  const timeouts = deps.feedJobConfig?.timeouts ?? resolveFeedJobTimeouts(env);
  const boundMs = timeouts.executionMs + timeouts.captureMs;
  const pollMs = resolveFeedWorkflowPollMs(env);
  const deadline = deadlineMs ?? Date.now() + boundMs;
  const deadlineError = (): Error =>
    new Error(
      `${FEED_JOB_CODES.deadlineExceeded}: ${core.jobLabel} "${jobId}" dispatch did not settle within ${boundMs}ms at the pipeline host door.`,
    );
  // Issue #6710 — every await on this dispatch path races the
  // remaining budget: the deadline was previously checked only
  // AFTER a status read settled, so a start or a status read
  // that never settles outlived the bound (and the stage /
  // resume / retry door paths carry no outer race to catch it).
  const bounded = async <T>(work: () => Promise<T>): Promise<T> => {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) throw deadlineError();
    try {
      return await withFeedDeadline(work(), remainingMs, FEED_JOB_CODES.deadlineExceeded);
    } catch (error) {
      if (error instanceof FeedJobTimeoutError) throw deadlineError();
      throw error;
    }
  };
  return { boundMs, pollMs, deadline, bounded };
}

async function startJobWorkflowFor(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: FeedWorkflowDispatchOptions,
  core: PipelineDispatchCore,
  deadlineMs?: number,
): Promise<{ instanceId: string }> {
  void execution;
  void universal;
  const { bounded } = dispatchBoundFor(execution, universal, deps, jobId, core, deadlineMs);
  return bounded(() =>
    startPipelineJobWorkflow(execution, universal, deps, jobId, {
      trigger: opts.trigger ?? "manual",
      ...(opts.scopePath ? { scopePath: opts.scopePath } : {}),
      ...(opts.scheduleId ? { scheduleId: opts.scheduleId } : {}),
      ...(opts.userLogin ? { userLogin: opts.userLogin } : {}),
      operation: opts.operation ?? "run",
      ...(opts.nodePath ? { nodePath: opts.nodePath } : {}),
      ...(opts.replayRunId ? { replayRunId: opts.replayRunId } : {}),
      ...(opts.provenance ? { provenance: opts.provenance } : {}),
      ...(opts.runParams ? { runParams: opts.runParams } : {}),
    }),
  );
}

/**
 * Issue #6715 — start one feed operation's workflow instance
 * without awaiting its outcome. Queued HTTP delivery uses this
 * in the request/door path before the async wrapper is
 * submitted, so executor death after claim cannot lose the
 * start; the wrapper later awaits this exact instance.
 */
export async function startFeedJobWorkflow(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
  deadlineMs?: number,
): Promise<{ instanceId: string }> {
  void execution;
  void universal;
  return startJobWorkflowFor(
    execution,
    universal,
    deps,
    jobId,
    opts,
    FEED_DISPATCH_CORE,
    deadlineMs,
  );
}

async function awaitJobWorkflowOutcomeFor(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  instanceId: string,
  core: PipelineDispatchCore,
  deadlineMs?: number,
): Promise<FeedWorkflowDispatchOutcome> {
  void execution;
  void universal;
  const { boundMs, pollMs, deadline, bounded } = dispatchBoundFor(
    execution,
    universal,
    deps,
    jobId,
    core,
    deadlineMs,
  );
  const readStatus = async (): Promise<ManagedWorkflowStatus> => {
    if (deps.workflowStatus) return deps.workflowStatus(instanceId);
    const workflow = deps.env.JOB_PIPELINE_WORKFLOW;
    if (!workflow || typeof workflow.get !== "function") {
      throw new Error(
        "job_pipeline_workflow_not_configured: the JOB_PIPELINE_WORKFLOW binding is not configured in this deployment; the run's outcome cannot be read.",
      );
    }
    return readManagedWorkflowStatus(workflow as unknown as ManagedWorkflowBinding, instanceId);
  };
  for (;;) {
    const status = await bounded(readStatus);
    if (status.status === "complete") {
      return parseWorkflowOutcomeFor(jobId, instanceId, status.output, core);
    }
    if (status.status === "errored" || status.status === "terminated") {
      throw new Error(
        status.error?.message ??
          `${core.workflowErrorCodePrefix}_workflow_${status.status}: workflow instance "${instanceId}" for ${core.jobLabel} "${jobId}" ${status.status} without an error message.`,
      );
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `${FEED_JOB_CODES.deadlineExceeded}: ${core.jobLabel} "${jobId}" dispatch did not settle within ${boundMs}ms at the pipeline host door.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/**
 * Issue #6715 — await one already-started feed workflow
 * instance's outcome. The instance id is the identity:
 * simultaneous dispatches each await their own instance, so a
 * winner's outcome is never read as a loser's.
 */
export async function awaitFeedJobWorkflowOutcome(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  instanceId: string,
  deadlineMs?: number,
): Promise<FeedWorkflowDispatchOutcome> {
  void execution;
  void universal;
  return awaitJobWorkflowOutcomeFor(
    execution,
    universal,
    deps,
    jobId,
    instanceId,
    FEED_DISPATCH_CORE,
    deadlineMs,
  );
}

/** One started feed dispatch, in whichever residency configuration selected. */
export interface FeedDispatchStart {
  residency: FeedJobResidency;
  /** Workflow instance id (R2) or engine run id (R1/R3). */
  dispatchId: string;
  runId?: string;
  workflowInstanceId?: string;
}

/** One started pipeline dispatch, in whichever residency configuration selected. */
export interface PipelineDispatchStart {
  residency: PipelineJobResidency;
  /** Workflow instance id (R2) or engine run id (R1/R3). */
  dispatchId: string;
  runId?: string;
  workflowInstanceId?: string;
}

function dispatchControlFor(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  residency: PipelineJobResidency,
  core: PipelineDispatchCore,
  userLogin?: string,
): JobPipelineControl {
  void execution;
  void universal;
  if (residency === "in-memory") {
    if (!deps.control) {
      throw new Error(core.inMemoryUnavailableMessage);
    }
    return deps.control;
  }
  return createScheduledAgentPipelineControl(execution, universal, deps, userLogin);
}

function feedDispatchControl(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  residency: FeedJobResidency,
  userLogin?: string,
): JobPipelineControl {
  void execution;
  void universal;
  return dispatchControlFor(execution, universal, deps, residency, FEED_DISPATCH_CORE, userLogin);
}

async function dispatchOperationOnControlFor(
  control: JobPipelineControl,
  jobId: string,
  opts: FeedWorkflowDispatchOptions,
  core: PipelineDispatchCore,
): Promise<JobDispatchResult> {
  const operation = opts.operation ?? "run";
  const nodePath = opts.nodePath ?? "";
  switch (operation) {
    case "resume":
      return control.resumeJob(jobId);
    case "retry":
      return control.retryJob(jobId);
    case "runStage":
      return control.runStage(jobId, nodePath);
    case "rerunStage":
      return control.rerunStage(jobId, nodePath);
    case "resumeStage":
      return control.resumeStage(jobId, nodePath);
    case "replayRun":
      if (!opts.replayRunId) {
        throw new Error(
          `job_config_invalid: ${core.jobLabel} replayRun dispatch requires a replayRunId; no run was created.`,
        );
      }
      return control.replayRun(jobId, opts.replayRunId);
    case "replayStage":
      if (!opts.replayRunId) {
        throw new Error(
          `job_config_invalid: ${core.jobLabel} replayStage dispatch requires a replayRunId; no run was created.`,
        );
      }
      return control.replayStage(jobId, opts.replayRunId, nodePath);
    default:
      return control.runJob(jobId, {
        trigger: opts.trigger ?? "manual",
        ...(opts.scopePath ? { scopePath: opts.scopePath } : {}),
        ...(opts.scheduleId ? { scheduleId: opts.scheduleId } : {}),
        ...(opts.provenance ? { provenance: opts.provenance } : {}),
        ...(opts.runParams ? { runInputs: { params: opts.runParams } } : {}),
      });
  }
}

async function dispatchFeedOperationOnControl(
  control: JobPipelineControl,
  jobId: string,
  opts: FeedWorkflowDispatchOptions,
): Promise<JobDispatchResult> {
  return dispatchOperationOnControlFor(control, jobId, opts, FEED_DISPATCH_CORE);
}

function outcomeFromRunOutcome(jobId: string, outcome: JobRunOutcome): FeedWorkflowDispatchOutcome {
  return {
    jobId,
    runId: outcome.runId,
    state: outcome.state,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

function feedOutcomeFromRunOutcome(
  jobId: string,
  outcome: JobRunOutcome,
): FeedWorkflowDispatchOutcome {
  return outcomeFromRunOutcome(jobId, outcome);
}

async function startJobDispatchFor(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: FeedWorkflowDispatchOptions,
  core: PipelineDispatchCore,
  deadlineMs?: number,
): Promise<FeedDispatchStart> {
  void execution;
  void universal;
  const residency = core.resolveResidency(envStrings(deps.env));
  if (residency === "workflow") {
    const { instanceId } = await startJobWorkflowFor(
      execution,
      universal,
      deps,
      jobId,
      opts,
      core,
      deadlineMs,
    );
    return { residency, dispatchId: instanceId, workflowInstanceId: instanceId };
  }
  const { bounded } = dispatchBoundFor(execution, universal, deps, jobId, core, deadlineMs);
  const control = dispatchControlFor(execution, universal, deps, residency, core, opts.userLogin);
  // Issue #6796 — the host control dispatches over the D1
  // definitions: ensure them first, like the door does before
  // dispatching (idempotent — an unchanged definition is
  // skipped). Skipped for an injected control (the composition
  // seam: the caller owns its prebuilt plane and its jobs are
  // already ensured there) and for in-memory (the injected
  // control carries its own stores; the D1 ensure would read
  // the wrong stores).
  if (residency === "host" && !deps.control) {
    await ensureScheduledAgentPipelineJobs(execution, universal, deps, control);
  }
  const dispatch = await bounded(() => dispatchOperationOnControlFor(control, jobId, opts, core));
  return { residency, dispatchId: dispatch.runId, runId: dispatch.runId };
}

/**
 * Issue #6715 — start one feed operation in the configured
 * residency without awaiting its outcome. Workflow residency
 * creates the workflow instance; host/in-memory residency
 * claims the engine run (the atomic instance claim lands
 * before this returns). Either way the run exists durably —
 * or the start refuses by name — before any async wrapper
 * can be claimed.
 */
export async function startFeedJobDispatch(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
  deadlineMs?: number,
): Promise<FeedDispatchStart> {
  void execution;
  void universal;
  return startJobDispatchFor(
    execution,
    universal,
    deps,
    jobId,
    opts,
    FEED_DISPATCH_CORE,
    deadlineMs,
  );
}

/**
 * Issue #6796 — start one pipeline operation in the configured
 * residency without awaiting its outcome. The pipeline twin of
 * startFeedJobDispatch: workflow (R2) is the default for every
 * family, selected by PIPELINE_JOB_RESIDENCY.
 */
export async function startPipelineJobDispatch(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
  deadlineMs?: number,
): Promise<PipelineDispatchStart> {
  void execution;
  void universal;
  // Issue #6796 — a feed job delegates to the feed start
  // verbatim (feed behaviour unchanged — FEED_JOB_RESIDENCY,
  // never PIPELINE_, selects its residency), like
  // dispatchPipelineJob delegates to dispatchFeedJob.
  if (buildFeedJobRegistry(envStrings(deps.env)).get(jobId)) {
    return startFeedJobDispatch(execution, universal, deps, jobId, opts, deadlineMs);
  }
  return startJobDispatchFor(
    execution,
    universal,
    deps,
    jobId,
    opts,
    PIPELINE_DISPATCH_CORE,
    deadlineMs,
  );
}

async function awaitJobDispatchOutcomeFor(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  dispatchId: string,
  core: PipelineDispatchCore,
  residencyRaw?: string,
  deadlineMs?: number,
): Promise<FeedWorkflowDispatchOutcome> {
  void execution;
  void universal;
  const residency = residencyRaw
    ? core.resolveResidency({ [core.envKey]: residencyRaw })
    : core.resolveResidency(envStrings(deps.env));
  if (residency === "workflow") {
    return awaitJobWorkflowOutcomeFor(
      execution,
      universal,
      deps,
      jobId,
      dispatchId,
      core,
      deadlineMs,
    );
  }
  const { boundMs, pollMs, deadline, bounded } = dispatchBoundFor(
    execution,
    universal,
    deps,
    jobId,
    core,
    deadlineMs,
  );
  const control = dispatchControlFor(execution, universal, deps, residency, core);
  const pending = control.waitForRun(dispatchId);
  if (pending) {
    return outcomeFromRunOutcome(jobId, await bounded(() => pending));
  }
  for (;;) {
    const view = await bounded(() => control.getJob(jobId));
    const record = view.history.find((r) => r.workflowId === dispatchId);
    if (record) {
      return {
        jobId,
        runId: dispatchId,
        state:
          record.outcome === "success"
            ? "completed"
            : record.outcome === "failure"
              ? "failed"
              : "cancelled",
        ...(record.error ? { error: record.error } : {}),
      };
    }
    const instance = view.instance;
    if (instance?.currentRunId === dispatchId) {
      if (
        instance.state === "completed" ||
        instance.state === "failed" ||
        instance.state === "cancelled" ||
        instance.state === "paused"
      ) {
        return {
          jobId,
          runId: dispatchId,
          state: instance.state,
          ...(instance.lastError ? { error: instance.lastError } : {}),
        };
      }
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `${FEED_JOB_CODES.deadlineExceeded}: ${core.jobLabel} "${jobId}" dispatch did not settle within ${boundMs}ms at the pipeline host door.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/**
 * Issue #6715 — await one already-started feed dispatch's
 * outcome in its stamped residency. The dispatch id is the
 * identity: simultaneous dispatches each await their own run.
 */
export async function awaitFeedJobDispatchOutcome(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  dispatchId: string,
  residencyRaw?: string,
  deadlineMs?: number,
): Promise<FeedWorkflowDispatchOutcome> {
  void execution;
  void universal;
  return awaitJobDispatchOutcomeFor(
    execution,
    universal,
    deps,
    jobId,
    dispatchId,
    FEED_DISPATCH_CORE,
    residencyRaw,
    deadlineMs,
  );
}

/**
 * Issue #6796 — await one already-started pipeline dispatch's
 * outcome in its stamped residency. The pipeline twin of
 * awaitFeedJobDispatchOutcome.
 */
export async function awaitPipelineJobDispatchOutcome(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  dispatchId: string,
  residencyRaw?: string,
  deadlineMs?: number,
): Promise<PipelineWorkflowDispatchOutcome> {
  void execution;
  void universal;
  // Issue #6796 — a feed job delegates to the feed await
  // verbatim, like dispatchPipelineJob delegates to
  // dispatchFeedJob.
  if (buildFeedJobRegistry(envStrings(deps.env)).get(jobId)) {
    return awaitFeedJobDispatchOutcome(
      execution,
      universal,
      deps,
      jobId,
      dispatchId,
      residencyRaw,
      deadlineMs,
    );
  }
  return awaitJobDispatchOutcomeFor(
    execution,
    universal,
    deps,
    jobId,
    dispatchId,
    PIPELINE_DISPATCH_CORE,
    residencyRaw,
    deadlineMs,
  );
}

async function dispatchJobFor(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: FeedWorkflowDispatchOptions,
  core: PipelineDispatchCore,
): Promise<FeedWorkflowDispatchOutcome> {
  void execution;
  void universal;
  const { deadline } = dispatchBoundFor(execution, universal, deps, jobId, core);
  const started = await startJobDispatchFor(
    execution,
    universal,
    deps,
    jobId,
    opts,
    core,
    deadline,
  );
  return awaitJobDispatchOutcomeFor(
    execution,
    universal,
    deps,
    jobId,
    started.dispatchId,
    core,
    started.residency,
    deadline,
  );
}

/**
 * Issue #6715 — dispatch one feed operation to the configured
 * residency and await THAT dispatch's outcome. Workflow (R2)
 * is the default; host (R1) and in-memory (R3) are selected
 * by FEED_JOB_RESIDENCY, never by a code change.
 */
export async function dispatchFeedJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
): Promise<FeedWorkflowDispatchOutcome> {
  void execution;
  void universal;
  return dispatchJobFor(execution, universal, deps, jobId, opts, FEED_DISPATCH_CORE);
}

/**
 * Issue #6796 — dispatch one pipeline operation to the configured
 * residency and await THAT dispatch's outcome. The pipeline twin
 * of dispatchFeedJob: a feed job delegates to dispatchFeedJob
 * verbatim (feed behaviour unchanged); every other family resolves
 * PIPELINE_JOB_RESIDENCY (workflow/R2 by default).
 */
export async function dispatchPipelineJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
): Promise<PipelineWorkflowDispatchOutcome> {
  void execution;
  void universal;
  if (buildFeedJobRegistry(envStrings(deps.env)).get(jobId)) {
    return dispatchFeedJob(execution, universal, deps, jobId, opts);
  }
  return dispatchJobFor(execution, universal, deps, jobId, opts, PIPELINE_DISPATCH_CORE);
}

/**
 * Issue #4171 — dispatch one feed operation to workflow
 * residency and await THAT instance's outcome. The wait is
 * bounded by the feed execution + capture bounds; past them
 * the door refuses by name (the workflow run itself remains
 * bounded by the engine's own deadline). An errored instance
 * surfaces the engine's refusal text by name.
 */
export async function dispatchFeedJobWorkflow(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
): Promise<FeedWorkflowDispatchOutcome> {
  void execution;
  void universal;
  const { deadline } = dispatchBoundFor(execution, universal, deps, jobId, FEED_DISPATCH_CORE);
  const { instanceId } = await startFeedJobWorkflow(
    execution,
    universal,
    deps,
    jobId,
    opts,
    deadline,
  );
  return awaitFeedJobWorkflowOutcome(execution, universal, deps, jobId, instanceId, deadline);
}

/** One registered (job, node) schedule: the control plane's registerSchedules output. */
export interface PipelineScheduleSpec {
  jobId: string;
  nodePath: string;
  cron?: string;
  interval?: string;
}

/**
 * The Think task id one schedule declares under — the same id
 * the D1 unified-schedules row carries (#4351, #6503), so the
 * Worker tick's paused/deleted filter reads the same row the
 * Think declarations used to.
 */
export function pipelineScheduleTaskId(spec: PipelineScheduleSpec): string {
  return `${PIPELINE_TASK_ID_PREFIX}${spec.jobId}${spec.nodePath ? `:${spec.nodePath}` : ""}`;
}

/**
 * Issue #6796 — the pipeline's schedule specs, built from the
 * control plane's registerSchedules output over a recording
 * host. The one source both firers read: the Think declarations
 * used to consume it here, and the Worker-side tick
 * (fireDuePipelineSchedules) consumes it now that the tick
 * lives in the Worker, not the DO alarm.
 */
export async function collectPipelineScheduleSpecs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): Promise<PipelineScheduleSpec[]> {
  void execution;
  void universal;
  // A host without AGENT_DB has no D1 pipeline stores and
  // therefore nothing to schedule — absence is a state, not a
  // crash.
  if (!deps.env.AGENT_DB) {
    structuredLog.warn("job_pipeline.schedule_declarations_skipped_no_d1", {
      message: "[job-pipeline] AGENT_DB is not bound; no pipeline schedule declarations were made.",
    });
    return [];
  }
  const control = createScheduledAgentPipelineControl(
    execution,
    universal,
    deps,
    getServiceUserLogin(deps.env) ?? undefined,
  );
  await ensureScheduledAgentPipelineJobs(execution, universal, deps, control);
  const specs: PipelineScheduleSpec[] = [];
  const recordingHost: JobScheduleHost = {
    schedule: async (spec) => {
      specs.push(spec);
      return `think:${PIPELINE_TASK_ID_PREFIX}${spec.jobId}:${spec.nodePath || "root"}`;
    },
  };
  await control.registerSchedules(recordingHost);
  return specs;
}

/* ------------------------------------------------------------------ */
/* Worker-side pipeline operations (#6796)                             */
/*                                                                     */
/* The pipeline's control-plane verbs as ctx-taking module             */
/* functions — moved out of the ScheduledAgent DO methods so the       */
/* Worker-side dispatcher (src/supra/supraflo/doors/pipelineDispatcher.ts) runs     */
/* the same verbs over the same D1 stores without a DO stub. The       */
/* DO methods delegate to these (1-line calls); the verbs            */
/* themselves never touch agentCtx. Non-feed execution goes            */
/* through dispatchPipelineJob (workflow/R2 by default); feed jobs     */
/* keep dispatchFeedJob verbatim. Control-plane writes (pause /       */
/* cancel / configure / stop-stage) stay on the host control:          */
/* they are D1 writes, not executions, and have no residency.         */
/* ------------------------------------------------------------------ */

/** One settled pipeline run, the shape every run verb returns. */
export interface PipelineRunOutcome {
  jobId: string;
  runId: string;
  state: string;
  error?: string;
}

/**
 * Run one pipeline job now and settle it (#3535). A feed job
 * dispatches to the configured feed residency (workflow/R2 by
 * default; the feed execution bound covers the door legs). Any
 * other job dispatches through dispatchPipelineJob — workflow
 * residency (R2) by default, host/in-memory by
 * PIPELINE_JOB_RESIDENCY.
 */
export async function runPipelineJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts?: {
    userLogin?: string;
    trigger?: JobRunTrigger;
    /** Issue #6557 — the firing schedule payload's provenance. */
    provenance?: JobRunProvenance | null;
    /**
     * Issue #6682 — dispatch run inputs (universe/symbols/source/…),
     * bound by the one carrier into an ephemeral spec definition.
     * Absent ⇒ the job's own definition runs, as before.
     */
    runInputs?: Record<string, unknown>;
    /** #8436 — door-stamped run params for a non-feed plain run. */
    runParams?: Record<string, string>;
  },
): Promise<PipelineRunOutcome> {
  void execution;
  void universal;
  // Issue #3992 — a feed dispatch at this door is bounded:
  // ensure + dispatch + settle must complete within the feed
  // execution bound plus the capture bound for the terminal
  // writes. The engine's own race settles the run record
  // first in the ordinary hang; this bound covers the legs
  // outside it (definition ensure, door reads) so the caller
  // refuses by name instead of hanging until the async
  // executor's 90-minute backstop.
  const envStringsMap: Record<string, string> = {};
  for (const [key, value] of Object.entries(deps.env as unknown as Record<string, unknown>)) {
    if (typeof value === "string") envStringsMap[key] = value;
  }
  const isFeedJob = buildFeedJobRegistry(envStringsMap).get(jobId) !== undefined;
  const runDispatch = async (): Promise<PipelineRunOutcome> => {
    const control = createScheduledAgentPipelineControl(
      execution,
      universal,
      deps,
      opts?.userLogin,
    );
    await ensurePipelineJobs(execution, universal, deps, control);
    // Issue #7523 (one dispatch door) — a chain dispatched here
    // refreshes its definition from the stored stage definitions
    // first, exactly as runPipelineChain does, so the one door
    // runs every catalogue definition (chains included) and no
    // caller needs a second run verb to get a fresh chain.
    if (buildPipelineChainRegistry(envStrings(deps.env)).forId(jobId)) {
      await refreshPipelineChainDefinition(execution, universal, deps, control, jobId);
    }
    // Issue #6682 — the one run-input carrier: bound inputs define an
    // ephemeral per-run job through the same bind → build → define
    // sequence as the define route; the run then dispatches that
    // definition. A binder refusal propagates by name before any run.
    const carried = buildFeedRunInputDefinition(jobId, opts?.runInputs, opts?.userLogin);
    const dispatchJobId = carried ? carried.ephemeralJobId : jobId;
    if (carried) {
      await control.defineJob(carried.config);
    }
    // Issue #4767 — a Run-now records the dispatch trigger: an
    // explicit trigger from a caller that knows it (a copilot
    // dispatch passes "copilot"); otherwise the job's root
    // schedule decides — "triggered" for a scheduled job, "manual"
    // for an unscheduled one. Never a hardcoded "manual".
    const definition = await control.getDefinition(jobId);
    const trigger =
      opts?.trigger !== undefined
        ? normalizeJobRunTrigger(opts.trigger)
        : resolveRunNowTrigger(definition);
    // Issue #6557 — a scheduled firing passes the payload's provenance;
    // every other caller passes none and the run records nulls.
    // Issue #4171/#6715 — a feed job dispatches to the
    // configured residency (workflow/R2 by default; host/R1
    // and in-memory/R3 by FEED_JOB_RESIDENCY). Issue #6796 —
    // a non-feed job dispatches through dispatchPipelineJob
    // (workflow/R2 by default; host/R1 and in-memory/R3 by
    // PIPELINE_JOB_RESIDENCY).
    if (isFeedJob) {
      const outcome = await dispatchFeedJob(execution, universal, deps, dispatchJobId, {
        trigger,
        ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
        ...(opts?.provenance ? { provenance: opts.provenance } : {}),
        operation: "run",
      });
      return {
        jobId,
        runId: outcome.runId,
        state: outcome.state,
        ...(outcome.error ? { error: outcome.error } : {}),
      };
    }
    const outcome = await dispatchPipelineJob(execution, universal, deps, dispatchJobId, {
      trigger,
      ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
      ...(opts?.provenance ? { provenance: opts.provenance } : {}),
      ...(opts?.runParams ? { runParams: opts.runParams } : {}),
      operation: "run",
    });
    return {
      jobId,
      runId: outcome.runId,
      state: outcome.state,
      ...(outcome.error ? { error: outcome.error } : {}),
    };
  };
  if (!isFeedJob) return runDispatch();
  // #6799 — the resolved timeouts win when the operation resolved
  // the config.
  const timeouts = deps.feedJobConfig?.timeouts ?? resolveFeedJobTimeouts(envStringsMap);
  const doorBoundMs = timeouts.executionMs + timeouts.captureMs;
  try {
    return await withFeedDeadline(runDispatch(), doorBoundMs, FEED_JOB_CODES.deadlineExceeded);
  } catch (error) {
    if (error instanceof FeedJobTimeoutError) {
      throw new Error(
        `${FEED_JOB_CODES.deadlineExceeded}: feed job "${jobId}" dispatch did not settle within ${doorBoundMs}ms at the pipeline host door.`,
      );
    }
    throw error;
  }
}

/**
 * Issue #3121 #3310 — run one pipeline job stage now and settle
 * it; the scoped dispatch (scopePath = the stage's node path)
 * with the dispatching schedule id threaded, so the terminal run
 * record joins to the schedule and to the workflow instance.
 * Same door idiom as runPipelineJob: build control, ensure,
 * dispatch. The engine refuses a retired scope (fail-closed).
 */
export async function runPipelineStage(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts?: { nodePath?: string; userLogin?: string; scheduleId?: string; trigger?: JobRunTrigger },
): Promise<PipelineRunOutcome> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps, opts?.userLogin);
  await ensurePipelineJobs(execution, universal, deps, control);
  // Issue #4171/#6715 — a scoped feed dispatch executes in
  // the configured residency, like every feed run.
  if (isFeedPipelineJobId(execution, universal, deps, jobId)) {
    const outcome = await dispatchFeedJob(execution, universal, deps, jobId, {
      trigger: normalizeJobRunTrigger(opts?.trigger ?? "scheduled"),
      scopePath: opts?.nodePath ?? "",
      ...(opts?.scheduleId ? { scheduleId: opts.scheduleId } : {}),
      ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
      operation: "run",
    });
    return {
      jobId,
      runId: outcome.runId,
      state: outcome.state,
      ...(outcome.error ? { error: outcome.error } : {}),
    };
  }
  // Issue #6796 — a scoped non-feed dispatch executes in the
  // configured pipeline residency, like every non-feed run.
  const outcome = await dispatchPipelineJob(execution, universal, deps, jobId, {
    // Issue #4767 — the scoped run inherits the dispatch trigger
    // (Q5); the default caller is the schedule callback, so an
    // absent trigger means the schedule fired it. Widened to the
    // five modes: a Run-now of a stage passes "triggered".
    trigger: normalizeJobRunTrigger(opts?.trigger ?? "scheduled"),
    scopePath: opts?.nodePath ?? "",
    ...(opts?.scheduleId ? { scheduleId: opts.scheduleId } : {}),
    ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
    operation: "run",
  });
  return {
    jobId,
    runId: outcome.runId,
    state: outcome.state,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

/**
 * Reconfigure one pipeline job (#3530 scheduling-config): the
 * patch merges into the stored raw config through the engine's
 * configureJob — the schedule route's write path. Same door
 * idiom as every RPC here: build control, ensure, dispatch.
 */
export async function configurePipelineJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  patch: unknown,
): Promise<JobDefinition> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  return control.configureJob(jobId, patch);
}

/** Pause a running pipeline job (honored at the next step boundary). */
export async function pausePipelineJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<JobInstanceRecord> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  return control.pauseJob(jobId);
}

/** Resume a paused pipeline job from its persisted checkpoint. */
export async function resumePipelineJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts?: { userLogin?: string },
): Promise<PipelineRunOutcome> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps, opts?.userLogin);
  await ensurePipelineJobs(execution, universal, deps, control);
  // Issue #7523 (one dispatch door) — a chain resume refreshes its
  // definition from the stored stage definitions first, exactly as
  // runPipelineJob and the retired chain verbs do, so the uniform
  // verb never executes a stale composition.
  if (buildPipelineChainRegistry(envStrings(deps.env)).forId(jobId)) {
    await refreshPipelineChainDefinition(execution, universal, deps, control, jobId);
  }
  // Issue #4171/#6715 — a feed resume executes in the configured residency.
  if (isFeedPipelineJobId(execution, universal, deps, jobId)) {
    const outcome = await dispatchFeedJob(execution, universal, deps, jobId, {
      ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
      operation: "resume",
    });
    return {
      jobId,
      runId: outcome.runId,
      state: outcome.state,
      ...(outcome.error ? { error: outcome.error } : {}),
    };
  }
  // Issue #6796 — a non-feed resume executes in the configured
  // pipeline residency.
  const outcome = await dispatchPipelineJob(execution, universal, deps, jobId, {
    ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
    operation: "resume",
  });
  return {
    jobId,
    runId: outcome.runId,
    state: outcome.state,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

/** Cancel a pipeline job (terminal). */
export async function cancelPipelineJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<JobInstanceRecord> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  return control.cancelJob(jobId);
}

/** Retry a pipeline job's last run as a new run. */
export async function retryPipelineJob(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts?: { userLogin?: string },
): Promise<PipelineRunOutcome> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps, opts?.userLogin);
  await ensurePipelineJobs(execution, universal, deps, control);
  // Issue #7523 (one dispatch door) — a chain retry refreshes its
  // definition from the stored stage definitions first, exactly as
  // runPipelineJob and the retired chain verbs do, so the uniform
  // verb never executes a stale composition.
  if (buildPipelineChainRegistry(envStrings(deps.env)).forId(jobId)) {
    await refreshPipelineChainDefinition(execution, universal, deps, control, jobId);
  }
  // Issue #4171/#6715 — a feed retry executes in the configured residency.
  if (isFeedPipelineJobId(execution, universal, deps, jobId)) {
    const outcome = await dispatchFeedJob(execution, universal, deps, jobId, {
      ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
      operation: "retry",
    });
    return {
      jobId,
      runId: outcome.runId,
      state: outcome.state,
      ...(outcome.error ? { error: outcome.error } : {}),
    };
  }
  // Issue #6796 — a non-feed retry executes in the configured
  // pipeline residency.
  const outcome = await dispatchPipelineJob(execution, universal, deps, jobId, {
    ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
    operation: "retry",
  });
  return {
    jobId,
    runId: outcome.runId,
    state: outcome.state,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

/** The control plane's status view for one job. */
export async function getPipelineJobStatus(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<JobStatusView> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  return control.getJob(jobId);
}

/**
 * Issue #4359 — the Workflow Runs stage read: one batch call for the
 * page's engine job ids. Same projection as getPipelineJobStatus
 * (control.getJobStages), never a second stage-read mechanism. An
 * unknown id is skipped, never invented into a stage list.
 */
export async function getPipelineRunStages(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobIds: string[],
): Promise<Record<string, JobStagesRead>> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  // #7654 — ensure definitions like every sibling door; without
  // it getJobStages threw job_not_found before reading the D1
  // checkpoint and the ledger showed Stages (0).
  await ensurePipelineJobs(execution, universal, deps, control);
  const limit = resolveWorkflowRunsStageReadLimit({
    WORKFLOW_RUNS_STAGE_READ_LIMIT: (deps.env as unknown as Record<string, string | undefined>)
      .WORKFLOW_RUNS_STAGE_READ_LIMIT,
  });
  const out: Record<string, JobStagesRead> = {};
  for (const jobId of [...new Set(jobIds)].slice(0, limit)) {
    try {
      const read = await control.getJobStages(jobId);
      // Issue #7654 — detail Stages (0) fix: when the checkpoint
      // carries no stage views, historical stages read from
      // job_stage_events for the checkpoint run — recorded
      // stages, never invented.
      if (read.stages.length === 0 && read.checkpointRunId) {
        const events = await listStageEvents(
          execution,
          universal,
          deps,
          read.checkpointRunId,
        ).catch(() => []);
        const byStage = new Map<string, (typeof events)[number]>();
        for (const event of events) byStage.set(event.stageId, event);
        read.stages = [...byStage.values()].map((event) => ({
          stageId: event.stageId,
          nodePath: event.stageId.replace(/^job:/, ""),
          kind: null,
          startedAt: event.startedAt,
          endedAt: event.endedAt,
          durationMs:
            event.startedAt && event.endedAt
              ? Date.parse(event.endedAt) - Date.parse(event.startedAt)
              : null,
          resultRef: event.detail,
          checkpointRunId: read.checkpointRunId,
          checkpointKind: read.checkpointKind,
          units: [
            {
              unitId: event.unitId ?? event.stageId,
              status: (event.action === "failed" ? "failed" : "completed") as never,
              attempt: 1,
              ...(event.startedAt ? { startedAt: event.startedAt } : {}),
              ...(event.endedAt ? { endedAt: event.endedAt } : {}),
              ...(event.detail ? { resultRef: event.detail } : {}),
            },
          ],
        }));
      }
      out[jobId] = read;
    } catch {
      // Not an engine job (no definition on this host): no entry.
    }
  }
  return out;
}

/**
 * Issue #4360 — persist one stage publication durably. The queue
 * consumer calls this once per `job.stage.*` envelope; the store's
 * dedup makes a re-delivery a no-op rather than a second row.
 */
export async function recordStageEvent(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  event: JobStageEventRecord,
): Promise<boolean> {
  void execution;
  void universal;
  const store = createScheduledAgentStageEventStore(execution, universal, deps);
  // #6101 step 7: null when AGENT_DB is unbound — nothing is
  // recorded anywhere, so the persist honestly reports false.
  if (!store) return false;
  return store.record(event);
}

/** Issue #4360 — a run's recorded stage events, in recorded order. */
export async function listStageEvents(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  runId: string,
): Promise<JobStageEventRecord[]> {
  void execution;
  void universal;
  const store = createScheduledAgentStageEventStore(execution, universal, deps);
  // #6101 step 7: null when AGENT_DB is unbound — unbound means no
  // stage rows exist anywhere, so the list is honestly empty.
  if (!store) return [];
  return store.listByRun(runId);
}

/**
 * Issue #4362 — drive one stage of one stock (engine) run from the
 * stock surface: run / rerun / stop / resume / cancel, addressed by the
 * same stage vocabulary the status read uses (stage id, kind, or node
 * path). The engine's own control-plane methods do the work; an unknown
 * job or stage refuses by name with the stages that exist, and a
 * terminal stage refuses with its current state — never a silent no-op.
 */
export async function controlPipelineStage(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  stage: string,
  operation: "run" | "rerun" | "stop" | "resume" | "cancel",
  opts?: { userLogin?: string },
): Promise<{
  jobId: string;
  stageId: string;
  nodePath: string;
  operation: string;
  state: string;
  runId: string | null;
}> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps, opts?.userLogin);
  const view = await control.getJob(jobId);
  const report = buildJobStatusReport(jobId, view);
  const resolved = resolveSubJob(report, stage);
  if (!resolved.ok) throw new Error(resolved.reason);
  const nodePath = resolved.subJob.nodePath;
  const stageId = resolved.subJob.stageId;
  // Issue #4171/#6715 — feed stage execution (run / re-run /
  // resume) dispatches to the configured residency;
  // stop/cancel stay control plane writes on this host.
  if (
    isFeedPipelineJobId(execution, universal, deps, jobId) &&
    (operation === "run" || operation === "rerun" || operation === "resume")
  ) {
    const outcome = await dispatchFeedJob(execution, universal, deps, jobId, {
      ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
      operation:
        operation === "run" ? "runStage" : operation === "rerun" ? "rerunStage" : "resumeStage",
      nodePath,
    });
    return {
      jobId,
      stageId,
      nodePath,
      operation,
      state: outcome.state,
      runId: outcome.runId ?? null,
    };
  }
  // Issue #6796 — a non-feed stage execution dispatches to the
  // configured pipeline residency, like the feed branch above.
  if (operation === "run" || operation === "rerun" || operation === "resume") {
    const outcome = await dispatchPipelineJob(execution, universal, deps, jobId, {
      ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
      operation:
        operation === "run" ? "runStage" : operation === "rerun" ? "rerunStage" : "resumeStage",
      nodePath,
    });
    return {
      jobId,
      stageId,
      nodePath,
      operation,
      state: outcome.state,
      runId: outcome.runId ?? null,
    };
  }
  const next =
    operation === "stop"
      ? await control.stopStage(jobId, nodePath)
      : await control.cancelStage(jobId, nodePath);
  return {
    jobId,
    stageId,
    nodePath,
    operation,
    state: next.state,
    runId: next.currentRunId ?? null,
  };
}

/**
 * Issue #4467 — replay a past run: a NEW run of the definition version
 * the original executed, with the original's trigger. The engine's own
 * `replayRun` does the work; this is the host seam behind the door, and
 * it shares `createScheduledAgentPipelineControl` with every other
 * control verb, so the operator identity and store residency are the
 * same as stage control.
 *
 * Issue #6400 — the SAME seam, narrowed to one stage by `opts.stage`
 * (the engine's `replayStage`): that stage's own work becomes its own new
 * run. The stage is addressed by its stage id (`job:2` — the id the runs
 * view and the stage tools show) or by the node path itself. Both are
 * self-describing, so neither is resolved against TODAY's definition
 * vocabulary: the replay executes the RECORDED version's tree, and a
 * name resolved against a newer tree could point at a different stage.
 */
export async function replayPipelineRun(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  runId: string,
  opts?: { userLogin?: string; stage?: string },
): Promise<{
  jobId: string;
  replayedRunId: string;
  runId: string;
  state: string;
  stage?: string;
}> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps, opts?.userLogin);
  const nodePath =
    opts?.stage && isJobStageId(opts.stage) ? jobStageNodePath(opts.stage) : opts?.stage;
  // Issue #4171/#6715 — a feed replay executes in the configured residency.
  if (isFeedPipelineJobId(execution, universal, deps, jobId)) {
    const outcome = await dispatchFeedJob(execution, universal, deps, jobId, {
      ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
      operation: nodePath ? "replayStage" : "replayRun",
      replayRunId: runId,
      ...(nodePath ? { nodePath } : {}),
    });
    return {
      jobId,
      replayedRunId: runId,
      runId: outcome.runId,
      state: outcome.state,
      ...(opts?.stage ? { stage: opts.stage } : {}),
    };
  }
  // Issue #6796 — a non-feed replay executes in the configured
  // pipeline residency.
  const outcome = await dispatchPipelineJob(execution, universal, deps, jobId, {
    ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
    operation: nodePath ? "replayStage" : "replayRun",
    replayRunId: runId,
    ...(nodePath ? { nodePath } : {}),
  });
  return {
    jobId,
    replayedRunId: runId,
    runId: outcome.runId,
    state: outcome.state,
    ...(opts?.stage ? { stage: opts.stage } : {}),
  };
}

/**
 * Issue #4363 — set a job's execution mode for its NEXT run. The mode is
 * fixed at start, so a live run refuses by name with the next-run-only
 * rule; a terminal/idle job takes the new mode and the next dispatch uses
 * it (the definition is versioned, so the change is a new version).
 */
export async function setPipelineJobExecutionMode(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  mode: unknown,
): Promise<{ jobId: string; executionMode: Record<string, string>; appliedTo: "next-run" }> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  const view = await control.getJob(jobId);
  const state = view.instance?.state ?? "idle";
  if (state === "running" || state === "queued" || state === "paused") {
    throw new Error(
      `Job "${jobId}" is ${state} — the execution mode is fixed at start and cannot change mid-run. Next-run-only: stop or cancel this run, set the mode, then start a new run.`,
    );
  }
  const resolved = resolveExecutionMode(mode);
  assertExecutionModeSupported(resolved);
  // Issue #4773 — the patch must land on the root node: the engine
  // resolves the job-level mode from root.executionMode only, so a
  // top-level executionMode was never read and the set silently did
  // nothing (the tool still reported appliedTo: "next-run").
  await control.configureJob(jobId, { root: { executionMode: resolved } });
  return {
    jobId,
    executionMode: resolved as unknown as Record<string, string>,
    appliedTo: "next-run",
  };
}

/**
 * Issue #4366 — define an engine job from the externalized definition
 * spec. The spec is validated on load (the catalogue's own resolver),
 * so an invalid definition refuses here, before any schedule can point
 * at it. The resolved definition is versioned by the engine as usual.
 */
export async function definePipelineJobFromSpec(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  specId: string,
  jobId: string,
  opts?: {
    userLogin?: string;
    params?: Record<string, unknown>;
    /** Issue #4466 — per-stage values the flow collected, keyed by stage kind. */
    stageParams?: Record<string, Record<string, unknown>>;
    stageModes?: Record<string, Partial<import("../../../data/jobPipelinePorts").JobExecutionMode>>;
    /** Issue #4479 — per-stage cadence: minutes or a cron expression. */
    stageSchedules?: Record<string, { intervalMinutes?: number; cron?: string }>;
    /** Issue #4775 S1 — per-stage per-unit deadline, in milliseconds. */
    stageTimeouts?: Record<string, number>;
    /** Issue #4781 S2 — per-stage fan-out cap. */
    stageMaxParallel?: Record<string, number>;
    /** Issue #4781 S2 — per-stage retry bucket. */
    stageRetryBuckets?: Record<string, import("../ports/stageRunnerPorts").StageRetryBucket>;
    /** Issue #4781 S2 — per-stage processing overrides (checkpoint interval; #6755 shard keys). */
    stageProcessing?: Record<string, { checkpointEverySteps?: number; shards?: string[] }>;
  },
): Promise<{ jobId: string; name: string; version: number; stages: number }> {
  void execution;
  void universal;
  const spec = jobDefinitionSpec(specId);
  const id = typeof jobId === "string" ? jobId.trim() : "";
  if (!id) {
    throw new Error(
      `Defining the "${specId}" job requires a job id — none was supplied, and one is never invented.`,
    );
  }
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  const ownerLogin =
    typeof opts?.userLogin === "string" && opts.userLogin.trim()
      ? opts.userLogin.trim()
      : undefined;
  // The flow's parameter values are validated and bound to the family's
  // run parameters (universe → shards for the screener); a missing or
  // undeclared parameter refuses here, before the definition exists.
  const runParams = bindJobDefinitionParams(spec, opts?.params ?? {}, ownerLogin);
  // Issue #4466 — per-stage parameters and mode overrides, validated
  // against the spec before the definition exists.
  const perStage = bindStageOverrides(spec, {
    stageParams: opts?.stageParams,
    stageModes: opts?.stageModes,
    stageSchedules: opts?.stageSchedules,
    stageTimeouts: opts?.stageTimeouts,
    stageMaxParallel: opts?.stageMaxParallel,
    stageRetryBuckets: opts?.stageRetryBuckets,
    stageProcessing: opts?.stageProcessing,
  });
  const definition = await control.defineJob(buildJobConfigFromSpec(spec, id, runParams, perStage));
  return {
    jobId: definition.jobId,
    name: definition.name,
    version: definition.version,
    stages: addressableStages(spec).length,
  };
}

/** Every pipeline job definition this host manages. */
export async function listPipelineJobs(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): Promise<JobDefinition[]> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  return control.listJobs();
}

/** One feed job's merged surface status (dataset + pipeline). */
export async function getFeedJobSurfaceStatus(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<FeedJobSurfaceView> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  const entry = FEED_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
  if (!entry) {
    throw new Error(
      `FEED_JOB_NOT_FOUND: no feed job with id "${jobId}" exists in the feed catalog.`,
    );
  }
  const envStringsMap: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(deps.env as unknown as Record<string, unknown>)) {
    if (typeof value === "string") envStringsMap[key] = value;
  }
  return buildFeedJobSurfaceView({
    entry,
    datasetStore: createFeedDatasetAdapter(deps.env),
    registry: buildFeedJobRegistry(envStringsMap),
    pipeline: await control.getJob(jobId),
    nowMs: Date.now(),
  });
}

/** Every feed job's merged surface status, in catalog order. */
export async function listFeedJobSurfaceStatuses(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): Promise<FeedJobSurfaceView[]> {
  void execution;
  void universal;
  const views: FeedJobSurfaceView[] = [];
  for (const jobId of pipelineJobIds()) {
    views.push(await getFeedJobSurfaceStatus(execution, universal, deps, jobId));
  }
  return views;
}

/** One enrich job's merged surface status (dataset + pipeline, #3536). */
export async function getEnrichJobSurfaceStatus(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<EnrichJobSurfaceView> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  const entry = ENRICH_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
  if (!entry) {
    throw new Error(
      `ENRICH_JOB_NOT_FOUND: no enrich job with id "${jobId}" exists in the enrich catalog.`,
    );
  }
  const envStringsMap: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(deps.env as unknown as Record<string, unknown>)) {
    if (typeof value === "string") envStringsMap[key] = value;
  }
  return buildEnrichJobSurfaceView({
    entry,
    enrichedStore: createEnrichedDatasetAdapter(deps.env),
    registry: buildEnrichJobRegistry(envStringsMap),
    pipeline: await control.getJob(jobId),
    nowMs: Date.now(),
  });
}

/** Every enrich job's merged surface status, in catalog order (#3536). */
export async function listEnrichJobSurfaceStatuses(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): Promise<EnrichJobSurfaceView[]> {
  void execution;
  void universal;
  const views: EnrichJobSurfaceView[] = [];
  for (const jobId of pipelineEnrichJobIds()) {
    views.push(await getEnrichJobSurfaceStatus(execution, universal, deps, jobId));
  }
  return views;
}

/** One analyze job's merged surface status (dataset + pipeline, #3537). */
export async function getAnalyzeJobSurfaceStatus(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<AnalyzeJobSurfaceView> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  const entry = ANALYZE_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
  if (!entry) {
    throw new Error(
      `ANALYZE_JOB_NOT_FOUND: no analyze job with id "${jobId}" exists in the analyze catalog.`,
    );
  }
  const envStringsMap: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(deps.env as unknown as Record<string, unknown>)) {
    if (typeof value === "string") envStringsMap[key] = value;
  }
  return buildAnalyzeJobSurfaceView({
    entry,
    analyzedStore: createAnalyzedDatasetPorts(deps.env),
    registry: buildAnalyzeJobRegistry(envStringsMap),
    pipeline: await control.getJob(jobId),
    nowMs: Date.now(),
  });
}

/** Every analyze job's merged surface status, in catalog order (#3537). */
export async function listAnalyzeJobSurfaceStatuses(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): Promise<AnalyzeJobSurfaceView[]> {
  void execution;
  void universal;
  const views: AnalyzeJobSurfaceView[] = [];
  for (const jobId of pipelineAnalyzeJobIds()) {
    views.push(await getAnalyzeJobSurfaceStatus(execution, universal, deps, jobId));
  }
  return views;
}

/** One generate job's merged surface status (dataset + pipeline, #3538). */
export async function getGenerateJobSurfaceStatus(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<GenerateJobSurfaceView> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  const entry = GENERATE_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
  if (!entry) {
    throw new Error(
      `GENERATE_JOB_NOT_FOUND: no generate job with id "${jobId}" exists in the generate catalog.`,
    );
  }
  const envStringsMap: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(deps.env as unknown as Record<string, unknown>)) {
    if (typeof value === "string") envStringsMap[key] = value;
  }
  return buildGenerateJobSurfaceView({
    entry,
    generatedStore: createGeneratedDatasetPorts(deps.env),
    registry: buildGenerateJobRegistry(envStringsMap),
    pipeline: await control.getJob(jobId),
    nowMs: Date.now(),
  });
}

/** Every generate job's merged surface status, in catalog order (#3538). */
export async function listGenerateJobSurfaceStatuses(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): Promise<GenerateJobSurfaceView[]> {
  void execution;
  void universal;
  const views: GenerateJobSurfaceView[] = [];
  for (const jobId of pipelineGenerateJobIds()) {
    views.push(await getGenerateJobSurfaceStatus(execution, universal, deps, jobId));
  }
  return views;
}

/** One deliver job's merged surface status (dataset + pipeline, #3539). */
export async function getDeliverJobSurfaceStatus(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<DeliverJobSurfaceView> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  const entry = DELIVER_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
  if (!entry) {
    throw new Error(
      `DELIVER_JOB_NOT_FOUND: no deliver job with id "${jobId}" exists in the deliver catalog.`,
    );
  }
  const envStringsMap: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(deps.env as unknown as Record<string, unknown>)) {
    if (typeof value === "string") envStringsMap[key] = value;
  }
  return buildDeliverJobSurfaceView({
    entry,
    deliveryStore: createDeliveryDatasetPorts(deps.env),
    // #7885 — same SupraSet `pub` resolution as the ensure path.
    registry: buildDeliverJobRegistry(envStringsMap, await readDeliverJobSettings(deps.env)),
    pipeline: await control.getJob(jobId),
    nowMs: Date.now(),
  });
}

/** Every deliver job's merged surface status, in catalog order (#3539). */
export async function listDeliverJobSurfaceStatuses(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): Promise<DeliverJobSurfaceView[]> {
  void execution;
  void universal;
  const views: DeliverJobSurfaceView[] = [];
  for (const jobId of pipelineDeliverJobIds()) {
    views.push(await getDeliverJobSurfaceStatus(execution, universal, deps, jobId));
  }
  return views;
}

/** One pipeline chain's end-to-end surface status (#3540): per-stage states + the frontier, one query. */
export async function getPipelineChainSurfaceStatus(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
): Promise<PipelineChainSurfaceView> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  return buildScheduledAgentChainSurfaceView(execution, universal, deps, control, jobId);
}

/** Every pipeline chain's end-to-end surface status, in catalog order (#3540). */
export async function listPipelineChainSurfaceStatuses(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
): Promise<PipelineChainSurfaceView[]> {
  void execution;
  void universal;
  const views: PipelineChainSurfaceView[] = [];
  for (const jobId of pipelineChainJobIds()) {
    views.push(await getPipelineChainSurfaceStatus(execution, universal, deps, jobId));
  }
  return views;
}

/**
 * Run one pipeline chain end-to-end (#3540). The chain's
 * definition is refreshed from the stage jobs' stored
 * definitions first, so a stage reconfigured through the
 * control plane is what the chain runs.
 */
export async function runPipelineChain(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts?: { userLogin?: string; trigger?: JobRunTrigger },
): Promise<PipelineRunOutcome> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps, opts?.userLogin);
  await ensurePipelineJobs(execution, universal, deps, control);
  await refreshPipelineChainDefinition(execution, universal, deps, control, jobId);
  // Issue #4767 — same Run-now rule as runPipelineJob, read
  // after the chain definition refresh so the schedule check
  // sees the refreshed definition.
  const definition = await control.getDefinition(jobId);
  const trigger =
    opts?.trigger !== undefined
      ? normalizeJobRunTrigger(opts.trigger)
      : resolveRunNowTrigger(definition);
  // Issue #6796 — a chain is a non-feed job: it dispatches
  // through dispatchPipelineJob (workflow/R2 by default).
  const outcome = await dispatchPipelineJob(execution, universal, deps, jobId, {
    trigger,
    ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
    operation: "run",
  });
  return {
    jobId,
    runId: outcome.runId,
    state: outcome.state,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

/** Resume a paused pipeline chain from its persisted checkpoint (#3540). */
export async function resumePipelineChain(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts?: { userLogin?: string },
): Promise<PipelineRunOutcome> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps, opts?.userLogin);
  await ensurePipelineJobs(execution, universal, deps, control);
  await refreshPipelineChainDefinition(execution, universal, deps, control, jobId);
  // Issue #6796 — a chain resume dispatches through
  // dispatchPipelineJob (workflow/R2 by default).
  const outcome = await dispatchPipelineJob(execution, universal, deps, jobId, {
    ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
    operation: "resume",
  });
  return {
    jobId,
    runId: outcome.runId,
    state: outcome.state,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

/** Retry a pipeline chain's last run as a new run (#3540). */
export async function retryPipelineChain(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  opts?: { userLogin?: string },
): Promise<PipelineRunOutcome> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps, opts?.userLogin);
  await ensurePipelineJobs(execution, universal, deps, control);
  await refreshPipelineChainDefinition(execution, universal, deps, control, jobId);
  // Issue #6796 — a chain retry dispatches through
  // dispatchPipelineJob (workflow/R2 by default).
  const outcome = await dispatchPipelineJob(execution, universal, deps, jobId, {
    ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
    operation: "retry",
  });
  return {
    jobId,
    runId: outcome.runId,
    state: outcome.state,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

/** Stop (pause) one stage of a pipeline chain's run — resumable, never a failure (#3540). */
export async function stopPipelineChainStage(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  stage: string,
): Promise<JobInstanceRecord> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  return control.stopStage(
    jobId,
    pipelineChainStageNodePath(execution, universal, deps, jobId, stage),
  );
}

/** Resume the stopped stage of a pipeline chain's run from its checkpoint (#3540). */
export async function resumePipelineChainStage(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  stage: string,
  opts?: { userLogin?: string },
): Promise<PipelineRunOutcome> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps, opts?.userLogin);
  await ensurePipelineJobs(execution, universal, deps, control);
  // Issue #6796 — a chain stage resume is an execution: it
  // dispatches through dispatchPipelineJob (workflow/R2 by
  // default).
  const outcome = await dispatchPipelineJob(execution, universal, deps, jobId, {
    ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
    operation: "resumeStage",
    nodePath: pipelineChainStageNodePath(execution, universal, deps, jobId, stage),
  });
  return {
    jobId,
    runId: outcome.runId,
    state: outcome.state,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

/** Cancel one stage of a pipeline chain's run — terminal for that stage; its downstream never proceeds (#3540). */
export async function cancelPipelineChainStage(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId: string,
  stage: string,
): Promise<JobInstanceRecord> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  await ensurePipelineJobs(execution, universal, deps, control);
  return control.cancelStage(
    jobId,
    pipelineChainStageNodePath(execution, universal, deps, jobId, stage),
  );
}

/* ------------------------------------------------------------------ */
/* Queue-completion intake (the consumer's route into this host)       */
/* ------------------------------------------------------------------ */

export interface PipelineCompletionNote {
  jobId: string;
  runId: string;
  state: string;
  artifactKeys: string[];
  at: string;
}

const COMPLETIONS_KEY = "pipelineCompletions";
export const PIPELINE_COMPLETIONS_CAP = 100;

/**
 * Record one queue-routed completion on the host (the
 * JOB_PIPELINE_EVENTS consumer's first handler lands here):
 * the latest dataset references per job, capped, newest first —
 * the subscription surface downstream stages (J3 enrich) read
 * their upstream's persisted hand-off from.
 */
export async function recordPipelineCompletion(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  note: PipelineCompletionNote,
): Promise<void> {
  void execution;
  void universal;
  // Issue #6796 — the completion log lives in the host DO's
  // storage. A Worker-side context has none: the Worker intake
  // never calls this (it fires the hand-offs directly), so a
  // call without an agent context refuses by name instead of
  // crashing on an absent store.
  if (!deps.agentCtx) {
    throw new Error(
      "pipeline_completions_unavailable: the pipeline completion log lives in the ScheduledAgent DO storage; this Worker-side context has no agent context, so the completion was not recorded.",
    );
  }
  const stored = (await deps.agentCtx.storage.get<PipelineCompletionNote[]>(COMPLETIONS_KEY)) ?? [];
  stored.unshift(note);
  await deps.agentCtx.storage.put(COMPLETIONS_KEY, stored.slice(0, PIPELINE_COMPLETIONS_CAP));
}

/** The recorded completions, newest first (optionally per job). */
export async function listPipelineCompletions(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  jobId?: string,
): Promise<PipelineCompletionNote[]> {
  void execution;
  void universal;
  // Issue #6796 — see recordPipelineCompletion: no agent
  // context, no DO-storage log to read.
  if (!deps.agentCtx) {
    throw new Error(
      "pipeline_completions_unavailable: the pipeline completion log lives in the ScheduledAgent DO storage; this Worker-side context has no agent context, so no completions can be listed.",
    );
  }
  const stored = (await deps.agentCtx.storage.get<PipelineCompletionNote[]>(COMPLETIONS_KEY)) ?? [];
  return jobId ? stored.filter((n) => n.jobId === jobId) : stored;
}

/** The pipeline job ids this host manages (the catalog order). */
export function pipelineJobIds(): string[] {
  return FEED_PIPELINE_CATALOG.map((e) => e.jobId);
}

/** The enrich job ids this host manages (the catalog order, #3536). */
export function pipelineEnrichJobIds(): string[] {
  return ENRICH_PIPELINE_CATALOG.map((e) => e.jobId);
}

/** The analyze job ids this host manages (the catalog order, #3537). */
export function pipelineAnalyzeJobIds(): string[] {
  return ANALYZE_PIPELINE_CATALOG.map((e) => e.jobId);
}

/** The generate job ids this host manages (the catalog order, #3538). */
export function pipelineGenerateJobIds(): string[] {
  return GENERATE_PIPELINE_CATALOG.map((e) => e.jobId);
}

/** The deliver job ids this host manages (the catalog order, #3539). */
export function pipelineDeliverJobIds(): string[] {
  return DELIVER_PIPELINE_CATALOG.map((e) => e.jobId);
}

/** The composed pipeline chain ids this host manages (the catalog order, #3540). */
export function pipelineChainJobIds(): string[] {
  return CHAIN_PIPELINE_CATALOG.map((e) => e.jobId);
}

/**
 * The feed → enrich hand-off (#3536): the enrich stage is the
 * CONSUMER of the feed stage — when a feed job's completion is
 * recorded (its queue publication, routed here by the
 * JOB_PIPELINE_EVENTS consumer), the enrich job consuming that
 * feed job is dispatched on the same control plane, with the
 * service identity (a scheduled firing's identity). The enrich
 * job reads the feed run's PERSISTED dataset — the completion
 * note is the trigger, never the data channel.
 *
 * Best-effort at this boundary, like a scheduled firing: the
 * note is already recorded (the recording never depends on this
 * dispatch), a failure is logged with its code, and the enrich
 * run's own records are its failure surface. An enrich job's
 * own completion maps to no consumer (no cascade); a
 * non-completed feed state dispatches nothing.
 */
export async function dispatchEnrichAfterFeedCompletion(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  note: PipelineCompletionNote,
): Promise<void> {
  void execution;
  void universal;
  if (note.state !== "completed") return;
  const enrichDef = buildEnrichJobRegistry(envStrings(deps.env)).forFeedJob(note.jobId);
  if (!enrichDef) return;
  try {
    // Issue #6796 — the hand-off rides the widened scheduled
    // dispatch: the consumer starts on R2 by default (the
    // workflow firing returns null once started); a host
    // residency returns a dispatch whose completion settles in
    // the background, as before.
    const dispatch = await dispatchScheduledPipelineJob(
      execution,
      universal,
      deps,
      enrichDef.id,
      "",
    );
    if (dispatch?.completion) {
      void dispatch.completion.catch(() => undefined);
    }
  } catch (err) {
    structuredLog.warn("enrich_dispatch_after_feed_completion_failed", {
      message: `[job-pipeline] enrich dispatch after feed completion failed for "${enrichDef.id}" (feed job "${note.jobId}"): ${err instanceof Error ? err.message : String(err)}`,
      feedJobId: note.jobId,
      enrichJobId: enrichDef.id,
    });
  }
}

/**
 * The enrich → analyze hand-off (#3537): the analyze stage is
 * the CONSUMER of the enrich stage — when an enrich job's
 * completion is recorded (its queue publication, routed here
 * by the JOB_PIPELINE_EVENTS consumer alongside the feed
 * hand-off), the analyze job consuming that enrich job is
 * dispatched on the same control plane, with the service
 * identity. The analyze job reads the enrich run's PERSISTED
 * dataset — the completion note is the trigger, never the
 * data channel.
 *
 * Best-effort at this boundary, exactly like the feed hand-off:
 * the note is already recorded, a failure is logged with its
 * code, and the analyze run's own records are its failure
 * surface. An analyze job's own completion maps to the generate
 * hand-off below (dispatchGenerateAfterAnalyzeCompletion), and
 * a non-completed enrich state dispatches nothing.
 */
export async function dispatchAnalyzeAfterEnrichCompletion(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  note: PipelineCompletionNote,
): Promise<void> {
  void execution;
  void universal;
  if (note.state !== "completed") return;
  const analyzeDef = buildAnalyzeJobRegistry(envStrings(deps.env)).forEnrichJob(note.jobId);
  if (!analyzeDef) return;
  try {
    // Issue #6796 — the hand-off rides the widened scheduled
    // dispatch (R2 by default; see dispatchEnrichAfterFeedCompletion).
    const dispatch = await dispatchScheduledPipelineJob(
      execution,
      universal,
      deps,
      analyzeDef.id,
      "",
    );
    if (dispatch?.completion) {
      void dispatch.completion.catch(() => undefined);
    }
  } catch (err) {
    structuredLog.warn("analyze_dispatch_after_enrich_completion_failed", {
      message: `[job-pipeline] analyze dispatch after enrich completion failed for "${analyzeDef.id}" (enrich job "${note.jobId}"): ${err instanceof Error ? err.message : String(err)}`,
      enrichJobId: note.jobId,
      analyzeJobId: analyzeDef.id,
    });
  }
}

/**
 * The analyze → generate hand-off (#3538): the generate stage
 * is the CONSUMER of the analyze stage — when an analyze job's
 * completion is recorded (its queue publication, routed here
 * by the JOB_PIPELINE_EVENTS consumer alongside the earlier
 * hand-offs), the generate job consuming that analyze job is
 * dispatched on the same control plane, with the service
 * identity. The generate job reads the analyze run's PERSISTED
 * dataset — the completion note is the trigger, never the
 * data channel.
 *
 * Best-effort at this boundary, exactly like the earlier
 * hand-offs: the note is already recorded, a failure is logged
 * with its code, and the generate run's own records are its
 * failure surface. A generate job's own completion maps to
 * the deliver hand-off below (dispatchDeliverAfterGenerateCompletion),
 * and a non-completed analyze state dispatches nothing.
 */
export async function dispatchGenerateAfterAnalyzeCompletion(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  note: PipelineCompletionNote,
): Promise<void> {
  void execution;
  void universal;
  if (note.state !== "completed") return;
  const generateDef = buildGenerateJobRegistry(envStrings(deps.env)).forAnalyzeJob(note.jobId);
  if (!generateDef) return;
  try {
    // Issue #6796 — the hand-off rides the widened scheduled
    // dispatch (R2 by default; see dispatchEnrichAfterFeedCompletion).
    const dispatch = await dispatchScheduledPipelineJob(
      execution,
      universal,
      deps,
      generateDef.id,
      "",
    );
    if (dispatch?.completion) {
      void dispatch.completion.catch(() => undefined);
    }
  } catch (err) {
    structuredLog.warn("generate_dispatch_after_analyze_completion_failed", {
      message: `[job-pipeline] generate dispatch after analyze completion failed for "${generateDef.id}" (analyze job "${note.jobId}"): ${err instanceof Error ? err.message : String(err)}`,
      analyzeJobId: note.jobId,
      generateJobId: generateDef.id,
    });
  }
}

/**
 * The generate → deliver hand-off (#3539): the deliver stage
 * is the CONSUMER of the generate stage — when a generate
 * job's completion is recorded (its queue publication, routed
 * here by the JOB_PIPELINE_EVENTS consumer alongside the
 * earlier hand-offs), the deliver job consuming that generate
 * job is dispatched on the same control plane, with the
 * service identity. The deliver job reads the generate run's
 * PERSISTED dataset — the completion note is the trigger,
 * never the data channel.
 *
 * Best-effort at this boundary, exactly like the earlier
 * hand-offs: the note is already recorded, a failure is logged
 * with its code, and the deliver run's own records are its
 * failure surface. Deliver is the END OF THE CHAIN: a deliver
 * job's own completion maps to no consumer, and a
 * non-completed generate state dispatches nothing.
 */
export async function dispatchDeliverAfterGenerateCompletion(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  note: PipelineCompletionNote,
): Promise<void> {
  void execution;
  void universal;
  if (note.state !== "completed") return;
  const deliverDef = buildDeliverJobRegistry(envStrings(deps.env)).forGenerateJob(note.jobId);
  if (!deliverDef) return;
  try {
    // Issue #6796 — the hand-off rides the widened scheduled
    // dispatch (R2 by default; see dispatchEnrichAfterFeedCompletion).
    const dispatch = await dispatchScheduledPipelineJob(
      execution,
      universal,
      deps,
      deliverDef.id,
      "",
    );
    if (dispatch?.completion) {
      void dispatch.completion.catch(() => undefined);
    }
  } catch (err) {
    structuredLog.warn("deliver_dispatch_after_generate_completion_failed", {
      message: `[job-pipeline] deliver dispatch after generate completion failed for "${deliverDef.id}" (generate job "${note.jobId}"): ${err instanceof Error ? err.message : String(err)}`,
      generateJobId: note.jobId,
      deliverJobId: deliverDef.id,
    });
  }
}

/**
 * Issue #6796 — the queue consumer's intake as a module
 * function: record one routed completion, then the stage
 * hand-offs (feed → enrich → analyze → generate → deliver,
 * best-effort; the recording never depends on a dispatch).
 * The DO-storage completion log is written only when a DO
 * context exists: a Worker-side context has no DO storage, so
 * the Worker intake (queue.ts) skips the log and still fires
 * the hand-offs. Deliver is the end of the chain: its
 * completions dispatch nothing.
 */
export async function handlePipelineCompletion(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  note: PipelineCompletionNote,
): Promise<void> {
  void execution;
  void universal;
  if (deps.agentCtx) {
    await recordPipelineCompletion(execution, universal, deps, note);
  }
  await dispatchEnrichAfterFeedCompletion(execution, universal, deps, note);
  await dispatchAnalyzeAfterEnrichCompletion(execution, universal, deps, note);
  await dispatchGenerateAfterAnalyzeCompletion(execution, universal, deps, note);
  await dispatchDeliverAfterGenerateCompletion(execution, universal, deps, note);
}

/**
 * Issue #4425 — fire the owner-defined completion triggers this terminal
 * event matches.
 *
 * Distinct from the four fixed data-pipeline dispatches above: those are
 * the feed pipeline's own wiring (feed → enrich → analyze → generate →
 * deliver), not owner-definable. This door is the generic binding — any
 * target job whose raw config carries `completionTrigger` — and it reuses
 * the same control plane, so a fired target is an ordinary scheduled run.
 * The result names what fired and what could not, so the consumer's log
 * says why a chained schedule did not run.
 */
export async function fireCompletionSchedules(
  // #6983: the composed pair leads every handler signature (see pipelineSql).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksPipelineDeps,
  event: CompletionEvent,
): Promise<CompletionFiringResult> {
  void execution;
  void universal;
  const control = createScheduledAgentPipelineControl(execution, universal, deps);
  return dispatchCompletionSchedules(control, event, async (jobId, opts) => {
    // Issue #4171/#6715 — a feed target starts in the
    // configured residency; every other target keeps the
    // host dispatch.
    if (isFeedPipelineJobId(execution, universal, deps, jobId)) {
      // Preserve the host dispatch's refusal surface: a target
      // already running is skipped with its reason, not fired
      // into a dispatch that can only error.
      const view = await control.getJob(jobId);
      const state = view.instance?.state;
      if (state === "running" || state === "queued") {
        throw new Error(
          `Job "${jobId}" is ${state} (run ${view.instance?.currentRunId ?? "unknown"})`,
        );
      }
      return startFeedJobDispatch(execution, universal, deps, jobId, {
        trigger: opts.trigger,
        ...(opts.scopePath ? { scopePath: opts.scopePath } : {}),
        operation: "run",
      });
    }
    // Issue #6796 — every other target rides the widened
    // scheduled dispatch (workflow/R2 by default). A running
    // host target refuses through the engine's claim gate;
    // a workflow target's claim-check is the same gate, run
    // inside the workflow.
    return dispatchScheduledPipelineJob(execution, universal, deps, jobId, opts.scopePath ?? "");
  });
}

export type { JobStatusView, JobInstanceRecord, PipelineChainSurfaceView };
