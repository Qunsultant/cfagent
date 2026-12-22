/**
 * Issue #7523 — Data Providers domain routes (the data-providers
 * family: providers, feed jobs, feed-job config, and the seeding
 * trigger).
 *
 * Phase A bridge (#7388 pattern): the legacy `/api/data-providers`
 * routes this change touches are declared with descriptive
 * per-field Zod schemas (named fields + catchall for the shapes
 * the handler already serves) and dispatched to the UNTOUCHED
 * legacy handler (`src/server/routes/handlers/dataProviders.ts`)
 * through the opsDataApi auth + deps seam. No new refusals: a body
 * the schema cannot describe still reaches the handler (the
 * bridge's onError delegates to the matched handler), and paths
 * this module does not declare fall through to
 * `handleOpsDataWorkerRoutes` exactly as today.
 *
 * The seeding trigger (POST /api/data-providers/seed) is NEW and
 * strict from day one: no body, field-level Zod on the response,
 * platform-admin or tenant-admin only (SupraWho), acting identity
 * required (SupraSec), and the run goes through the sync-host
 * pipeline control so one SupraRec ledger row carries the run.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { buildDataProviderPorts } from "../../../data/buildDataProviderPorts";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "../../../server/routes/workerApiDispatch";
import { handleDataProviderRoutes } from "../../../server/routes/handlers/dataProviders";
import {
  resolveScheduleControlCaller,
} from "../../../server/routes/handlers/schedules";
import type { Env } from "../../../types";
import {
  createDomainOpenApiApp,
  dispatchOpenApiDomainApp,
  registerBridgedDomainRoute,
  type DomainHandlerFn,
  type DomainHonoEnv,
} from "./domainBridge";
import { SEEDING_JOB_ID } from "@supra/flo";
import { getPipelineDispatcher } from "../../../supra/supraflo/doors/pipelineDispatcher";
import { canTriggerReseed, seedingAccessRefusal } from "@supra/who";
import { requireSeedingDispatchIdentity } from "@supra/sec";

const TAG = "Data providers";

/** The opsDataApi seam, reused verbatim: session auth, audit, ports, legacy handler. */
const wrapDataProviders: DomainHandlerFn = async (
  request,
  env,
  url,
  path,
  waiter,
) => {
  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;
  const { userLogin, subPath, normalizedRequest } = auth;
  const audit = createWorkerAuditFn(env, userLogin, waiter);
  const subUrl = new URL(normalizedRequest.url);
  const ports = await buildDataProviderPorts(env);
  return handleDataProviderRoutes(
    undefined,
    undefined,
    {
      env,
      configPort: ports.config,
      capturePort: ports.captures,
      userLogin,
      recordAudit: async (type, agent, payload) => {
        audit(type, agent, payload);
      },
    },
    normalizedRequest,
    subUrl,
    subPath,
    userLogin,
  );
};

// --- Descriptive Phase A schemas (named fields + catchall) ---

const FeedJobRunRecordSchema = z
  .object({
    runId: z.string(),
    trigger: z.string(),
    kind: z.string().nullable().optional(),
    status: z.enum(["completed", "partial", "failed"]),
    requested: z.number(),
    received: z.number(),
    failed: z.number(),
    missingSymbols: z.array(z.string()),
    codedError: z.string().nullable(),
    errorMessage: z.string().nullable(),
    startedAt: z.string(),
    finishedAt: z.string(),
  })
  .catchall(z.unknown());

const FeedJobSnapshotSchema = z
  .object({
    artifactId: z.string(),
    asOf: z.string(),
    ageSeconds: z.number(),
    rowsPersisted: z.number(),
    stale: z.boolean(),
  })
  .catchall(z.unknown());

const FeedJobDatasetSchema = z
  .object({
    jobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    elements: z.array(z.string()),
    universeLabel: z.string(),
    cadenceMinutes: z.number(),
    staleAfterMinutes: z.number(),
    state: z.enum(["never-run", "ready", "not-configured"]),
    lastRun: FeedJobRunRecordSchema.nullable(),
    history: z.array(FeedJobRunRecordSchema),
    snapshot: FeedJobSnapshotSchema.nullable(),
  })
  .catchall(z.unknown());

