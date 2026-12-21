/**
 * Issue #3534 (Pipeline J1) — JobPipelineWorkflow: the workflow
 * adapter for pipeline jobs. Thin by design (mirroring
 * TradingTradeWorkflow): run() validates
 * the payload, builds the flow deps from the environment, and
 * delegates to runJobPipelineWorkflowFlow. Every decision lives
 * in the flow and the engine, behind fakeable interfaces — this
 * module is the only workflow-side place that names bindings.
 *
 * Issue #6836 — this is also the screen host: manual,
 * scheduled, and goal screens dispatch through this workflow
 * (the bespoke screener host is retired). A screen run's
 * command rides a D1 artifact; the flow tail announces and
 * collates it. The retired host's binding-schedule firing
 * branch is retained-by-removal: it only cheap-skipped
 * binding-owned schedules (none were ever migrated, and the
 * wrangler schedule was already removed by #4112), so no
 * schedule behavior changes — scheduled screens keep riding
 * the tick dispatch into this host.
 *
 * Residency: a workflow has no host Durable Object to borrow
 * SQLite from, so the deps build over the shared D1 AgentDB —
 * the job-pipeline stores' D1 adapter and the D1 adapter of the
 * EXISTING job-run-record port (one machinery, two residencies;
 * see src/data/d1JobRunRecordAdapter.ts). An unbound AGENT_DB
 * fails the run closed with a coded error — there is no
 * in-memory fallback in production wiring.
 *
 * Base class note: plain WorkflowEntrypoint via the
 * PortThinkWorkflow port (SupraFlo host decoupling; ADR 0004 W13
 * superseded). The agent type argument stays `any` as an inert
 * signature carrier: no single Think agent owns pipeline jobs —
 * the control plane is host-agnostic.
 */
