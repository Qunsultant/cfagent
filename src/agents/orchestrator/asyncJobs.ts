/**
 * Issue #992: Async jobs (submit / recover / read / execute the mas_async_jobs queue) — extracted from
 * OrchestratorAgent (src/agents/orchestrator.ts) with no behaviour
 * change. The class keeps state/lifecycle ownership and composes
 * these functions through the context builder in orchestrator.ts;
 * each function receives its dependencies explicitly via
 * AsyncJobsContext.
 *
 * Issue #2358 (#1976 step 4a): every storage statement of this
 * module now serves through the async-job ports
 * (src/data/asyncJobPorts.ts — Queue / Read / Maintenance roles,
 * composed by src/data/createAsyncJobPorts.ts over the context's
 * sql handle). This module keeps the domain logic: display-name
 * derivation, chain stamping, follow-up planning, the executor's
 * capability dispatch, and the claim's orchestration. The claim
 * itself is the port's guarded UPDATE (audit R-7: NOT
 * transaction-wrapped — serialization + the guard + the
 * rowsWritten verification are the mechanism, pinned as-is).
 */

import type { AgentContext, ScheduleOptions } from "agents";
import type { DatabaseORM } from "../../orm";
import { TradingPlatformRegistry, type DataProviderId } from "../../trading";
import { resolveTenantBroker } from "../../services/tenantProviders";
import type {
  AgentName,
  AsyncJobChannel,
  AsyncJobKind,
  AsyncJobPayload,
  AsyncJobRecord,
  AsyncJobStatus,
  AsyncJobSubmission,
  AsyncJobTrigger,
  Env,
  PipelineStage,
} from "../../types";
import { recordScreeningActivity } from "../../services/screeningActivity";
import {
  createAgentScheduleExecutorDepsForDo,
  nlqPortToAgentSdkAdapter,
  nlqPortToScheduleAlarms,
} from "../../services/agentScheduleCapability";
import { resolveEffectiveScheduleFloor, resolveEffectiveScheduleStartPaused } from "../../services/scheduleControls";
import { buildFeedJobRegistry } from "../../services/feedJobs";
import { FEED_PIPELINE_CATALOG, resolveFeedJob } from "../../services/feedPipelineJobs";
import { createJobRunRecordAdapter } from "../../data/createJobRunRecordPorts";
import { resolveIaaaTenant } from "../../security/iaaaGithubEndToEnd";
import {
  buildLedgerLinkage,
  recoveryProvenance,
  restampLedgerLinkageAsyncJobId,
  stampLedgerLinkageIntoResult,
  systemProvenance,
} from "../../services/consolidatedScheduling";
import type { NLQSchedulingPort, NLQStockScreenPort } from "../nlq";
import { BusinessError, codedMessage, resolveOutcome } from "../../outcomes/outcomeAspects";
import { recordBlockingAuditAsync } from "../../security/auditChain";
import { auditEventPort } from "../../data/createAuditEventPorts";
import type { AttributionEnvelopeOverride } from "../../security/attributionEnvelope";
import {
  enforceServiceDispatch,
  resolveAsyncJobIdentity,
} from "../../security/serviceDispatch";
import { getServiceUserLogin } from "../../security/serviceIdentity";
import type { MembershipStore } from "../../security/authorization";
import { enforceOwnerDispatch } from "../../security/runRevocationGate";
import { sessionStore } from "../../security/session";
import { lookupInternalUserIdByLogin } from "../../security/iaaaMigration";
import { executeMCPTool } from "../../mcps/openaimp";
import { recordTraceHopBestEffort } from "../../data/createMeshTracePorts";
import { childContextOfTraceparent } from "../../observability/meshTrace";
import { executeNaturalLanguageQuery } from "../nlq";
import { newAsyncJobId } from "../../services/executionTreeIds";
import {
  NLQ_MODE_SWITCH,
  levelsForNlq,
  nlqConfigErrorEvent,
  resolveNlqMode,
} from "../../config/nlqModes";
import { getUserDid } from "../did";
import { resolveStuckRunAlertThresholdMs } from "../../config/stuckRunAlert";
import {
  DEFAULT_STALE_RUNNING_REAP_MS,
  STALE_RUNNING_REAP_ENV_VAR,
  STALE_RUNNING_REAP_SETTING_KEY,
  STALE_SWEEP_BATCH_LIMIT_ENV_VAR,
  STALE_SWEEP_BATCH_LIMIT_SETTING_KEY,
  resolveStaleAsyncJobReapPolicy,
} from "../../config/staleAsyncJobReap";
import { maybeAlertServeFailure } from "../../observability/alertingList";
import { postSlackText } from "../resourceGoals";
import { fetchSlackPost, type SlackDeliveryEnv } from "../social/delivery";
import { createAsyncJobPorts, type AsyncJobPorts } from "../../data/createAsyncJobPorts";
import { createInMemoryJobPipelineStores } from "../../data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../../data/inMemoryJobRunRecordAdapter";
import type { JobPipelineStores } from "../../data/jobPipelinePorts";
import type { JobRunTrigger } from "../../data/jobRunRecordPorts";
import { createJobPipelineControl } from "../../services/jobPipelineControlFactory";
import {
  jobRunRecorderFromStore,
  type JobPipelineControl,
} from "../../services/jobPipelineEngine";
import {
  createAsyncCapabilityStepRegistry,
  type AsyncCapability,
  type AsyncCapabilityExecution,
  type AsyncCapabilityStepHandler,
  type AsyncCapabilityStepResult,
} from "../../services/asyncCapabilitySteps";
import {
  createDeliverySuppressor,
  deliveryDestinationFor,
  scopedDeliveryClaimRunId,
  type DeliverySuppressor,
} from "../../workflows/screenDeliverySuppression";
import { envStrings } from "../../workflows/envStrings";
import {
  inferTenantFromDeliveryId,
  resolveAndVerifySlackRecipientAtDelivery,
  resolveAndVerifyWebhookRecipientAtDelivery,
  resolveEnvChannelRecipientBinding,
  verifyEmailRecipientAtDelivery,
} from "../../services/channelRecipientVerification";
import { createOptionsDiscoveryPorts } from "../../data/createOptionsDiscoveryPorts";
import { createD1UnifiedSchedulePorts } from "../../data/createUnifiedSchedulePorts";
import { createDiscoveryService } from "../../services/discoveryService";
import { buildDataProviderPorts } from "../../data/buildDataProviderPorts";
import { createFitDiscoveryRunner } from "../../services/fitDiscoveryRunner";
import { getOtelJobPipelineObservers } from "../../observability/otelJobPipelineObservers";
import { normalizeJobRunTrigger } from "../../data/jobRunRecordPorts";
import {
  followupChannelLabel,
  formatLifecycleNotification,
  formatUndeliverableNotification,
  isEmailAllowed,
  planDeliveryFollowups,
  planInitialFollowups,
  planLifecycleNotifications,
  plannedDeliveryChannels,
  resolveHttpJobChain,
  resolveScreenerFollowupConfig,
  screenerKindForPath,
  screenerKindLabel,
  screenerOutcomeFromHttpJob,
  type FollowupLifecycleEvent,
  type FollowupReportResult,
  type ScreenerRunOutcome,
} from "../../services/screenerFollowups";
import { readPipelineSettings, resolvePipelinePolicy, shouldNotify } from "../../services/pipelinePolicy";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator/asyncJobs",
});

/**
 * Ports the async-job functions receive from the class. Table/state
 * ownership stays in OrchestratorAgent (ensureTables/getOrm are the
 * class's own); executeAsyncJob re-enters the class's routeRequest for
 * queued HTTP jobs exactly as before.
 */