const FeedJobPipelineSchema = z
  .object({
    state: z.string(),
    currentRunId: z.string().nullable(),
    lastRunStatus: z.string().nullable(),
    lastRunAt: z.string().nullable(),
    lastError: z.string().nullable().optional(),
    runStartedAt: z.string().nullable().optional(),
    stuck: z.boolean().optional(),
  })
  .catchall(z.unknown());

const FeedJobScheduleSchema = z
  .object({
    enabled: z.boolean(),
    interval: z.string().nullable(),
    cron: z.string().nullable(),
  })
  .catchall(z.unknown());

const FeedJobSchema = z
  .object({
    jobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    label: z.string(),
    family: z.string().optional(),
    consumers: z.array(z.string()).optional(),
    feed: FeedJobDatasetSchema.nullable(),
    pipeline: FeedJobPipelineSchema.nullable(),
    nextScheduledRun: z.string().nullable(),
    schedule: FeedJobScheduleSchema.nullable().optional(),
  })
  .catchall(z.unknown());

const DataProviderCaptureAggregatesSchema = z
  .object({
    totalCaptures: z.number(),
    capturedCount: z.number(),
    failedCount: z.number(),
    failureRate: z.number(),
    lastSuccessAt: z.string().nullable(),
    lastFailureAt: z.string().nullable(),
    consecutiveFailures: z.number(),
    totalRawBytes: z.number(),
    capturesLast24h: z.number(),
    failuresLast24h: z.number(),
  })
  .catchall(z.unknown());

/** The run record the enrich / analyze / generate / deliver halves serve (#3536–#3539). */
const JobFamilyRunRecordSchema = z
  .object({
    runId: z.string(),
    trigger: z.string(),
    kind: z.string().nullable().optional(),
    startedAt: z.string(),
    finishedAt: z.string(),
    status: z.enum(["completed", "partial", "failed"]),
    requested: z.number(),
    received: z.number(),
    failed: z.number(),
    codedError: z.string().nullable(),
    errorMessage: z.string().nullable(),
  })
  .catchall(z.unknown());

const JobFamilyPipelineSchema = z
  .object({
    state: z.string(),
    currentRunId: z.string().nullable(),
    lastRunStatus: z.string().nullable(),
    lastRunAt: z.string().nullable(),
    lastError: z.string().nullable().optional(),
    runStartedAt: z.string().nullable().optional(),
    stuck: z.boolean().optional(),
    lastRunTrigger: z.string().nullable().optional(),
    lastRunKind: z.string().nullable().optional(),
  })
  .catchall(z.unknown());

const JobFamilySnapshotSchema = z
  .object({
    artifactId: z.string(),
    asOf: z.string(),
    ageSeconds: z.number(),
    stale: z.boolean(),
  })
  .catchall(z.unknown());

const EnrichJobDatasetSchema = z
  .object({
    jobId: z.string(),
    feedJobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    elements: z.array(z.string()),
    universeLabel: z.string(),
    cadenceMinutes: z.number(),
    staleAfterMinutes: z.number(),
    state: z.enum(["never-run", "ready"]),
    lastRun: FeedJobRunRecordSchema.nullable(),
    history: z.array(FeedJobRunRecordSchema),
    snapshot: JobFamilySnapshotSchema.extend({
      rowsPersisted: z.number(),
      inputArtifactId: z.string(),
      inputRunId: z.string(),
      inputAsOf: z.string(),
      elements: z.array(z.string()),
    }).nullable(),
  })
  .catchall(z.unknown());

const EnrichJobSchema = z
  .object({
    jobId: z.string(),
    feedJobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    label: z.string(),
    enrich: EnrichJobDatasetSchema.nullable(),
    pipeline: JobFamilyPipelineSchema.nullable(),
    nextScheduledRun: z.string().nullable(),
  })
  .catchall(z.unknown());

const AnalyzeJobSummarySchema = z
  .object({
    symbols: z.number(),
    advancers: z.number(),
    decliners: z.number(),
    flat: z.number(),
    meanMomentum: z.number().nullable(),
    meanCompositeScore: z.number().nullable(),
    topByComposite: z.array(z.object({ symbol: z.string(), score: z.number() })),
    bottomByComposite: z.array(z.object({ symbol: z.string(), score: z.number() })),
  })
  .catchall(z.unknown());