import { PortThinkWorkflow } from "./portThinkWorkflow";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import type { DefaultProgress } from "agents/workflows";
import type { Env } from "../../../types";
import { createFormatAssetStore } from "../../../services/reportBlobStore";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import {
  createJobPipelineStoresFromD1,
  type JobPipelineStores,
} from "../../../data/createJobPipelinePorts";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore,
} from "../../../data/d1JobRunRecordAdapter";
import { recordLedgerRunD1, resolveLedgerAttribution } from "../../../data/createJobRunRecordPorts";
import { createJobPipelineMessaging } from "../../../messaging/createJobPipelineMessaging";
import {
  buildDataProviderPorts,
  type DataProviderPorts,
} from "../../../data/buildDataProviderPorts";
import { resolveUniverseDepsFromStageInput } from "../../../workflows/universeDepsResidency";
import { resolveChainSourceForRequest } from "../../../workflows/brokerChainSourceResidency";
import { stageQueueSendFromEnv } from "../../../workflows/stageQueueTransport";
import { envStrings as envStringsFromEnv } from "../../../workflows/envStrings";
import { createPipelineStepRegistry } from "../../../services/enrichPipelineJobs";
import {
  buildWorkflowDeliverService,
  screenerStepDepsForWorkflow,
} from "../../../services/screenerPipelineJobs";
import { buildFeedJobRegistry } from "@supra/tap";
import { buildEnrichJobRegistry } from "../../../services/enrichJobs";
import { buildAnalyzeJobRegistry } from "../../../services/analyzeJobs";
import {
  buildGenerateJobRegistry,
  createTenantAwareCanonicalReportStore,
} from "../../../services/generateJobs";
import type { GenerateStepDeps } from "../../../services/generatePipelineJobs";
import { buildDeliverJobRegistry, createDeliverChannelSenders } from "@supra/pub/jobs";
import { createD1DeliverySuppressor } from "@supra/pub/screen";
import { recordPipelineGenerateReportFromEnv } from "@supra/pub/research";
import type { AsyncDeliverySuppressor } from "@supra/pub";
import { createFeedDatasetAdapter } from "@supra/tap";
import { createProviderCaptureAdapter } from "../../../data/createProviderCapturePorts";
import { createR2CaptureBlobStorage } from "../../../data/r2CaptureBlobAdapter";
import { createCaptureWiredFeedProvider } from "@supra/tap";
import { feedRunSettledObserverForEnv } from "@supra/tap";
import { resolveFeedJobTimeouts } from "@supra/tap";
import type { FeedStepDeps } from "@supra/tap";
import { createEnrichedDatasetAdapter } from "../../../data/createEnrichedDatasetPorts";
import { createAnalyzedDatasetPorts } from "../../../data/createAnalyzedDatasetPorts";
import { createGeneratedDatasetPorts } from "../../../data/createGeneratedDatasetPorts";
import { createDeliveryDatasetPorts } from "../../../data/createDeliveryDatasetPorts";
import { createD1IndexListDb, D1IndexListStore } from "../../../data/d1IndexListAdapter";
import { createD1JobStageEventStore } from "../../../data/d1JobStageEventAdapter";
import {
  createEtfHoldingsIndexMembershipAdapter,
  createIndexMembershipService,
  createListingsDerivedIndexMembershipAdapter,
  createWikipediaIndexMembershipAdapter,
  INDEX_MIN_MEMBERS,
} from "../../../trading";
import { fetchAllUsStockListings } from "../../../services/nasdaqListings";
import type { OptionsWorkflowStepDeps } from "../../../services/optionsPipelineJobs";
import { optionsChainStepDepsForWorkflow } from "../../../services/optionsChainPipelineJobs";
import { createWorkflowResearchStepDeps } from "../../../workflows/researchWorkflowStageDeps";
import { createHoldingsCsvFetcher } from "@supra/tap";
import { fetchWikipediaIndexHtml } from "../../../services/indexListJob";
import type { ResolvedFeedJobConfig } from "@supra/tap";
import { loadFeedJobConfigSnapshotOrDefaults } from "@supra/tap";
import { feedFirstPipelineStores, createFileFeedDefinitionsStore } from "@supra/tap";
import {
  buildSeedingJobDefinition,
  seedingStepDepsForHost,
} from "@supra/flo";
import { resolveSeedingCadenceMinutes } from "@supra/set";
import type { JobPipelineDeps } from "../../../services/jobPipelineEngine";
import type { JobEventSender } from "../../../services/jobPipelineEngine";
import type { JobPipelineTerminateRun } from "../../../services/jobPipelineEngine";
import type { JobPipelineRestartRun } from "../../../services/jobPipelineEngine";
import { sendManagedWorkflowEvent, terminateManagedWorkflowInstance, restartManagedWorkflowInstance, type ManagedWorkflowBinding } from "../../../workflows/workflowInstanceSeam";
import { JobPipelineError } from "../config/jobPipelineConfig";
import {
  runJobPipelineWorkflowFlow,
  type JobPipelineWorkflowPayload,
} from "../../../workflows/jobPipelineWorkflowFlow";
import type { JobRunOutcome } from "../../../services/jobPipelineEngine";
import { createShardJobAdapter } from "../../../data/createShardJobPorts";
import { meshTraceStoreForEnv } from "../../../data/createMeshTracePorts";
import { recordWorkflowTraceHop } from "../../../observability/meshTrace";
import { storeParentScreenReportCanonical } from "../../../services/parentScreenReportStore";
import type { ScreenerCollationTailDeps } from "../../../workflows/screenerCollation";
import { screenCommandFromArtifact } from "../../../workflows/screenerCollation";

export type { JobPipelineWorkflowPayload } from "../../../workflows/jobPipelineWorkflowFlow";

/** String-valued env entries (the registries' knob source) — one shared implementation, ./envStrings. */

/**
 * The generate-step wiring for this workflow residency
 * (#3538, #3940) — the mirror of the host's
 * generateStepDepsForScheduledAgent, so both residencies
 * wire the SAME tenant-aware leg: the canonical copy
 * writes through the orchestrator door into the
 * report-owning tenant's Orchestrator DO, never into a
 * store this residency owns. The leg resolves the tenant
 * per job (the job's configured reportOwnerLogin, else
 * this seam's bound owner — the configured service
 * identity); a job with no resolvable tenant records
 * not_wired with its coded reason.
 */
export function generateStepDepsForWorkflow(
  env: Env,
  stores: JobPipelineStores,
): GenerateStepDeps {
  return {
    registry: buildGenerateJobRegistry(envStringsFromEnv(env)),
    analyzedStore: createAnalyzedDatasetPorts(env),
    generatedStore: createGeneratedDatasetPorts(env),
    canonicalReportStore: createTenantAwareCanonicalReportStore({
      ownerLogin: getServiceUserLogin(env) ?? undefined,
      // Issue #6699 — the canonical row writes through the
      // env-only D1 store seam in this residency, not the
      // Orchestrator door.
      record: (input) => recordPipelineGenerateReportFromEnv(env, input),
    }),
    // Issue #6087: format assets persist to R2 where bound.
    formatAssetStore: createFormatAssetStore(env),
    shardsFor: async (jobId) =>
      (await stores.definitions.getDefinition(jobId))?.config.processing
        .shards ?? [],
    // SupraDoc #7152 — the one generate.apply handler writes its
    // canonical row + format blobs through this env (the engine
    // path's writer); the legacy handler ignores it.
    supraDocWriter: { env },
  };
}