export interface AsyncJobsContext {
  env: Env;
  agentCtx: AgentContext;
  /**
   * Issue #3922: optional per-login settings reader (the
   * hosting instance's mas_settings read), forwarded into the
   * mcp.tool execution context — the mesh screen door's ND
   * gate resolves its stored layer through it when a queued
   * screen executes. Absent → the gate stays env-only.
   */
  readSettingRaw?: (key: string) => string | null;
  ensureTables: () => AgentContext["storage"]["sql"];
  sessionKey: () => string;
  schedule: (when: Date | number | string, callback: string, payload?: unknown, options?: ScheduleOptions) => Promise<unknown>;
  audit: (
    type: string,
    agent: AgentName | "judge" | "nlq" | "orchestrator",
    payload: Record<string, unknown>,
    // Issue #6100: optional explicit envelope dimensions the caller
    // already resolved (tenant / correlation); the boundary fills
    // the rest and the override wins per field.
    envelope?: AttributionEnvelopeOverride,
  ) => void;
  getOrm: () => DatabaseORM;
  /**
   * Issue #6554 (F1) — the engine the async capability executes
   * through. The orchestrator builder wires its DO-backed control;
   * a context without one falls back to an in-process control
   * inside executeAsyncJob (the queue row stays the durable truth).
   */
  engine?: JobPipelineControl;
  routeRequest: (request: Request) => Promise<Response>;
  nlqSchedulingPort: () => NLQSchedulingPort;
  nlqStockScreenPort: () => NLQStockScreenPort;
  /** #2331 slice 2: the membership store the dispatch guard checks
   *  service identities against. The orchestrator builder supplies the
   *  KV store; a context without one denies every service dispatch
   *  (fail closed — an unverifiable service identity never runs). */
  serviceMembershipStore?: MembershipStore;
  /**
   * #3154 (Q6): owner-identity resolver for the revocation-mid-run
   *  consumer. When supplied, the execution guard uses it instead
   *  of the default iaaa-alias lookup over sessionStore(ctx.env).
   *  The default keeps production contexts (built by the
   *  orchestrator builder, which does not set this port) working
   *  with no builder change.
   */
  resolveOwnerInternalUserId?: (login: string) => Promise<string | null>;
  /**
   * Issue #2867: the (runId, destination) delivery suppressor
   * for followup.deliver jobs. The orchestrator builder may
   * supply one; otherwise the executor creates an in-memory
   * suppressor on this context (the per-instance pattern of
   * the context's scheduled slot sets). A context without one
   * still suppresses within the instance — a duplicate send
   * is never silent. Issue #2913 (G6): the orchestrator
   * builder supplies the SQL-backed suppressor, so
   * production claims survive an instance eviction.
   */
  deliverySuppressor?: DeliverySuppressor;
  /** Issue #2567: the stuck-running alert delivery hook. The
   *  orchestrator builder wires the Slack operator surface
   *  (postSlackText); a context without one still claims + audits
   *  the detection (async_job.stuck_detected) so a stuck run is
   *  never invisible. Invoked fire-and-forget off the read path;
   *  the implementation audits its own delivery outcome. */
  notifyStuckRun?: (info: StuckRunAlertInfo) => Promise<void>;
  /** Issue #1123: artifact lookups for followup.report jobs — the
   *  ScreenerAgent's stored PDFs, by kind and run key. */
  followupReportPort: () => {
    getStockPdf: (userLogin: string, key: string) => Promise<{ fileName: string } | null>;
    getOptionsPdf: (userLogin: string, key: string) => Promise<{ fileName: string } | null>;
  };
  /** Issue #1123 S3: channel deliveries for followup.deliver jobs. The
   *  port owns content + transport (Slack/email/webhook services); the
   *  executor owns policy (allowlist, skip) and job state. */
  followupDeliveryPort: () => {
    deliver: (input: {
      channel: AsyncJobChannel;
      userLogin: string;
      outcome: import("../../services/screenerFollowups").ScreenerRunOutcome;
      artifacts: Array<{ key: string; fileName: string }>;
      /** #6558: the execution deadline's abort signal. The
       *  transports behind the port do not consume it yet
       *  (follow-up work); the field is the seam they consume
       *  it through. */
      signal?: AbortSignal;
    }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
    /** Issue #1123 S4: text-only lifecycle notifications. */
    notify: (input: {
      channel: AsyncJobChannel;
      userLogin: string;
      text: string;
      /** #6558: the execution deadline's abort signal (same seam
       *  as deliver above). */
      signal?: AbortSignal;
    }) => Promise<{ ok: boolean; error?: string; detail?: string }>;
  };
}

const ASYNC_JOB_KINDS: readonly AsyncJobKind[] = ["main", "report", "delivery", "notification"];
const ASYNC_JOB_CHANNELS: readonly AsyncJobChannel[] = ["email", "slack", "webhook"];
const PIPELINE_STAGES: readonly PipelineStage[] = ["feed", "generate", "store", "serve", "deliver"];

/** The family's ports over the context's sql handle (#2358). */
function ports(ctx: AsyncJobsContext): AsyncJobPorts {
  return createAsyncJobPorts(ctx.agentCtx.storage.sql as never);
}

/**
 * Issue #2358: the family's ONE DDL home is the queue port's
 * ensureSchema (base table + session index + gate index + the
 * probed graph migration). OrchestratorAgent.ensureTables calls
 * this in place of its former inline table-creation block.
 */
export function ensureAsyncJobTables(sql: AgentContext["storage"]["sql"]): void {
  createAsyncJobPorts(sql as never).queue.ensureSchema();
}

/**
 * Issue #1123: additive job-graph migration for mas_async_jobs —
 * parent_job_id / job_kind / channel, probed and added when missing so
 * existing DO tables upgrade in place. Called from
 * OrchestratorAgent.ensureTables after the table creation.
 * Consolidation C3 (#1277): the same probed migration adds the
 * stage-chain columns — not_before (per-stage timing), stage and
 * chain_id (stage identity) — all nullable, so legacy rows read as
 * unchained.
 *
 * @deprecated Superseded by the queue port's ensureSchema
 * (src/data/asyncJobPorts.ts, composed by
 * src/data/createAsyncJobPorts.ts) — #2358 (#1976 step 4a). Kept
 * as a delegation shim for the existing call sites and pins: it
 * runs the port's full schema ensure (base + indexes + the same
 * probed migration), which is idempotent and a no-op beyond the
 * migration on an existing table.
 */
export function ensureAsyncJobGraphColumns(sql: AgentContext["storage"]["sql"]): void {
  createAsyncJobPorts(sql as never).queue.ensureSchema();
}

/** Issue #1123: map a row's graph columns onto record fields, tolerating
 *  legacy rows (job_kind NULL/'main', no parent/channel). */
function jobGraphFields(row: Record<string, unknown>): {
  parentJobId?: string;
  jobKind: AsyncJobKind;
  channel?: AsyncJobChannel;
  stage?: PipelineStage;
  chainId?: string;
  notBefore?: string;
  trigger?: AsyncJobTrigger | null;
  triggeredBy?: string | null;
  scheduleId?: string | null;
  tenantId?: string | null;
} {
  const kind = ASYNC_JOB_KINDS.find((k) => k === row.job_kind);
  const channel = ASYNC_JOB_CHANNELS.find((c) => c === row.channel);
  const stage = PIPELINE_STAGES.find((s) => s === row.stage);
  return {
    parentJobId: typeof row.parent_job_id === "string" && row.parent_job_id ? row.parent_job_id : undefined,
    jobKind: kind ?? "main",
    channel,
    stage,
    chainId: typeof row.chain_id === "string" && row.chain_id ? row.chain_id : undefined,
    notBefore: typeof row.not_before === "string" && row.not_before ? row.not_before : undefined,
    // Issue #3810: provenance stamped at submission. An invalid
    // stored value is dropped (never rendered); NULL = the
    // submission carried none.
    trigger: ASYNC_JOB_TRIGGERS.find((t) => t === row.trigger) ?? null,
    triggeredBy: typeof row.triggered_by === "string" && row.triggered_by ? row.triggered_by : null,
    scheduleId: typeof row.schedule_id === "string" && row.schedule_id ? row.schedule_id : null,
    // Issue #4623: the tenant the job was submitted for. NULL on legacy rows
    // and in deployments that cannot attribute — rendered as "Not recorded".
    tenantId: typeof row.tenant_id === "string" && row.tenant_id ? row.tenant_id : null,
  };
}

/** Issue #3810: the closed run-level trigger domain for provenance. */
const ASYNC_JOB_TRIGGERS: readonly AsyncJobTrigger[] = ["manual", "scheduled", "autonomous", "webhook", "agent"];

/**
 * Issue #3810: map a §4 ledger trigger (the five-valued
 * JobRunLedgerTrigger the follow-up planners stamp) onto the
 * run-level trigger — or NULL when it is not one. "worker-cron"
 * is a scheduled trigger; "async-chain" is not a trigger at all
 * (the chain step inherits its trigger from the chain), and
 * "unknown" stays unknown. Never invents.
 */
function ledgerTriggerToJobTrigger(value: unknown): AsyncJobTrigger | null {
  if (value === "manual" || value === "scheduled") return value;
  if (value === "worker-cron") return "scheduled";
  return null;
}

/**
 * Issue #3810: resolve the provenance a submission stamps onto its
 * row. Explicit submission fields win; otherwise the payload's
 * §4 ledgerLinkage (stamped by the follow-up planners) is the
 * fallback source. A trigger that is neither explicit nor
 * mappable stays NULL — the read model renders that as
 * "Not recorded", never invented.
 */
export function resolveJobProvenance(job: AsyncJobSubmission): {
  trigger: AsyncJobTrigger | null;
  triggeredBy: string | null;
  scheduleId: string | null;
} {
  const explicit = ASYNC_JOB_TRIGGERS.find((t) => t === job.trigger);
  const triggeredBy = typeof job.triggeredBy === "string" && job.triggeredBy ? job.triggeredBy : null;
  const explicitScheduleId = typeof job.scheduleId === "string" && job.scheduleId ? job.scheduleId : null;
  if (explicit) {
    return { trigger: explicit, triggeredBy, scheduleId: explicitScheduleId };
  }
  const linkage = (job.payload as Record<string, unknown> | undefined)?.ledgerLinkage;
  const link = linkage && typeof linkage === "object" ? (linkage as Record<string, unknown>) : null;
  return {
    trigger: link ? ledgerTriggerToJobTrigger(link.trigger) : null,
    triggeredBy,
    scheduleId:
      explicitScheduleId ??
      (link && typeof link.scheduleId === "string" && link.scheduleId ? link.scheduleId : null),
  };
}

/** Consolidation C3 (#1277): whole seconds from now until an ISO
 *  not-before time — the arming delay for a deferred job (0 when the
 *  time has passed or is unparseable). */
function delaySecondsUntil(iso: string | undefined, nowMs: number): number {
  if (!iso) return 0;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return 0;
  return Math.max(0, Math.ceil((at - nowMs) / 1000));
}

/** Consolidation C3 (#1277): record one stage transition in the
 *  screening activity log, so a chain's stages are visible per stage
 *  (with held/failed/skipped reasons) in the screening activity feed
 *  — never invisible (the #1209 anti-pattern). Recording follows the
 *  activity log's own contract: it never throws. */
function recordStageTransition(
  ctx: AsyncJobsContext,
  input: {
    userLogin?: string;
    stage: PipelineStage;
    chainId?: string;
    jobId: string;
    status: "completed" | "failed" | "skipped" | "held";
    reason?: string;
  },
): void {
  const userLogin = input.userLogin || ctx.sessionKey();
  const reasonText = input.reason ? `: ${input.reason}` : "";
  recordScreeningActivity(ctx.agentCtx.storage.sql, {
    userLogin,
    kind: "stage",
    summary: `Stage ${input.stage} ${input.status}${reasonText}`,
    detail: {
      chainId: input.chainId ?? null,
      jobId: input.jobId,
      stage: input.stage,
      status: input.status,
      reason: input.reason ?? null,
    },
    refId: input.jobId,
  });
}

/**
 * Issue #4623 — the tenant a submission belongs to.
 *
 * Resolved from the submitting login through the account store (the same
 * resolver the tick and the delivery identity use), memoized for a minute so
 * a chain's many shard submissions do not each pay for the read. Best effort:
 * an unavailable store yields null, and the caller decides what null means
 * (refuse in a deployment that can attribute tenants, record it honestly in
 * one that cannot).
 */
const SUBMISSION_TENANT_TTL_MS = 60_000;
const submissionTenantCache = new Map<string, { tenantId: string | null; atMs: number }>();

async function resolveSubmissionTenant(env: Env, userLogin: string): Promise<string | null> {
  const now = Date.now();
  const cached = submissionTenantCache.get(userLogin);
  if (cached && now - cached.atMs < SUBMISSION_TENANT_TTL_MS) return cached.tenantId;
  let tenantId: string | null = null;
  try {
    const { createCommercialAdapter, ensureCommercialSchema } = await import(
      "../../data/createCommercialPorts"
    );
    const { resolveTickTenant } = await import("../../services/paidScreenSubmission");
    const commercial = createCommercialAdapter(env as { AGENT_DB?: unknown });
    if (commercial) {
      await ensureCommercialSchema(commercial.db);
      const tenant = await resolveTickTenant(commercial, { userId: userLogin, env });
      tenantId = tenant.tenantId ?? null;
    }
  } catch {
    tenantId = null;
  }
  submissionTenantCache.set(userLogin, { tenantId, atMs: now });
  return tenantId;
}

/** Issue #4623: a submission this deployment cannot attribute to a tenant. */
export class AsyncJobTenantUnresolvedError extends Error {
  constructor(public readonly userLogin: string) {
    super(
      "This deployment can attribute jobs to a tenant, but this submission could not be attributed. Nothing was queued.",
    );
    this.name = "AsyncJobTenantUnresolvedError";
  }
}

export async function submitAsyncJob(ctx: AsyncJobsContext,
  job: AsyncJobSubmission,
): Promise<{ jobId: string; status: "queued"; statusUrl: string }> {
  ctx.ensureTables();
  const queue = ports(ctx).queue;
  // Issue #5175 slice 3: the async-job id mints through the one leaf
  // minter (`job:<uuid>`) — the §4 rule (asyncJobId IS the row's own
  // job_id) is unchanged, only the mint site moves.
  const jobId = newAsyncJobId();
  // Issue #3121 S4 — the follow-up row's own id: a submission whose
  // payload carries ledgerLinkage (stamped by the follow-up planners
  // with the chain-parent main job id — the only id that exists at
  // plan time) is restamped here with the minted row's own id before
  // serializing. The §4 rule is asyncJobId IS the row's own job_id;
  // the parent link rides parent_job_id, unchanged. A payload
  // without ledgerLinkage is untouched (never coerced) — and a retry
  // resubmission keeps its original trigger/schedule/workflow
  // linkage, restamping only the id to the retry's own job.
  const payloadJson = JSON.stringify(restampLedgerLinkageAsyncJobId(job.payload, jobId));
  if (new TextEncoder().encode(payloadJson).byteLength > 17_000_000) {
    throw new Error("Async job payload exceeds the 17 MB serialized storage limit.");
  }
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  queue.pruneTerminalBefore(ctx.sessionKey(), cutoff);
  queue.pruneTerminalToCap(ctx.sessionKey(), 500);
  const now = new Date().toISOString();
  // Consolidation C4 (#1329): a generic http.request job whose payload
  // carries stageChain is submitted as its chain's generate stage —
  // the same idiom as the bridge (chainId minted when stageChain is
  // present). An explicit stage/chainId on the submission wins; a job
  // without stageChain is untouched (the degenerate case).
  const payloadStageChain = (job.payload as Record<string, unknown> | undefined)?.stageChain;
  const httpChainStage = job.capability === "http.request" && payloadStageChain && !job.stage ? "generate" : job.stage;
  const httpChainId = job.capability === "http.request" && payloadStageChain && !job.chainId ? crypto.randomUUID() : job.chainId;
  const displayName = job.displayName ?? (job.capability === "http.request"
    ? `${job.payload.method} ${job.payload.pathAndQuery.split("?")[0]}`
    : job.capability === "mcp.tool"
      ? `MCP: ${job.payload.toolName}`
      : job.capability === "nlq.execute"
        ? `NLQ: ${job.payload.query.slice(0, 100)}`
        : job.capability === "followup.report"
          ? "Generate report"
          : job.capability === "followup.deliver"
            ? "Deliver report"
            : job.capability === "followup.notify"
              ? "Notify"
              : job.capability === "shard.execute"
                ? `Shard: ${(job.payload as { shard: { stage: string; key: string } }).shard.stage}/${(job.payload as { shard: { stage: string; key: string } }).shard.key}`
                : job.capability === "feed.snapshot"
                  ? `Feed snapshot: ${((job.payload as { symbols?: Array<{ symbol?: string }> }).symbols ?? []).map((s) => s.symbol).filter(Boolean).join(", ").slice(0, 100) || "universe"}`
                  : `Task: ${(job.payload as { title?: string }).title ?? job.capability}`);
  // Issue #3810: provenance stamped at submission — explicit fields
  // win, else the payload's §4 ledgerLinkage; NULL when neither
  // names a trigger (the read model renders "Not recorded", never
  // invented).
  const provenance = resolveJobProvenance(job);
  // Issue #4623: every queued job carries its tenant. An explicit tenant on
  // the submission wins; otherwise it resolves from the submitting login. In
  // a deployment that HAS an account store (AGENT_DB), a job we cannot
  // attribute is refused rather than queued under an invented tenant — the
  // queue's one tenant rule, enforced at the door. A deployment without the
  // store records null honestly and audits it.
  const explicitTenant = (job as { tenantId?: string | null }).tenantId ?? null;
  const tenantId =
    explicitTenant ?? (await resolveSubmissionTenant(ctx.env, ctx.sessionKey()));
  if (!tenantId) {
    if (ctx.env && (ctx.env as { AGENT_DB?: unknown }).AGENT_DB) {
      throw new AsyncJobTenantUnresolvedError(ctx.sessionKey());
    }
    // Issue #6100: the envelope carries what this path knows — the
    // submitting login as principal (this module's sessionKey-as-login
    // convention) and the job id as correlation. The tenant is null
    // by definition here: that IS the event.
    ctx.audit(
      "async_job.tenant_unresolved",
      "orchestrator",
      {
        jobId,
        capability: job.capability,
        userLogin: ctx.sessionKey(),
      },
      { principalId: ctx.sessionKey(), correlationId: jobId },
    );
  }
  queue.insertQueued({
    jobId,
    sessionId: ctx.sessionKey(),
    capability: job.capability,
    displayName,
    payloadJson,
    nowIso: now,
    parentJobId: job.parentJobId ?? null,
    jobKind: job.jobKind ?? "main",
    channel: job.channel ?? null,
    notBefore: job.runAt ?? null,
    stage: httpChainStage ?? null,
    chainId: httpChainId ?? null,
    trigger: provenance.trigger,
    triggeredBy: provenance.triggeredBy,
    scheduleId: provenance.scheduleId,
    tenantId,
  });


  try {
    // Consolidation C3 (#1277): a job with a not-before time is armed
    // at the remaining delay instead of immediately — the executor
    // still refuses an early claim (defense in depth for re-arms).
    // Issue #3121 S1 — the executeAsyncJob arming is framework
    // machinery, not a user schedule: it carries origin system /
    // async-job-arm provenance in its payload.
    await ctx.schedule(delaySecondsUntil(job.runAt, Date.now()), "executeAsyncJob", { jobId, provenance: systemProvenance("async-job-arm") } satisfies AsyncJobPayload, {
      idempotent: true,
      retry: { maxAttempts: 1 },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    queue.failQueued(
      jobId,
      `Could not schedule async work: ${message}`,
      new Date().toISOString(),
      // Issue #3811: an arming failure is a job failure — it carries
      // the generic code.
      FAILURE_ASYNC_JOB_FAILED_CODE,
    );
    throw error;
  }

  // Issue #6100: stamp the envelope the submission already resolved —
  // the tenant (explicit or resolved above), the submitting login as
  // principal (this module's sessionKey-as-login convention), the job
  // id as correlation.
  ctx.audit(
    "async_job.queued",
    "orchestrator",
    { jobId, capability: job.capability },
    { tenantId, principalId: ctx.sessionKey(), correlationId: jobId },
  );
  return { jobId, status: "queued", statusUrl: `/api/jobs/${jobId}` };
}

export async function recoverQueuedAsyncJobs(ctx: AsyncJobsContext): Promise<void> {
  ctx.ensureTables();
  const pending = ports(ctx).read.listQueued(ctx.sessionKey());
  for (const row of pending) {
    const jobId = row.job_id;
    try {
      // Consolidation C3 (#1277): re-arm at the remaining delay — a
      // deferred stage must not fire early just because the DO
      // restarted and recovered its queue. Issue #3121 S1 — a
      // recovery re-arm carries origin system / recovery provenance.
      await ctx.schedule(
        delaySecondsUntil(typeof row.not_before === "string" ? row.not_before : undefined, Date.now()),
        "executeAsyncJob",
        { jobId, provenance: recoveryProvenance() } satisfies AsyncJobPayload,
        {
          idempotent: true,
          retry: { maxAttempts: 1 },
        },
      );
    } catch (error) {
      structuredLog.error("asyncJobs.recover_queued_async_job_reschedule_failed", {
        message: `[OrchestratorAgent] Could not reschedule queued async job ${jobId}:`,
        jobId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/** Issue #6167: the host version the platform reports for THIS
 *  execution, or null when the platform reports none. The platform
 *  reports a version id, not a restart cause — the version is the
 *  only host identity a reap can compare against the claim-time
 *  stamp.
 *
 *  Issue #6216: the PRIMARY source is the deploy-time git SHA
 *  (`CF_DEPLOY_VERSION`, injected by the deploy workflow into
 *  wrangler.jsonc vars). A plain var IS visible in the Durable
 *  Object env, where `CF_VERSION_METADATA` is not — the #6167 claim
 *  stamped null in the DO because it read only
 *  `CF_VERSION_METADATA`. The deploy var is preferred BECAUSE it is
 *  the only source available in both contexts (Worker entrypoint
 *  and DO), so a claim and a reap always agree when it is set.
 *  `CF_VERSION_METADATA.id` stays as the fallback for contexts
 *  where the deploy var was never injected (a local/dev deploy).
 *
 *  The deploy var must be a full 40-hex git SHA: a non-SHA value
 *  means the injection never ran (the wrangler.jsonc placeholder
 *  `<DEPLOY_VERSION>`), and a constant placeholder must never read
 *  as a version — every claim would then carry the same fake
 *  version and every reap would misread "same-version", including
 *  after a real deploy. A failed injection reads as unknown, not
 *  as a fake version. Exported for the #6216 pins. */
const DEPLOY_VERSION_SHA = /^[0-9a-f]{40}$/;
export function hostVersionFromEnv(env: unknown): string | null {
  const record = env as Record<string, unknown> | undefined;
  const deployVersion = record?.CF_DEPLOY_VERSION;
  if (typeof deployVersion === "string" && DEPLOY_VERSION_SHA.test(deployVersion)) {
    return deployVersion;
  }
  const id = record?.CF_VERSION_METADATA as { id?: unknown } | undefined;
  return typeof id?.id === "string" && id.id.length > 0 ? id.id : null;
}

/** Issue #6167: the restart class a reap names from the claim-time
 *  host version against the version at reap time. "deploy" — the
 *  version changed, so a deploy restarted the host (the #3907 /
 *  #4002 recovery case). "same-version" — the version did NOT
 *  change, so the restart was an eviction / hibernation / crash,
 *  not a deploy. "unknown" — either side reported no version, so
 *  the class stays unnamed (the #4418 fallback). */
type OrphanRestartClass = "deploy" | "same-version" | "unknown";
function restartClassFor(claimVersion: string | null | undefined, reapVersion: string | null): OrphanRestartClass {
  if (!claimVersion || !reapVersion) return "unknown";
  return claimVersion === reapVersion ? "same-version" : "deploy";
}

/** Issue #6167: a stillborn orphan — the executor died within
 *  STILLBORN_ORPHAN_MS of its claim, before the first heartbeat
 *  and before any stage completed. The last-activity stamp is
 *  written only by the claim, the 2-minute heartbeat, and
 *  terminal transitions, so a last activity within this bound of
 *  the claim IS the claim itself: the dispatch died on arrival,
 *  before doing real work (the three 2026-11-22 feed orphans
 *  died 0.3–3.4s after their claims). A bound, not 0: the
 *  claim-to-last-activity write is the same instant, but a
 *  clock read can land a millisecond either side.
 *
 *  The bound is a named constant, following the RECOVERY_REARM_CAP
 *  precedent in this file: the recovery bounds are named in code,
 *  not externalized config (see the #6167 PR body — the repo's
 *  no-hard-coding rule is noted there, and externalizing this
 *  bound is a follow-up, not this slice). */
const STILLBORN_ORPHAN_MS = 10_000;
function isStillbornOrphan(row: {
  started_at: string | null;
  last_activity_at: string | null;
}): boolean {
  const startedMs = row.started_at ? Date.parse(row.started_at) : Number.NaN;
  if (Number.isNaN(startedMs)) return false;
  // No activity stamp (legacy row) reads as the claim itself —
  // the row never recorded activity past the claim.
  const lastMs = row.last_activity_at ? Date.parse(row.last_activity_at) : startedMs;
  if (Number.isNaN(lastMs)) return false;
  // Issue #6216: the stillborn window is symmetric — the last
  // activity must be within STILLBORN_ORPHAN_MS of the claim on
  // EITHER side. A last activity well BEFORE the claim is not a
  // stillborn (the executor cannot have died before it started);
  // it is a temporally inconsistent row, and the old one-sided
  // check (`diff <= bound`) misread it as stillborn — the #4002
  // recovery seeds carry last-activity stamps minutes before
  // their start stamps, and the #6216 gate (which refuses on
  // unknown + stillborn) would have refused their re-arms. A
  // millisecond either side is the #6167 clock-skew tolerance;
  // minutes before the claim is not.
  return Math.abs(lastMs - startedMs) <= STILLBORN_ORPHAN_MS;
}

/** Issue #6167: the re-arm gate for an orphaned row, shared by
 *  the onStart recovery and the sweep so the two paths cannot
 *  drift (the sweep's own comment says the rules are shared).
 *  A stillborn orphan is re-armed ONLY on positive evidence of
 *  a deploy (the version CHANGED — the #3907/#4002 case): the
 *  dispatch died on arrival, so an identical re-arm on the same
 *  host replays the identical dispatch and dies identically —
 *  the re-arm loop just burns runs (three feed re-arms on
 *  2026-11-22, all dead in seconds).
 *
 *  Issue #6216: the refusal also applies when the version is
 *  UNKNOWN on either side. #6167 preserved the old behaviour
 *  there ("never refuse a re-arm on evidence we do not have"),
 *  but the live evidence (the 2026-11-23 04:03 EST feed orphan:
 *  no host_version, class "unknown", stillborn, re-armed
 *  — plus the three 2026-11-22 re-arms) showed that default let
 *  the loop through: the version was unknown because the source
 *  (`CF_VERSION_METADATA.id`) is unavailable in the DO, not
 *  because a deploy happened. When the orphan is stillborn and
 *  no deploy is evidenced — same version OR unknown — the
 *  dispatch is the likely cause, so it is failed visibly with
 *  the reason named instead of re-armed. A PROGRESSED orphan is
 *  still re-armed on any class (it died mid-work, so a resume
 *  may land). */
function shouldRearmOrphanedRow(
  row: { started_at: string | null; last_activity_at: string | null; host_version?: string | null },
  reapVersion: string | null,
): { rearm: boolean; restartClass: OrphanRestartClass; notRearmedReason?: string } {
  const restartClass = restartClassFor(row.host_version, reapVersion);
  if (restartClass !== "deploy" && isStillbornOrphan(row)) {
    return {
      rearm: false,
      restartClass,
      notRearmedReason:
        restartClass === "same-version"
          ? "the dispatch died within 10s of its claim on the same host version (a stillborn orphan — an identical re-arm would replay the identical dispatch and die identically)"
          : "the dispatch died within 10s of its claim and the host version is unknown on at least one side, so no deploy is evidenced (a stillborn orphan — an identical re-arm would replay the identical dispatch and die identically)",
    };
  }
  return { rearm: true, restartClass };
}

/** Issue #4002: the reap message for a row this recovery closes —
 *  names the cause (the executor died with its host at a restart)
 *  with the last-activity evidence, never the generic
 *  unknown-outcome text. The sweep and read path keep the generic
 *  message: they decide on age, not on a restart. */
function orphanedReapMessage(
  lastActivityAt: string | null,
  rearmedAs?: string,
  recording?: {
    feedJobId?: string | null;
    pipelineRunId?: string | null;
    /** Issue #4418: the host that died, when the platform reports one. */
    hostId?: string | null;
    /** Issue #6167: the host version the executor claimed under,
     *  when the row carries one. Compared with hostId at reap
     *  time to name the restart class. */
    claimHostVersion?: string | null;
    /** Issue #6167: the restart class, computed by
     *  shouldRearmOrphanedRow. Defaults to "unknown" (the #4418
     *  fallback) when not supplied. */
    restartClass?: OrphanRestartClass;
    /** Issue #6167: why the row was NOT re-armed (the stillborn
     *  gate). Named only when the gate refused the re-arm. */
    notRearmedReason?: string;
  },
): string {
  // Issue #4418: attribution is stated only when known. The platform reports a
  // version id, not a restart cause, so the cause is named as unreported
  // rather than guessed (deploy / eviction / hibernation stay indistinguishable).
  // Issue #6167: when the claim-time and reap-time versions are both known,
  // the comparison DOES name the restart class — a changed version is a
  // deploy restart; an unchanged version is a same-version restart
  // (eviction / hibernation / crash, not a deploy).
  const host = recording?.hostId ? `host ${recording.hostId}` : "host unknown";
  const restartClass = recording?.restartClass ?? "unknown";
  const restartClause =
    restartClass === "deploy" && recording?.claimHostVersion && recording?.hostId
      ? `deploy restart — version ${recording.claimHostVersion} → ${recording.hostId}`
      : restartClass === "same-version"
        ? "same-version restart — eviction / hibernation / crash, not a deploy"
        : "restart cause not reported by the platform";
  const base = `Orphaned by a host restart (${host}; ${restartClause}): the executor died with its host before a result was recorded (last activity ${lastActivityAt ?? "unknown"}). The run never recorded a result.`;
  let message = rearmedAs
    ? `${base} Re-armed as job ${rearmedAs}; the work continues there.`
    : recording?.notRearmedReason
      ? `${base} Not re-armed: ${recording.notRearmedReason}.`
      : base;
  // Issue #4002 (recording slice): the ids the row must carry.
  // The Workflow Runs view renders the row's error, so the feed
  // job id (+ pipeline run id when known) is visible there even
  // when no artifact was stored. Only the parts known are
  // named; nothing is invented.
  if (recording?.feedJobId) {
    message += ` Feed job ${recording.feedJobId}`;
    if (recording.pipelineRunId) message += `; pipeline run ${recording.pipelineRunId}`;
    message += ".";
  }
  return message;
}

/**
 * Issue #6250 item 4 — emit `job.run.settled` for a reaped orphan.
 *
 * The reap path settles jobs via `ports(ctx).queue.reapStaleRunning`
 * and never calls the engine's `recordTerminal`, so reaped orphans
 * were invisible to Grafana by design. The emission reuses the
 * engine's own path: the shared OTel observer set (the same
 * composed log + metrics + traces observer the factory wires onto
 * every control), invoked with the same `JobRunSettledInfo` shape
 * the engine's `recordTerminal` reports — state "failed" with the
 * orphan error. It is NOT a second emitter: no event text, metric,
 * or span is constructed here; the observer owns all three signals.
 *
 * Identity follows the recording rule: the feed job id when the row
 * was dispatching one (the id the run's own records carry), else the
 * async row id; the pipeline run id when the door resolved one, else
 * the row id (a run id is never invented). The trigger is the row's
 * recorded trigger, fail-closed to "manual" through
 * `normalizeJobRunTrigger` (an async trigger outside the engine's
 * five modes reads as "manual", never invented).
 *
 * Best-effort by contract: an observer failure can never fail the
 * reap — the row is already failed and audited; the emission is
 * telemetry, not the settlement.
 */
export async function emitOrphanRunSettled(
  ctx: AsyncJobsContext,
  info: {
    jobId: string;
    runId: string;
    trigger: unknown;
    error: string;
  },
): Promise<void> {
  try {
    await getOtelJobPipelineObservers(ctx.env).runSettledObserver({
      jobId: info.jobId,
      runId: info.runId,
      trigger: normalizeJobRunTrigger(info.trigger),
      state: "failed",
      error: info.error,
    });
  } catch {
    // Best-effort: the reap stands either way; the observer logs its
    // own failure through its own guarded channels.
  }
}

/** Issue #4002: parse a row's stored payload, or null when it is
 *  not valid JSON — an unparseable row can never be re-armed. */
function parseRowPayload(row: Record<string, unknown>): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(String(row.payload_json ?? "")) as Record<string, unknown>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** Issue #4002: is this payload a pipeline feed-job dispatch at
 *  all — the shape, without the re-arm's payment guard? Two
 *  shapes: the HTTP feed-run route (the POST
 *  /data-providers/:id/feed-run the workflow runs show) and the
 *  MCP run_feed_job tool (the copilot-dispatched shape — the
 *  sentiment run). The recording slice uses this shape alone:
 *  identification is always safe, even for a row that must
 *  never be re-executed. */
function isFeedDispatchShape(capability: string, payload: Record<string, unknown>): boolean {
  if (capability === "http.request") {
    if (
      payload.method !== "POST" ||
      typeof payload.pathAndQuery !== "string"
    ) {
      return false;
    }
    // The provider-level feed-run route.
    if (/^\/data-providers\/[^/]+\/feed-run$/.test(payload.pathAndQuery)) return true;
    // Issue #4002 (third slice): the per-job feed-jobs action
    // route — run / retry / resume execute the pipeline (a long
    // dispatch, orphanable like a feed-run). Pause / cancel are
    // fast control calls and are excluded.
    return /^\/data-providers\/[^/]+\/feed-jobs\/[^/]+\/(run|retry|resume)$/.test(
      payload.pathAndQuery,
    );
  }
  if (capability === "mcp.tool") {
    return payload.toolName === "run_feed_job";
  }
  return false;
}

/** Issue #4002: is this payload a resumable pipeline feed-job
 *  dispatch? Both are side-effect-free re-executions of a feed
 *  read: no order, no payment, no mutation beyond the persisted
 *  dataset the run itself writes. A payload carrying a consumed
 *  paymentSignature is never resumable (the #3907 rule);
 *  anything else reaps as before. */
/**
 * Issue #4424: a stale `shard.execute` row is resumable when it belongs to a
 * chain and carries no consumed payment proof — the same #3907 rule the feed
 * dispatch uses. The sweep only sees `running` rows, so a completed shard is
 * never selected (no re-execution); the re-arm keeps the chain payload and the
 * chain id, so the retried shard's completion still feeds the chain's advance
 * hook instead of stranding the chain.
 */
function isResumableShardChain(capability: string, payload: Record<string, unknown>): boolean {
  if (capability !== "shard.execute") return false;
  const chain = payload.chain;
  const chainId = chain && typeof chain === "object" ? (chain as Record<string, unknown>).chainId : undefined;
  if (typeof chainId !== "string" || chainId.trim() === "") return false;
  const signature = payload.paymentSignature;
  if (typeof signature === "string" && signature.trim() !== "") return false;
  return true;
}
function isResumableFeedDispatch(capability: string, payload: Record<string, unknown>): boolean {
  // Issue #4002: BOTH dispatch shapes carry a payment proof, in different
  // places — the MCP tool under `arguments`, the HTTP feed-run route at the
  // payload's top level. Checking only the MCP shape let a paid HTTP dispatch
  // through the resumability gate and re-ran it with a consumed signature
  // (the #3907 rule). Either proof refuses the re-arm.
  const args = payload.arguments;
  const toolSignature =
    args && typeof args === "object"
      ? (args as Record<string, unknown>).paymentSignature
      : undefined;
  const routeSignature = payload.paymentSignature;
  for (const signature of [toolSignature, routeSignature]) {
    if (typeof signature === "string" && signature.trim() !== "") return false;
  }
  return isFeedDispatchShape(capability, payload);
}

/** Issue #4002 (recording slice): the feed job id a feed
 *  dispatch resolves to — the id the Workflow Runs view and the
 *  audits must carry, because the dispatch itself records no job
 *  id anywhere. HTTP: the provider in the feed-run path -> the
 *  registry's forSource (the same rule the route uses, so the id
 *  is the one the run actually executed). MCP: the run_feed_job
 *  source argument -> resolveFeedJob (exact id / alias), falling
 *  back to forSource. Pure, no I/O. Null when nothing resolves
 *  — never invented. */
function resolveFeedDispatchJobId(
  env: Env,
  capability: string,
  payload: Record<string, unknown>,
): string | null {
  // Issue #4782 S3 — one shared env→strings helper, ./envStrings.
  const registry = buildFeedJobRegistry(envStrings(env));
  if (capability === "http.request") {
    const path = payload.pathAndQuery;
    if (typeof path !== "string") return null;
    // Issue #4002 (third slice): the per-job feed-jobs action
    // route names its job id in the path — validated by EXACT
    // catalog match, never taken on trust (a row for an
    // unregistered id records nothing). resolveFeedJob's alias /
    // containing fallbacks are for copilot queries, not path
    // segments: a near-miss id must never silently resolve to
    // another job (#2144 no-silent-substitution).
    const feedJobsMatch =
      /^\/data-providers\/[^/]+\/feed-jobs\/([^/]+)\/(run|retry|resume)$/.exec(path);
    if (feedJobsMatch) {
      return FEED_PIPELINE_CATALOG.find((e) => e.jobId === feedJobsMatch[1])?.jobId ?? null;
    }
    const match = /^\/data-providers\/([^/]+)\/feed-run$/.exec(path);
    if (!match) return null;
    // Same cast as the route (dataProviders.ts:965): the path
    // segment is a provider id by construction, and forSource
    // returns undefined for anything unregistered.
    return registry.forSource(match[1] as DataProviderId)?.id ?? null;
  }
  if (capability === "mcp.tool") {
    const args = payload.arguments;
    const source =
      args && typeof args === "object"
        ? (args as Record<string, unknown>).source
        : undefined;
    if (typeof source !== "string" || !source.trim()) return null;
    return (
      resolveFeedJob(source)?.jobId ??
      registry.forSource(source as DataProviderId)?.id ??
      null
    );
  }
  return null;
}

/** Issue #4002 (recording slice): the pipeline run id for a
 *  feed job, read from the pipeline host through the existing
 *  getFeedJobSurfaceStatus door method (pipeline.currentRunId
 *  comes from the instance record, not artifacts, so it survives
 *  the host's orphan settle). Accepted ONLY when the run started
 *  before the executor's last activity (runStartedAt <=
 *  lastActivityAt): a run that started after is a LATER run of
 *  the same job, not this row's orphan, and must never be
 *  attributed to it. Best-effort: any failure (no binding, door
 *  throws, no pipeline, no runStartedAt, guard fails) returns
 *  null — the recovery never fails because the lookup failed,
 *  and the feed job id is still recorded. */
async function resolveFeedDispatchPipelineRunId(
  env: Env,
  feedJobId: string,
  lastActivityAt: string | null,
): Promise<string | null> {
  try {
    const ns = env.SCHEDULED_AGENT;
    if (!ns) return null;
    const door = ns.get(ns.idFromName("default")) as unknown as {
      getFeedJobSurfaceStatus(jobId: string): Promise<{
        pipeline?: { currentRunId?: string | null; runStartedAt?: string | null } | null;
      } | null>;
    };
    const view = await door.getFeedJobSurfaceStatus(feedJobId);
    const pipeline = view?.pipeline;
    if (!pipeline?.currentRunId) return null;
    const runStartedAt = pipeline.runStartedAt;
    if (typeof runStartedAt !== "string" || !runStartedAt) return null;
    if (!lastActivityAt) return null;
    const startedMs = Date.parse(runStartedAt);
    const lastMs = Date.parse(lastActivityAt);
    if (Number.isNaN(startedMs) || Number.isNaN(lastMs)) return null;
    if (startedMs > lastMs) return null;
    return pipeline.currentRunId;
  } catch {
    return null;
  }
}

/** Issue #4002: how many re-arms have already been spawned from
 *  this row — counted over the session's rows, mirroring
 *  retryAsyncJob's duplicate-retry scan (a sibling in queued /
 *  running / completed whose payload carries recoveryRearmOf for
 *  this row). Unparseable siblings cannot be re-arms. */
function countRecoveryRearms(ctx: AsyncJobsContext, jobId: string): number {
  const prior = ports(ctx).read.listSessionPayloads(ctx.sessionKey()) as unknown as Array<
    Record<string, unknown>
  >;
  let count = 0;
  for (const candidate of prior) {
    if (!["queued", "running", "completed"].includes(String(candidate.status))) continue;
    try {
      const parsed = JSON.parse(String(candidate.payload_json)) as { recoveryRearmOf?: unknown };
      if (parsed?.recoveryRearmOf === jobId) count++;
    } catch {
      // An unparseable sibling payload cannot be a re-arm of this row.
    }
  }
  return count;
}

/** Issue #3907: fail-fast recovery for orphaned `running` rows —
 *  called from OrchestratorAgent.onStart next to
 *  recoverQueuedAsyncJobs. A row whose executor died with the DO
 *  (eviction / restart / deployment) has a stale heartbeat and no
 *  path to a terminal state until the sweep's 2h backstop; recovery
 *  closes that window at startup. Only stale-heartbeat rows are
 *  failed (the same bound as the reap); fresh-heartbeat rows are
 *  left alone — their executor may still be alive in a hibernated
 *  isolate. Issue #4002: a stale row whose work is a resumable
 *  pipeline feed-job dispatch is RE-ARMED (same payload, retryOf
 *  + recoveryRearmOf link, capped at two re-arms per chain) and
 *  the original row is failed with the cataloged
 *  FAILURE_ASYNC_JOB_ORPHANED code naming the restart; every
 *  other stale row reaps with that code too, never the generic
 *  unknown-outcome code. A paid row is never re-armed (its x402
 *  signature was consumed — the #3907 rule). Idempotent by the
 *  guarded failRunning transition (reapStaleRunning, same
 *  message/code as the reap); per-row try/catch so one bad row
 *  never fails startup. */
export async function recoverStaleRunningAsyncJobs(
  ctx: AsyncJobsContext,
): Promise<{ examined: number; failed: number; rearmed: number }> {
  ctx.ensureTables();
  // Issue #6503 step 13 — the batch cap is the managed
  // `asyncJob.staleSweepBatchLimit` (default 100 rows per tick).
  const reapPolicy = resolveStaleReapPolicy(ctx);
  const rows = ports(ctx).read.listRunning(ctx.sessionKey(), reapPolicy.batchLimit) as unknown as Array<Record<string, unknown>>;
  const nowMs = Date.now();
  let failed = 0;
  let rearmed = 0;
  for (const row of rows) {
    const jobId = String(row.job_id);
    try {
      if (row.status !== "running" || typeof row.started_at !== "string") continue;
      if (!isHeartbeatStale(row, nowMs, reapPolicy.reapMs)) continue;
      const lastActivityAt =
        typeof row.last_activity_at === "string" && row.last_activity_at
          ? row.last_activity_at
          : typeof row.started_at === "string"
            ? row.started_at
            : null;
      // Issue #6167: the host version at reap time, read once for
      // the re-arm gate and the reap message below. The row's
      // claim-time version rides listRunning (host_version). The
      // decision is computed once: the restart class names the
      // reap for every orphan; the re-arm refusal applies only
      // inside the resumable branch below.
      const hostId = hostVersionFromEnv(ctx.env);
      const rearmDecision = shouldRearmOrphanedRow(
        row as { started_at: string | null; last_activity_at: string | null; host_version?: string | null },
        hostId,
      );
      // Issue #4002: re-arm a resumable feed dispatch before
      // reaping the original — the re-armed row replays the same
      // dispatch once the pipeline host has settled its orphan
      // (its onStart precedes any dispatch). A failed re-arm
      // falls through to the reap below: the row is never left
      // running on a submit failure.
      let rearmedJobId: string | undefined;
      let rearmCount = 0;
      let notRearmedReason: string | undefined;
      const payload = parseRowPayload(row);
      const isFeedDispatch = payload
        ? isFeedDispatchShape(String(row.capability), payload)
        : false;
      if (
        payload &&
        (isResumableFeedDispatch(String(row.capability), payload) ||
          isResumableShardChain(String(row.capability), payload))
      ) {
        const ownRearmCount =
          typeof payload.recoveryRearmCount === "number" ? payload.recoveryRearmCount : 0;
        // Issue #6167: the stillborn gate — a dispatch that died
        // on arrival is not re-armed unless a deploy is evidenced
        // (#6216: same-version OR unknown — a stillborn orphan is
        // re-armed only on a changed version). The cap below is a
        // different refusal (already re-armed twice); the gate is
        // the futility refusal, and its reason rides the reap
        // message so the failure is named.
        if (!rearmDecision.rearm) {
          notRearmedReason = rearmDecision.notRearmedReason;
        } else if (ownRearmCount + countRecoveryRearms(ctx, jobId) < RECOVERY_REARM_CAP) {
          try {
            const graph = jobGraphFields(row);
            const submission = {
              capability: String(row.capability),
              payload: {
                ...payload,
                retryOf: jobId,
                recoveryRearmOf: jobId,
                recoveryRearmCount: ownRearmCount + 1,
              },
              displayName: String(row.display_name),
              parentJobId: graph.parentJobId,
              jobKind: graph.jobKind,
              channel: graph.channel,
              stage: graph.stage,
              chainId: graph.chainId,
              // Issue #3810: a re-arm keeps the source row's
              // provenance — the retry is the same run,
              // re-attempted, not a new trigger.
              trigger: graph.trigger ?? undefined,
              triggeredBy: graph.triggeredBy ?? undefined,
              scheduleId: graph.scheduleId ?? undefined,
            } as unknown as AsyncJobSubmission;
            const submitted = await submitAsyncJob(ctx, submission);
            rearmedJobId = submitted.jobId;
            rearmCount = ownRearmCount + 1;
          } catch (error) {
            structuredLog.error("asyncJobs.recover_stale_running_job_rearm_failed", {
              message: `[OrchestratorAgent] Stale running-job re-arm failed for job ${jobId} (reaping instead):`,
              jobId,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }
      }
      // Issue #4002 (recording slice): resolve the feed job id +
      // pipeline run id for the row's error column and the audits
      // — a failed feed-run that stored no artifact is otherwise
      // unidentifiable beyond its provider. The door read is
      // best-effort and guarded (a later run is never attributed
      // to this row); a lookup failure records the job id alone.
      let feedJobId: string | null = null;
      let pipelineRunId: string | null = null;
      if (isFeedDispatch && payload) {
        feedJobId = resolveFeedDispatchJobId(ctx.env, String(row.capability), payload);
        if (feedJobId) {
          pipelineRunId = await resolveFeedDispatchPipelineRunId(
            ctx.env,
            feedJobId,
            lastActivityAt,
          );
        }
      }
      const completedAt = new Date(nowMs).toISOString();
      const message = orphanedReapMessage(lastActivityAt, rearmedJobId, {
        feedJobId,
        pipelineRunId,
        hostId,
        // Issue #6167: the claim-time version and the restart
        // class, so the message names the restart (deploy vs
        // same-version) and, when the gate refused it, why the
        // row was not re-armed.
        claimHostVersion: typeof row.host_version === "string" ? row.host_version : null,
        restartClass: rearmDecision.restartClass,
        notRearmedReason,
      });
      const written = ports(ctx).queue.reapStaleRunning(
        jobId,
        message,
        completedAt,
        FAILURE_ASYNC_JOB_ORPHANED_CODE,
      );
      if (written === 1) {
        const toolName = toolNameFromRow(row);
        ctx.audit("async_job.failed", "orchestrator", {
          jobId,
          capability: String(row.capability),
          ...(toolName ? { tool: toolName } : {}),
          error: message,
          errorCode: FAILURE_ASYNC_JOB_ORPHANED_CODE,
          lastActivityAt,
          ...(hostId ? { hostId } : {}),
          // Issue #6167: the restart class and, when the gate
          // refused it, why the row was not re-armed.
          restartClass: rearmDecision.restartClass,
          ...(notRearmedReason ? { notRearmedReason } : {}),
          ...(rearmedJobId ? { rearmedAs: rearmedJobId } : {}),
          ...(feedJobId ? { feedJobId } : {}),
          ...(pipelineRunId ? { pipelineRunId } : {}),
        });
        failed++;
        // Issue #6250 item 4 — the reaped orphan emits job.run.settled
        // (same event, same shape as the engine's recordTerminal):
        // the feed job id when this row was dispatching one, else the
        // row id; the pipeline run id when the door resolved one.
        await emitOrphanRunSettled(ctx, {
          jobId: feedJobId ?? jobId,
          runId: pipelineRunId ?? jobId,
          trigger: jobGraphFields(row).trigger,
          error: message,
        });
        if (rearmedJobId) {
          ctx.audit("async_job.retried", "orchestrator", {
            jobId,
            retryJobId: rearmedJobId,
            capability: String(row.capability),
            recoveredBy: "stale_running_recovery",
            recoveryRearmCount: rearmCount,
            ...(feedJobId ? { feedJobId } : {}),
            ...(pipelineRunId ? { pipelineRunId } : {}),
          });
          rearmed++;
        }
      }
    } catch (error) {
      structuredLog.error("asyncJobs.recover_stale_running_job_failed", {
        message: `[OrchestratorAgent] Stale running-job recovery failed for job ${jobId}:`,
        jobId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { examined: rows.length, failed, rearmed };
}

/** Issue #2567: what the stuck-running alert carries — the run's
 *  id, its kind (capability + display name), its age against the
 *  configured threshold, and its owner (the job's session scope:
 *  the per-login orchestrator instance name). */
export interface StuckRunAlertInfo {
  jobId: string;
  capability: string;
  label: string;
  ownerLogin: string;
  startedAt: string;
  ageMs: number;
  thresholdMs: number;
  /** Issue #3811: the stall evidence — the executor's last recorded
   *  activity (heartbeat, falling back to the claim instant) and how
   *  long ago it was. A stuck run with a fresh heartbeat is still
   *  progressing; one whose last activity is the claim is not. */
  lastActivityAt: string | null;
  heartbeatAgeMs: number | null;
}

/**
 * Issue #2567: stuck-running detection on the read path (the
 * reap's own seam). A `running` row older than the configured
 * threshold (src/config/stuckRunAlert.ts; default 30 min, well
 * before the 2h reap backstop) is claimed exactly once through
 * the port's guarded markStuckAlerted — the claim stamp is what
 * makes repeated and concurrent reads safe — and the delivery
 * hook is invoked fire-and-forget so a slow or failing channel
 * can never break or delay the read. Detection is audited even
 * when no delivery hook is wired, so a stuck run is never
 * invisible. Returns true iff this call claimed + dispatched.
 *
 * Claim-first trade-off (deliberate, vs the resourceGoals
 * mark-on-success precedent): if delivery then fails, no second
 * alert fires; the delivery failure is audited by the hook
 * implementation and the runbook covers the case.
 */
export function maybeAlertStuckRunning(
  ctx: AsyncJobsContext,
  row: Record<string, unknown>,
  nowMs: number = Date.now(),
): boolean {
  if (row.status !== "running" || typeof row.started_at !== "string") return false;
  if (typeof row.stuck_alerted_at === "string" && row.stuck_alerted_at !== "") return false;
  const thresholdMs = resolveStuckRunAlertThresholdMs(ctx.env);
  if (thresholdMs <= 0) return false;
  const ageMs = nowMs - Date.parse(row.started_at);
  if (!(ageMs > thresholdMs)) return false;
  const jobId = String(row.job_id);
  const claimed = ports(ctx).queue.markStuckAlerted(jobId, new Date(nowMs).toISOString());
  if (claimed !== 1) return false;
  // Issue #3811: the stall evidence rides the alert — the executor's
  // last recorded activity (heartbeat, falling back to the claim
  // instant for rows that predate heartbeats) and its age. The
  // threshold itself stays on started_at (the #2567 contract); the
  // last activity is evidence, never a second threshold.
  const lastActivityAt =
    typeof row.last_activity_at === "string" && row.last_activity_at
      ? row.last_activity_at
      : typeof row.started_at === "string"
        ? row.started_at
        : null;
  const heartbeatAgeMs =
    lastActivityAt && Number.isFinite(Date.parse(lastActivityAt))
      ? nowMs - Date.parse(lastActivityAt)
      : null;
  const info: StuckRunAlertInfo = {
    jobId,
    capability: String(row.capability),
    label: String(row.display_name),
    ownerLogin: String(row.session_id),
    startedAt: row.started_at,
    ageMs,
    thresholdMs,
    lastActivityAt,
    heartbeatAgeMs,
  };
  ctx.audit("async_job.stuck_detected", "orchestrator", {
    jobId: info.jobId,
    capability: info.capability,
    ownerLogin: info.ownerLogin,
    ageMs: info.ageMs,
    thresholdMs: info.thresholdMs,
    lastActivityAt: info.lastActivityAt,
    heartbeatAgeMs: info.heartbeatAgeMs,
  });
  if (typeof ctx.notifyStuckRun === "function") {
    void Promise.resolve()
      .then(() => ctx.notifyStuckRun!(info))
      .catch(() => {
        // Delivery failures are audited by the hook itself; a
        // throwing hook must never surface on the read path.
      });
  }
  return true;
}

export function getAsyncJob(ctx: AsyncJobsContext, jobId: string): AsyncJobRecord | undefined {
  ctx.ensureTables();
  const row = ports(ctx).read.getRow(jobId, ctx.sessionKey()) as Record<string, unknown> | undefined;
  if (!row) return undefined;
  // Issue #3784: a stale running job is failed on READ (the
  // requester path cannot wait for the 15-minute sweep; the
  // caller asking for status of a zombie job must not be told
  // it is still running). Issue #3907: the reap consults the
  // heartbeat — a live, heartbeating job is never reaped, at any
  // age; only a stale heartbeat (or a pre-heartbeat row past the
  // reap backstop) is failed. Issue #6503 step 13 — the backstop
  // is the managed `asyncJob.staleRunningReapMs` (default 2h).
  const reapPolicy = resolveStaleReapPolicy(ctx);
  if (row.status === "running" && typeof row.started_at === "string" &&
    Date.now() - Date.parse(row.started_at) > reapPolicy.reapMs &&
    isHeartbeatStale(row, Date.now(), reapPolicy.reapMs)) {
    const completedAt = new Date().toISOString();
    ports(ctx).queue.reapStaleRunning(
      jobId,
      STALE_RUNNING_REAP_MESSAGE,
      completedAt,
      // Issue #3811: a reaped row carries the generic failure code —
      // the execution stopped before a result was recorded.
      FAILURE_ASYNC_JOB_FAILED_CODE,
    );
    return getAsyncJob(ctx, jobId);
  }
  // Issue #2567: stuck-running alert — after the reap check, so
  // an already-reaped row is never alerted; before the reap's 2h
  // by configuration (default threshold 30 min).
  maybeAlertStuckRunning(ctx, row);
  let result: unknown;
  if (typeof row.result_json === "string") {
    try {
      result = JSON.parse(row.result_json);
    } catch (error) {
      throw new Error(`Stored result for async job ${jobId} is invalid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return {
    jobId: String(row.job_id),
    sessionId: String(row.session_id),
    capability: String(row.capability),
    label: String(row.display_name),
    status: row.status as AsyncJobStatus,
    ...jobGraphFields(row),
    result,
    responseStatus: typeof row.response_status === "number" ? row.response_status : undefined,
    error: typeof row.error === "string" ? row.error : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    startedAt: typeof row.started_at === "string" ? row.started_at : undefined,
    completedAt: typeof row.completed_at === "string" ? row.completed_at : undefined,
    // Issue #3811: the execution telemetry — the executor's last
    // recorded activity and the coded failure, when one exists.
    lastActivityAt: typeof row.last_activity_at === "string" ? row.last_activity_at : undefined,
    errorCode: typeof row.error_code === "string" ? row.error_code : undefined,
  };
}

/**
 * Issue #3784: the stale-running reap's fixed unknown-outcome
 * message, shared by the read path (getAsyncJob above) and the
 * scheduled sweep (sweepStaleAsyncJobs below) so both transitions
 * carry the identical verdict. The message is the read path's
 * exact string, unchanged — a reaped row reads the same whether
 * a read or the sweep reaped it.
 *
 * Issue #6503 step 13 — the reap's backstop (2h) and batch cap
 * (100) are externalized, not literals here: managed settings
 * `asyncJob.staleRunningReapMs` / `asyncJob.staleSweepBatchLimit`
 * (see src/config/staleAsyncJobReap.ts; defaults ARE these
 * literals, unchanged), resolved per call by
 * resolveStaleReapPolicy below.
 */
const STALE_RUNNING_REAP_MESSAGE =
  "Execution stopped before a result was recorded; the outcome may be unknown. Verify external side effects before submitting again.";

/**
 * Issue #6503 step 13 — resolve the live reap policy for this
 * context: managed setting (via the context's settings reader,
 * the #3922 seam — the orchestrator builder wires it to the
 * instance's mas_settings read) > env carrier > default (2h /
 * 100 rows). A context without the reader (tests, bare contexts)
 * falls back to env/default, so existing behavior is unchanged.
 */
export function resolveStaleReapPolicy(ctx: Pick<AsyncJobsContext, "readSettingRaw" | "env">): {
  reapMs: number;
  batchLimit: number;
} {
  const envRecord = ctx.env as unknown as Record<string, unknown> | undefined;
  return resolveStaleAsyncJobReapPolicy({
    managedReapMs: ctx.readSettingRaw?.(STALE_RUNNING_REAP_SETTING_KEY) ?? undefined,
    envReapMs: envRecord?.[STALE_RUNNING_REAP_ENV_VAR],
    managedBatchLimit: ctx.readSettingRaw?.(STALE_SWEEP_BATCH_LIMIT_SETTING_KEY) ?? undefined,
    envBatchLimit: envRecord?.[STALE_SWEEP_BATCH_LIMIT_ENV_VAR],
  });
}

/** Issue #3811: the generic failure code for an execution that
 *  stopped before a result was recorded (reap) or threw without a
 *  cataloged code. The single outcome catalog is the resolver;
 *  this constant is the fallback, never an invented code. */
const FAILURE_ASYNC_JOB_FAILED_CODE = "FAILURE_ASYNC_JOB_FAILED";

/** Issue #4002: the cataloged code for a row whose executor died
 *  with its host (a deploy restart) — registered in
 *  src/outcomes/outcomeCatalog.json. The onStart recovery below
 *  is the only path that names it: a stale heartbeat at host
 *  start means the executor is dead, not that the leg failed. */
const FAILURE_ASYNC_JOB_ORPHANED_CODE = "FAILURE_ASYNC_JOB_ORPHANED";

/** Issue #4002: how many times the onStart recovery re-arms one
 *  orphaned dispatch chain before it reaps instead — a run that
 *  orphans twice in a row is failing for a reason a re-arm cannot
 *  fix, so the third orphan is a visible failure, not a loop. */
const RECOVERY_REARM_CAP = 2;

/** Issue #3811: heartbeat interval while a job runs — the #624
 *  research-task precedent (2 minutes). */
export const ASYNC_JOB_HEARTBEAT_MS = 120_000;

/** Issue #3907: the heartbeat-staleness bound — a live executor
 *  heartbeats every ASYNC_JOB_HEARTBEAT_MS (2 min), so silence
 *  longer than three intervals means the executor is dead. The
 *  reap consults this bound, never age alone: a row whose last
 *  activity is fresh is progressing and is never reaped, at any
 *  age. Rows that predate heartbeats carry no last_activity_at;
 *  for them the started_at age is the only evidence and the 2h
 *  backstop still applies (see isHeartbeatStale). */
export const HEARTBEAT_STALE_MS = 3 * ASYNC_JOB_HEARTBEAT_MS;

/** Issue #3907: is this running row's executor dead? True when
 *  its last recorded activity is older than HEARTBEAT_STALE_MS.
 *  A row with no last_activity_at (predates #3811 heartbeats)
 *  is stale only past the reap backstop, measured on started_at —
 *  the #3784 backstop is preserved for legacy rows. Issue #6503
 *  step 13 — the backstop is the managed
 *  `asyncJob.staleRunningReapMs` (default 2h), passed in by the
 *  caller; absent → the default. Never throws: an unparseable
 *  timestamp reads as stale (fail the row closed, never leave it
 *  running forever on a bad value). */
export function isHeartbeatStale(
  row: Record<string, unknown>,
  nowMs: number = Date.now(),
  reapMs: number = DEFAULT_STALE_RUNNING_REAP_MS,
): boolean {
  const lastActivity =
    typeof row.last_activity_at === "string" && row.last_activity_at
      ? Date.parse(row.last_activity_at)
      : NaN;
  if (Number.isFinite(lastActivity)) return nowMs - lastActivity > HEARTBEAT_STALE_MS;
  const startedAt = typeof row.started_at === "string" ? Date.parse(row.started_at) : NaN;
  if (!Number.isFinite(startedAt)) return true;
  return nowMs - startedAt > reapMs;
}

/** Issue #3907: best-effort tool name for an mcp.tool row
 *  (audit evidence only — never throws). */
function toolNameFromRow(row: Record<string, unknown>): string | undefined {
  try {
    const payload = JSON.parse(String(row.payload_json ?? "")) as { toolName?: unknown };
    return typeof payload?.toolName === "string" && payload.toolName ? payload.toolName : undefined;
  } catch {
    return undefined;
  }
}

/** Issue #3907: the executor's max-runtime deadline — env
 *  ASYNC_JOB_MAX_RUNTIME_MINUTES, default 90 minutes (below the
 *  2h reap backstop with margin for the sweep to observe the
 *  failure). A blank/unparseable value falls through to the
 *  default; 0 or negative DISABLES the deadline (the reap
 *  backstop still applies). Follows the stuckRunAlert resolver
 *  idiom (documented Worker env var, named built-in default, no
 *  magic number in the execution path). */
export const ASYNC_JOB_MAX_RUNTIME_ENV_VAR = "ASYNC_JOB_MAX_RUNTIME_MINUTES";
export const DEFAULT_ASYNC_JOB_MAX_RUNTIME_MS = 90 * 60 * 1000;
export const FAILURE_ASYNC_JOB_TIMEOUT_CODE = "FAILURE_ASYNC_JOB_TIMEOUT";
export function resolveAsyncJobMaxRuntimeMs(env: Record<string, unknown>): number {
  const raw = typeof env[ASYNC_JOB_MAX_RUNTIME_ENV_VAR] === "string"
    ? (env[ASYNC_JOB_MAX_RUNTIME_ENV_VAR] as string).trim()
    : "";
  if (raw === "") return DEFAULT_ASYNC_JOB_MAX_RUNTIME_MS;
  const minutes = Number(raw);
  if (!Number.isFinite(minutes)) return DEFAULT_ASYNC_JOB_MAX_RUNTIME_MS;
  if (minutes <= 0) return 0;
  return Math.round(minutes * 60 * 1000);
}

/** Issue #3907: a per-job execution deadline — a promise that
 *  rejects with the cataloged timeout BusinessError after ms.
 *  The caller races the capability leg against it and cancels it
 *  on every terminal path (cancel is idempotent).
 *
 *  Issue #6558 (transferred from #6546): the deadline also
 *  carries an abort signal. When the deadline fires, the
 *  controller aborts with the same timeout error as its reason,
 *  so a leg that observes the signal stops instead of running on
 *  after the row is terminal (the #3907 contract was
 *  abandon-only: the leg kept running in the background, holding
 *  the object resident on unfinished I/O). Cancel never aborts —
 *  a settled leg needs no abort. */
export function createExecutionDeadline(maxRuntimeMs: number): {
  promise: Promise<never>;
  cancel: () => void;
  /** Issue #6558: aborted when the deadline fires, with the
   *  timeout error as reason. Legs raced against the deadline
   *  receive this signal; a leg that observes it stops. */
  signal: AbortSignal;
} {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectFn: ((error: Error) => void) | undefined;
  const promise = new Promise<never>((_resolve, reject) => {
    rejectFn = reject;
  });
  const controller = new AbortController();
  if (maxRuntimeMs > 0) {
    timer = setTimeout(() => {
      const error = new BusinessError(FAILURE_ASYNC_JOB_TIMEOUT_CODE, { maxRuntimeMs });
      // Issue #6558: abort first, so a leg observing the signal
      // stops with the timeout error as its reason; the race
      // rejection below is the same event.
      controller.abort(error);
      rejectFn?.(error);
    }, maxRuntimeMs);
  }
  return {
    promise,
    signal: controller.signal,
    cancel: () => {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
    },
  };
}

/** Issue #3811: derive the coded failure for a thrown error, through
 *  the single outcome catalog — never a message where a code belongs.
 *  A BusinessError keeps its own code; a message whose leading
 *  "[CODE]" bracket names a cataloged code keeps that code; anything
 *  else (uncoded, unknown bracket, non-Error) falls back to the
 *  generic job code. The resolver never invents a code. */
export function resolveJobFailureCode(error: unknown): string {
  if (error instanceof BusinessError) {
    const resolved = resolveOutcome(error.code);
    return resolved.resolved ? resolved.code : FAILURE_ASYNC_JOB_FAILED_CODE;
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  const match = /^\[([^\]]+)\]/.exec(message);
  if (match) {
    const resolved = resolveOutcome(match[1]);
    if (resolved.resolved) return resolved.code;
  }
  return FAILURE_ASYNC_JOB_FAILED_CODE;
}

/** Issue #3811: stamp the executor's heartbeat for a running job.
 *  Best-effort by contract: a heartbeat failure is logged and
 *  returns false — it must never fail the job it observes. */
export function heartbeatAsyncJob(ctx: AsyncJobsContext, jobId: string, nowMs: number = Date.now()): boolean {
  try {
    return ports(ctx).queue.heartbeat(jobId, new Date(nowMs).toISOString()) === 1;
  } catch (error) {
    structuredLog.warn("asyncJobs.heartbeat_failed", {
      message: `[OrchestratorAgent] Async job heartbeat failed for job ${jobId}:`,
      jobId,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export interface StaleAsyncJobSweepResult {
  examined: number;
  alerted: number;
  reaped: number;
}

/**
 * Issue #3784 (parent incident #3781): the scheduled stale-async-job
 * sweep — the read path's reap + stuck alert (#2567) applied without
 * a read. A claimed-but-unfinished row whose executor stalled (the
 * six incident jobs, still `running` ~53 min after start) has no
 * recovery path until something reads it; the sweep closes that
 * window on a 15-minute tick (armed by OrchestratorAgent.onStart,
 * next to the #618 ledger sweep).
 *
 * Per row, oldest first: past the 2h backstop AND with a stale
 * heartbeat the row is reaped as failed with the read path's
 * exact message and audited as `async_job.failed` (the established
 * `{ jobId, capability, error }` shape, docs/operations/jobs-
 * workflows-stages-01.md §Auditing — no new event name). Issue
 * #3907: the heartbeat is the liveness signal — a row whose
 * heartbeat is fresh is progressing and is never reaped, at any
 * age (the 2026-11-09 incident: two paid jobs reaped by one
 * sweep tick while still running). Past the stuck threshold
 * (default 30 min, 0 = disabled) the row is flagged + alerted
 * through maybeAlertStuckRunning (exactly-once claim, so a second
 * sweep never re-alerts or re-reaps). Reap check BEFORE alert,
 * same order as getAsyncJob, so an already-reaped row is never
 * alerted. Idempotent by the guarded transitions; per-row
 * try/catch so one bad row never fails the sweep or its caller.
 * The sweep never publishes to the J1 CloudEvents stream
 * (recorded decision on #3784: mas_async_jobs rows are not J1
 * pipeline runs) and never deletes a row.
 */
/**
 * Issue #4002 — settle one stale FEED dispatch the way the host-start
 * recovery does: re-arm it when the work is resumable (same cap, same
 * retryOf/recoveryRearmOf links), then fail the original row as ORPHANED
 * with the feed job id, the pipeline run id and the host id named.
 *
 * Returns false when the row is not a feed dispatch at all, so the caller
 * keeps its own reap for every other capability. Every rule here is the
 * shared one — the shape predicate, the resumability predicate (which
 * refuses a consumed payment signature), the re-arm cap, the id resolvers
 * and the message builder — so the two settle paths cannot drift apart.
 */
async function settleStaleFeedDispatch(
  ctx: AsyncJobsContext,
  row: Record<string, unknown>,
  nowMs: number,
): Promise<boolean> {
  const jobId = String(row.job_id);
  const payload = parseRowPayload(row);
  if (!payload || !isFeedDispatchShape(String(row.capability), payload)) return false;
  const lastActivityAt =
    typeof row.last_activity_at === "string" && row.last_activity_at
      ? row.last_activity_at
      : typeof row.started_at === "string"
        ? row.started_at
        : null;
  let rearmedJobId: string | undefined;
  let rearmCount = 0;
  let notRearmedReason: string | undefined;
  // Issue #6167: the host version at reap time + the shared
  // re-arm decision (same gate as the onStart recovery — the
  // two settle paths cannot drift). A stillborn orphan is not
  // re-armed unless a deploy is evidenced (#6216: same-version
  // OR unknown).
  const hostId = hostVersionFromEnv(ctx.env);
  const rearmDecision = shouldRearmOrphanedRow(
    row as { started_at: string | null; last_activity_at: string | null; host_version?: string | null },
    hostId,
  );
  if (isResumableFeedDispatch(String(row.capability), payload)) {
    const ownRearmCount =
      typeof payload.recoveryRearmCount === "number" ? payload.recoveryRearmCount : 0;
    if (!rearmDecision.rearm) {
      notRearmedReason = rearmDecision.notRearmedReason;
    } else if (ownRearmCount + countRecoveryRearms(ctx, jobId) < RECOVERY_REARM_CAP) {
      try {
        const graph = jobGraphFields(row);
        const submitted = await submitAsyncJob(ctx, {
          capability: String(row.capability),
          payload: {
            ...payload,
            retryOf: jobId,
            recoveryRearmOf: jobId,
            recoveryRearmCount: ownRearmCount + 1,
          },
          displayName: String(row.display_name),
          parentJobId: graph.parentJobId,
          jobKind: graph.jobKind,
          channel: graph.channel,
          stage: graph.stage,
          chainId: graph.chainId,
          trigger: graph.trigger ?? undefined,
          triggeredBy: graph.triggeredBy ?? undefined,
          scheduleId: graph.scheduleId ?? undefined,
        } as unknown as AsyncJobSubmission);
        rearmedJobId = submitted.jobId;
        rearmCount = ownRearmCount + 1;
      } catch (error) {
        structuredLog.error("asyncJobs.sweep_stale_feed_rearm_failed", {
          message: `[OrchestratorAgent] Stale feed-dispatch re-arm failed for job ${jobId} (reaping instead):`,
          jobId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
  const feedJobId = resolveFeedDispatchJobId(ctx.env, String(row.capability), payload);
  const pipelineRunId = feedJobId
    ? await resolveFeedDispatchPipelineRunId(ctx.env, feedJobId, lastActivityAt)
    : null;
  const message = orphanedReapMessage(lastActivityAt, rearmedJobId, {
    feedJobId,
    pipelineRunId,
    hostId,
    // Issue #6167: the claim-time version and the restart class,
    // so the message names the restart (deploy vs same-version)
    // and, when the gate refused it, why the row was not re-armed.
    claimHostVersion: typeof row.host_version === "string" ? row.host_version : null,
    restartClass: rearmDecision.restartClass,
    notRearmedReason,
  });
  const written = ports(ctx).queue.reapStaleRunning(
    jobId,
    message,
    new Date(nowMs).toISOString(),
    FAILURE_ASYNC_JOB_ORPHANED_CODE,
  );
  if (written !== 1) return true;
  const toolName = toolNameFromRow(row);
  ctx.audit("async_job.failed", "orchestrator", {
    jobId,
    capability: String(row.capability),
    ...(toolName ? { tool: toolName } : {}),
    error: message,
    errorCode: FAILURE_ASYNC_JOB_ORPHANED_CODE,
    lastActivityAt,
    ...(hostId ? { hostId } : {}),
    // Issue #6167: the restart class and, when the gate refused
    // it, why the row was not re-armed.
    restartClass: rearmDecision.restartClass,
    ...(notRearmedReason ? { notRearmedReason } : {}),
    ...(rearmedJobId ? { rearmedAs: rearmedJobId } : {}),
    ...(feedJobId ? { feedJobId } : {}),
    ...(pipelineRunId ? { pipelineRunId } : {}),
    settledBy: "stale_sweep",
  });
  // Issue #6250 item 4 — as in the onStart recovery: the reaped feed
  // orphan emits job.run.settled.
  await emitOrphanRunSettled(ctx, {
    jobId: feedJobId ?? jobId,
    runId: pipelineRunId ?? jobId,
    trigger: jobGraphFields(row).trigger,
    error: message,
  });
  if (rearmedJobId) {
    ctx.audit("async_job.retried", "orchestrator", {
      jobId,
      retryJobId: rearmedJobId,
      capability: String(row.capability),
      recoveredBy: "stale_sweep",
      recoveryRearmCount: rearmCount,
      ...(feedJobId ? { feedJobId } : {}),
      ...(pipelineRunId ? { pipelineRunId } : {}),
    });
  }
  return true;
}

export async function sweepStaleAsyncJobs(
  ctx: AsyncJobsContext,
  nowMs: number = Date.now(),
): Promise<StaleAsyncJobSweepResult> {
  ctx.ensureTables();
  // Issue #6503 step 13 — the batch cap and the reap backstop are
  // the managed `asyncJob.staleSweepBatchLimit` /
  // `asyncJob.staleRunningReapMs` (defaults 100 rows / 2h).
  const reapPolicy = resolveStaleReapPolicy(ctx);
  const rows = ports(ctx).read.listRunning(ctx.sessionKey(), reapPolicy.batchLimit) as unknown as Array<Record<string, unknown>>;
  let alerted = 0;
  let reaped = 0;
  for (const row of rows) {
    const jobId = String(row.job_id);
    try {
      if (row.status !== "running" || typeof row.started_at !== "string") continue;
      const ageMs = nowMs - Date.parse(row.started_at);
      if (ageMs > reapPolicy.reapMs && isHeartbeatStale(row, nowMs, reapPolicy.reapMs)) {
        // Issue #4002: a stale FEED dispatch is settled by the recovery
        // rule, not the generic unknown-outcome reap — re-armed when its
        // work is resumable and otherwise failed as ORPHANED with the feed
        // job id, the pipeline run id and the host named. This sweep is the
        // path that actually met the incident's two provider feed-runs (both
        // running for 14/23 minutes, settled in one 15-minute pass at the
        // same second), and the generic code is what made it unreadable.
        // Every other row keeps today's reap and code.
        if (await settleStaleFeedDispatch(ctx, row, nowMs)) {
          reaped++;
          continue;
        }
        const completedAt = new Date(nowMs).toISOString();
        const written = ports(ctx).queue.reapStaleRunning(
          jobId,
          STALE_RUNNING_REAP_MESSAGE,
          completedAt,
          // Issue #3811: a reaped row carries the generic failure
          // code — the execution stopped before a result was recorded.
          FAILURE_ASYNC_JOB_FAILED_CODE,
        );
        if (written === 1) {
          const toolName = toolNameFromRow(row);
          ctx.audit("async_job.failed", "orchestrator", {
            jobId,
            capability: String(row.capability),
            // Issue #3907: the tool name, so a reaped paid MCP job
            // can be traced to its payment receipt (a reaped job
            // otherwise carries no link to the x402 charge).
            ...(toolName ? { tool: toolName } : {}),
            error: STALE_RUNNING_REAP_MESSAGE,
            errorCode: FAILURE_ASYNC_JOB_FAILED_CODE,
            // Issue #3811: the stall evidence — the executor's last
            // recorded activity (heartbeat, falling back to the claim
            // instant for rows that predate heartbeats).
            lastActivityAt:
              typeof row.last_activity_at === "string" && row.last_activity_at
                ? row.last_activity_at
                : typeof row.started_at === "string"
                  ? row.started_at
                  : null,
          });
          reaped++;
          // Issue #6250 item 4 — the generic reap emits job.run.settled
          // too: the row id is both the job and the run id (no feed
          // job or pipeline run was resolved for this row).
          await emitOrphanRunSettled(ctx, {
            jobId,
            runId: jobId,
            trigger: jobGraphFields(row).trigger,
            error: STALE_RUNNING_REAP_MESSAGE,
          });
        }
        continue;
      }
      if (maybeAlertStuckRunning(ctx, row, nowMs)) alerted++;
    } catch (error) {
      structuredLog.error("asyncJobs.sweep_stale_async_job_failed", {
        message: `[OrchestratorAgent] Stale async-job sweep failed for job ${jobId}:`,
        jobId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { examined: rows.length, alerted, reaped };
}

export function listAsyncJobs(ctx: AsyncJobsContext, limit = 50): AsyncJobRecord[] {
  ctx.ensureTables();
  const rows = ports(ctx).read.listRows(
    ctx.sessionKey(),
    Math.max(1, Math.min(100, Math.floor(limit))),
  ) as unknown as Array<Record<string, unknown>>;
  return rows.map((row) => {
    if (row.status === "running") {
      const updated = getAsyncJob(ctx, String(row.job_id));
      if (updated?.status === "failed") return updated;
    }
    // Consolidation C3 (#1277): the parsed result rides the list
    // record so stage projections can read a stage's terminal state
    // (skipped / held + reason). Wire consumers strip it before
    // responding, exactly as they already do for getAsyncJob-shaped
    // records. Lenient parse: one corrupt result must not take the
    // whole list down (the per-job read stays strict).
    let result: unknown;
    if (typeof row.result_json === "string") {
      try {
        result = JSON.parse(row.result_json);
      } catch {
        result = undefined;
      }
    }
    return {
      jobId: String(row.job_id),
      sessionId: String(row.session_id),
      capability: String(row.capability),
      label: String(row.display_name),
      status: row.status as AsyncJobStatus,
      ...jobGraphFields(row),
      result,
      error: typeof row.error === "string" ? row.error : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      startedAt: typeof row.started_at === "string" ? row.started_at : undefined,
      completedAt: typeof row.completed_at === "string" ? row.completed_at : undefined,
      // Issue #3811: the execution telemetry.
      lastActivityAt: typeof row.last_activity_at === "string" ? row.last_activity_at : undefined,
      errorCode: typeof row.error_code === "string" ? row.error_code : undefined,
    };
  });
}

/** Issue #1123 S4: plan + submit the lifecycle notifications for one
 *  transition. Callers wrap this so notification scheduling can never
 *  fail the job that triggered it. */
async function submitLifecycleNotifications(
  ctx: AsyncJobsContext,
  event: FollowupLifecycleEvent,
  outcome: ScreenerRunOutcome,
  mainJobId: string,
  userLogin: string,
  detail?: string,
  suppressChannels?: readonly AsyncJobChannel[],
): Promise<void> {
  const config = resolveScreenerFollowupConfig(ctx.env as unknown as Record<string, unknown>);
  for (const spec of planLifecycleNotifications(event, outcome, config, mainJobId, userLogin, detail, { suppressChannels })) {
    await submitAsyncJob(ctx, spec);
  }
}

/**
 * Issue #1123 S5a: the bridge for screener runs that did NOT execute
 * as async jobs (synchronous route executions, scheduled runs).
 * Records the run as a completed main-job row (capability
 * 'screener.run', visible in the jobs panel like any other job) and
 * submits the standard chain — report sub-job + completion/failure
 * notifications — so every completion source produces the same tree.
 * 'started' notifications are not emitted retroactively.
 */
export async function recordScreenerRunMainJob(
  ctx: AsyncJobsContext,
  outcome: ScreenerRunOutcome,
  userLogin: string,
  options?: {
    chainReport?: boolean;
    /**
     * Issue #4280 ([One engine] #3550 S5): the run's chain id when
     * the caller knows it (the engine job id). Used instead of
     * minting a fresh id, so the follow-up chain groups under the
     * engine job in Workflow Runs. Absent = mint fresh, as before.
     */
    chainId?: string;
  },
): Promise<string> {
  ctx.ensureTables();
  // Issue #5175 slice 3: see submitAsyncJob above — the bridge's main
  // job id mints through the one leaf minter too.
  const jobId = newAsyncJobId();
  const now = new Date().toISOString();
  const kindLabel = screenerKindLabel(outcome.kind);
  const scope = outcome.kind === "stock" ? outcome.universe : outcome.thesis;
  const displayName = `${kindLabel} screen${scope ? ` — ${scope}` : ""}`;
  // Consolidation C3 (#1277): with a stage chain on the outcome, the
  // run's main job IS the chain's generate stage — stamped with the
  // stage + a fresh chain id the serve/deliver stages link back to.
  // Issue #4280: a caller-supplied id (the engine job id) replaces
  // the fresh mint, so the chain groups under the engine job.
  const chainId = outcome.stageChain ? (options?.chainId ?? crypto.randomUUID()) : undefined;
  // Issue #3121 S4 — the main job's payload carries the same §4
  // linkage its result does (S1), resolved through the shared
  // builder: the run's trigger (the main job is the chain root, not
  // a chain step, so its trigger is the run's own scheduled/manual,
  // never async-chain), the originating schedule/workflow ids when
  // the run names them (explicit nulls otherwise — never a missing
  // column), and this row's own id. Follow-ups minted from this
  // main job stamp async-chain + these same run ids (see
  // followupLedgerLinkage), restamped with their own ids at submit.
  const ledgerLinkage = buildLedgerLinkage({
    payload: {
      trigger: outcome.trigger,
      scheduleId: outcome.scheduleId ?? null,
      asyncJobId: jobId,
      workflowId: outcome.workflowId ?? null,
    },
  });
  ports(ctx).queue.insertTerminal({
    jobId,
    sessionId: ctx.sessionKey(),
    capability: "screener.run",
    displayName,
    status: outcome.success ? "completed" : "failed",
    payloadJson: JSON.stringify({ outcome, userLogin, ledgerLinkage }),
    resultJson: JSON.stringify({
      status: outcome.success ? "completed" : "failed",
      kind: outcome.kind,
      trigger: outcome.trigger,
      // Issue #3121 S1 — the §4 linkage on the bridged run record:
      // the originating schedule / workflow when the run names one
      // (explicit nulls otherwise — never a missing column), and this
      // main job's own id as the run's async job.
      scheduleId: outcome.scheduleId ?? null,
      asyncJobId: jobId,
      workflowId: outcome.workflowId ?? null,
      matchedCount: outcome.matchedCount,
      totalScanned: outcome.totalScanned,
      reportUrl: outcome.reportUrl,
      // Options run-record fix: the stage output names every artifact the run
      // produced, not just the PDF — the artifact set is the run's
      // evidence on the ledger.
      pdfKey: outcome.pdfKeys?.[0],
      xlsxKey: outcome.xlsxKey,
      csvKey: outcome.csvKey,
      bridged: true,
    }),
    error: outcome.success ? null : outcome.error ?? null,
    nowIso: now,
    jobKind: "main",
    stage: chainId ? "generate" : null,
    chainId: chainId ?? null,
    // Issue #3810: the bridged run's own trigger + schedule ride
    // the row (the outcome already names them — no new source).
    trigger: outcome.trigger,
    scheduleId: outcome.scheduleId ?? null,
  });
  ctx.audit("screener.run_bridged", "orchestrator", { jobId, kind: outcome.kind, success: outcome.success });
  // Issue #1333: every bridged run lands in the job-outcome sink
  // Autopilot Control renders as its job feed. The id is the run's
  // deliveryId when one exists (shared with any bus re-record, so a
  // run recorded twice converges to one row), else this main job's
  // id. Never throws: a sink failure must not fail the run.
  try {
    // Issue #6101 — the outcome folds directly onto D1 (no DO row,
    // no projection). Best-effort, never fails the run; an unbound
    // ledger is the named error, logged by the catch below.
    const ledgerStore = createJobRunRecordAdapter(ctx.env);
    if (!ledgerStore) {
      throw new Error("[run-ledger] D1 run-ledger binding unbound (AGENT_DB) (#6101).");
    }
    await ledgerStore.foldJobOutcome(
      {
        id: outcome.deliveryId ?? jobId,
        kind: outcome.kind,
        trigger: outcome.trigger,
        status: outcome.success ? "completed" : "failed",
        scanned: outcome.totalScanned,
        matched: outcome.matchedCount,
        codedError: outcome.success ? undefined : outcome.error ?? undefined,
        reportUrl: outcome.reportUrl,
        pdfKey: outcome.pdfKeys?.[0],
        xlsxKey: outcome.xlsxKey,
        csvKey: outcome.csvKey,
        origin: "job-tree",
        createdAt: now,
      },
      resolveIaaaTenant(ctx.env),
      Date.now(),
    );
  } catch (err) {
    structuredLog.warn("asyncJobs.job_outcome_record_failed", {
      message: "[AsyncJobs] job outcome record failed:",
      error: err instanceof Error ? err.message : String(err),
    });
  }
  if (chainId) {
    recordStageTransition(ctx, {
      userLogin,
      stage: "generate",
      chainId,
      jobId,
      status: outcome.success ? "completed" : "failed",
      reason: outcome.success ? undefined : outcome.error,
    });
  }
  const config = resolveScreenerFollowupConfig(ctx.env as unknown as Record<string, unknown>);
  // chainReport=false covers sources whose report delivery lives on
  // another sanctioned path (scheduled options, #223): the run is
  // recorded + notified, never double-delivered.
  let reportChained = false;
  if (options?.chainReport !== false) {
    const initialSpecs = planInitialFollowups(
      outcome,
      config,
      jobId,
      userLogin,
      chainId ? { chainId, nowIso: now } : undefined,
    );
    reportChained = initialSpecs.length > 0;
    for (const spec of initialSpecs) {
      await submitAsyncJob(ctx, spec);
    }
  }
  // Issue #1228 (#1209 F2): when the report chain will run, the
  // delivery carries the completion message — suppress the text-only
  // 'completed' notify on the delivery channels. Unchained runs
  // (scheduled options) keep theirs: it is their only notice.
  const suppressChannels = reportChained ? plannedDeliveryChannels(outcome, config) : undefined;
  await submitLifecycleNotifications(ctx, outcome.success ? "completed" : "failed", outcome, jobId, userLogin, undefined, suppressChannels);
  return jobId;
}

/** Route/scheduler-facing alias: bridge one finished run end-to-end.
 *  chainReport=false records + notifies without the report chain
 *  (sources whose delivery lives on another sanctioned path). */
export async function scheduleScreenerFollowups(
  ctx: AsyncJobsContext,
  outcome: ScreenerRunOutcome,
  userLogin: string,
  chainReport?: boolean,
  /**
   * Issue #4280 ([One engine] #3550 S5): the run's chain id when the
   * caller knows it (the engine job id) — threaded to the bridge so
   * the follow-up chain groups under the engine job instead of a
   * freshly minted id. Absent = the bridge mints one, as before.
   */
  chainId?: string,
): Promise<void> {
  await recordScreenerRunMainJob(ctx, outcome, userLogin, {
    chainReport: chainReport !== false,
    ...(chainId ? { chainId } : {}),
  });
}

/**
 * Consolidation C3 (#1277, #1236 per-stage retry): resubmit a FAILED
 * job from its recorded payload — the retried stage reuses its
 * recorded inputs verbatim and the executor's existing completion
 * hooks resume the chain from it. No upstream job is re-executed;
 * the failed row stays failed (the failure record is kept), and the
 * retry carries `retryOf` in its payload plus the original's stage /
 * chain identity. A second retry while an earlier retry is queued,
 * running, or completed is refused, so a stage is never delivered
 * twice by double-clicking retry.
 */
/**
 * Issue #4416: chain-level bulk retry. Retries every FAILED `shard.execute`
 * row of one chain and nothing else — completed shards are never re-executed,
 * and a shard already retried is refused by `retryAsyncJob` (409), which the
 * caller reports rather than duplicating. The retried rows keep the chain
 * payload, so their completion re-enters the chain's advance hook exactly as a
 * first attempt would (no fresh chain, no lost identity).
 */
export async function retryFailedChainJobs(
  ctx: AsyncJobsContext,
  chainId: string,
): Promise<{
  chainId: string;
  retried: string[];
  untouched: number;
  failures: Array<{ jobId: string; error: string }>;
}> {
  ctx.ensureTables();
  const rows = ports(ctx).read.listSessionPayloads(ctx.sessionKey()) as unknown as Array<Record<string, unknown>>;
  const chainOf = (row: Record<string, unknown>): string => {
    try {
      const payload = JSON.parse(String(row.payload_json ?? "{}")) as { chain?: { chainId?: unknown } };
      return typeof payload?.chain?.chainId === "string" ? payload.chain.chainId : "";
    } catch {
      return "";
    }
  };
  const shards = rows.filter(
    (row) => row.capability === "shard.execute" && chainOf(row) === chainId,
  );
  const failed = shards.filter((row) => String(row.status) === "failed");
  const untouched = shards.length - failed.length;
  const retried: string[] = [];
  const failures: Array<{ jobId: string; error: string }> = [];
  for (const row of failed) {
    const jobId = String(row.job_id ?? "");
    if (!jobId) continue;
    try {
      const next = await retryAsyncJob(ctx, jobId);
      retried.push(next.jobId);
    } catch (err) {
      failures.push({ jobId, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return { chainId, retried, untouched, failures };
}
/**
 * Issue #6715 — start a fresh feed dispatch for a manual HTTP
 * retry before the retry wrapper is submitted. The retry
 * executor then only awaits that dispatch, so its death after
 * claim cannot lose the start.
 */
async function startFeedDispatchForHttpRetry(
  ctx: AsyncJobsContext,
  payload: Record<string, unknown>,
): Promise<{ dispatchId: string; residency?: string }> {
  const pathAndQuery = String(payload.pathAndQuery || "");
  const headers = new Headers(payload.headers as HeadersInit);
  headers.delete("x-feed-dispatch-id");
  headers.delete("x-feed-residency");
  headers.delete("x-feed-workflow-instance-id");
  headers.set("x-feed-dispatch-start-only", "1");
  const body = typeof payload.body === "string" ? payload.body : undefined;
  const response = await ctx.routeRequest(
    new Request(new URL(pathAndQuery, "https://agent.internal"), {
      method: "POST",
      headers,
      body,
    }),
  );
  const text = await response.text().catch(() => "");
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    parsed = null;
  }
  const dispatchId =
    typeof parsed?.dispatchId === "string" ? parsed.dispatchId.trim() : "";
  const residency =
    typeof parsed?.residency === "string" ? parsed.residency.trim() : "";
  if (response.status === 202 && dispatchId) {
    return { dispatchId, ...(residency ? { residency } : {}) };
  }
  const code = typeof parsed?.code === "string" && parsed.code ? parsed.code : "feed_dispatch_start_refused";
  const error =
    typeof parsed?.error === "string" && parsed.error
      ? parsed.error
      : text || "feed dispatch start was refused";
  throw new Error(`${code}: ${error}`);
}

export async function retryAsyncJob(
  ctx: AsyncJobsContext,
  jobId: string,
): Promise<{ jobId: string; status: "queued"; statusUrl: string }> {
  ctx.ensureTables();
  const row = ports(ctx).read.getRetrySource(jobId, ctx.sessionKey()) as unknown as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    throw new Error(`Async job ${jobId} was not found in this session.`);
  }
  if (row.status !== "failed") {
    throw new Error(`Only a failed job can be retried; job ${jobId} is ${String(row.status)}.`);
  }
  const prior = ports(ctx).read.listSessionPayloads(ctx.sessionKey()) as unknown as Array<Record<string, unknown>>;
  for (const candidate of prior) {
    if (candidate.job_id === jobId) continue;
    if (!["queued", "running", "completed"].includes(String(candidate.status))) continue;
    try {
      const parsed = JSON.parse(String(candidate.payload_json)) as { retryOf?: unknown };
      if (parsed?.retryOf === jobId) {
        throw new Error(
          `Job ${jobId} was already retried as job ${String(candidate.job_id)} (status ${String(candidate.status)}); refusing a duplicate retry.`,
        );
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("already retried")) throw error;
      // An unparseable sibling payload cannot be a retry of this job.
    }
  }
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(String(row.payload_json)) as Record<string, unknown>;
  } catch {
    throw new Error(`Stored payload for async job ${jobId} is invalid JSON; it cannot be retried.`);
  }
  // Issue #3907: a paid job cannot be retried from its recorded
  // payload — the x402 paymentSignature it carries was consumed
  // at verification (consumeTxHash), so a retry's verification
  // rejects it as already used and the retry completes with a 402
  // instead of re-running. Refuse with a named message; a retry
  // needs a fresh payment, which this path cannot supply. (A
  // payment-verification failure never reaches here as a failed
  // job: the tool returns the 402 as its result and the job
  // completes — so any failed paid row got past payment, and its
  // signature is consumed.)
  const retryArgs = payload.arguments;
  const retrySignature =
    retryArgs && typeof retryArgs === "object"
      ? (retryArgs as Record<string, unknown>).paymentSignature
      : undefined;
  if (typeof retrySignature === "string" && retrySignature.trim() !== "") {
    throw new Error(
      "This paid job cannot be retried from its recorded payload: its payment was already consumed. Submit a new call with a fresh payment.",
    );
  }
  payload.retryOf = jobId;
  if (
    String(row.capability) === "http.request" &&
    isFeedDispatchShape(String(row.capability), payload)
  ) {
    const started = await startFeedDispatchForHttpRetry(ctx, payload);
    payload.feedDispatchId = started.dispatchId;
    if (started.residency) payload.feedResidency = started.residency;
    delete payload.feedWorkflowInstanceId;
  }
  const graph = jobGraphFields(row);
  const submission = {
    capability: String(row.capability),
    payload,
    displayName: String(row.display_name),
    parentJobId: graph.parentJobId,
    jobKind: graph.jobKind,
    channel: graph.channel,
    stage: graph.stage,
    chainId: graph.chainId,
    // Issue #3810: a retry keeps the source row's provenance — the
    // retry is the same run, re-attempted, not a new trigger.
    trigger: graph.trigger ?? undefined,
    triggeredBy: graph.triggeredBy ?? undefined,
    scheduleId: graph.scheduleId ?? undefined,
  } as unknown as AsyncJobSubmission;
  const submitted = await submitAsyncJob(ctx, submission);
  ctx.audit("async_job.retried", "orchestrator", { jobId, retryJobId: submitted.jobId, capability: String(row.capability) });
  return submitted;
}

/**
 * Issue #3264: record a keyless options run before the serve stage
 * skips it. The serve stage used to return `skipped` before the
 * record call whenever no artifact was adoptable, so a run whose
 * formats all failed left no canonical row, no history row, and no
 * job-outcome row — invisible in Docs (beyond a scan-store twin,
 * if any) and in Workflow Runs. The outcome already carries
 * per-format failed statuses + errors from the serve planner; a
 * format with no carried status and no key records "failed" with
 * the skip reason, never a silent absence. A carried status
 * ("generated" / "failed" / "skipped") is never rewritten.
 * Never throws — recordOptionsServeReport warns and continues.
 */
async function recordKeylessOptionsServe(
  ctx: AsyncJobsContext,
  outcome: import("../../services/screenerFollowups").ScreenerRunOutcome,
  reason: string,
): Promise<void> {
  if (outcome.kind !== "options" || !outcome.timestamp) return;
  const { recordOptionsServeReport } = await import("../../services/optionsServeRecord");
  type FormatStatus = NonNullable<import("../../services/screenerFollowups").ScreenerRunOutcome["pdfStatus"]>;
  const normalize = (
    status: FormatStatus | undefined,
    key: string | undefined,
    error: string | undefined,
  ): { status: FormatStatus; error?: string } => {
    const resolved = status ?? (key ? "generated" : "failed");
    return resolved === "failed"
      ? { status: resolved, error: error ?? reason }
      : { status: resolved };
  };
  const pdf = normalize(outcome.pdfStatus, outcome.pdfKeys?.[0], outcome.pdfError);
  const xlsx = normalize(outcome.xlsxStatus, outcome.xlsxKey, outcome.xlsxError);
  const csv = normalize(outcome.csvStatus, outcome.csvKey, outcome.csvError);
  await recordOptionsServeReport(
    { orm: ctx.getOrm() as never, storage: ctx.agentCtx.storage, env: ctx.env },
    {
      ...outcome,
      pdfStatus: pdf.status,
      ...(pdf.error ? { pdfError: pdf.error } : {}),
      xlsxStatus: xlsx.status,
      ...(xlsx.error ? { xlsxError: xlsx.error } : {}),
      csvStatus: csv.status,
      ...(csv.error ? { csvError: csv.error } : {}),
    },
  );
}

/**
 * Issue #6554 (F1) — the capability legs, as registered engine
 * steps (`async.capability.<capability>`). Moved verbatim from
 * executeAsyncJob's capability if/else (behavior unchanged); the
 * executor now reaches them only through the engine's async mode
 * (`runAsyncUnit`), which resolves the step by name from its
 * registry. Each handler receives the execution carrier and
 * returns the leg's outcome; the executor's claim, heartbeat,
 * deadline, and terminal row still wrap the call.
 */
async function executeHttpRequestCapability(
  execution: AsyncCapabilityExecution,
): Promise<AsyncCapabilityStepResult> {
  const { ctx, job, jobId, payload } = execution;
  const executionDeadline = execution.deadline;
  let result: unknown;
  let responseStatus: number | undefined;
// Issue #1123 S4: a screener main job announces its start on Slack
// + email as tracked notification sub-jobs. Planned exactly once —
// only the executor that won the claim reaches this point.
if (job.capability === "http.request") {
  const kind = screenerKindForPath(typeof payload.pathAndQuery === "string" ? payload.pathAndQuery : "");
  if (kind) {
    try {
      const startHeaders = (payload.headers ?? {}) as Record<string, unknown>;
      const startUserLogin = typeof startHeaders["x-user-login"] === "string" ? startHeaders["x-user-login"] : ctx.sessionKey();
      await submitLifecycleNotifications(
        ctx,
        "started",
        { kind, trigger: "manual", success: true, pdfKeys: [] },
        jobId,
        startUserLogin,
      );
    } catch (notifyError) {
      structuredLog.error("asyncJobs.start_notification_schedule_failed", {
        message: `[OrchestratorAgent] Start notification scheduling failed for job ${jobId}:`,
        jobId,
        error: notifyError instanceof Error ? notifyError.message : String(notifyError),
      });
    }
  }
}

  const pathAndQuery = String(payload.pathAndQuery || "");
  const method = String(payload.method || "GET");
  const headers = new Headers(payload.headers as HeadersInit);
  // Issue #1123: the harmonization seam — a route executed as a job
  // can see its main-job id and defer follow-ups (report, delivery,
  // notifications) to the tracked pipeline instead of firing its
  // own untracked publishers.
  headers.set("x-async-job-id", jobId);
  // Issue #6715 — a queued feed dispatch carries the dispatch
  // started before enqueue/claim; the replay awaits that
  // dispatch and must never run start-only mode.
  headers.delete("x-feed-dispatch-start-only");
  const feedDispatchId =
    typeof payload.feedDispatchId === "string" && payload.feedDispatchId.trim()
      ? payload.feedDispatchId.trim()
      : typeof payload.feedWorkflowInstanceId === "string" && payload.feedWorkflowInstanceId.trim()
        ? payload.feedWorkflowInstanceId.trim()
        : "";
  if (feedDispatchId) {
    headers.set("x-feed-dispatch-id", feedDispatchId);
    const feedResidency =
      typeof payload.feedResidency === "string" && payload.feedResidency.trim()
        ? payload.feedResidency.trim()
        : "workflow";
    headers.set("x-feed-residency", feedResidency);
  }
  const body = typeof payload.body === "string" ? payload.body : undefined;
  const response = await Promise.race([
    ctx.routeRequest(new Request(new URL(pathAndQuery, "https://agent.internal"), {
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : body,
      // Issue #6558: the deadline signal rides the Request — a
      // handler that fetches with request.signal (or checks it)
      // stops when the deadline fires instead of running on
      // after the row is terminal.
      signal: executionDeadline.signal,
    })),
    executionDeadline.promise,
  ]);
  const responseBody = await response.text();
  if (new TextEncoder().encode(responseBody).byteLength > 5_000_000) {
    throw new Error("Async API response exceeds the 5 MB job-result limit.");
  }
  responseStatus = response.status;
  result = {
    body: responseBody,
    headers: Object.fromEntries(response.headers.entries()),
  };
  return { result, ...(responseStatus !== undefined ? { responseStatus } : {}) };
}

async function executeMcpToolCapability(
  execution: AsyncCapabilityExecution,
): Promise<AsyncCapabilityStepResult> {
  const { ctx, job, jobId, payload } = execution;
  const executionDeadline = execution.deadline;
  let result: unknown;
  let responseStatus: number | undefined;
  // #2428 (Agent Mesh S17): the execution hop — recorded when
  // the job's payload carries the turn's stamped traceparent;
  // an unstamped job executes untraced (the recorded break),
  // never under a minted-after-the-fact trace.
  const traceChild = childContextOfTraceparent(payload.traceparent);
  if (traceChild) {
    const executeHop: import("../../data/meshTracePorts").MeshTraceHop = {
      traceId: traceChild.traceId,
      spanId: traceChild.spanId,
      parentSpanId: traceChild.parentSpanId,
      kind: "job-execute",
      operation: String(payload.toolName || ""),
      timestampMs: Date.now(),
      caller:
        typeof payload.actingLogin === "string" ? payload.actingLogin : undefined,
      jobId,
    };
    await recordTraceHopBestEffort(ctx.env, executeHop);
  }
  const toolName = String(payload.toolName || "");
  const args = (payload.arguments || {}) as Record<string, unknown>;
  result = await Promise.race([
    executeMCPTool(toolName, args, {
      env: ctx.env,
      orm: ctx.getOrm(),
    sessionId: ctx.sessionKey(),
    // Issue #4357 — the join key: this job's id, so doors
    // that open a bridge row stamp it as the bridge row's
    // parent (wrapper ↔ bridge link).
    asyncJobId: jobId,
    // Issue #6558: the deadline signal rides the tool context
    // (McpToolContext.signal) — a tool that fetches with it
    // stops when the deadline fires; per-tool consumption is
    // follow-up work, not this slice.
    signal: executionDeadline.signal,
    audit: (type, agent, detail) => ctx.audit(type, agent, detail),
    // #1744: job-executor call — the external gate already ran
    // at queue time for /mcp-queued jobs; this gate is the
    // second layer at execution time.
    principal: { kind: "system", login: null },
    // #2341 (Agent Mesh S5): re-supply the acting identity the
    // turn adapter stamped into this job's payload at queue
    // time (server-side only — a payload without the stamp
    // resolves to no identity, and identity-gated tools fail
    // closed). The stamp is payload data, so it is re-read per
    // call rather than captured.
    actingLogin: () =>
      typeof payload.actingLogin === "string" ? payload.actingLogin : undefined,
    // #2428 (Agent Mesh S17): re-supply the traceparent the
    // turn adapter stamped into this job's payload at queue
    // time (server-side only — a payload without the stamp
    // resolves to no trace, and the execution records no
    // trace hops rather than fabricating one).
    traceparent: () =>
      typeof payload.traceparent === "string" ? payload.traceparent : undefined,
    // Issue #1686: async-job MCP scans capture like turn-tool scans.
    // The scan mechanism itself is executing-pinned via the MCP leg
    // pin; this literal is source-pinned below (see the pin file).
    storage: ctx.agentCtx.storage,
    // Issue #3922: the settings reader carrier (see the
    // AsyncJobsContext field) for the ND gate's stored layer.
    ...(ctx.readSettingRaw ? { readSettingRaw: ctx.readSettingRaw } : {}),
    }),
    executionDeadline.promise,
  ]);
  return { result, ...(responseStatus !== undefined ? { responseStatus } : {}) };
}

async function executeTaskDraftCapability(
  execution: AsyncCapabilityExecution,
): Promise<AsyncCapabilityStepResult> {
  const { payload } = execution;
  let result: unknown;
  let responseStatus: number | undefined;
  result = {
    taskId: `task_${crypto.randomUUID().slice(0, 8)}`,
    status: "draft",
    requiresConfirmation: true,
    ...payload,
    message: "Task draft created. Awaiting human confirmation.",
  };
  return { result, ...(responseStatus !== undefined ? { responseStatus } : {}) };
}

async function executeFollowupReportCapability(
  execution: AsyncCapabilityExecution,
): Promise<AsyncCapabilityStepResult> {
  const { ctx, job, payload } = execution;
  const executionDeadline = execution.deadline;
  let result: unknown;
  let responseStatus: number | undefined;
  // Issue #1123 S2: secure the run's report artifact for the
  // pipeline. The run generates the PDF once (inside the screening
  // pipeline); this sub-job verifies and adopts the stored artifact
  // so S3's deliveries all share the same bytes. A failed run
  // generation completes as 'skipped' with the reason — never a
  // stale-PDF fallback (the #822 honesty rule).
  const outcome = payload.outcome as import("../../services/screenerFollowups").ScreenerRunOutcome;
  const userLogin = typeof payload.userLogin === "string" ? payload.userLogin : ctx.sessionKey();
  if (!outcome || typeof outcome !== "object") throw new Error("followup.report job requires an outcome payload.");
  // Issue #2599 (F4): serve is per format, not per PDF. A
  // failed PDF leg skips serve ONLY when no tabular format
  // survived with it; when XLSX and/or CSV generated, serve
  // adopts those (status ready, perFormat pdf: failed, coded
  // pdfNote) and the options serve record is still written,
  // so a PDF failure no longer suppresses successful XLSX/CSV
  // delivery. The PDF failure itself stays coded and visible
  // (pdfNote + the serve record's pdfError), never silent.
  const tabularAdoptable =
    (outcome.xlsxKey && outcome.xlsxStatus !== "failed") ||
    (outcome.csvKey && outcome.csvStatus !== "failed");
  if (outcome.pdfStatus === "failed" && !tabularAdoptable) {
    // Issue #3264: the run is still recorded (canonical +
    // history + outcome rows, per-format failures named) before
    // the serve job skips — a failed run must not vanish.
    const reason = codedMessage("FAILURE_REPORT_PDF_GENERATION", outcome.pdfError || undefined);
    await recordKeylessOptionsServe(ctx, outcome, reason);
    result = { status: "skipped", reason };
  } else if (outcome.canonicalReportId) {
    // Consolidation C4 (#1329): serve's schedulable content for
    // runs whose artifact is a canonical row (discovery, goal) —
    // verify the row exists via the serve stage. A missing row
    // fails the serve job explicitly (the chain's stop point),
    // exactly like a missing PDF key below.
    const { serveReportStage } = await import("../../services/unifiedReportPipeline");
    // Issue #6558: NO deadline signal here — serveReportStage
    // reads local ORM rows only (no outbound I/O), so there is
    // nothing to abort; the race is a backstop. This is the one
    // signal-less race site, pinned in
    // tests/engine_unit_deadline_abort_6558.test.ts.
    const checked = await Promise.race([
      serveReportStage({
        canonicalReportId: outcome.canonicalReportId,
        findCanonicalReport: (id: string) => ctx.getOrm().reports.findById(id),
      }),
      executionDeadline.promise,
    ]);
    if (!checked.verified) {
      throw new Error(codedMessage("FAILURE_REPORT_ARTIFACT_MISSING", checked.reason));
    }
    result = { status: "ready", artifacts: [], canonicalReportId: outcome.canonicalReportId };
  } else if ((!outcome.pdfKeys || outcome.pdfKeys.length === 0) && !tabularAdoptable) {
    // Issue #3264: same record-before-skip as the PDF-failed
    // branch above — a keyless run still lands its rows.
    const reason = codedMessage("FAILURE_REPORT_ARTIFACT_MISSING", "The run produced no report artifact key.");
    await recordKeylessOptionsServe(ctx, outcome, reason);
    result = { status: "skipped", reason };
  } else {
    const port = ctx.followupReportPort();
    const artifacts: Array<{ key: string; fileName: string; kind?: "pdf" | "xlsx" | "csv" }> = [];
    const missing: string[] = [];
    for (const key of outcome.pdfKeys ?? []) {
      const pdf = outcome.kind === "stock"
        ? await port.getStockPdf(userLogin, key)
        : await port.getOptionsPdf(userLogin, key);
      if (pdf) artifacts.push({ key, fileName: pdf.fileName, kind: "pdf" });
      else missing.push(key);
    }
    // Issue #1191 (#1173 R3): adopt the run's XLSX alongside the
    // PDF so deliveries carry text + PDF + XLSX. persistRun only
    // stamps the key after a successful store, so the outcome's
    // word is the adoption evidence (the delivery port's byte
    // fetch is the verification — a missing XLSX is reported in
    // the delivery detail, never fabricated). A failed XLSX
    // generation is recorded on the result, not silent.
    let xlsxNote: string | undefined;
    if (outcome.xlsxKey && outcome.xlsxStatus !== "failed") {
      artifacts.push({ key: outcome.xlsxKey, fileName: "screener-report.xlsx", kind: "xlsx" });
    } else if (outcome.xlsxStatus === "failed") {
      xlsxNote = codedMessage("FAILURE_REPORT_XLSX_GENERATION", outcome.xlsxError || undefined);
    }
    // Issue #1346: adopt the run's CSV on the same terms as the
    // XLSX (outcome's word is the evidence; the delivery port's
    // byte fetch verifies). perFormat records each format's
    // adoption so a missing format is visible, not silent.
    let csvNote: string | undefined;
    if (outcome.csvKey && outcome.csvStatus !== "failed") {
      artifacts.push({ key: outcome.csvKey, fileName: "screener-report.csv", kind: "csv" });
    } else if (outcome.csvStatus === "failed") {
      // Issue #2599 (F4): a CSV failure carries the CSV code
      // (single outcome catalog), not the PDF code this line
      // previously reused — per-format failures must name
      // their own format.
      csvNote = codedMessage("FAILURE_REPORT_CSV_GENERATION", outcome.csvError || undefined);
    }
    // Issue #2599 (F4): the no-artifact throw moves here,
    // after tabular adoption — a run whose PDF failed but
    // whose XLSX/CSV adopted has artifacts and must not
    // throw for its missing PDF. A run with nothing adopted
    // still fails explicitly, as before.
    if (artifacts.length === 0) {
      throw new Error(codedMessage("FAILURE_REPORT_ARTIFACT_MISSING", `Report artifact(s) referenced by the run are missing from storage: ${missing.join(", ")}`));
    }
    const pdfNote = outcome.pdfStatus === "failed"
      ? codedMessage("FAILURE_REPORT_PDF_GENERATION", outcome.pdfError || undefined)
      : undefined;
    const perFormat: Record<string, string> = {
      pdf: artifacts.some((a) => a.kind === "pdf")
        ? "adopted"
        : outcome.pdfStatus === "failed"
          ? "failed"
          : "missing",
      xlsx: outcome.xlsxKey && outcome.xlsxStatus !== "failed"
        ? "adopted"
        : outcome.xlsxStatus === "failed"
          ? "failed"
          : "missing",
      csv: outcome.csvKey && outcome.csvStatus !== "failed"
        ? "adopted"
        : outcome.csvStatus === "failed"
          ? "failed"
          : "missing",
    };
    result = { status: "ready", artifacts, missingKeys: missing, perFormat, ...(pdfNote ? { pdfNote } : {}), ...(xlsxNote ? { xlsxNote } : {}), ...(csvNote ? { csvNote } : {}) };
    // Issue #2091: sharded options runs produced blobs but no
    // record — the serve stage now writes the canonical row +
    // history row so Docs and Reports can list the run. Record
    // failures warn inside the helper and never fail the job.
    if (outcome.kind === "options" && outcome.timestamp) {
      const { recordOptionsServeReport } = await import("../../services/optionsServeRecord");
      await recordOptionsServeReport(
        { orm: ctx.getOrm() as never, storage: ctx.agentCtx.storage },
        { ...outcome, userLogin },
      );
    }
  }
  return { result, ...(responseStatus !== undefined ? { responseStatus } : {}) };
}

async function executeFollowupDeliverCapability(
  execution: AsyncCapabilityExecution,
): Promise<AsyncCapabilityStepResult> {
  const { ctx, job, jobId, payload } = execution;
  const executionDeadline = execution.deadline;
  let result: unknown;
  let responseStatus: number | undefined;
  // Issue #1123 S3: deliver the shared report artifact on one
  // channel. Policy lives here (skip passthrough, the Assessment's
  // email allowlist); transport lives behind the delivery port.
  const channel = payload.channel as AsyncJobChannel;
  const outcome = payload.outcome as import("../../services/screenerFollowups").ScreenerRunOutcome;
  const artifacts = (payload.artifacts ?? []) as Array<{ key: string; fileName: string; kind?: "pdf" | "xlsx" | "csv" }>;
  const userLogin = typeof payload.userLogin === "string" ? payload.userLogin : ctx.sessionKey();
  // Issue #1191 (#1173 R3): the pipeline policy gates deliveries
  // per channel + event — an operator's explicit off switch
  // completes the job as 'skipped' with the reason recorded,
  // instead of the pre-R3 behavior where coverage depended on
  // incidental config.
  // Issue #4782 S3 — the per-login settings map rides the
  // gate: an operator's `pipeline.*` tuning takes effect on
  // deliveries. Absent reader → env-only, as before.
  const pipelinePolicy = resolvePipelinePolicy(
    ctx.env as unknown as Record<string, unknown>,
    ctx.readSettingRaw ? readPipelineSettings(ctx.readSettingRaw) : undefined,
  );
  if (typeof payload.skipReason === "string" && payload.skipReason) {
    // Issue #1228 (#1209 F2): the 'completed' notify job was
    // suppressed on this channel because the delivery was to be
    // the completion message — so a delivery that has nothing to
    // attach must still SPEAK (completion text + the reason) or
    // the channel hears nothing about a completed run. Policy
    // gates it exactly like a completed notification; best-effort.
    let noticeSent = false;
    if (channel !== "webhook" && shouldNotify(pipelinePolicy, "completed", channel)) {
      try {
        const notice = await Promise.race([
          ctx.followupDeliveryPort().notify({
          channel,
          userLogin,
          text: formatUndeliverableNotification(outcome, payload.skipReason),
          ...(channel === "email" && outcome.emailTo ? { emailTo: outcome.emailTo } : {}),
          ...(channel === "slack" && outcome.slackChannel ? { slackChannel: outcome.slackChannel } : {}),
          // Issue #6558: the deadline signal rides the port
          // input; transport consumption is follow-up work.
          signal: executionDeadline.signal,
          }),
          executionDeadline.promise,
        ]);
        noticeSent = notice.ok;
      } catch (noticeError) {
        structuredLog.warn("asyncJobs.undeliverable_notice_failed", {
          message: "[asyncJobs] undeliverable-notice failed:",
          error: noticeError instanceof Error ? noticeError.message : String(noticeError),
        });
      }
    }
    result = { status: "skipped", reason: payload.skipReason, channel, noticeSent };
  } else if (!shouldNotify(pipelinePolicy, "completed", channel)) {
    result = { status: "skipped", reason: `Pipeline policy disables completed-run deliveries on ${channel}.`, channel };
  // Issue #1347 (owner ruling 2026-10-24, reversing #277 for
  // RUN deliveries): screener follow-up deliveries send
  // immediately — no confirmation hold, no held announcement.
  // The research-report dispatch gate is untouched: it lives
  // in reportDispatch / the reports routes, not this executor.
  } else {
    // Issue #2867: (runId, destination) delivery suppression,
    // checked after the policy gates above and before any
    // send — a deliver job that sent and then failed to
    // complete must not send the same run to the same
    // destination again on retry. The claim completes the
    // job as skipped with the reason on the job, never a
    // silent drop and never a second send.
    const suppressor =
      ctx.deliverySuppressor ?? (ctx.deliverySuppressor = createDeliverySuppressor());
    const resolvedTenantId =
      job.tenant_id ??
      outcome.tenantId ??
      inferTenantFromDeliveryId(outcome.deliveryId ?? jobId);
    const deliveryRunId = scopedDeliveryClaimRunId(
      outcome.deliveryId ?? jobId,
      resolvedTenantId,
    );
    const deliveryDestination = deliveryDestinationFor(channel, outcome.emailTo);
    if (!suppressor.tryClaim(deliveryRunId, deliveryDestination)) {
      ctx.audit("followup.delivery_suppressed", "orchestrator", {
        jobId,
        runId: deliveryRunId,
        destination: deliveryDestination,
        channel,
      });
      result = {
        status: "skipped",
        reason: `Duplicate delivery suppressed for run ${deliveryRunId} to ${deliveryDestination}.`,
        channel,
      };
    } else {
      const config = resolveScreenerFollowupConfig(ctx.env as unknown as Record<string, unknown>);
      const effectiveRecipient =
        channel === "email"
          ? outcome.emailTo ?? config.channels.email.to
          : channel === "slack"
            ? outcome.slackChannel ?? config.channels.slack.channel
            : outcome.webhookUrl ?? config.channels.webhook.url;
      const runScope = {
        tenantId: resolvedTenantId,
        runId: outcome.deliveryId ?? jobId,
        scheduleId: outcome.scheduleId ?? null,
        userLogin,
      };
      const binding =
        outcome.recipientBinding ?? resolveEnvChannelRecipientBinding(ctx.env, runScope);
      const recipientCheck =
        channel === "email"
          ? await verifyEmailRecipientAtDelivery({
              recipient: effectiveRecipient,
              env: ctx.env,
              run: runScope,
              ownerEmail: outcome.ownerEmail,
              binding,
              layer: "executor.deliver",
              audit: (type, p) => ctx.audit(type, "orchestrator", { jobId, ...p }),
            })
          : channel === "slack"
            ? await resolveAndVerifySlackRecipientAtDelivery({
                requestedChannel: outcome.slackChannel,
                envFallbackChannel: config.channels.slack.channel,
                env: ctx.env,
                run: runScope,
                binding,
                layer: "executor.deliver",
                audit: (type, p) => ctx.audit(type, "orchestrator", { jobId, ...p }),
              })
            : await resolveAndVerifyWebhookRecipientAtDelivery({
                requestedUrl: outcome.webhookUrl,
                envFallbackUrl: config.channels.webhook.url,
                env: ctx.env,
                run: runScope,
                binding,
                layer: "executor.deliver",
                audit: (type, p) => ctx.audit(type, "orchestrator", { jobId, ...p }),
              });
      if (!recipientCheck.allowed) {
        suppressor.release(deliveryRunId, deliveryDestination);
        throw new Error(recipientCheck.error);
      }
      if (channel === "webhook" && "url" in recipientCheck && typeof recipientCheck.url === "string" && recipientCheck.url) {
        outcome.webhookUrl = recipientCheck.url;
      }
      if (channel === "email") {
        // Per-task override wins over the env recipient (S5b); the
        // allowlist applies to the effective recipient either way.
        const to = outcome.emailTo ?? config.channels.email.to;
        if (!to) {
          suppressor.release(deliveryRunId, deliveryDestination);
          throw new Error("Email delivery is not configured (SCREENER_EMAIL_TO is unset).");
        }
        if (!isEmailAllowed(config, to, outcome)) {
          const error = codedMessage("FAILURE_DELIVERY_RECIPIENT_NOT_ALLOWED", `recipient ${to}`);
          ctx.audit("delivery.recipient_refused", "orchestrator", {
            jobId,
            channel: "email",
            recipient: to,
            tenantId: resolvedTenantId,
            runId: outcome.deliveryId ?? jobId,
            scheduleId: outcome.scheduleId ?? null,
            userLogin,
            reason: "recipient_not_in_tenant_run",
            detail: `recipient ${to}`,
            error,
            layer: "executor.deliver",
          });
          suppressor.release(deliveryRunId, deliveryDestination);
          throw new Error(error);
        }
      }
      // Issue #2867: a failed send releases the claim, so
      // a retry may send (the recipient holds nothing). A
      // post-send failure below does NOT release — the
      // recipient already holds the artifact, so the retry
      // is the duplicate this suppressor exists to stop.
      let delivery: { ok: boolean; error?: string; detail?: string };
      try {
        delivery = await Promise.race([
          ctx.followupDeliveryPort().deliver({
            channel,
            userLogin,
            outcome,
            artifacts,
            // Issue #6558: the deadline signal rides the port
            // input; transport consumption is follow-up work.
            signal: executionDeadline.signal,
          }),
          executionDeadline.promise,
        ]);
        if (!delivery.ok) throw new Error(codedMessage("FAILURE_DELIVERY_CHANNEL_FAILED", delivery.error || `Delivery via ${channel} failed.`));
      } catch (sendErr) {
        suppressor.release(deliveryRunId, deliveryDestination);
        throw sendErr;
      }
      // Issue #2178 (Q7 S2): the delivery claim is consequential —
      // audit it through the blocking helper before the job can
      // complete as sent. A throwing store propagates to the
      // executor's catch, which marks the job failed: the recipient
      // may already hold the artifact, but the system never reports
      // an unrecorded delivery as success.
      // #6102: the blocking claim writes to D1 now; a null port
      // (AGENT_DB unbound) throws — the job fails, never reports
      // an unrecorded delivery as success.
      await recordBlockingAuditAsync(await auditEventPort(ctx.env as unknown as { AGENT_DB?: unknown }), {
        id: crypto.randomUUID(),
        sessionId: userLogin,
        type: "followup.delivered",
        agent: "orchestrator",
        payload: { jobId, channel, userLogin, detail: delivery.detail },
        createdAt: new Date().toISOString(),
      });
      result = { status: "sent", channel, detail: delivery.detail };
    }
  }
  return { result, ...(responseStatus !== undefined ? { responseStatus } : {}) };
}

async function executeFollowupNotifyCapability(
  execution: AsyncCapabilityExecution,
): Promise<AsyncCapabilityStepResult> {
  const { ctx, job, jobId, payload } = execution;
  const executionDeadline = execution.deadline;
  let result: unknown;
  let responseStatus: number | undefined;
  // Issue #1123 S4: one lifecycle notification on one channel.
  // Text-only; the email allowlist applies exactly as for
  // deliveries (Assessment cross-channel rule).
  const channel = payload.channel as AsyncJobChannel;
  const event = payload.event as FollowupLifecycleEvent;
  const outcome = payload.outcome as ScreenerRunOutcome;
  const userLogin = typeof payload.userLogin === "string" ? payload.userLogin : ctx.sessionKey();
  // Issue #1191 (#1173 R3): pipeline policy gate, mirroring the
  // deliver branch — a policy-off event/channel completes as
  // 'skipped' with the reason on the job, never a silent drop.
  // Issue #4782 S3 — as the deliver branch above: the
  // per-login settings map rides the notify gate.
  const notifyPolicy = resolvePipelinePolicy(
    ctx.env as unknown as Record<string, unknown>,
    ctx.readSettingRaw ? readPipelineSettings(ctx.readSettingRaw) : undefined,
  );
  if (!shouldNotify(notifyPolicy, event, channel)) {
    result = { status: "skipped", reason: `Pipeline policy disables ${event} notifications on ${channel}.`, channel, event };
  } else {
  const config = resolveScreenerFollowupConfig(ctx.env as unknown as Record<string, unknown>);
  const resolvedTenantId =
    job.tenant_id ??
    outcome.tenantId ??
    inferTenantFromDeliveryId(outcome.deliveryId ?? jobId);
  const effectiveRecipient =
    channel === "email"
      ? outcome.emailTo ?? config.channels.email.to
      : channel === "slack"
        ? outcome.slackChannel ?? config.channels.slack.channel
        : outcome.webhookUrl ?? config.channels.webhook.url;
  const runScope = {
    tenantId: resolvedTenantId,
    runId: outcome.deliveryId ?? jobId,
    scheduleId: outcome.scheduleId ?? null,
    userLogin,
  };
  const binding =
    outcome.recipientBinding ?? resolveEnvChannelRecipientBinding(ctx.env, runScope);
  const recipientCheck =
    channel === "email"
      ? await verifyEmailRecipientAtDelivery({
          recipient: effectiveRecipient,
          env: ctx.env,
          run: runScope,
          ownerEmail: outcome.ownerEmail,
          binding,
          layer: "executor.notify",
          audit: (type, p) => ctx.audit(type, "orchestrator", { jobId, ...p }),
        })
      : channel === "slack"
        ? await resolveAndVerifySlackRecipientAtDelivery({
            requestedChannel: outcome.slackChannel,
            envFallbackChannel: config.channels.slack.channel,
            env: ctx.env,
            run: runScope,
            binding,
            layer: "executor.notify",
            audit: (type, p) => ctx.audit(type, "orchestrator", { jobId, ...p }),
          })
        : await resolveAndVerifyWebhookRecipientAtDelivery({
            requestedUrl: outcome.webhookUrl,
            envFallbackUrl: config.channels.webhook.url,
            env: ctx.env,
            run: runScope,
            binding,
            layer: "executor.notify",
            audit: (type, p) => ctx.audit(type, "orchestrator", { jobId, ...p }),
          });
  if (!recipientCheck.allowed) {
    throw new Error(recipientCheck.error);
  }
  if (channel === "email") {
    // Issue #1191: per-task recipient wins (mirrors deliveries);
    // the allowlist applies to the effective recipient.
    const to = outcome.emailTo ?? config.channels.email.to;
    if (!to) throw new Error("Email notification is not configured (SCREENER_EMAIL_TO is unset).");
    if (!isEmailAllowed(config, to, outcome)) {
      const error = codedMessage("FAILURE_DELIVERY_RECIPIENT_NOT_ALLOWED", `notification recipient ${to}`);
      ctx.audit("delivery.recipient_refused", "orchestrator", {
        jobId,
        channel: "email",
        recipient: to,
        tenantId: resolvedTenantId,
        runId: outcome.deliveryId ?? jobId,
        scheduleId: outcome.scheduleId ?? null,
        userLogin,
        reason: "recipient_not_in_tenant_run",
        detail: `notification recipient ${to}`,
        error,
        layer: "executor.notify",
      });
      throw new Error(error);
    }
  }
  const text = formatLifecycleNotification(
    event,
    outcome,
    typeof payload.detail === "string" ? payload.detail : undefined,
  );
  const sent = await Promise.race([
    ctx.followupDeliveryPort().notify({
      channel,
      userLogin,
      text,
      ...(channel === "email" && outcome.emailTo ? { emailTo: outcome.emailTo } : {}),
      ...(channel === "slack" && outcome.slackChannel ? { slackChannel: outcome.slackChannel } : {}),
      // Issue #6558: the deadline signal rides the port input;
      // transport consumption is follow-up work.
      signal: executionDeadline.signal,
    }),
    executionDeadline.promise,
  ]);
  if (!sent.ok) throw new Error(sent.error || `Notification via ${channel} failed.`);
  result = { status: "notified", channel, event };
  }
  return { result, ...(responseStatus !== undefined ? { responseStatus } : {}) };
}

async function executeShardExecuteCapability(
  execution: AsyncCapabilityExecution,
): Promise<AsyncCapabilityStepResult> {
  const { ctx, job, jobId, payload } = execution;
  const executionDeadline = execution.deadline;
  let result: unknown;
  let responseStatus: number | undefined;
  // Issue #1355: one shard of a sharded scheduled screen. The
  // executor owns policy + job state; the handler owns the
  // shard's work (providers, pipeline, store seams).
  const { executeShardJob, resolveShardChainSource } = await import("../../services/shardExecutors");
  const { ETradeService } = await import("../../services/etrade");
  const shardPayload = payload as unknown as import("../../services/shardJobs").ShardPayload;
  // Issue #3655: one E*TRADE factory closure, shared by the legacy
  // executor seam and the broker-aware chain-source resolver
  // below — a second inline construction would trip the #291
  // extraction ledger (one site per file).
  const createETradeService = (userLogin: string, environment: string | undefined) =>
    new ETradeService(ctx.getOrm(), ctx.env, userLogin, environment);
  result = await Promise.race([
    executeShardJob(
    {
      sql: ctx.agentCtx.storage.sql,
      env: ctx.env as unknown as Record<string, unknown>,
      orm: ctx.getOrm(),
      storage: ctx.agentCtx.storage,
      createETradeService,
      // Issue #3655: broker-aware chain source (tenant broker →
      // Alpaca platform chain source / etrade client /
      // provider_unsupported). Without this the sharded options
      // executor would fetch E*TRADE chains for every tenant.
      resolveChainSource: (chain) =>
        resolveShardChainSource(
          {
            env: ctx.env as unknown as Record<string, unknown>,
            orm: ctx.getOrm(),
            createETradeService,
          },
          chain
        ),
      sessionId: ctx.sessionKey(),
      // Issue #6558: the deadline signal rides the shard deps;
      // the internal provider fetches (engine/agents/screener)
      // do not consume it yet — follow-up work, not this slice.
      signal: executionDeadline.signal,
      // Issue #4417: persist each failed shard attempt on the job row —
      // durable across a host restart, best-effort by contract.
      recordAttempt: (attempt: number, error: unknown) => {
        try {
          execution.queue.appendAttempt(jobId, {
            attempt,
            error: error instanceof Error ? error.message : String(error),
            at: new Date().toISOString(),
          });
        } catch {
          // History is evidence; it never fails the shard.
        }
      },
    },
    shardPayload
    ),
    executionDeadline.promise,
  ]);
  return { result, ...(responseStatus !== undefined ? { responseStatus } : {}) };
}

async function executeFeedSnapshotCapability(
  execution: AsyncCapabilityExecution,
): Promise<AsyncCapabilityStepResult> {
  const { ctx, job, payload } = execution;
  const executionDeadline = execution.deadline;
  let result: unknown;
  let responseStatus: number | undefined;
  // Consolidation #1236 (feed seam): the feed stage job. The
  // executor owns job state; the handler owns the work
  // (providers, producer, store seams) — the shard.execute idiom.
  const { executeFeedSnapshotJob } = await import("../../services/feedSnapshotJob");
  const { ETradeService } = await import("../../services/etrade");
  const feedPayload = payload as unknown as import("../../services/feedSnapshotJob").FeedSnapshotJobPayload;
  result = await Promise.race([
    executeFeedSnapshotJob(
    {
      sql: ctx.agentCtx.storage.sql,
      env: ctx.env as unknown as Record<string, unknown>,
      orm: ctx.getOrm(),
      createETradeService: (userLogin, environment) =>
        new ETradeService(ctx.getOrm(), ctx.env, userLogin, environment),
      sessionId: ctx.sessionKey(),
      // Issue #6558: the deadline signal rides the feed deps;
      // the internal provider fetches do not consume it yet —
      // follow-up work, not this slice.
      signal: executionDeadline.signal,
    },
    feedPayload
    ),
    executionDeadline.promise,
  ]);
  return { result, ...(responseStatus !== undefined ? { responseStatus } : {}) };
}

async function executeNlqExecuteCapability(
  execution: AsyncCapabilityExecution,
): Promise<AsyncCapabilityStepResult> {
  const { ctx, job, payload } = execution;
  const executionDeadline = execution.deadline;
  let result: unknown;
  let responseStatus: number | undefined;
  const query = String(payload.query || "").trim();
  if (!query) throw new Error("NLQ job requires a non-empty query.");
  // #1722: NLQ_MODE, run (payload `mode`) > session > user
  // (payload scopedNlqModes, set by the job submitter) > global
  // env > built-in "rest". An invalid winning value fails closed
  // to "rest" and is logged + audited as nlq.config_error.
  // "rest" (default) is the pre-#1722 async contract verbatim —
  // scheduling, stock screen, discovery + fit runners, stores
  // (the async context binds NO social port, in either mode, so
  // async NLQ can never set a social brief). "mcp" is the
  // MCP-direct shape — the full function with NO options (no
  // ports, no stores, no runners). Identity is not switched:
  // payload userLogin / session key in both modes.
  const jobUserLoginForNlq = typeof payload.userLogin === "string" ? payload.userLogin : ctx.sessionKey();
  const resolvedNlqMode = resolveNlqMode(
    levelsForNlq(
      (payload as { scopedNlqModes?: { session?: unknown; user?: unknown } }).scopedNlqModes,
      (payload as { mode?: unknown }).mode,
      (ctx.env as unknown as Record<string, unknown> | undefined)?.[NLQ_MODE_SWITCH]
    )
  );
  if (resolvedNlqMode.invalid) {
    structuredLog.error("asyncJobs.nlq_mode_invalid", {
      message: `[nlq] invalid ${NLQ_MODE_SWITCH} value ${JSON.stringify(resolvedNlqMode.raw)} — failing closed to "rest"`,
      setting: NLQ_MODE_SWITCH,
      rawValue: resolvedNlqMode.raw,
    });
    ctx.audit(nlqConfigErrorEvent(), "orchestrator", {
      setting: NLQ_MODE_SWITCH,
      value: resolvedNlqMode.raw ?? "",
      resolved: "rest",
    });
  }
  // #2303: ports for the REST-mode discovery runner (the
  // mcp mode takes no options, unchanged).
  const nlqDpPorts =
    resolvedNlqMode.mode === "mcp" ? null : await buildDataProviderPorts(ctx.env);
  result = await Promise.race([
    resolvedNlqMode.mode === "mcp"
    ? executeNaturalLanguageQuery(
        ctx.getOrm(),
        ctx.sessionKey(),
        query,
        ctx.env,
        jobUserLoginForNlq,
        getUserDid(ctx.sessionKey()),
      )
    : executeNaturalLanguageQuery(
        ctx.getOrm(),
        ctx.sessionKey(),
        query,
        ctx.env,
        jobUserLoginForNlq,
        getUserDid(ctx.sessionKey()),
        { scanRunStore: createOptionsDiscoveryPorts({ sql: ctx.agentCtx.storage.sql, storage: ctx.agentCtx.storage }).scanRuns, profileStore: createOptionsDiscoveryPorts({ sql: ctx.agentCtx.storage.sql, storage: ctx.agentCtx.storage }).strategyProfiles, schedulingPort: ctx.nlqSchedulingPort(), agentScheduleCapability: createAgentScheduleExecutorDepsForDo(ctx.env, ctx.agentCtx.storage.sql, (type, payload) => ctx.audit(type, "orchestrator", payload), { sdk: nlqPortToAgentSdkAdapter(ctx.nlqSchedulingPort(), createD1UnifiedSchedulePorts({ d1: ctx.env.AGENT_DB }).unifiedSchedules, {
            // Issue #6503 — the start-paused control, resolved here so
            // a schedule created through chat/NLQ starts active when
            // the control is off (resume arms it through the NLQ
            // port's alarms).
            startPaused: resolveEffectiveScheduleStartPaused(ctx.agentCtx.storage.sql, ctx.env).paused,
            alarms: nlqPortToScheduleAlarms(ctx.nlqSchedulingPort(), () =>
              resolveEffectiveScheduleFloor(ctx.agentCtx.storage.sql, ctx.env).seconds,
            ),
          }) }), stockScreenPort: ctx.nlqStockScreenPort(), discoveryRunner: createDiscoveryService({ env: ctx.env, userLogin: jobUserLoginForNlq, orm: ctx.getOrm(), sql: ctx.agentCtx.storage.sql, blobStorage: ctx.agentCtx.storage, platform: TradingPlatformRegistry.getPlatform(await resolveTenantBroker(ctx.env), ctx.env, ctx.getOrm(), jobUserLoginForNlq), ...(nlqDpPorts?.config ? { configPort: nlqDpPorts.config } : {}), ...(nlqDpPorts?.captures ? { capturePort: nlqDpPorts.captures } : {}) }), fitDiscoveryRunner: createFitDiscoveryRunner({ env: ctx.env, userLogin: jobUserLoginForNlq, sql: ctx.agentCtx.storage.sql, storage: ctx.agentCtx.storage }),
            // Issue #6558: the deadline signal rides the NLQ
            // options; the runners do not consume it yet —
            // follow-up work, not this slice.
            signal: executionDeadline.signal },
    ),
    executionDeadline.promise,
  ]);
  return { result, ...(responseStatus !== undefined ? { responseStatus } : {}) };
}

/**
 * Issue #6554 (F1) — the capability handlers, keyed by capability
 * for the engine step registry. The registry is the one dispatch:
 * a capability with no entry here has no registered step, and the
 * engine refuses it by name (`async_capability_unknown`).
 */
export const ASYNC_CAPABILITY_HANDLERS: Record<AsyncCapability, AsyncCapabilityStepHandler> = {
  "http.request": executeHttpRequestCapability,
  "mcp.tool": executeMcpToolCapability,
  "task.draft": executeTaskDraftCapability,
  "followup.report": executeFollowupReportCapability,
  "followup.deliver": executeFollowupDeliverCapability,
  "followup.notify": executeFollowupNotifyCapability,
  "shard.execute": executeShardExecuteCapability,
  "feed.snapshot": executeFeedSnapshotCapability,
  "nlq.execute": executeNlqExecuteCapability,
};

/**
 * Issue #6554 (F1) — the queue row's trigger onto the engine's run
 * trigger vocabulary. Scheduled and manual pass through; the
 * async-only triggers (autonomous / webhook / agent) have no engine
 * counterpart and read as the normalizer's manual default — never
 * an invented trigger.
 */
function asyncJobTriggerToRunTrigger(trigger: AsyncJobTrigger | null | undefined): JobRunTrigger | undefined {
  return trigger === "scheduled" || trigger === "manual" ? trigger : undefined;
}

/**
 * Issue #6554 (F1) — the in-process async-capability engine: a
 * control over in-memory stores with the capability steps
 * registered. executeAsyncJob falls back to it when the host never
 * wired an engine, and tests hold its run store to prove the
 * engine ran the unit. A fresh control per call — its run records
 * live for the isolate's execution only; the queue row stays the
 * durable truth until the F5 ledger unification (#6101).
 * Production hosts wire a DO-backed control through the one
 * factory (see OrchestratorAgent) and never call this.
 */
export function createAsyncCapabilityEngine(): {
  control: JobPipelineControl;
  runStore: InMemoryJobRunRecordStore;
  stores: JobPipelineStores;
} {
  const stores = createInMemoryJobPipelineStores();
  const runStore = new InMemoryJobRunRecordStore();
  const control = createJobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromStore(runStore),
    publisher: null,
    steps: createAsyncCapabilityStepRegistry(ASYNC_CAPABILITY_HANDLERS),
  });
  return { control, runStore, stores };
}


export async function executeAsyncJob(ctx: AsyncJobsContext, { jobId }: AsyncJobPayload): Promise<void> {
  ctx.ensureTables();
  const family = ports(ctx);
  // Consolidation C3 (#1277): the not-before guard — a deferred stage
  // job whose alarm fired early (recovery re-arm, duplicate fire) is
  // re-armed for the remainder instead of being claimed early. A
  // stage never runs before its time.
  const preRow = family.read.getExecutionState(jobId, ctx.sessionKey());
  if (preRow?.status === "queued" && typeof preRow.not_before === "string") {
    const remainingSeconds = delaySecondsUntil(preRow.not_before, Date.now());
    if (remainingSeconds > 0) {
      // Issue #3121 S1 — an early-fire re-arm is framework machinery:
      // origin system / recovery provenance, as on the recovery path.
      await ctx.schedule(remainingSeconds, "executeAsyncJob", { jobId, provenance: recoveryProvenance() } satisfies AsyncJobPayload, {
        idempotent: true,
        retry: { maxAttempts: 1 },
      });
      return;
    }
  }
  const now = new Date().toISOString();
  // THE CLAIM (audit R-7, #2358): the queue port's guarded UPDATE —
  // claim iff still queued. NOT transaction-wrapped, by ruling:
  // serialization + the guard + this verification are the
  // mechanism. false here is the honest not-claimed outcome.
  // Issue #6167: the claim stamps the host version the executor
  // claimed under (the deploy-time git SHA, #6216 — a plain var,
  // so it IS visible in the DO env — falling back to
  // CF_VERSION_METADATA.id where the deploy var was never
  // injected), so a later reap can name the restart class
  // (deploy vs same-version) and gate a stillborn re-arm.
  const hostVersion = hostVersionFromEnv(ctx.env);
  if (!family.queue.claim(jobId, ctx.sessionKey(), now, hostVersion)) return;

  const job = family.read.getClaimed(jobId, ctx.sessionKey());
  if (!job) throw new Error(`Async job ${jobId} disappeared after it was claimed.`);
  // #3309 (15-factor F14 Telemetry): the claim is the point the live
  // job's trail went dark — queued was audited at submit, completed /
  // failed at the end, but nothing marked the start. Audit the start
  // so a job stuck in "running" is observable from its own trail
  // (queued → started → completed/failed), not only from the 30-min
  // stuck-run threshold.
  // Issue #4623: the executor names the tenant it is executing for. A row
  // with no tenant (legacy, or a deployment without the account store) says
  // so here instead of implying one.
  // Issue #6167: the started audit carries the host version the
  // claim stamped, so the trail names the host the executor died
  // on even when the row is later read from another host.
  ctx.audit("async_job.started", "orchestrator", {
    jobId,
    capability: job.capability,
    tenantId: job.tenant_id ?? null,
    hostVersion,
  });
  // Issue #3811: heartbeat while the job runs — the #624
  // research-task precedent (2-minute interval, cleared at the
  // terminal points below). The stamp is observation, not a state
  // change: if the executor dies, the timer dies with it and the
  // row's last activity ages — the stall evidence. The callback
  // never throws (heartbeatAsyncJob is best-effort).
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  const stopHeartbeat = () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = undefined;
    }
  };
  heartbeatTimer = setInterval(() => {
    heartbeatAsyncJob(ctx, jobId);
  }, ASYNC_JOB_HEARTBEAT_MS);
  // Issue #3907: the execution deadline — a race against the
  // capability legs below (maxRuntime default 90 min, env
  // ASYNC_JOB_MAX_RUNTIME_MINUTES). A hung provider fetch is
  // failed with FAILURE_ASYNC_JOB_TIMEOUT instead of running
  // until the 2h reap backstop. Cancelled at both terminal
  // points next to stopHeartbeat. Issue #6558: the deadline
  // also aborts its signal on fire, and every leg below
  // receives it — a leg that observes the signal stops instead
  // of running on after the row is terminal.
  const executionDeadline = createExecutionDeadline(resolveAsyncJobMaxRuntimeMs(ctx.env as unknown as Record<string, unknown>));
  // Consolidation C3 (#1277): stage identity for transition recording
  // (in scope for both the completion and failure paths below).
  const jobStage = PIPELINE_STAGES.find((s) => s === job.stage);
  const jobChainId = typeof job.chain_id === "string" && job.chain_id ? job.chain_id : undefined;
  let jobUserLogin: string | undefined;
  try {
    const parsed = JSON.parse(job.payload_json) as { userLogin?: unknown };
    if (typeof parsed?.userLogin === "string") jobUserLogin = parsed.userLogin;
  } catch {
    jobUserLogin = undefined;
  }

  try {
    const payload = JSON.parse(job.payload_json) as Record<string, unknown>;
    let result: unknown;
    let responseStatus: number | undefined;

    // #2331 slice 2: dispatch enforcement, fail closed. The guard runs
    // before any capability leg, so a denied job never reaches a tool,
    // a route, or a start notification. A denial throws into the catch
    // below, which marks the job failed and audits async_job.failed;
    // the dispatch_denied audit here records the decision itself.
    // Broker enforcement for async jobs is identity-only at this seam:
    // per-capability broker flags are not derivable from the job row,
    // so broker-attached service work is denied at the callback seams
    // (where needsBroker is known) and service-tier jobs never carry a
    // token (none exists), so broker legs fail closed downstream.
    const serviceLogin = getServiceUserLogin(ctx.env);
    const identity = resolveAsyncJobIdentity(
      payload,
      (payload.headers ?? null) as Record<string, string> | null,
      ctx.sessionKey(),
      serviceLogin,
    );
    if ("denied" in identity) {
      ctx.audit("async_job.dispatch_denied", "orchestrator", {
        jobId,
        capability: job.capability,
        reason: identity.reason,
      });
      throw new Error(`Async job dispatch denied: ${identity.reason}`);
    }
    if (identity.kind === "service") {
      const store = ctx.serviceMembershipStore;
      const decision = store
        ? await enforceServiceDispatch(store, {
            serviceLogin: serviceLogin ?? identity.login,
            tier: "platform",
            nowMs: Date.now(),
          })
        : {
            denied: true as const,
            reason: "SERVICE_NOT_PROVISIONED" as const,
            detail: "no membership store on the execution context",
          };
      if ("denied" in decision) {
        ctx.audit("async_job.dispatch_denied", "orchestrator", {
          jobId,
          capability: job.capability,
          reason: decision.reason,
          ...(decision.detail ? { detail: decision.detail } : {}),
        });
        throw new Error(`Async job dispatch denied: ${decision.reason}`);
      }
    }
    // #3154 (Q6): revocation-mid-run consumer — an owner job
    // re-checks live membership at execution, mirroring the service
    // tier above. This is also the stage boundary: every pipeline
    // stage re-executes through executeAsyncJob, so a job whose
    // owner was revoked mid-pipeline denies at the next stage's
    // execution, is marked failed (via the throw into the catch
    // below, which audits async_job.failed), and never reaches a
    // capability leg. The schedule that queued it is preserved.
    // The resolver is the iaaa-alias login lookup over the
    // SessionStore KV; unresolvable logins, a missing store, or a
    // lookup failure preserve pre-existing behavior (allow, logged
    // inside enforceOwnerDispatch) — see runRevocationGate.ts.
    if (identity.kind === "owner") {
      const owner = await enforceOwnerDispatch({
        store: ctx.serviceMembershipStore,
        resolveInternalUserId:
          ctx.resolveOwnerInternalUserId ??
          ((login) => lookupInternalUserIdByLogin(sessionStore(ctx.env), login)),
        login: identity.login,
        nowMs: Date.now(),
      });
      if ("denied" in owner) {
        ctx.audit("async_job.dispatch_denied", "orchestrator", {
          jobId,
          capability: job.capability,
          // Issue #6160 — the reason comes from the gate: REVOKED only
          // for a genuinely revoked record, EXPIRED for expired bindings.
          reason: owner.reason,
          ...(owner.detail ? { detail: owner.detail } : {}),
        });
        throw new Error(`Async job dispatch denied: ${owner.reason}`);
      }
    }

    // Issue #6554 (F1) — the capability executes as the engine's
    // async single unit: the handler is the registered engine step
    // `async.capability.<capability>`, resolved by the engine from
    // its step registry (see ASYNC_CAPABILITY_HANDLERS below). The
    // executor keeps the claim, the heartbeat, the execution
    // deadline, and the terminal row; the engine owns the unit's
    // run record. A host that never wired an engine falls back to
    // an in-process control — the queue row stays the durable truth
    // until the F5 ledger unification (#6101).
    const engine = ctx.engine ?? createAsyncCapabilityEngine().control;
    const unit = await engine.runAsyncUnit({
      capability: job.capability,
      input: {
        ctx,
        job,
        jobId,
        payload,
        deadline: executionDeadline,
        queue: family.queue,
      } satisfies AsyncCapabilityExecution,
      asyncJobId: jobId,
      // Issue #6558 — the executor's deadline signal rides the
      // engine unit: a capability step observing the step
      // context's signal stops when the deadline fires.
      signal: executionDeadline.signal,
      trigger: asyncJobTriggerToRunTrigger(getAsyncJob(ctx, jobId)?.trigger),
    });
    if (unit.state === "failed") {
      // Issue #6558 — render the unit's cataloged code into the
      // throw (the `[CODE]` idiom `resolveJobFailureCode` reads),
      // so the row's coded failure is the leg's code, not the
      // generic FAILURE_ASYNC_JOB_FAILED the bare message would
      // resolve to. A deadline-fired leg lands as
      // FAILURE_ASYNC_JOB_TIMEOUT, exactly as before F1.
      throw new Error(
        unit.errorCode
          ? codedMessage(
              unit.errorCode,
              unit.error ?? `Async capability ${job.capability} failed.`,
            )
          : (unit.error ?? `Async capability ${job.capability} failed.`),
      );
    }
    const stepOutput = unit.output as
      | { result?: unknown; responseStatus?: number }
      | undefined;
    result = stepOutput?.result;
    responseStatus = stepOutput?.responseStatus;

    const serializedResult = JSON.stringify(
      // Issue #3121 S4 — the completed step's run record carries its
      // §4 linkage flat (trigger / scheduleId / asyncJobId /
      // workflowId), matching the bridged main job's result shape.
      // The linkage rides the stored payload; a payload without one
      // (any non-chain job) leaves the result untouched, and a failed
      // step's row stays joinable through its payload linkage.
      stampLedgerLinkageIntoResult(payload, result, jobId),
    );
    if (new TextEncoder().encode(serializedResult).byteLength > 12_000_000) {
      throw new Error("Async job result exceeds the 12 MB serialized result limit.");
    }
    const completedAt = new Date().toISOString();
    family.queue.complete(jobId, serializedResult, responseStatus ?? null, completedAt);
    ctx.audit("async_job.completed", "orchestrator", { jobId, capability: job.capability });
    // Consolidation C3 (#1277): a stage job's terminal state is
    // recorded per stage — a skipped or held stage says so, with its
    // reason, instead of reading as a plain completion.
    if (jobStage) {
      const stageResult = (result ?? {}) as { status?: unknown; reason?: unknown };
      const stageStatus =
        stageResult.status === "skipped" ? "skipped" : stageResult.status === "held" ? "held" : "completed";
      recordStageTransition(ctx, {
        userLogin: jobUserLogin,
        stage: jobStage,
        chainId: jobChainId,
        jobId,
        status: stageStatus,
        reason: typeof stageResult.reason === "string" ? stageResult.reason : undefined,
      });
    }

    // Issue #1355: a completed shard advances its chain — the
    // completion hook plans the next stage's shards (feed order,
    // assemble gate, per-format generate/store, serve adoption),
    // exactly like report → deliveries above. Scheduling must
    // never fail the completed shard.
    if (job.capability === "shard.execute" && jobStage && jobChainId) {
      try {
        const { planShardAdvance, chainRowsFromSql } = await import("../../services/shardJobs");
        const shardPayload = payload as unknown as import("../../services/shardJobs").ShardPayload;
        if (shardPayload?.chain) {
          const rows = chainRowsFromSql(ctx.agentCtx.storage.sql as never, jobChainId, ctx.sessionKey());
          const completed = rows.find((r) => r.jobId === jobId);
          const specs = planShardAdvance({
            chain: shardPayload.chain,
            rows,
            completedStage: jobStage,
            completedKey: shardPayload.shard.key,
            rootJobId: completed?.parentJobId ?? jobId,
            assembleJobId:
              shardPayload.shard.key === "assemble"
                ? jobId
                : (completed?.parentJobId ?? jobId),
            nowIso: completedAt,
          });
          for (const spec of specs) {
            await submitAsyncJob(ctx, spec);
          }
        }
      } catch (hookError) {
        ctx.audit("shard.advance_failed", "orchestrator", {
          jobId,
          chainId: jobChainId,
          error: hookError instanceof Error ? hookError.message : String(hookError),
        });
        structuredLog.error("asyncJobs.shard_advance_failed", {
          message: `[OrchestratorAgent] Shard advance failed for job ${jobId}:`,
          jobId,
          error: hookError instanceof Error ? hookError.message : String(hookError),
        });
      }
    }

    // Consolidation #1236 (feed seam): a completed feed stage plans
    // its generate stage — an http.request job to the discovery
    // trigger route, carrying the fresh artifacts map. The trigger
    // route is not a recognized screener completion
    // (screenerOutcomeFromHttpJob matches only /etrade/screen and
    // /trading/options/screen), so the http hook below plans nothing
    // for it: no double-planning. The trigger body carries no
    // stageChain, so the discovery bridge takes its direct path
    // (canonical row = serve, direct delivery = deliver, exactly
    // today's non-chain discovery behavior). Scheduling must never
    // fail the completed feed job. A failed feed job never reaches
    // this hook — it is the chain's stop point.
    if (job.capability === "feed.snapshot" && jobStage === "feed" && jobChainId) {
      try {
        const { planFeedGenerateJobs } = await import("../../services/feedSnapshotJob");
        const feedResult = result as unknown as import("../../services/feedSnapshotJob").FeedSnapshotJobResult;
        const feedPayload = payload as unknown as import("../../services/feedSnapshotJob").FeedSnapshotJobPayload;
        const specs = planFeedGenerateJobs({
          feedJobId: jobId,
          chainId: jobChainId,
          userLogin: typeof feedPayload?.userLogin === "string" ? feedPayload.userLogin : (jobUserLogin ?? ctx.sessionKey()),
          environment: feedPayload?.environment,
          result: feedResult,
        });
        for (const spec of specs) {
          await submitAsyncJob(ctx, spec);
        }
      } catch (hookError) {
        ctx.audit("feed.generate_schedule_failed", "orchestrator", {
          jobId,
          chainId: jobChainId,
          error: hookError instanceof Error ? hookError.message : String(hookError),
        });
        structuredLog.error("asyncJobs.feed_generate_schedule_failed", {
          message: `[OrchestratorAgent] Feed generate scheduling failed for job ${jobId}:`,
          jobId,
          error: hookError instanceof Error ? hookError.message : String(hookError),
        });
      }
    }

    // Issue #1123 S2: a completed screener main-job schedules its
    // follow-ups (report first; deliveries/notifications chain from
    // there in S3/S4). Scheduling must never fail the main job.
    if (job.capability === "http.request") {
      try {
        const httpResult = result as { body?: string } | undefined;
        const outcome = screenerOutcomeFromHttpJob(
          String(payload.pathAndQuery || ""),
          responseStatus,
          typeof httpResult?.body === "string" ? httpResult.body : "",
        );
        if (outcome) {
          const config = resolveScreenerFollowupConfig(ctx.env as unknown as Record<string, unknown>);
          const headers = (payload.headers || {}) as Record<string, string>;
          const userLogin = typeof headers["x-user-login"] === "string" ? headers["x-user-login"] : ctx.sessionKey();
          // Consolidation C4 (#1329): a staged http.request job plans
          // its serve/deliver stages with per-stage delays instead of
          // the legacy immediate chain. The job row carries the stage
          // + chain identity (stamped at submit); the payload carries
          // the config. Unstaged jobs and non-screener completions
          // keep the legacy behavior (no outcome ⇒ no specs).
          const httpChain = resolveHttpJobChain(
            { stage: job.stage, chainId: job.chain_id },
            payload as { stageChain?: import("../../types").StageChainConfig },
          );
          if (httpChain) outcome.stageChain = httpChain.stageChain;
          const initialSpecs = planInitialFollowups(
            outcome,
            config,
            jobId,
            userLogin,
            httpChain ? { chainId: httpChain.chainId, nowIso: new Date().toISOString() } : undefined,
          );
          for (const spec of initialSpecs) {
            await submitAsyncJob(ctx, spec);
          }
          // S4: completion (or run-level failure) notifications ride
          // the same completion point — Slack + email, tracked.
          // Issue #1228: with the report chain planned, the delivery
          // is the completion message on its channels (see bridge).
          const suppressChannels = initialSpecs.length > 0 ? plannedDeliveryChannels(outcome, config) : undefined;
          await submitLifecycleNotifications(
            ctx,
            outcome.success ? "completed" : "failed",
            outcome,
            jobId,
            userLogin,
            undefined,
            suppressChannels,
          );
        }
      } catch (followupError) {
        ctx.audit("followup.schedule_failed", "orchestrator", {
          jobId,
          error: followupError instanceof Error ? followupError.message : String(followupError),
        });
        structuredLog.error("asyncJobs.followup_schedule_failed", {
          message: `[OrchestratorAgent] Follow-up scheduling failed for job ${jobId}:`,
          jobId,
          error: followupError instanceof Error ? followupError.message : String(followupError),
        });
      }
    }

    // Issue #1123 S3: a completed report sub-job chains the deliveries
    // (parented to the MAIN job, not the report). Same never-fail rule.
    if (job.capability === "followup.report") {
      try {
        const config = resolveScreenerFollowupConfig(ctx.env as unknown as Record<string, unknown>);
        const outcome = (payload as { outcome?: import("../../services/screenerFollowups").ScreenerRunOutcome }).outcome;
        const userLogin = typeof (payload as { userLogin?: unknown }).userLogin === "string"
          ? (payload as { userLogin: string }).userLogin
          : ctx.sessionKey();
        if (outcome) {
          const mainJobId = getAsyncJob(ctx, jobId)?.parentJobId ?? jobId;
          // Consolidation C3 (#1277): in chain mode the completed
          // serve stage's payload carries the chain config + id, so
          // the deliver stages planned here inherit their own delay
          // and chain identity from the completed stage's record.
          const chainPayload = payload as { stageChain?: unknown; chainId?: unknown };
          const chain =
            outcome.stageChain && typeof chainPayload.chainId === "string"
              ? { chainId: chainPayload.chainId, nowIso: completedAt }
              : undefined;
          const specs = planDeliveryFollowups(
            outcome,
            config,
            (result ?? {}) as FollowupReportResult,
            mainJobId,
            userLogin,
            chain,
          );
          for (const spec of specs) {
            await submitAsyncJob(ctx, spec);
          }
        }
      } catch (followupError) {
        ctx.audit("followup.schedule_failed", "orchestrator", {
          jobId,
          error: followupError instanceof Error ? followupError.message : String(followupError),
        });
        structuredLog.error("asyncJobs.delivery_schedule_failed", {
          message: `[OrchestratorAgent] Delivery scheduling failed for job ${jobId}:`,
          jobId,
          error: followupError instanceof Error ? followupError.message : String(followupError),
        });
      }
    }

    // Issue #1123 S4: a delivery that actually sent announces itself —
    // 'delivered' notifications parented to the MAIN job.
    if (job.capability === "followup.deliver" && (result as { status?: string } | undefined)?.status === "sent") {
      try {
        const outcome = (payload as { outcome?: ScreenerRunOutcome }).outcome;
        const channel = payload.channel as AsyncJobChannel;
        const userLogin = typeof payload.userLogin === "string" ? payload.userLogin : ctx.sessionKey();
        if (outcome) {
          const mainJobId = getAsyncJob(ctx, jobId)?.parentJobId ?? jobId;
          await submitLifecycleNotifications(
            ctx,
            "delivered",
            outcome,
            mainJobId,
            userLogin,
            `via ${followupChannelLabel(channel)}`,
          );
        }
      } catch (followupError) {
        ctx.audit("followup.schedule_failed", "orchestrator", {
          jobId,
          error: followupError instanceof Error ? followupError.message : String(followupError),
        });
        structuredLog.error("asyncJobs.delivered_notification_schedule_failed", {
          message: `[OrchestratorAgent] Delivered-notification scheduling failed for job ${jobId}:`,
          jobId,
          error: followupError instanceof Error ? followupError.message : String(followupError),
        });
      }
    }
    // Issue #3811: the job's work is done — stop the heartbeat
    // (the terminal transition below stamps the final activity).
    // Issue #3907: cancel the execution deadline with it.
    stopHeartbeat();
    executionDeadline.cancel();
  } catch (error) {
    stopHeartbeat();
    executionDeadline.cancel();
    const message = error instanceof Error ? error.message : String(error);
    const completedAt = new Date().toISOString();
    // Issue #3811: executor-side failure capture — the throw writes
    // a terminal failed state with a CODED error (the single outcome
    // catalog's code, via resolveJobFailureCode), never a silent
    // stuck row.
    const errorCode = resolveJobFailureCode(error);
    family.queue.failRunning(jobId, message, completedAt, errorCode);
    ctx.audit("async_job.failed", "orchestrator", { jobId, capability: job.capability, error: message, errorCode });
    // Consolidation C3 (#1277): a failed stage is the chain's stop
    // point — recorded per stage with its reason; nothing downstream
    // was scheduled (the completion hooks above never ran).
    if (jobStage) {
      recordStageTransition(ctx, {
        userLogin: jobUserLogin,
        stage: jobStage,
        chainId: jobChainId,
        jobId,
        status: "failed",
        reason: message,
      });
    } else if (job.capability === "followup.report") {
      // Phase 5 slice 7 (#2000): a monolithic serve failure —
      // the report job with no chain identity — gets the same
      // first-class failure state the chained path records
      // (serve/failed transition + audit) plus, for a first
      // failure only, the operator page. Chained serve failures
      // never reach this branch (jobStage is set); retries
      // record state but never re-page. Delivery is
      // fire-and-forget through the existing postSlackText
      // channel and can never fail the already-terminal job.
      let retryOf: string | null = null;
      try {
        const parsed = JSON.parse(job.payload_json) as { retryOf?: unknown };
        if (typeof parsed?.retryOf === "string" && parsed.retryOf) retryOf = parsed.retryOf;
      } catch {
        retryOf = null;
      }
      await maybeAlertServeFailure(
        {
          jobId,
          capability: job.capability,
          stage: null,
          chainId: null,
          retryOf,
          userLogin: jobUserLogin ?? ctx.sessionKey(),
          error: message,
        },
        {
          recordTransition: (t) =>
            recordStageTransition(ctx, {
              userLogin: t.userLogin,
              stage: t.stage,
              jobId: t.jobId,
              status: t.status,
              reason: t.reason,
            }),
          audit: (type, _agent, payload) => ctx.audit(type, "orchestrator", payload),
          postText: async (text) =>
            // Env carries non-string bindings, so it is not
            // assignable to SlackDeliveryEnv's string index
            // (same cast as server.ts); delivery reads only the
            // string Slack fields at runtime.
            postSlackText({ post: fetchSlackPost, env: ctx.env as unknown as SlackDeliveryEnv, text }),
        },
      ).catch(() => {
        // maybeAlertServeFailure never throws by contract; this
        // guard is defense in depth for the terminal path.
      });
    }
    // Issue #1355: a failed feed shard blocks assembly by NAME —
    // the chain stops here, and the audit names the blocker so a
    // partial report is never silently produced downstream.
    if (job.capability === "shard.execute" && jobStage === "feed" && jobChainId) {
      let shardKey = "unknown";
      let failedPayload: import("../../services/shardJobs").ShardPayload | undefined;
      try {
        const parsed = JSON.parse(job.payload_json) as import("../../services/shardJobs").ShardPayload;
        failedPayload = parsed;
        if (typeof parsed?.shard?.key === "string") shardKey = parsed.shard.key;
      } catch {
        shardKey = "unknown";
      }
      ctx.audit("shard.blocked", "orchestrator", {
        jobId,
        chainId: jobChainId,
        shardKey,
        error: message,
      });
      if (failedPayload?.chain?.screenType === "options") {
        // Options have independent symbol shards. Once every symbol has
        // reached a terminal state, assemble the qualified results even
        // when one or more symbols exhausted their retries.
        try {
          const { planShardAdvance, chainRowsFromSql } = await import("../../services/shardJobs");
          const rows = chainRowsFromSql(ctx.agentCtx.storage.sql as never, jobChainId, ctx.sessionKey());
          for (const spec of planShardAdvance({
            chain: failedPayload.chain,
            rows,
            completedStage: "feed",
            completedKey: shardKey,
            rootJobId: getAsyncJob(ctx, jobId)?.parentJobId ?? jobId,
            nowIso: completedAt,
          })) await submitAsyncJob(ctx, spec);
        } catch (hookError) {
          ctx.audit("shard.advance_failed", "orchestrator", { jobId, chainId: jobChainId, error: hookError instanceof Error ? hookError.message : String(hookError) });
        }
      } else {
        structuredLog.error("asyncJobs.sharded_chain_blocked", {
          message: `[OrchestratorAgent] Sharded chain ${jobChainId} blocked: feed shard ${shardKey} failed (${message}) — assembly refused, no partial report.`,
          chainId: jobChainId,
          shardKey,
          error: message,
        });
      }
    }
    structuredLog.error("asyncJobs.async_job_failed", {
      message: `[OrchestratorAgent] Async job ${jobId} failed:`,
      jobId,
      error: error instanceof Error ? error.message : String(error),
    });
    // Issue #1123 S4: a screener main job that fails hard (the route
    // threw before any response) still emits its failed notifications
    // — the run-level failures that DO produce a response are covered
    // by the completion hook above.
    if (job.capability === "http.request") {
      let failurePayload: Record<string, unknown> = {};
      try {
        failurePayload = JSON.parse(job.payload_json) as Record<string, unknown>;
      } catch {
        failurePayload = {};
      }
      const kind = screenerKindForPath(typeof failurePayload.pathAndQuery === "string" ? failurePayload.pathAndQuery : "");
      if (kind) {
        try {
          const headers = (failurePayload.headers ?? {}) as Record<string, unknown>;
          const userLogin = typeof headers["x-user-login"] === "string" ? headers["x-user-login"] : ctx.sessionKey();
          await submitLifecycleNotifications(
            ctx,
            "failed",
            { kind, trigger: "manual", success: false, pdfKeys: [], error: message },
            jobId,
            userLogin,
          );
        } catch (notifyError) {
          structuredLog.error("asyncJobs.failure_notification_schedule_failed", {
            message: `[OrchestratorAgent] Failure notification scheduling failed for job ${jobId}:`,
            jobId,
            error: notifyError instanceof Error ? notifyError.message : String(notifyError),
          });
        }
      }
    }
  }
}