const AnalyzeJobDatasetSchema = z
  .object({
    jobId: z.string(),
    enrichJobId: z.string(),
    feedJobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    ruleSets: z.array(z.string()),
    universeLabel: z.string(),
    cadenceMinutes: z.number(),
    staleAfterMinutes: z.number(),
    state: z.enum(["never-run", "ready"]),
    lastRun: JobFamilyRunRecordSchema.nullable(),
    history: z.array(JobFamilyRunRecordSchema),
    snapshot: JobFamilySnapshotSchema.extend({
      rowsPersisted: z.number(),
      inputArtifactId: z.string(),
      inputRunId: z.string(),
      inputAsOf: z.string(),
      ruleSets: z.array(z.string()),
      summary: AnalyzeJobSummarySchema,
    }).nullable(),
  })
  .catchall(z.unknown());

const AnalyzeJobSchema = z
  .object({
    jobId: z.string(),
    enrichJobId: z.string(),
    feedJobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    label: z.string(),
    analyze: AnalyzeJobDatasetSchema.nullable(),
    pipeline: JobFamilyPipelineSchema.nullable(),
    nextScheduledRun: z.string().nullable(),
  })
  .catchall(z.unknown());

const GenerateJobReportSchema = z
  .object({
    kind: z.string(),
    title: z.string(),
    formatsGenerated: z.array(z.string()),
    formatsFailed: z.array(z.string()),
    canonicalStatus: z.enum(["stored", "deduped", "not_wired", "failed"]),
    canonicalReportId: z.string().nullable(),
  })
  .catchall(z.unknown());

const GenerateJobDatasetSchema = z
  .object({
    jobId: z.string(),
    analyzeJobId: z.string(),
    enrichJobId: z.string(),
    feedJobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    reports: z.array(z.string()),
    formats: z.array(z.string()),
    universeLabel: z.string(),
    cadenceMinutes: z.number(),
    staleAfterMinutes: z.number(),
    state: z.enum(["never-run", "ready"]),
    lastRun: JobFamilyRunRecordSchema.nullable(),
    history: z.array(JobFamilyRunRecordSchema),
    snapshot: JobFamilySnapshotSchema.extend({
      reportsPersisted: z.number(),
      formatsPersisted: z.number(),
      inputArtifactId: z.string(),
      inputRunId: z.string(),
      inputAsOf: z.string(),
      reports: z.array(GenerateJobReportSchema),
    }).nullable(),
  })
  .catchall(z.unknown());

const GenerateJobSchema = z
  .object({
    jobId: z.string(),
    analyzeJobId: z.string(),
    enrichJobId: z.string(),
    feedJobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    label: z.string(),
    generate: GenerateJobDatasetSchema.nullable(),
    pipeline: JobFamilyPipelineSchema.nullable(),
    nextScheduledRun: z.string().nullable(),
  })
  .catchall(z.unknown());

const DeliverJobChannelSchema = z
  .object({
    channel: z.string(),
    status: z.enum(["delivered", "failed", "not_configured", "already_delivered"]),
    target: z.string().nullable(),
  })
  .catchall(z.unknown());

const DeliverJobReportSchema = z
  .object({
    kind: z.string(),
    title: z.string(),
    channels: z.array(DeliverJobChannelSchema),
  })
  .catchall(z.unknown());

const DeliverJobDatasetSchema = z
  .object({
    jobId: z.string(),
    generateJobId: z.string(),
    analyzeJobId: z.string(),
    enrichJobId: z.string(),
    feedJobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    channels: z.array(z.string()),
    universeLabel: z.string(),
    cadenceMinutes: z.number(),
    staleAfterMinutes: z.number(),
    state: z.enum(["never-run", "ready"]),
    lastRun: JobFamilyRunRecordSchema.nullable(),
    history: z.array(JobFamilyRunRecordSchema),
    snapshot: JobFamilySnapshotSchema.extend({
      pairsDelivered: z.number(),
      channelsDelivered: z.array(z.string()),
      inputArtifactId: z.string(),
      inputRunId: z.string(),
      inputAsOf: z.string(),
      reports: z.array(DeliverJobReportSchema),
    }).nullable(),
  })
  .catchall(z.unknown());