/**
 * The feed-step wiring for this workflow residency (#3941,
 * sub of #3550) — the mirror of the host's
 * feedStepDepsForScheduledAgent, so both residencies wire the
 * SAME capture construction: the provider is built by the
 * capture factory with the D1 capture port and the R2-backed
 * metadata store (the workflow residency has no DO storage,
 * so the R2 seam stands in for the host's DO-shaped store).
 * The provider refuses by name where wiring genuinely cannot
 * be built (R2 unbound, AGENT_DB unbound, no service login
 * for the per-login providers) — "workflow residency" alone
 * is no longer such a case. The Worker env rides through so
 * the sentiment job can classify in workflow residency
 * exactly as on the host.
 */
export function feedStepDepsForWorkflow(
  env: Env,
  stores: JobPipelineStores,
  userLogin?: string,
  // #6799 — the resolved feed-job config, when the caller resolved
  // it (one read path: env > D1 row > file default). Omitted ⇒
  // env knobs + file defaults, exactly as before.
  feedJobConfig?: ResolvedFeedJobConfig,
): FeedStepDeps {
  const db = env.AGENT_DB;
  const envStrings = envStringsFromEnv(env);
  const universeStore = new D1IndexListStore(
    createD1IndexListDb(db as D1Database),
    feedJobConfig ? { keepPerIndex: feedJobConfig.keepPerIndex } : undefined,
  );
  const fetchHtml = fetchWikipediaIndexHtml;
  const capturePort = createProviderCaptureAdapter(env) ?? undefined;
  const blobStorage = createR2CaptureBlobStorage(env) ?? undefined;
  return {
    registry: buildFeedJobRegistry(
      feedJobConfig ? feedJobConfig.mergedKnobs(envStrings) : envStrings,
    ),
    // Issue #5823: the per-request override rides through to the
    // #3941 factory — the run's own login for the per-login
    // providers (never the host's service login) and the Yahoo
    // breaker (screener binds only). The feed step passes no
    // override, so its provider is exactly as before.
    providerFor: (def, opts) =>
      createCaptureWiredFeedProvider(def, {
        env,
        blobStorage,
        capturePort,
        // Issue #4171 — the dispatch's acting login rides the
        // payload, so per-login providers resolve exactly as
        // they did at the host door; absent one, the service
        // login stands (the scheduled-firing identity).
        userLogin: opts?.userLogin ?? userLogin ?? getServiceUserLogin(env) ?? undefined,
        ...(opts?.yahooBreaker ? { yahooBreaker: opts.yahooBreaker } : {}),
      }),
    universeStore,
    datasetStore: createFeedDatasetAdapter(env),
    indexRefresh: {
      store: universeStore,
      service: createIndexMembershipService({
        wikipedia: createWikipediaIndexMembershipAdapter(
          fetchHtml,
          undefined,
          feedJobConfig?.wikipediaLayouts,
        ),
        // #6799 — the holdings fetcher is bound for real (iShares CSV,
        // @supra/tap createHoldingsCsvFetcher): a Russell hydration
        // fetches through it. The URL template, product map, and
        // user agent come from the resolved feed-job config when
        // the caller resolved it; the fetcher's verified file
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
        listings: createListingsDerivedIndexMembershipAdapter(
          fetchAllUsStockListings,
        ),
        // #6799 — the index → source-family routing, resolved
        // from the feed-job config when present; the literal
        // switch inside the service is the file default.
        ...(feedJobConfig?.indexSourceByIndex
          ? { indexSource: feedJobConfig.indexSourceByIndex }
          : {}),
      }),
      // #7358 — the per-index floors ride the refresh wiring:
      // the resolved snapshot when the caller resolved the
      // config, else the file-default table — production
      // always guards, never runs a refresh unguarded.
      minMembersByIndex: feedJobConfig
        ? feedJobConfig.minMembersByIndex()
        : { ...INDEX_MIN_MEMBERS },
    },
    shardsFor: async (jobId) =>
      (await stores.definitions.getDefinition(jobId))?.config.processing
        .shards ?? [],
    userLogin: userLogin ?? getServiceUserLogin(env) ?? undefined,
    env,
    // #6799 — the resolved timeouts ride with the step deps
    // when the caller resolved the config.
    ...(feedJobConfig ? { feedJobTimeouts: feedJobConfig.timeouts } : {}),
    // #7358 — the resolved freshness budgets ride with the
    // step deps when the caller resolved the config.
    ...(feedJobConfig ? { feedJobMaxAgeDays: feedJobConfig.maxAgeDays } : {}),
  };
}

