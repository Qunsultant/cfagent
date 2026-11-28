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
import type { SqlStorage } from "../orm";
import { createD1UnifiedSchedulePorts } from "../data/createUnifiedSchedulePorts";
import { filterUndeclaredTasks } from "../services/unifiedScheduleManagement";
import { createFormatAssetStore } from "../services/reportBlobStore";
import type {
  ThinkScheduledTasks,
  ThinkScheduledTaskContext,
} from "../actors/thinkAdapter";
import type { Env } from "../types";
import {
  getServiceUserLogin,
  SHARED_ORCHESTRATOR_INSTANCE,
} from "../security/serviceIdentity";
import { createD1JobStageEventStore } from "../data/d1JobStageEventAdapter";
import type { JobStageEventStore } from "../data/jobStageEventPorts";
import type { JobRunTrigger } from "../data/jobRunRecordPorts";
import { normalizeJobRunTrigger } from "../data/jobRunRecordPorts";
import { createJobPipelineStoresFromD1 } from "../data/createJobPipelinePorts";
import {
  readManagedWorkflowStatus,
  startManagedWorkflowInstance,
  type ManagedWorkflowBinding,
  type ManagedWorkflowStatus,
} from "../workflows/workflowInstanceSeam";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore,
} from "../data/d1JobRunRecordAdapter";
import { createProviderCaptureAdapter } from "../data/createProviderCapturePorts";
import { createR2CaptureBlobStorage } from "../data/r2CaptureBlobAdapter";
import { createFeedDatasetAdapter } from "../data/createFeedDatasetPorts";
import { createEnrichedDatasetAdapter } from "../data/createEnrichedDatasetPorts";
import { createAnalyzedDatasetPorts } from "../data/createAnalyzedDatasetPorts";
import { createGeneratedDatasetPorts } from "../data/createGeneratedDatasetPorts";
import { createDeliverySuppressor } from "../workflows/screenDeliverySuppression";
import { resolveChainSourceForRequest } from "../workflows/brokerChainSourceResidency";
import { stageQueueSendFromEnv } from "../workflows/stageQueueTransport";
import { envStrings } from "../workflows/envStrings";
import { createSqlDeliverySuppressionStore } from "../data/deliveryClaimsStore";
import { createD1IndexListDb, D1IndexListStore } from "../data/d1IndexListAdapter";
import { createJobPipelineMessaging } from "../messaging/createJobPipelineMessaging";
import { createDeadLetterStoreAdapter } from "../data/createDeadLetterStorePorts";
import { deadLetterRunSink } from "../services/jobPipelineDeadLetter";
import {
  JobPipelineControl,
  type JobDispatchResult,
  type JobRunOutcome,
  type JobScheduleHost,
  type JobStatusView,
} from "../services/jobPipelineEngine";
import { JobPipelineError } from "../services/jobPipelineConfig";
import { createJobPipelineControl } from "../services/jobPipelineControlFactory";
import { buildFeedJobRegistry } from "../services/feedJobs";
import { FEED_JOB_CODES } from "../services/feedJobCodes";
import {
  resolveFeedJobResidency,
  resolveFeedWorkflowPollMs,
  type FeedJobResidency,
} from "../services/feedJobResidency";
import { feedRunSettledObserverForEnv } from "../services/feedRunSettledObserverWiring";
import type { JobPipelineWorkflowOperation } from "../workflows/jobPipelineWorkflowFlow";
import {
  FeedJobTimeoutError,
  resolveFeedJobTimeouts,
  withFeedDeadline,
} from "../services/feedJobTimeouts";
import { resolveStageTimeoutMs } from "../services/stageTimeouts";
import {
  ensureFeedPipelineJobs,
  FEED_PIPELINE_CATALOG,
  type FeedStepDeps,
} from "../services/feedPipelineJobs";
import { buildEnrichJobRegistry } from "../services/enrichJobs";
import {
  createPipelineStepRegistry,
  ensureEnrichPipelineJobs,
  ENRICH_PIPELINE_CATALOG,
  type EnrichStepDeps,
} from "../services/enrichPipelineJobs";
import {
  buildDeliverDoor,
  screenerStepDepsForScheduledAgent,
} from "../services/screenerPipelineJobs";
import type { OptionsWorkflowStepDeps } from "../services/optionsPipelineJobs";
import { optionsChainStepDepsForScheduledAgent } from "../services/optionsChainPipelineJobs";
import { createDefaultResearchStepDeps } from "../services/researchPipelineJobs";
import { buildAnalyzeJobRegistry } from "../services/analyzeJobs";
import {
  ensureAnalyzePipelineJobs,
  ANALYZE_PIPELINE_CATALOG,
  type AnalyzeStepDeps,
} from "../services/analyzePipelineJobs";
import {
  buildGenerateJobRegistry,
  createTenantAwareCanonicalReportStore,
  type PipelineGenerateReportDoor,
} from "../services/generateJobs";
import {
  ensureGeneratePipelineJobs,
  GENERATE_PIPELINE_CATALOG,
  type GenerateStepDeps,
} from "../services/generatePipelineJobs";
import { buildDeliverJobRegistry, createDeliverChannelSenders } from "../services/deliverJobs";
import {
  ensureDeliverPipelineJobs,
  DELIVER_PIPELINE_CATALOG,
  type DeliverStepDeps,
} from "../services/deliverPipelineJobs";
import { createDeliveryDatasetPorts } from "../data/createDeliveryDatasetPorts";
import { actorGateway } from "../services/cloudflareActorGateway";
import {
  buildPipelineChainRegistry,
  chainStageNodePath,
  PIPELINE_CHAIN_CODES,
  PIPELINE_CHAIN_STAGE_ORDER,
  type PipelineChainStageKind,
} from "../services/pipelineChains";
import {
  buildChainSurfaceView,
  ensureChainPipelineJobs,
  refreshChainDefinitionFromStoredStages,
  CHAIN_PIPELINE_CATALOG,
  type PipelineChainSurfaceView,
} from "../services/chainPipelineJobs";
import { createCaptureWiredFeedProvider } from "../services/feedProviderWiring";
import { fetchWikipediaIndexHtml } from "../services/indexListJob";
import {
  createIndexMembershipService,
  createListingsDerivedIndexMembershipAdapter,
  createWikipediaIndexMembershipAdapter,
} from "../trading";
import { fetchAllUsStockListings } from "../services/nasdaqListings";
import type { JobInstanceRecord, JobRunProvenance } from "../data/jobPipelinePorts";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Module logger on the S2 structured-logging seam (#3515 S3 ratchet). */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/scheduledTasksPipeline",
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

/** Ports the pipeline declaration receives from the class. */
export interface ScheduledTasksPipelineContext {
  env: Env;
  agentCtx: AgentContext;
  /** Composition seam (tests): a prebuilt control plane. */
  control?: JobPipelineControl;
  /** Composition seam (tests): the workflow starter. */
  startWorkflow?: (
    jobId: string,
    opts: PipelineWorkflowStartOpts,
  ) => Promise<{ instanceId: string }>;
  /** Composition seam (tests): the workflow status reader. */
  workflowStatus?: (instanceId: string) => Promise<ManagedWorkflowStatus>;
}

/**
 * The host DO's SQLite handle. Retained only for the deliver
 * suppressor's lazy claims-store getter until the deliver-stage
 * cutover; the pipeline stores, run records, stage events, and
 * feed capture wiring no longer read it (#6609).
 */
export function pipelineSql(ctx: ScheduledTasksPipelineContext): SqlStorage {
  const sql = (
    ctx.agentCtx?.storage as unknown as { sql?: SqlStorage } | undefined
  )?.sql;
  if (!sql) {
    throw new Error(
      "job_pipeline_host_unavailable: the ScheduledAgent host has no DO SQLite storage to build the pipeline stores over.",
    );
  }
  return sql;
}

/** The D1 binding the ScheduledAgent pipeline stores live in (#6609). */
function pipelineDb(ctx: ScheduledTasksPipelineContext): D1Database {
  if (!ctx.env.AGENT_DB) {
    throw new JobPipelineError(
      "job_stores_unavailable",
      "ScheduledAgent pipeline cannot build its stores: the AGENT_DB (D1 AgentDB) binding is not configured.",
    );
  }
  return ctx.env.AGENT_DB as D1Database;
}

/** The ScheduledAgent pipeline stores: D1 only, never a DO fallback (#6609). */
function pipelineStores(ctx: ScheduledTasksPipelineContext) {
  return createJobPipelineStoresFromD1(pipelineDb(ctx));
}

/** One job's shard keys, read from the same D1 definitions the control executes. */
async function shardsForPipelineJob(
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
): Promise<string[]> {
  const stores = pipelineStores(ctx);
  return (
    (await stores.definitions.getDefinition(jobId))?.config.processing.shards ?? []
  );
}

/** The feed-step wiring for this host residency (D1 stores + R2 capture blobs). */
export function feedStepDepsForScheduledAgent(
  ctx: ScheduledTasksPipelineContext,
  userLogin?: string,
): FeedStepDeps {
  const capturePort = createProviderCaptureAdapter(ctx.env) ?? undefined;
  const blobStorage = createR2CaptureBlobStorage(ctx.env) ?? undefined;
  const universeStore = ctx.env.AGENT_DB
    ? new D1IndexListStore(createD1IndexListDb(ctx.env.AGENT_DB as D1Database))
    : null;
  return {
    registry: buildFeedJobRegistry(envStrings(ctx.env)),
    // Issue #5823: the per-request override rides through to the
    // #3941 factory — the run's own login for the per-login
    // providers (never the host's wiring login) and the Yahoo
    // breaker (screener binds only). The feed step passes no
    // override, so its provider is exactly as before.
    providerFor: (def, opts) =>
      createCaptureWiredFeedProvider(def, {
        env: ctx.env,
        blobStorage,
        capturePort,
        ...(opts?.userLogin ?? userLogin
          ? { userLogin: (opts?.userLogin ?? userLogin) as string }
          : {}),
        ...(opts?.yahooBreaker ? { yahooBreaker: opts.yahooBreaker } : {}),
      }),
    universeStore,
    datasetStore: createFeedDatasetAdapter(ctx.env),
    indexRefresh: universeStore
      ? {
          store: universeStore,
          service: createIndexMembershipService({
            wikipedia: createWikipediaIndexMembershipAdapter(fetchWikipediaIndexHtml),
            holdings: {
              getMembers: async () => {
                throw new Error(
                  "holdings fetcher not bound — the Wikipedia refresh path never calls it",
                );
              },
            },
            // #5956 — the listings-derived adapter (tech / etf /
            // lev_etf): bound for real, never a stub — a cold-store
            // hydration for one of those universes calls it.
            listings: createListingsDerivedIndexMembershipAdapter(
              fetchAllUsStockListings,
            ),
          }),
        }
      : null,
    shardsFor: (jobId) => shardsForPipelineJob(ctx, jobId),
    ...(userLogin ? { userLogin } : {}),
    // #3932 — the Worker env the sentiment job classifies
    // through (the #132 classifier's AI binding, via the
    // gateway port). The host always has it; without it the
    // sentiment run would persist unassessed rows.
    env: ctx.env,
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
  ctx: ScheduledTasksPipelineContext,
): EnrichStepDeps {
  return {
    registry: buildEnrichJobRegistry(envStrings(ctx.env)),
    datasetStore: createFeedDatasetAdapter(ctx.env),
    enrichedStore: createEnrichedDatasetAdapter(ctx.env),
    shardsFor: (jobId) => shardsForPipelineJob(ctx, jobId),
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
  ctx: ScheduledTasksPipelineContext,
): AnalyzeStepDeps {
  return {
    registry: buildAnalyzeJobRegistry(envStrings(ctx.env)),
    enrichedStore: createEnrichedDatasetAdapter(ctx.env),
    analyzedStore: createAnalyzedDatasetPorts(ctx.env),
    shardsFor: (jobId) => shardsForPipelineJob(ctx, jobId),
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
  ctx: ScheduledTasksPipelineContext,
): GenerateStepDeps {
  return {
    registry: buildGenerateJobRegistry(envStrings(ctx.env)),
    analyzedStore: createAnalyzedDatasetPorts(ctx.env),
    generatedStore: createGeneratedDatasetPorts(ctx.env),
    canonicalReportStore: createTenantAwareCanonicalReportStore({
      ownerLogin: getServiceUserLogin(ctx.env) ?? undefined,
      record: (input) => {
        const door = actorGateway.stub<PipelineGenerateReportDoor>(
          ctx.env.ORCHESTRATOR_AGENT,
          SHARED_ORCHESTRATOR_INSTANCE,
        );
        return door.recordPipelineGenerateReport(input);
      },
    }),
    // Issue #6087: format assets persist to R2 where bound.
    formatAssetStore: createFormatAssetStore(ctx.env),
    shardsFor: (jobId) => shardsForPipelineJob(ctx, jobId),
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
  ctx: ScheduledTasksPipelineContext,
): DeliverStepDeps {
  const { senders, unconfiguredReasons } = createDeliverChannelSenders(
    ctx.env as unknown as Record<string, unknown>,
  );
  return {
    registry: buildDeliverJobRegistry(envStrings(ctx.env)),
    generatedStore: createGeneratedDatasetPorts(ctx.env),
    deliveryStore: createDeliveryDatasetPorts(ctx.env),
    senders,
    unconfiguredReasons,
    // Duplicate-delivery suppression, re-homed (#3943): the
    // ONE module with the host's durable claims store — the
    // same mas_delivery_claims table name and key space the
    // screener executor claims into, so a host re-run/replay
    // with the same run id never re-sends. The table is the
    // host DO's own SQLite (the orchestrator's claims table
    // is a different DO's storage); the cross-residency
    // claims door exists (#4438) and the workflow residency
    // claims through it — adopting the door on this host,
    // so all residencies share the one table, is follow-up
    // work, not this slice.
    suppressor: createDeliverySuppressor(
      createSqlDeliverySuppressionStore(() => pipelineSql(ctx)),
    ),
    shardsFor: (jobId) => shardsForPipelineJob(ctx, jobId),
    // Issue #5885 (6c): the flipped deliver node runs generic
    // deliver.apply, so the host wires the real sink — the
    // deliver door — instead of leaving the screener sink
    // unwired (an unwired sink refuses by name and fails the
    // run). Same door the screener steps already ride.
    screenerDeliverOutcome: buildDeliverDoor(ctx.env),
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
export function optionsStepDepsForScheduledAgent(
  ctx: ScheduledTasksPipelineContext,
): OptionsWorkflowStepDeps {
  const stores = pipelineStores(ctx);
  return {
    definitions: stores.definitions,
    artifacts: stores.artifacts,
    env: ctx.env,
    chainSourceFor: (userLogin, request, runId) =>
      resolveChainSourceForRequest(ctx.env, { userLogin, request, runId }),
    queue: stageQueueSendFromEnv(ctx.env),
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
 * are logged in services/feedJobOutcomes), so a missing binding or
 * an unreachable instance never fails a feed run.
 */
function feedRunSettledObserverFor(ctx: ScheduledTasksPipelineContext) {
  // Issue #4171 — the ONE env wiring both residencies build
  // their observer through (services/feedRunSettledObserverWiring).
  return feedRunSettledObserverForEnv(ctx.env);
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
  ctx: ScheduledTasksPipelineContext,
): JobStageEventStore | null {
  return ctx.env.AGENT_DB
    ? createD1JobStageEventStore(ctx.env.AGENT_DB)
    : null;
}

/**
 * Issue #6235 / #6609 — the host's run recorder. The run ledger
 * reads D1 only (#6103), and the ScheduledAgent pipeline stores
 * are D1-only, so terminal records go through the same D1
 * adapter the workflow residency uses. An unbound AGENT_DB
 * refuses by name in pipelineDb; there is no DO fallback.
 */
function jobRunRecorderForScheduledAgent(ctx: ScheduledTasksPipelineContext) {
  const runs = new D1JobRunRecordStore(createD1JobRunRecordDb(pipelineDb(ctx)));
  return {
    recordRun: (record: Parameters<typeof runs.record>[0]) => runs.record(record),
    listRuns: (jobId: string, limit?: number) => runs.listByJob(jobId, limit),
    latestRun: (jobId: string) => runs.latestByJob(jobId),
  };
}

export function createScheduledAgentPipelineControl(
  ctx: ScheduledTasksPipelineContext,
  userLogin?: string,
): JobPipelineControl {
  if (ctx.control) return ctx.control;
  const stores = pipelineStores(ctx);
  const messaging = createJobPipelineMessaging(ctx.env);
  // Issue #3967 — the one dead-letter store, or null when this deployment
  // has no D1 binding (the run's failure is unchanged either way).
  const deadLetter = createDeadLetterStoreAdapter(ctx.env);
  // Issue #5823: the feed deps are built once and shared — the feed
  // steps run through them, and the screener steps bind their
  // quote/history deps over the same #3941 provider construction.
  const feedDeps = feedStepDepsForScheduledAgent(ctx, userLogin);
  // Issue #6028 — the D1 stage-event store, shared with the
  // stage-event consumer below (null when AGENT_DB is unbound).
  const stageEvents = createScheduledAgentStageEventStore(ctx);
  // Issue #6250 — the OTel J1–J7 logging + metrics + traces stacks
  // are wired by the ONE factory (src/services/jobPipelineControlFactory),
  // not inline here: the feed-run observer stays as the deps'
  // runSettledObserver and the factory chains the OTel observer after
  // it; the journal the factory builds wraps the identity journal
  // (no journal was set here before). Both observers check the
  // per-domain j1j7 switch first and no-op when it is OFF.
  return createJobPipelineControl({
    stores,
      runRecorder: jobRunRecorderForScheduledAgent(ctx),
      runSettledObserver: feedRunSettledObserverFor(ctx),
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
    feedExecutionDeadlineMs: resolveFeedJobTimeouts(envStrings(ctx.env)).executionMs,
    // Issue #4775 S1 — the global stage default resolves from env
    // here too (STAGE_TIMEOUT_MS, 600s when no knob is set), so a
    // stage with no node timeoutMs runs under the operator's bound.
    stageTimeoutMs: resolveStageTimeoutMs(envStrings(ctx.env)),
    steps: createPipelineStepRegistry(
      feedDeps,
      enrichStepDepsForScheduledAgent(ctx),
      analyzeStepDepsForScheduledAgent(ctx),
      generateStepDepsForScheduledAgent(ctx),
      deliverStepDepsForScheduledAgent(ctx),
      // Issue #4190 (#3550 S1, wired in #4192; #5823): the screener steps
      // compose here too — their quote/history deps are bound over the
      // #3941 provider from the feed deps, not at stage time.
      screenerStepDepsForScheduledAgent(ctx, feedDeps),
      // Issue #4452: the options steps compose here too — the
      // resolving registration over the host's own stores, so a
      // host-dispatched options job executes in this residency.
      optionsStepDepsForScheduledAgent(ctx),
      // Issue #4780: the options-chain steps compose here too — the
      // chain job's six steps, resolved per invocation from the chain
      // on the stored definition, so a host-dispatched chain executes
      // in this residency.
      optionsChainStepDepsForScheduledAgent(ctx),
      // Issue #5237: research steps (`analyze.ooda` and `evaluate.apply`) compose
      // into the shared registry in the scheduled-agent residency.
      createDefaultResearchStepDeps(),
    ),
    invocation: "sync",
    // Issue #4782 S3 — the policy resolves from the host env (the
    // platform-default layer). No settings map is passed here:
    // the scheduled host has no per-tenant settings reader, and
    // the shared engine must never read a host-global map — a
    // per-job policy carrier is the follow-up's work (#4782 PR 2).
    env: envStrings(ctx.env),
  }, { env: ctx.env });
}

/** Ensure the feed job definitions exist on this host's control plane. */
export async function ensureScheduledAgentFeedJobs(
  ctx: ScheduledTasksPipelineContext,
  control: JobPipelineControl,
): Promise<string[]> {
  const stores = pipelineStores(ctx);
  return ensureFeedPipelineJobs(control, stores, envStrings(ctx.env));
}

/** Ensure the enrich job definitions exist on this host's control plane (#3536). */
export async function ensureScheduledAgentEnrichJobs(
  ctx: ScheduledTasksPipelineContext,
  control: JobPipelineControl,
): Promise<string[]> {
  const stores = pipelineStores(ctx);
  return ensureEnrichPipelineJobs(control, stores, envStrings(ctx.env));
}

/** Ensure the analyze job definitions exist on this host's control plane (#3537). */
export async function ensureScheduledAgentAnalyzeJobs(
  ctx: ScheduledTasksPipelineContext,
  control: JobPipelineControl,
): Promise<string[]> {
  const stores = pipelineStores(ctx);
  return ensureAnalyzePipelineJobs(control, stores, envStrings(ctx.env));
}

/** Ensure the generate job definitions exist on this host's control plane (#3538). */
export async function ensureScheduledAgentGenerateJobs(
  ctx: ScheduledTasksPipelineContext,
  control: JobPipelineControl,
): Promise<string[]> {
  const stores = pipelineStores(ctx);
  return ensureGeneratePipelineJobs(control, stores, envStrings(ctx.env));
}

/** Ensure the deliver job definitions exist on this host's control plane (#3539). */
export async function ensureScheduledAgentDeliverJobs(
  ctx: ScheduledTasksPipelineContext,
  control: JobPipelineControl,
): Promise<string[]> {
  const stores = pipelineStores(ctx);
  return ensureDeliverPipelineJobs(control, stores, envStrings(ctx.env));
}

/** Ensure the composed pipeline chain definitions exist on this host's control plane (#3540). */
export async function ensureScheduledAgentChainJobs(
  ctx: ScheduledTasksPipelineContext,
  control: JobPipelineControl,
): Promise<string[]> {
  const stores = pipelineStores(ctx);
  return ensureChainPipelineJobs(control, stores, envStrings(ctx.env));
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
  ctx: ScheduledTasksPipelineContext,
  control: JobPipelineControl,
): Promise<string[]> {
  const feed = await ensureScheduledAgentFeedJobs(ctx, control);
  const enrich = await ensureScheduledAgentEnrichJobs(ctx, control);
  const analyze = await ensureScheduledAgentAnalyzeJobs(ctx, control);
  const generate = await ensureScheduledAgentGenerateJobs(ctx, control);
  const deliver = await ensureScheduledAgentDeliverJobs(ctx, control);
  const chains = await ensureScheduledAgentChainJobs(ctx, control);
  return [...feed, ...enrich, ...analyze, ...generate, ...deliver, ...chains];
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
  ctx: ScheduledTasksPipelineContext,
): Promise<{ settled: string[] }> {
  const control = createScheduledAgentPipelineControl(ctx);
  await ensureScheduledAgentPipelineJobs(ctx, control);
  return control.settleOrphanedRuns();
}

/**
 * Re-derive one chain's definition from the stage jobs'
 * definitions AS STORED on this host (a stage job reconfigured
 * through the control plane flows into its chain), refusing by
 * name for an unknown chain (#3540). Callers ensure first.
 */
export async function refreshScheduledAgentChainDefinition(
  ctx: ScheduledTasksPipelineContext,
  control: JobPipelineControl,
  jobId: string,
): Promise<void> {
  const chain = buildPipelineChainRegistry(envStrings(ctx.env)).forId(jobId);
  if (!chain) {
    throw new Error(
      `${PIPELINE_CHAIN_CODES.chainNotFound}: no pipeline chain with id "${jobId}" exists in the chain catalog.`,
    );
  }
  const stores = pipelineStores(ctx);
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
  ctx: ScheduledTasksPipelineContext,
  control: JobPipelineControl,
  jobId: string,
): Promise<PipelineChainSurfaceView> {
  const registry = buildPipelineChainRegistry(envStrings(ctx.env));
  const chain = registry.forId(jobId);
  const entry = CHAIN_PIPELINE_CATALOG.find((e) => e.jobId === jobId);
  if (!chain || !entry) {
    throw new Error(
      `${PIPELINE_CHAIN_CODES.chainNotFound}: no pipeline chain with id "${jobId}" exists in the chain catalog.`,
    );
  }
  await refreshScheduledAgentChainDefinition(ctx, control, jobId);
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
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
  stage: string,
): string {
  const chain = buildPipelineChainRegistry(envStrings(ctx.env)).forId(jobId);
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
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
  scopePath: string,
  scheduleId?: string,
): Promise<JobDispatchResult | null> {
  const serviceLogin = getServiceUserLogin(ctx.env) ?? undefined;
  // Issue #4171/#6715 — a scheduled feed firing dispatches to
  // the configured feed residency (workflow/R2 by default).
  // The workflow firing returns once the instance is started;
  // a host/in-memory firing falls through to the control
  // dispatch below, which claims the run durably before it
  // returns. Non-feed jobs keep the host dispatch below.
  if (buildFeedJobRegistry(envStrings(ctx.env)).get(jobId)) {
    const residency = resolveFeedJobResidency(envStrings(ctx.env));
    if (residency === "workflow") {
      await startPipelineJobWorkflow(ctx, jobId, {
        trigger: "scheduled",
        ...(scopePath ? { scopePath } : {}),
        ...(scheduleId ? { scheduleId } : {}),
        ...(serviceLogin ? { userLogin: serviceLogin } : {}),
        operation: "run",
      });
      return null;
    }
    if (residency === "in-memory" && !ctx.control) {
      throw new Error(
        "feed_job_in_memory_residency_unavailable: FEED_JOB_RESIDENCY=in-memory requires an explicitly composed in-memory pipeline control; this host composition does not build one, so no run was created.",
      );
    }
  }
  const control = createScheduledAgentPipelineControl(ctx, serviceLogin);
  await ensureScheduledAgentPipelineJobs(ctx, control);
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
  ctx: ScheduledTasksPipelineContext,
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
  } = {},
): Promise<{ instanceId: string }> {
  // Issue #6584 — one carrier shape for every creator of a
  // JobPipelineWorkflow instance; a caller that resolved no facts
  // passes nothing and the record keeps explicit nulls.
  const provenance =
    opts.provenance && opts.provenance !== null ? opts.provenance : null;
  if (ctx.startWorkflow) {
    return ctx.startWorkflow(jobId, {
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
    });
  }
  const workflow = ctx.env.JOB_PIPELINE_WORKFLOW;
  if (!workflow || typeof workflow.create !== "function") {
    throw new Error(
      "job_pipeline_workflow_not_configured: the JOB_PIPELINE_WORKFLOW binding is not configured in this deployment; the run was not dispatched.",
    );
  }
  if (!ctx.env.AGENT_DB) {
    throw new Error(
      "job_pipeline_workflow_not_configured: the AGENT_DB binding the workflow residency reads is not configured in this deployment.",
    );
  }
  // Ensure and read the definition in the D1 residency the
  // workflow reads — the host control and the workflow share
  // the same stores now, so there is no DO→D1 mirror step.
  const hostControl = createScheduledAgentPipelineControl(ctx);
  await ensureScheduledAgentPipelineJobs(ctx, hostControl);
  const stores = pipelineStores(ctx);
  const definition = await stores.definitions.getDefinition(jobId);
  if (!definition) {
    throw new Error(
      `job_not_found: no pipeline job "${jobId}" is defined on the ScheduledAgent host; nothing was dispatched to the workflow.`,
    );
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
      },
      workflowName: "JOB_PIPELINE_WORKFLOW",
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

function parseWorkflowOutcome(
  jobId: string,
  instanceId: string,
  output: unknown,
): FeedWorkflowDispatchOutcome {
  const record =
    output && typeof output === "object" && !Array.isArray(output)
      ? (output as Record<string, unknown>)
      : null;
  if (
    !record ||
    typeof record.runId !== "string" ||
    typeof record.state !== "string"
  ) {
    throw new Error(
      `feed_job_workflow_outcome_unreadable: workflow instance "${instanceId}" for feed job "${jobId}" completed without a readable run outcome.`,
    );
  }
  return {
    jobId,
    runId: record.runId,
    state: record.state,
    ...(typeof record.error === "string" && record.error
      ? { error: record.error }
      : {}),
  };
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
}

function feedDispatchBound(
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
  deadlineMs?: number,
): {
  boundMs: number;
  pollMs: number;
  deadline: number;
  bounded: <T>(work: () => Promise<T>) => Promise<T>;
} {
  const env = envStrings(ctx.env);
  resolveFeedJobResidency(env);
  const timeouts = resolveFeedJobTimeouts(env);
  const boundMs = timeouts.executionMs + timeouts.captureMs;
  const pollMs = resolveFeedWorkflowPollMs(env);
  const deadline = deadlineMs ?? Date.now() + boundMs;
  const deadlineError = (): Error =>
    new Error(
      `${FEED_JOB_CODES.deadlineExceeded}: feed job "${jobId}" dispatch did not settle within ${boundMs}ms at the pipeline host door.`,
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
      return await withFeedDeadline(
        work(),
        remainingMs,
        FEED_JOB_CODES.deadlineExceeded,
      );
    } catch (error) {
      if (error instanceof FeedJobTimeoutError) throw deadlineError();
      throw error;
    }
  };
  return { boundMs, pollMs, deadline, bounded };
}

/**
 * Issue #6715 — start one feed operation's workflow instance
 * without awaiting its outcome. Queued HTTP delivery uses this
 * in the request/door path before the async wrapper is
 * submitted, so executor death after claim cannot lose the
 * start; the wrapper later awaits this exact instance.
 */
export async function startFeedJobWorkflow(
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
  deadlineMs?: number,
): Promise<{ instanceId: string }> {
  const { bounded } = feedDispatchBound(ctx, jobId, deadlineMs);
  return bounded(() =>
    startPipelineJobWorkflow(ctx, jobId, {
      trigger: opts.trigger ?? "manual",
      ...(opts.scopePath ? { scopePath: opts.scopePath } : {}),
      ...(opts.scheduleId ? { scheduleId: opts.scheduleId } : {}),
      ...(opts.userLogin ? { userLogin: opts.userLogin } : {}),
      operation: opts.operation ?? "run",
      ...(opts.nodePath ? { nodePath: opts.nodePath } : {}),
      ...(opts.replayRunId ? { replayRunId: opts.replayRunId } : {}),
      ...(opts.provenance ? { provenance: opts.provenance } : {}),
    }),
  );
}

/**
 * Issue #6715 — await one already-started feed workflow
 * instance's outcome. The instance id is the identity:
 * simultaneous dispatches each await their own instance, so a
 * winner's outcome is never read as a loser's.
 */
export async function awaitFeedJobWorkflowOutcome(
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
  instanceId: string,
  deadlineMs?: number,
): Promise<FeedWorkflowDispatchOutcome> {
  const { boundMs, pollMs, deadline, bounded } = feedDispatchBound(ctx, jobId, deadlineMs);
  const readStatus = async (): Promise<ManagedWorkflowStatus> => {
    if (ctx.workflowStatus) return ctx.workflowStatus(instanceId);
    const workflow = ctx.env.JOB_PIPELINE_WORKFLOW;
    if (!workflow || typeof workflow.get !== "function") {
      throw new Error(
        "job_pipeline_workflow_not_configured: the JOB_PIPELINE_WORKFLOW binding is not configured in this deployment; the run's outcome cannot be read.",
      );
    }
    return readManagedWorkflowStatus(
      workflow as unknown as ManagedWorkflowBinding,
      instanceId,
    );
  };
  for (;;) {
    const status = await bounded(readStatus);
    if (status.status === "complete") {
      return parseWorkflowOutcome(jobId, instanceId, status.output);
    }
    if (status.status === "errored" || status.status === "terminated") {
      throw new Error(
        status.error?.message ??
          `feed_job_workflow_${status.status}: workflow instance "${instanceId}" for feed job "${jobId}" ${status.status} without an error message.`,
      );
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `${FEED_JOB_CODES.deadlineExceeded}: feed job "${jobId}" dispatch did not settle within ${boundMs}ms at the pipeline host door.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/** One started feed dispatch, in whichever residency configuration selected. */
export interface FeedDispatchStart {
  residency: FeedJobResidency;
  /** Workflow instance id (R2) or engine run id (R1/R3). */
  dispatchId: string;
  runId?: string;
  workflowInstanceId?: string;
}

function feedDispatchControl(
  ctx: ScheduledTasksPipelineContext,
  residency: FeedJobResidency,
  userLogin?: string,
): JobPipelineControl {
  if (residency === "in-memory") {
    if (!ctx.control) {
      throw new Error(
        "feed_job_in_memory_residency_unavailable: FEED_JOB_RESIDENCY=in-memory requires an explicitly composed in-memory pipeline control; this host composition does not build one, so no run was created.",
      );
    }
    return ctx.control;
  }
  return createScheduledAgentPipelineControl(ctx, userLogin);
}

async function dispatchFeedOperationOnControl(
  control: JobPipelineControl,
  jobId: string,
  opts: FeedWorkflowDispatchOptions,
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
          "job_config_invalid: feed replayRun dispatch requires a replayRunId; no run was created.",
        );
      }
      return control.replayRun(jobId, opts.replayRunId);
    case "replayStage":
      if (!opts.replayRunId) {
        throw new Error(
          "job_config_invalid: feed replayStage dispatch requires a replayRunId; no run was created.",
        );
      }
      return control.replayStage(jobId, opts.replayRunId, nodePath);
    default:
      return control.runJob(jobId, {
        trigger: opts.trigger ?? "manual",
        ...(opts.scopePath ? { scopePath: opts.scopePath } : {}),
        ...(opts.scheduleId ? { scheduleId: opts.scheduleId } : {}),
        ...(opts.provenance ? { provenance: opts.provenance } : {}),
      });
  }
}

function feedOutcomeFromRunOutcome(
  jobId: string,
  outcome: JobRunOutcome,
): FeedWorkflowDispatchOutcome {
  return {
    jobId,
    runId: outcome.runId,
    state: outcome.state,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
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
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
  deadlineMs?: number,
): Promise<FeedDispatchStart> {
  const residency = resolveFeedJobResidency(envStrings(ctx.env));
  if (residency === "workflow") {
    const { instanceId } = await startFeedJobWorkflow(ctx, jobId, opts, deadlineMs);
    return { residency, dispatchId: instanceId, workflowInstanceId: instanceId };
  }
  const { bounded } = feedDispatchBound(ctx, jobId, deadlineMs);
  const control = feedDispatchControl(ctx, residency, opts.userLogin);
  const dispatch = await bounded(() => dispatchFeedOperationOnControl(control, jobId, opts));
  return { residency, dispatchId: dispatch.runId, runId: dispatch.runId };
}

/**
 * Issue #6715 — await one already-started feed dispatch's
 * outcome in its stamped residency. The dispatch id is the
 * identity: simultaneous dispatches each await their own run.
 */
export async function awaitFeedJobDispatchOutcome(
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
  dispatchId: string,
  residencyRaw?: string,
  deadlineMs?: number,
): Promise<FeedWorkflowDispatchOutcome> {
  const residency = residencyRaw
    ? resolveFeedJobResidency({ FEED_JOB_RESIDENCY: residencyRaw })
    : resolveFeedJobResidency(envStrings(ctx.env));
  if (residency === "workflow") {
    return awaitFeedJobWorkflowOutcome(ctx, jobId, dispatchId, deadlineMs);
  }
  const { boundMs, pollMs, deadline, bounded } = feedDispatchBound(ctx, jobId, deadlineMs);
  const control = feedDispatchControl(ctx, residency);
  const pending = control.waitForRun(dispatchId);
  if (pending) {
    return feedOutcomeFromRunOutcome(jobId, await bounded(() => pending));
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
        `${FEED_JOB_CODES.deadlineExceeded}: feed job "${jobId}" dispatch did not settle within ${boundMs}ms at the pipeline host door.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/**
 * Issue #6715 — dispatch one feed operation to the configured
 * residency and await THAT dispatch's outcome. Workflow (R2)
 * is the default; host (R1) and in-memory (R3) are selected
 * by FEED_JOB_RESIDENCY, never by a code change.
 */
export async function dispatchFeedJob(
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
): Promise<FeedWorkflowDispatchOutcome> {
  const { deadline } = feedDispatchBound(ctx, jobId);
  const started = await startFeedJobDispatch(ctx, jobId, opts, deadline);
  return awaitFeedJobDispatchOutcome(ctx, jobId, started.dispatchId, started.residency, deadline);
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
  ctx: ScheduledTasksPipelineContext,
  jobId: string,
  opts: FeedWorkflowDispatchOptions = {},
): Promise<FeedWorkflowDispatchOutcome> {
  const { deadline } = feedDispatchBound(ctx, jobId);
  const { instanceId } = await startFeedJobWorkflow(ctx, jobId, opts, deadline);
  return awaitFeedJobWorkflowOutcome(ctx, jobId, instanceId, deadline);
}

/**
 * The getScheduledTasks() contribution for ScheduledAgent: one
 * declaration per registered (job, node) schedule, built from
 * the control plane's registerSchedules output. Re-declaring is
 * a no-op shape-wise (Think reconciles by task id + schedule).
 */
export async function declarePipelineTasks(
  ctx: ScheduledTasksPipelineContext,
): Promise<ThinkScheduledTasks> {
  // A host without AGENT_DB has no D1 pipeline stores and
  // therefore nothing to declare — the declaration reconciles
  // on every boot, so absence is a state, not a crash.
  if (!ctx.env.AGENT_DB) {
    structuredLog.warn("job_pipeline.schedule_declarations_skipped_no_d1", {
      message:
        "[job-pipeline] AGENT_DB is not bound; no pipeline schedule declarations were made.",
    });
    return {};
  }
  const control = createScheduledAgentPipelineControl(
    ctx,
    getServiceUserLogin(ctx.env) ?? undefined,
  );
  await ensureScheduledAgentPipelineJobs(ctx, control);
  const specs: Array<{
    jobId: string;
    nodePath: string;
    cron?: string;
    interval?: string;
  }> = [];
  const recordingHost: JobScheduleHost = {
    schedule: async (spec) => {
      specs.push(spec);
      return `think:${PIPELINE_TASK_ID_PREFIX}${spec.jobId}:${spec.nodePath || "root"}`;
    },
  };
  await control.registerSchedules(recordingHost);
  const declared: ThinkScheduledTasks = {};
  for (const spec of specs) {
    const schedule = spec.cron ?? spec.interval;
    if (!schedule) continue;
    const taskId = `${PIPELINE_TASK_ID_PREFIX}${spec.jobId}${spec.nodePath ? `:${spec.nodePath}` : ""}`;
    // The Think task type is a union discriminated by schedule
    // literal form; the engine's schedule grammar produces
    // exactly those forms (cron expressions, `every …`
    // intervals) but carries them as plain strings, so the
    // narrowing happens on the whole task value here — Think
    // re-validates the schedule when it reconciles the task.
    declared[taskId] = {
      schedule,
      handler: async (_taskCtx: ThinkScheduledTaskContext): Promise<void> => {
        await dispatchScheduledPipelineJob(ctx, spec.jobId, spec.nodePath, taskId).catch(
          () => {
            // Best-effort at the declaration boundary (see
            // dispatchScheduledPipelineJob): the run's records
            // are the failure surface; a throw here would only
            // invite a retry double-fire.
          },
        );
      },
    } as ThinkScheduledTasks[string];
  }
  // Issue #4351 — one declaration filter for every declarer: a pipeline task the
  // user paused or deleted is not declared, so Think cancels its schedule and
  // never arms it again. The store is the D1 unified store (#6503).
  const d1 = ctx.env.AGENT_DB;
  if (!d1) return declared;
  const { unifiedSchedules } = createD1UnifiedSchedulePorts({ d1 });
  return filterUndeclaredTasks(unifiedSchedules, declared);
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
  ctx: ScheduledTasksPipelineContext,
  note: PipelineCompletionNote,
): Promise<void> {
  const stored =
    (await ctx.agentCtx.storage.get<PipelineCompletionNote[]>(COMPLETIONS_KEY)) ??
    [];
  stored.unshift(note);
  await ctx.agentCtx.storage.put(
    COMPLETIONS_KEY,
    stored.slice(0, PIPELINE_COMPLETIONS_CAP),
  );
}

/** The recorded completions, newest first (optionally per job). */
export async function listPipelineCompletions(
  ctx: ScheduledTasksPipelineContext,
  jobId?: string,
): Promise<PipelineCompletionNote[]> {
  const stored =
    (await ctx.agentCtx.storage.get<PipelineCompletionNote[]>(COMPLETIONS_KEY)) ??
    [];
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
  ctx: ScheduledTasksPipelineContext,
  note: PipelineCompletionNote,
): Promise<void> {
  if (note.state !== "completed") return;
  const enrichDef = buildEnrichJobRegistry(envStrings(ctx.env)).forFeedJob(
    note.jobId,
  );
  if (!enrichDef) return;
  try {
    const serviceLogin = getServiceUserLogin(ctx.env) ?? undefined;
    const control = createScheduledAgentPipelineControl(ctx, serviceLogin);
    await ensureScheduledAgentPipelineJobs(ctx, control);
    const dispatch = await control.runJob(enrichDef.id, {
      trigger: "scheduled",
    });
    if (dispatch.completion) {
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
  ctx: ScheduledTasksPipelineContext,
  note: PipelineCompletionNote,
): Promise<void> {
  if (note.state !== "completed") return;
  const analyzeDef = buildAnalyzeJobRegistry(envStrings(ctx.env)).forEnrichJob(
    note.jobId,
  );
  if (!analyzeDef) return;
  try {
    const serviceLogin = getServiceUserLogin(ctx.env) ?? undefined;
    const control = createScheduledAgentPipelineControl(ctx, serviceLogin);
    await ensureScheduledAgentPipelineJobs(ctx, control);
    const dispatch = await control.runJob(analyzeDef.id, {
      trigger: "scheduled",
    });
    if (dispatch.completion) {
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
  ctx: ScheduledTasksPipelineContext,
  note: PipelineCompletionNote,
): Promise<void> {
  if (note.state !== "completed") return;
  const generateDef = buildGenerateJobRegistry(envStrings(ctx.env)).forAnalyzeJob(
    note.jobId,
  );
  if (!generateDef) return;
  try {
    const serviceLogin = getServiceUserLogin(ctx.env) ?? undefined;
    const control = createScheduledAgentPipelineControl(ctx, serviceLogin);
    await ensureScheduledAgentPipelineJobs(ctx, control);
    const dispatch = await control.runJob(generateDef.id, {
      trigger: "scheduled",
    });
    if (dispatch.completion) {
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
  ctx: ScheduledTasksPipelineContext,
  note: PipelineCompletionNote,
): Promise<void> {
  if (note.state !== "completed") return;
  const deliverDef = buildDeliverJobRegistry(envStrings(ctx.env)).forGenerateJob(
    note.jobId,
  );
  if (!deliverDef) return;
  try {
    const serviceLogin = getServiceUserLogin(ctx.env) ?? undefined;
    const control = createScheduledAgentPipelineControl(ctx, serviceLogin);
    await ensureScheduledAgentPipelineJobs(ctx, control);
    const dispatch = await control.runJob(deliverDef.id, {
      trigger: "scheduled",
    });
    if (dispatch.completion) {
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

export type { JobStatusView, JobInstanceRecord, PipelineChainSurfaceView };