const DeliverJobSchema = z
  .object({
    jobId: z.string(),
    generateJobId: z.string(),
    analyzeJobId: z.string(),
    enrichJobId: z.string(),
    feedJobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    label: z.string(),
    deliver: DeliverJobDatasetSchema.nullable(),
    pipeline: JobFamilyPipelineSchema.nullable(),
    nextScheduledRun: z.string().nullable(),
  })
  .catchall(z.unknown());

const PipelineChainStageSchema = z
  .object({
    stage: z.enum(["feed", "enrich", "analyze", "generate", "deliver"]),
    jobId: z.string(),
    nodePath: z.string(),
    status: z.enum(["completed", "running", "failed", "stopped", "cancelled", "pending", "not-run"]),
    units: z.number(),
    completedUnits: z.number(),
    error: z.string().nullable(),
    jobState: z.string().nullable(),
    jobLastRunStatus: z.string().nullable(),
    jobLastRunAt: z.string().nullable(),
  })
  .catchall(z.unknown());

const PipelineChainSchema = z
  .object({
    jobId: z.string(),
    feedJobId: z.string(),
    enrichJobId: z.string(),
    analyzeJobId: z.string(),
    generateJobId: z.string(),
    deliverJobId: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    label: z.string(),
    stages: z.array(PipelineChainStageSchema),
    frontier: z.enum(["feed", "enrich", "analyze", "generate", "deliver"]).nullable(),
    // The chain pipeline carries the latest run's trigger/kind and
    // the last error as REQUIRED fields (#4767); the other families'
    // pipelines do not, so the chain gets its own pipeline shape
    // instead of the shared optional-extras one.
    pipeline: z
      .object({
        state: z.string(),
        currentRunId: z.string().nullable(),
        lastRunStatus: z.string().nullable(),
        lastRunAt: z.string().nullable(),
        lastRunTrigger: z.string().nullable(),
        lastRunKind: z.string().nullable(),
        lastError: z.string().nullable(),
      })
      .catchall(z.unknown())
      .nullable(),
    nextScheduledRun: z.string().nullable(),
  })
  .catchall(z.unknown());

const DataProviderHealthSchema = z
  .object({
    status: z.enum(["healthy", "degraded", "down", "no-data"]),
    totalCaptures: z.number(),
    capturedCount: z.number(),
    failedCount: z.number(),
    failureRate: z.number(),
    lastSuccessAt: z.string().nullable(),
    lastFailureAt: z.string().nullable(),
    consecutiveFailures: z.number(),
    totalRawBytes: z.number(),
    capturesLast24h: z.number(),
    failuresLast24h: z.number(),
    byCapability: z.record(z.string(), DataProviderCaptureAggregatesSchema),
  })
  .catchall(z.unknown());

const DataProviderSchema = z
  .object({
    id: z.string(),
    name: z.string().nullable().optional(),
    adapterKind: z.string(),
    lifecycleState: z.string(),
    enabled: z.boolean(),
    precedence: z.number(),
    credentialRef: z.string().nullable(),
    config: z.record(z.string(), z.unknown()),
    createdAt: z.string(),
    updatedAt: z.string(),
    declaredCapabilities: z.array(z.string()),
    verification: z
      .object({
        verifiedAt: z.string(),
        summary: z.string(),
        verifiedBy: z.string(),
      })
      .catchall(z.unknown())
      .nullable(),
    serving: z.boolean(),
    health: DataProviderHealthSchema,
    feedJobs: z.array(FeedJobSchema).optional(),
    enrichJobs: z.array(EnrichJobSchema).optional(),
    analyzeJobs: z.array(AnalyzeJobSchema).optional(),
    generateJobs: z.array(GenerateJobSchema).optional(),
    deliverJobs: z.array(DeliverJobSchema).optional(),
    pipelineChains: z.array(PipelineChainSchema).optional(),
  })
  .catchall(z.unknown());