/**
 * The deliver-step suppressor for this workflow residency
 * (#4438): the door-backed async suppressor — claims go
 * through the shared Orchestrator instance's claims door
 * into the ONE mas_delivery_claims table, so a delivery
 * suppressed once stays suppressed across a restart/retry
 * of the run in this residency too. The door resolves
 * lazily on the first claim (the adapter memoizes it), so
 * deps objects build without touching the DO namespace; an
 * unbound namespace fails the first claim closed with the
 * gateway's named error — there is no in-memory fallback
 * in production wiring.
 */
export function createWorkflowDeliveryClaimsSuppressor(
  env: Env,
): AsyncDeliverySuppressor {
  return createD1DeliverySuppressor(env);
}

/** Build the flow deps from the worker environment (adapter-side only). */
export function optionsStepDepsForWorkflow(
  env: Env,
  stores: JobPipelineStores,
): OptionsWorkflowStepDeps {
  // #4473: the D1 data-provider ports, built once per deps object
  // and memoized (the build schema-ensures the platform tables;
  // the resolving steps resolve universe deps per stage step, and
  // each resolution must not re-run the build). The promise is
  // created lazily, on the first factory call, so deps objects
  // for runs carrying no universe input never touch D1.
  let portsPromise: Promise<DataProviderPorts> | undefined;
  return {
    definitions: stores.definitions,
    artifacts: stores.artifacts,
    env,
    // The chain source is the run's broker client, resolved per
    // invocation from the run's broker stage input (#3960): the
    // factory decodes the (broker, mode) descriptor from the
    // stored request and resolves through the platform registry,
    // so two runs may carry different brokers at the same time.
    // Runs carrying no input keep the legacy direct client
    // construction. Tokens resolve from KV via env + login
    // (getValidTokens), so the client is constructible in
    // workflow residency exactly as on the host. No login ⇒ no
    // source ⇒ the chain fetch fails honestly with the
    // screener's no-source error, never a crash.
    chainSourceFor: (userLogin, request, runId) =>
      resolveChainSourceForRequest(env, { userLogin, request, runId }),
    // Issue #4453: the stage-message queue, built from env — the
    // residency publishes one boundary message per stage through
    // the same queue the production legs publish through. Null
    // when the deployment binds no queue: the stages publish
    // nothing and the miss is warned, never failed. No scan-run
    // store is bound here, by decided-not-to (#4453): the
    // scan-run family lives in the per-login store every reader
    // reads, and no residency-side home exists — the persist
    // stage's named degradation is the contract.
    queue: stageQueueSendFromEnv(env),
    // #4473: the universe deps factory — the resolving steps call
    // it only when the stored request carries a universe stage
    // input. The ports build once (memoized above); the factory
    // itself resolves per invocation over those ports, with the
    // R2 capture store when REPORTS_BUCKET is bound.
    universeDepsFor: async (args) => {
      portsPromise ??= buildDataProviderPorts(env);
      return resolveUniverseDepsFromStageInput(env, args, {
        ports: await portsPromise,
      });
    },
  };
}