const CapabilityRouteSchema = z
  .object({
    capability: z.string(),
    primaryProviderId: z.string(),
    gapFillProviderId: z.string().nullable(),
    minTier: z.enum(["freemium", "premium"]),
    resolves: z.boolean(),
    resolvedPrimaryId: z.string().nullable(),
    resolvedGapFillId: z.string().nullable(),
    error: z.string().optional(),
  })
  .catchall(z.unknown());

const DataProvidersListResponseSchema = z
  .object({
    providers: z.array(DataProviderSchema),
    routes: z.array(CapabilityRouteSchema),
  })
  .catchall(z.unknown());

const FeedRunResultSchema = z
  .object({
    jobId: z.string(),
    runId: z.string(),
    status: z.enum(["completed", "partial", "failed"]),
    artifactId: z.string(),
    requested: z.number(),
    received: z.number(),
    failed: z.number(),
    missingSymbols: z.array(z.string()),
    codedError: z.string().nullable(),
    errorMessage: z.string().nullable().optional(),
    startedAt: z.string(),
    finishedAt: z.string(),
  })
  .catchall(z.unknown());

const FeedRunResponseSchema = z
  .object({
    run: FeedRunResultSchema,
    feed: FeedJobDatasetSchema,
  })
  .catchall(z.unknown());

const FeedJobActionResponseSchema = z
  .object({
    jobId: z.string(),
    action: z.enum(["run", "pause", "resume", "cancel", "retry"]),
    status: z.string(),
    dispatchId: z.string().optional(),
    residency: z.string().optional(),
    run: FeedRunResultSchema.optional(),
    feed: FeedJobDatasetSchema.optional(),
  })
  .catchall(z.unknown());

const FeedDatasetUniverseSchema = z.union([
  z
    .object({
      kind: z.literal("index"),
      index: z.string(),
      label: z.string(),
      snapshotDate: z.string().nullable(),
      sourceLabel: z.string().nullable(),
      size: z.number(),
    })
    .catchall(z.unknown()),
  z
    .object({
      kind: z.literal("symbols"),
      symbols: z.array(z.string()),
      label: z.string(),
      snapshotDate: z.null(),
      sourceLabel: z.null(),
      size: z.number(),
    })
    .catchall(z.unknown()),
]);

const FeedArtifactPreviewResponseSchema = z
  .object({
    jobId: z.string(),
    dataset: z.string(),
    artifactId: z.string(),
    asOf: z.string(),
    universe: FeedDatasetUniverseSchema,
    run: FeedJobRunRecordSchema,
    preview: z.object({
      dataset: z.string(),
      rows: z.number(),
      sample: z.array(z.unknown()),
    }),
  })
  .catchall(z.unknown());

const FeedJobConfigJobSchema = z
  .object({
    id: z.string(),
    sourceId: z.string(),
    dataset: z.string(),
    cadenceMinutes: z.number(),
    staleAfterMinutes: z.number(),
    cadenceSource: z.enum(["env", "d1", "file"]),
    staleSource: z.enum(["env", "d1", "file"]),
    optionsChainsShards: z.number(),
    optionsChainsShardsSource: z.enum(["env", "d1", "file"]),
  })
  .catchall(z.unknown());

const FeedJobConfigResponseSchema = z
  .object({
    config: z.record(
      z.string(),
      z
        .object({
          value: z.unknown(),
          source: z.enum(["env", "d1", "file"]),
        })
        .catchall(z.unknown()),
    ),
    jobs: z.array(FeedJobConfigJobSchema),
  })
  .catchall(z.unknown());

/**
 * The config POST body: `{ values: { "<key>": <value>, ... } }`
 * — the wrapper is the handler's contract (a null value deletes
 * the D1 row, returning it to env / file). The known global keys
 * are named (per-field); per-job / per-index keys
 * (`feedJob:<jobId>:cadenceMinutes`, `feedJob:holdings:etf:<index>`,
 * …) ride the catchall — their key set is dynamic by construction,
 * so no fixed object can name them. The bridge does not enforce
 * this body (Phase A); the handler validates each entry fail-closed.
 */