export function createJobPipelineWorkflowDeps(
  env: Env,
  opts?: {
    userLogin?: string;
    feedJobConfig?: ResolvedFeedJobConfig;
    /**
     * #7422 — apply the definitions switch to these deps. True
     * only for a non-screen workflow run (the workflow class
     * probes the screen command artifact first): OFF composes a
     * fresh in-memory definitions store seeded from the file
     * catalogues by the flow, ON passes D1 through unchanged.
     * Absent/false ⇒ D1 exactly as before — the screen dispatch
     * (which defines its per-run job into D1 at prepare time,
     * with no file catalogue to re-derive it) never sets it, and
     * test-only constructions keep today's behavior. The `stores`
     * binding below is what every closure in this factory reads
     * (engine, shardsFor, options steps), so gating it once gates
     * the whole residency.
     */
    applyDefinitionsSwitch?: boolean;
  },
): JobPipelineDeps {
  if (!env.AGENT_DB) {
    throw new JobPipelineError(
      "job_stores_unavailable",
      "Job pipeline workflow cannot build its stores: the AGENT_DB (D1 AgentDB) binding is not configured.",
    );
  }
  const db = env.AGENT_DB;
  const d1Stores = createJobPipelineStoresFromD1(db);
  const stores =
    opts?.applyDefinitionsSwitch === true && opts?.feedJobConfig
      ? feedFirstPipelineStores(
          d1Stores,
          opts.feedJobConfig.useStoredDefinitions,
          // Issue #7523 (supratap-SW-1) — DB-first with file fallback when
          // the switch is ON: a missing stored definition resolves
          // from the file catalogue at read time. The seeding job's
          // own definition composes here too, so the monthly
          // SupraTik dispatch resolves from file until the first
          // seed run writes its D1 row.
          createFileFeedDefinitionsStore(
            envStringsFromEnv(env),
            opts.feedJobConfig,
            [
              buildSeedingJobDefinition(
                resolveSeedingCadenceMinutes(envStringsFromEnv(env)),
              ),
            ],
          ),
        )
      : d1Stores;
  // #7422 — the switch was applied exactly when the stores above
  // are the file-first composition: OFF composes a fresh
  // in-memory definitions store, ON passes D1 through. The flag
  // rides the deps so the flow knows whether it must seed the
  // file-first definitions before dispatch.
  const definitionsFromFile =
    opts?.applyDefinitionsSwitch === true &&
    opts?.feedJobConfig !== undefined &&
    opts.feedJobConfig.useStoredDefinitions !== true;
  // Issue #5823: the feed deps are built once and shared — the feed
  // steps run through them, and the screener steps bind their
  // quote/history deps over the same #3941 provider construction.
  const feedDeps = feedStepDepsForWorkflow(
    env,
    stores,
    opts?.userLogin,
    opts?.feedJobConfig,
  );
  const runRecords = new D1JobRunRecordStore(createD1JobRunRecordDb(db, env));
  // S1 (#6115, §4) — the engine's records carry no tenant/platform;
  // the attribution (resolveLedgerAttribution, always total) fills
  // both before the store write, so the NOT NULL columns are never
  // null. A direct store.record here would stamp nulls and violate.
  const runAttribution = resolveLedgerAttribution(env);
  const messaging = createJobPipelineMessaging(env);
  const envStrings = envStringsFromEnv(env);
  return {
    stores,
    // #7422 — the resolved config rides the deps so the flow can
    // seed the file-first definitions when the switch is OFF.
    // Absent ⇒ the flow seeds nothing, exactly as before.
    ...(opts?.feedJobConfig ? { feedJobConfig: opts.feedJobConfig } : {}),
    // #7422 — true exactly when `stores.definitions` is the
    // file-first composition; the flow seeds from the files then.
    ...(definitionsFromFile ? { definitionsFromFile: true } : {}),
    runRecorder: {
      recordRun: async (record) => {
        await recordLedgerRunD1(runRecords, record, runAttribution);
      },
      listRuns: (jobId, limit) => runRecords.listByJob(jobId, limit),
      latestRun: (jobId) => runRecords.latestByJob(jobId),
    },
    publisher: messaging.ports?.publisher ?? null,
    // Issue #4171 — the feed settle observer rides this
    // residency too, through the ONE env wiring the host uses:
    // a workflow-resident feed run writes its Job outcomes row
    // exactly as a host-resident one did. The control factory
    // chains the OTel observer after it.
    runSettledObserver: feedRunSettledObserverForEnv(env),
    // Issue #4171 — the same env-resolved bounds the host
    // control carries, so the execution deadline and the
    // global stage default are identical in both residencies.
    // #6799 — the resolved timeouts win when the caller
    // resolved the config.
    feedExecutionDeadlineMs:
      opts?.feedJobConfig?.timeouts.executionMs ??
      resolveFeedJobTimeouts(envStrings).executionMs,
    // Issue #6333 (N8): the global stage default resolves through
    // the pipeline policy (settings > STAGE_TIMEOUT_MS > 600s) in
    // the engine — no host-side injection to shadow it.
    // #3535/#3536/#3537/#3538/#3539: the workflow residency composes THE same step
    // registry as the ScheduledAgent host (one registry, every
    // residency — the composed registry includes the J1
    // built-ins, the feed steps, enrich.apply, analyze.apply,
    // generate.apply, and deliver.apply). Residency
    // rule: the dataset and index-list stores are D1 here, and
    // the universe step runs (its service is a network fetch).
    // The feed step is wired in this residency too (#3941): its
    // provider is built by the capture factory with the D1
    // capture port and the R2-backed metadata store — the same
    // capture construction the host uses, minus the DO sql
    // handle this residency does not have — so a feed pull
    // dispatched here executes exactly as on the host. Where
    // wiring genuinely cannot be built (R2 unbound, AGENT_DB
    // unbound, no service login for the per-login providers)
    // the step still refuses FEED_JOB_NOT_CONFIGURED by name
    // rather than fetching uncaptured.
    // The enrich step's stores are both D1, so an enrich run
    // dispatched here executes fully in this residency. The
    // analyze step's stores are both D1 too (#3537), so an
    // analyze run dispatched here executes fully as well. The
    // generate step's dataset stores are both D1 (#3538), so a
    // generate run dispatched here also executes fully; its
    // canonical report-store seam (mas_reports) is wired
    // through the tenant-aware leg (#3940) — the generate
    // stage resolves the report-owning tenant per job and
    // writes the canonical copy through the env-only D1
    // store seam (#6699), so the row lands in D1 in this
    // residency too. A job with no resolvable tenant
    // records its canonical leg not_wired with its coded
    // reason on the generated artifact (generateJobs.ts
    // carries the rule).
    // The deliver step's dataset stores are both D1 too (#3539),
    // and its channel senders are env-built in this residency
    // exactly as on the host, so a deliver run dispatched here
    // also executes fully; a transport this deployment does not
    // configure records its channel not_configured per report
    // (deliverJobs.ts carries the rule). The screener steps
    // compose here too (#4190, wired in #4192; #5823): their
    // quote/history deps are bound over the #3941 provider from
    // the feed deps, so a screener job dispatched here executes
    // fully in this residency. The
    // options steps compose here too (#4289): the resolving
    // registration reads the dispatch request back out of the
    // stored definition and rebuilds the stage ports per
    // invocation, over the artifact-store stage storage — so an
    // options job dispatched here executes durably, with the
    // workflow step as the engine's journal.
    steps: createPipelineStepRegistry(
      feedDeps,
      {
        registry: buildEnrichJobRegistry(envStrings),
        datasetStore: createFeedDatasetAdapter(env),
        enrichedStore: createEnrichedDatasetAdapter(env),
        shardsFor: async (jobId) =>
          (await stores.definitions.getDefinition(jobId))?.config.processing
            .shards ?? [],
      },
      {
        registry: buildAnalyzeJobRegistry(envStrings),
        enrichedStore: createEnrichedDatasetAdapter(env),
        analyzedStore: createAnalyzedDatasetPorts(env),
        shardsFor: async (jobId) =>
          (await stores.definitions.getDefinition(jobId))?.config.processing
            .shards ?? [],
      },
      generateStepDepsForWorkflow(env, stores),
      {
        registry: buildDeliverJobRegistry(envStrings),
        generatedStore: createGeneratedDatasetPorts(env),
        deliveryStore: createDeliveryDatasetPorts(env),
        ...createDeliverChannelSenders(env as unknown as Record<string, unknown>),
        // Duplicate-delivery suppression, re-homed (#3943)
        // through durable D1 claims (#6699): the workflow
        // residency has no DO SQLite of its own, so the
        // suppressor claims first-wins in the D1
        // mas_delivery_claims table — the delivery-store
        // resume check is no longer the only durable
        // cross-run guard. An unbound AGENT_DB fails that
        // claim closed, never a silent send.
        suppressor: createWorkflowDeliveryClaimsSuppressor(env),
        shardsFor: async (jobId) =>
          (await stores.definitions.getDefinition(jobId))?.config.processing
            .shards ?? [],
        // Issue #5885 (6c): the flipped deliver node runs
        // generic deliver.apply — the workflow residency wires
        // the real sink (the workflow deliver service, #6699)
        // here, mirroring the host's deliverStepDepsForScheduledAgent.
        screenerDeliverOutcome: buildWorkflowDeliverService(env),
      },
      // Issue #4190 (#3550 S1, wired in #4192; #5823): the screener steps
      // compose here too — their quote/history deps are bound over the
      // #3941 provider from the feed deps, not at stage time.
      screenerStepDepsForWorkflow(env, feedDeps),
      // Issue #4289: the options steps compose here too — the
      // resolving registration, over the D1 definition + artifact
      // stores, so an options job dispatched here executes durably.
      optionsStepDepsForWorkflow(env, stores),
      // Issue #4780: the options-chain steps compose here too — the
      // chain job's six steps, resolved per invocation from the chain
      // on the stored definition, so a chain dispatched here executes
      // durably, with the workflow step as the engine's journal.
      optionsChainStepDepsForWorkflow(env),
      // Issue #5237: research steps (`analyze.ooda` and `evaluate.apply`) compose
      // into the shared registry in the workflow residency.
      createWorkflowResearchStepDeps(env),
      // Issue #7523: the seeding step composes here too — over the
      // raw D1 definitions store, so the drift read sees D1 alone.
      undefined,
      seedingStepDepsForHost(env, d1Stores.definitions, envStrings, opts?.feedJobConfig),
    ),
    /**
     * Issue #3955 — the delivery half of the event channel: an approval
     * decision (or a webhook, or a sibling stage) reaches the run's own
     * workflow instance through the one instance seam.
     */
    // #7523 — stage records in this residency too: the workflow
    // deps never set stageEvents, so R2 runs wrote no stage rows
    // while host runs did. Same D1 store the research engine wires.
    stageEvents: createD1JobStageEventStore(db, env),
    sendEvent: createJobPipelineWorkflowEventSender(env),
    terminateRun: createJobPipelineWorkflowTerminator(env),
    restartRun: createJobPipelineWorkflowRestart(env),
    invocation: "workflow-shard",
    // Issue #4782 S3 — the policy resolves from this env (the
    // platform-default layer); the engine reads nothing itself.
    env: envStrings,
  };
}

/**
 * Issue #3955 — the workflow residency's delivery channel. Absent when the
 * deployment binds no JOB_PIPELINE_WORKFLOW: the control plane then refuses
 * delivery by name instead of reporting a delivery that never happened.
 */
/**
 * Issue #5783 — the workflow residency's stop channel. Absent when the
 * deployment binds no JOB_PIPELINE_WORKFLOW: cancel then stays cooperative,
 * exactly as before this slice.
 */
export function createJobPipelineWorkflowTerminator(
  env: Env,
): JobPipelineTerminateRun | undefined {
  const binding = env.JOB_PIPELINE_WORKFLOW as unknown as
    | ManagedWorkflowBinding
    | undefined;
  if (!binding) return undefined;
  return async (request) => {
    await terminateManagedWorkflowInstance(binding, request.workflowInstanceId, {
      // The recorded choice (#5783): no step registers a platform rollback
      // handler yet — #5958 retires the hand-built compensation into them —
      // so a rollback here would claim work that does not exist.
      rollback: false,
    });
  };
}

/**
 * Issue #6552 — the workflow residency's rewind channel. Absent when the
 * deployment binds no JOB_PIPELINE_WORKFLOW: restartFromStage then refuses by
 * name rather than pretending the run moved.
 */
export function createJobPipelineWorkflowRestart(
  env: Env,
): JobPipelineRestartRun | undefined {
  const binding = env.JOB_PIPELINE_WORKFLOW as unknown as
    | ManagedWorkflowBinding
    | undefined;
  if (!binding) return undefined;
  return async (request) => {
    await restartManagedWorkflowInstance(binding, request.workflowInstanceId, {
      from: { name: request.fromStep },
    });
  };
}