const FeedJobConfigBodySchema = z.object({
  values: z
    .object({
      "feedJob:timeouts:refreshMs": z.number().positive().optional(),
      "feedJob:timeouts:fetchMs": z.number().positive().optional(),
      "feedJob:timeouts:captureMs": z.number().positive().optional(),
      "feedJob:timeouts:executionMs": z.number().positive().optional(),
      "feedJob:timeouts:verifyMs": z.number().positive().optional(),
      "feedJob:maxAgeDays:wikipedia": z.number().positive().optional(),
      "feedJob:maxAgeDays:holdings": z.number().positive().optional(),
      "feedJob:holdings:urlTemplate": z.string().optional(),
      "feedJob:holdings:products": z.record(z.string(), z.unknown()).optional(),
      "feedJob:userAgent": z.string().optional(),
      "feedJob:indexLists:keepPerIndex": z.number().positive().optional(),
      "feedJob:indexLists:etfExcludeSymbols": z.array(z.string()).optional(),
      "feedJob:useStoredDefinitions": z.boolean().optional(),
      "feedJob:optionsChains:contractPageCap": z.number().positive().optional(),
      "feedJob:optionsChains:contractLimit": z.number().positive().optional(),
      "feedJob:optionsChains:snapshotSymbolLimit": z.number().positive().optional(),
    })
    .catchall(z.unknown()),
});

const FeedJobActionParamsSchema = z.object({
  id: z.string().min(1),
  jobId: z.string().min(1),
  action: z.enum(["run", "pause", "resume", "cancel", "retry"]),
});

const FeedJobIdParamsSchema = z.object({
  id: z.string().min(1),
  jobId: z.string().min(1),
});

const ProviderIdParamsSchema = z.object({
  id: z.string().min(1),
});

// --- The seeding trigger: strict from day one (no body) ---

const SeedTriggerResponseSchema = z.object({
  runId: z.string(),
  jobId: z.literal("supraflo-seeding"),
  state: z.enum([
    "idle",
    "queued",
    "running",
    "paused",
    "completed",
    "failed",
    "cancelled",
  ]),
  descriptor: z.string().nullable(),
});