export function createJobPipelineWorkflowEventSender(
  env: Env,
): JobEventSender | undefined {
  const binding = env.JOB_PIPELINE_WORKFLOW as unknown as
    | ManagedWorkflowBinding
    | undefined;
  if (!binding) return undefined;
  return async (request) => {
    if (!request.workflowInstanceId) {
      throw new JobPipelineError(
        "job_run_not_found",
        `Job "${request.jobId}" run "${request.runId}" has no workflow instance to receive event "${request.event}"; this run executes inline, so it cannot be woken by delivery.`,
      );
    }
    await sendManagedWorkflowEvent(binding, request.workflowInstanceId, {
      type: request.event,
      payload: request.payload,
    });
  };
}

/**
 * Issue #6836 — the screen collation tail deps for this
 * residency: the shard projection store, the parent
 * canonical row through the D1 service seam
 * (storeParentScreenReportCanonical — an R2-started run
 * never crosses to a Durable Object to record its parent
 * row), and the mesh trace hop recorder. Shared by the
 * workflow run and the dispatch seam.
 */
export function createScreenCollationTailDeps(env: Env): ScreenerCollationTailDeps {
  return {
    shardStore: createShardJobAdapter(env),
    storeParentReport: async (input) => {
      const stored = await storeParentScreenReportCanonical(env, input);
      return stored
        ? { stored: true, reportId: stored.reportId }
        : { stored: false, storeError: "Parent canonical row was not written (store refused or owner missing)." };
    },
    nowMs: () => Date.now(),
    traceHop: async (cmd, event) => {
      try {
        await recordWorkflowTraceHop(meshTraceStoreForEnv(env), cmd, event);
      } catch {
        // Best-effort by design (the #1743 degradation rule).
      }
    },
  };
}

/**
 * #6739 — the workflow run builds its deps under the payload login.
 * `JobPipelineWorkflow.run` threads `event.payload.userLogin` into
 * `createJobPipelineWorkflowDeps` so per-login providers resolve under
 * the run owner, matching the generic workflow residency; a payload
 * without a login builds deps without one (the factory then falls back
 * to the service login for per-login providers). This seam is what the
 * #6739 pin guards: the run owner must ride the deps, never silently
 * drop. The carrier rework (#6998 slice 4, gated on #1078) swaps what
 * this seam carries, not the seam itself.
 */
export function workflowDepsOptsForPayload(
  payload: Pick<JobPipelineWorkflowPayload, "userLogin">,
): { userLogin?: string } {
  return { ...(payload.userLogin ? { userLogin: payload.userLogin } : {}) };
}

export class JobPipelineWorkflow extends PortThinkWorkflow<
  any,
  JobPipelineWorkflowPayload,
  DefaultProgress,
  Env
> {
  async run(
    event: WorkflowEvent<JobPipelineWorkflowPayload>,
    step: WorkflowStep,
  ): Promise<JobRunOutcome> {
    // #7422 — the workflow run resolves the feed-job config once
    // (degrade to file defaults, logged) and applies the
    // definitions switch to non-screen runs only: OFF composes a
    // fresh in-memory definitions store the flow seeds from the
    // file catalogues; ON keeps D1. The load never reads the
    // definitions store itself. Screen instances share this run,
    // but their per-run definition lives in D1 (prepare defines
    // it there; no file catalogue can re-derive it), so the
    // switch must not gate them — the screen command artifact
    // is the discriminator the flow already uses, and the
    // artifacts store is D1 in both compositions, so the probe
    // reads D1 exactly once and only when the binding exists
    // (unbound ⇒ the factory refuses closed, as before).
    const feedJobConfig = await loadFeedJobConfigSnapshotOrDefaults(this.env);
    let isScreenRun = false;
    if (this.env.AGENT_DB) {
      const probeStores = createJobPipelineStoresFromD1(this.env.AGENT_DB);
      isScreenRun =
        (await screenCommandFromArtifact(probeStores, event.payload.jobId)) !== null;
    }
    const deps = createJobPipelineWorkflowDeps(this.env, {
      ...workflowDepsOptsForPayload(event.payload),
      feedJobConfig,
      ...(isScreenRun ? {} : { applyDefinitionsSwitch: true }),
    });
    // Issue #4454 — the workflow instance id is the replay
    // proof: stable across replays of this instance, distinct
    // across instances, so a replayed flow can prove it
    // dispatched the still-running run it resumes.
    return runJobPipelineWorkflowFlow(deps, {
      ...step,
      // Issue #5781 — adapt the platform step: configured steps
      // carry the platform ctx (attempt/config) into the callback.
      do: async <T,>(name: string, configOrFn: unknown, maybeFn?: (ctx: never) => Promise<T>): Promise<T> =>
        (typeof configOrFn === "function"
          ? step.do(name, configOrFn as () => Promise<never>)
          : step.do(
              name,
              configOrFn as { retries: { limit: number; delay: number; backoff: "exponential" }; timeout: number },
              (ctx) => (maybeFn as (ctx: never) => Promise<never>)(ctx as never),
            )) as Promise<T>,
    }, event.payload, {
      workflowInstanceId: event.instanceId,
      screenTail: createScreenCollationTailDeps(this.env),
    });
  }
}