export function registerDataProvidersRoutes(
  app: OpenAPIHono<DomainHonoEnv>,
): void {
  registerBridgedDomainRoute(app, {
    method: "get",
    path: "/api/data-providers",
    tag: TAG,
    summary: "List data providers with their feed-job surfaces",
    description:
      "The one read the Data Providers / Feeds pages use: provider configs + routes + servability, with each provider's feed jobs as pipeline surface views. Falls back to the feed catalog when the pipeline host is unbound (#6046).",
    responseSchema: DataProvidersListResponseSchema,
    handler: wrapDataProviders,
  });
  registerBridgedDomainRoute(app, {
    method: "get",
    path: "/api/data-providers/feed-jobs/config",
    tag: TAG,
    summary: "Read the feed-job config view",
    description:
      "The merged feed-job config (env > D1 > file) with each value's source, plus the per-job cadence / freshness / shards rows. Operator-only, server-side.",
    responseSchema: FeedJobConfigResponseSchema,
    handler: wrapDataProviders,
  });
  registerBridgedDomainRoute(app, {
    method: "post",
    path: "/api/data-providers/feed-jobs/config",
    tag: TAG,
    summary: "Write feed-job config overrides",
    description:
      "Writes only the values the caller passes; the handler validates each entry fail-closed (400 naming the key). A null value deletes the D1 row, returning it to env / file.",
    requestBody: FeedJobConfigBodySchema,
    responseSchema: FeedJobConfigResponseSchema,
    handler: wrapDataProviders,
  });
  registerBridgedDomainRoute(app, {
    method: "post",
    path: "/api/data-providers/{id}/feed-run",
    tag: TAG,
    summary: "Run one provider's feed job now",
    description:
      "Dispatches the provider's feed job through the pipeline host door and returns the settled run outcome + the fresh status block. A run that fails at the provider still answers 200 with run.status \"failed\" + codedError.",
    requestParams: ProviderIdParamsSchema,
    responseSchema: FeedRunResponseSchema,
    handler: wrapDataProviders,
  });
  registerBridgedDomainRoute(app, {
    method: "post",
    path: "/api/data-providers/{id}/feed-jobs/{jobId}/{action}",
    tag: TAG,
    summary: "Run / manage one feed job",
    description:
      "run | pause | resume | cancel | retry a feed job through the pipeline host. run / resume / retry start a dispatch (start-only by default, returning the queued dispatch); the settled run is read back through the feed-run route.",
    requestParams: FeedJobActionParamsSchema,
    responseSchema: FeedJobActionResponseSchema,
    handler: wrapDataProviders,
  });
  registerBridgedDomainRoute(app, {
    method: "get",
    path: "/api/data-providers/{id}/feed-artifact",
    tag: TAG,
    summary: "Read the latest persisted feed artifact preview",
    description:
      "The bounded preview of the provider's persisted dataset copy. Never fetches from a provider.",
    requestParams: ProviderIdParamsSchema,
    requestQuery: z.object({ limit: z.string().optional() }),
    responseSchema: FeedArtifactPreviewResponseSchema,
    handler: wrapDataProviders,
  });

  // #7523 — the seeding trigger: strict, no body, admin-only.
  app.openapi(
    createRoute({
      method: "post",
      path: "/api/data-providers/seed",
      tags: [TAG],
      summary: "Trigger a re-seed of providers, routes, and feed job definitions",
      description:
        "Runs the one SupraFlo seeding job on demand (providers + capability routes + the 13 parameterized feed definitions + the seeding job's own definition, idempotent D1 writes, one SupraRec ledger row per run). Platform admins and tenant admins only; the dispatch carries the caller's authenticated identity. The run dispatches through the one pipeline door (runPipelineJob) — file-first when the D1 definition is absent, DB-first otherwise.",
      responses: {
        200: {
          description: "Seeding run settled",
          content: {
            "application/json": { schema: SeedTriggerResponseSchema },
          },
        },
        401: {
          description: "Unauthorized",
          content: {
            "application/json": {
              schema: z.object({ error: z.string() }),
            },
          },
        },
        403: {
          description: "Forbidden — not a platform or tenant admin",
          content: {
            "application/json": {
              schema: z.object({ error: z.string() }),
            },
          },
        },
      },
    }),
    async (c) => {
      const env: Env = c.env;
      const auth = await authenticateWorkerApiRequest(
        c.req.raw,
        env,
        new URL(c.req.url),
        "/api/data-providers/seed",
      );
      if (!auth.ok) {
        return c.json({ error: "Unauthorized: a signed-in session is required." }, 401);
      }
      let actingLogin: string;
      try {
        actingLogin = requireSeedingDispatchIdentity(auth.userLogin);
      } catch (err) {
        return c.json(
          { error: err instanceof Error ? err.message : String(err) },
          401,
        );
      }
      const caller = await resolveScheduleControlCaller(
        auth.normalizedRequest,
        {
          env,
          getScreenerExecutionContext: async () => ({
            userLogin: actingLogin,
          }),
        },
      );
      if (
        !canTriggerReseed({
          isPlatformAdmin: caller.kind === "platform-admin",
          isTenantAdmin: caller.kind === "tenant-admin",
        })
      ) {
        return c.json({ error: seedingAccessRefusal() }, 403);
      }
      // #7523 (one dispatch door, 2026-12-11) — the deploy-time
      // seed trigger dispatches through THE door (runPipelineJob
      // via the pipeline dispatcher), the same door the Workflows
      // catalogue, MCP/chat, and SupraTik use; the direct
      // sync-host control.runJob beside it is gone. The door's
      // outcome carries no step descriptor — the counts live on
      // the run's ledger row, read on Workflow Runs.
      const outcome = await getPipelineDispatcher(env).runPipelineJob(
        SEEDING_JOB_ID,
        { userLogin: actingLogin, trigger: "manual" },
      );
      return c.json(
        {
          runId: outcome.runId,
          jobId: SEEDING_JOB_ID,
          state: outcome.state as
            | "idle" | "queued" | "running" | "paused"
            | "completed" | "failed" | "cancelled",
          descriptor: null,
        } as const,
        200,
      );
    },
  );
}

const dataProvidersApp = createDomainOpenApiApp();
registerDataProvidersRoutes(dataProvidersApp);

export async function handleUnifiedDataProvidersRoutes(
  request: Request,
  env: Env,
  _url: URL,
  _path: string,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  return dispatchOpenApiDomainApp(dataProvidersApp, request, env, ctx);
}
