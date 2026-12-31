// superseded-by: src/supra/supraflo/core/pipelineGatewayOperations.ts (one-home extraction #7614); zero callers, archived proof-based.
/**
 * Issue #2341 (Agent Mesh S5, programme #2225 G1 batch A) — typed
 * outbound gateway from the orchestrator to ScheduledAgent and
 * PaymentsAgent.
 *
 * G1's discipline is the one the two existing wires already keep
 * (the ScreenerAgent typed stub, the ResearchExecutor runAgentTool
 * dispatch): typed methods, explicit acting identity, honest typed
 * errors. A gateway resolves identity first, checks gates second,
 * dispatches third (docs/architecture/domains/agentic/gateway-and-layers.md
 * §11.1): a call whose acting identity is missing, blank, or the
 * retired synthetic literal "default" (retired by #2327 / mesh S3)
 * is refused BEFORE any stub is resolved — never defaulted, never
 * substituted.
 *
 * Addressing follows the A2A resolution precedent (#2223,
 * src/a2a/resolution.ts) and the production callers: ScheduledAgent
 * is the singleton instance "default" (the bare name would seed a
 * virgin catalogue); PaymentsAgent's live instance is "default"
 * (both production callers resolve it so, and the class is
 * instance-agnostic — its state derives from the ledger of record).
 *
 * Budget attribution: a chat-initiated budget check names
 * AGENTIC_SPEND_AGENT_ID ("orchestrator") as the budgetCheck
 * agentId. The ledger contract (#785/#896, src/payments/ledger.ts)
 * attributes orchestrator-executed outbound spend to that bucket,
 * and a check is only meaningful against the bucket the gated spend
 * will actually land in — the same reason ScheduledAgent's checks
 * name the same bucket post-S3. The acting user's login is a
 * different field: it is required, carried, and audited as the
 * check's requester; it is never the bucket.
 *
 * processPaidRequest is deliberately NOT exposed through this gateway
 * to the chat turn: the chat paid-request flow is S10's (G5 —
 * PaymentWorkflow with a PaymentsAgent budget check first), and
 * wiring the raw paid request here would pre-build that shape
 * beside the workflow path. The stub interface below types it for
 * completeness of the agent's surface; no gateway operation and no
 * turn command calls it in this slice, and no gate inside
 * PaymentsAgent (budget guard, facilitator verification,
 * idempotency) is touched.
 *
 * Batch B (#2349, G1) added the TradingAgent and ReportAssetAgent
 * gateway; both families have since moved home (TradingAgent to
 * SupraExe Declared Gateways; report assets to SupraDoc Declared
 * Gateways, #8358 — no report code remains in this module).
 *
 * Batch B deliberately did NOT expose the TradingAgent approval
 * gateway: executeApprovedOrder, startTradeApproval, and
 * decideTradeApproval were not typed on the gateway stub, not called
 * by any gateway operation, and had no turn command. Batch B gave the
 * turn only the proposal side (the preview-only trade services,
 * whose result is a pending-approval proposal — never a placed
 * order) and the typed reads.
 *
 * Batch D (#2375, S9/G4) is the slice that crosses that boundary —
 * through the approval gateway itself, not around it. The gateway now
 * types startTradeApproval and decideTradeApproval, and exposes
 * three operations: start a TradingTradeWorkflow run behind the
 * gateway for an existing proposal, deliver the human's decision to
 * that run, and read the run's status from the TRADE_WORKFLOW
 * binding's own instance status (Trading has no D1 projection, and
 * no second tracker is invented here). The authorizer DID on a
 * decision is derived server-side from the acting login
 * (getUserDid) — it is never a caller-supplied field. The
 * synchronous settle (executeApprovedOrder) stays OFF the gateway:
 * it is called only by the workflow's settle step, inside the
 * agent that holds the draft store.
 *
 * Batch C (#2351) homes (#8388, Mars ruling 2026-12-23: agent
 * tools belong to SupraRSI, all eight): snap/capture/scrape are
 * SupraRSI Declared Gateways, Slack dispatch SupraPub, approval
 * ticket SupraExe — no Batch C code remains in this module.
 */

import type { Env } from "../../types";
import type { ScheduledGoal, ScheduleTick } from "../../schedule";
import { getPipelineDispatcher } from "../../supra/supraflo/gateway/pipelineDispatcher";
import { AGENTIC_SPEND_AGENT_ID, type PaymentRecord } from "../../payments/ledger";
import type { JobStatusRouteDeps } from "../../server/routes/handlers/jobStatus";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import type {
  JobDefinition,
  JobInstanceRecord,
  JobScheduleConfig,
} from "../../data/jobPipelinePorts";
import type { JobStagesRead, JobStatusView } from "../../supra/supraflo/core/jobPipelineEngine";
import type { JobRunTrigger } from "../../data/jobRunRecordPorts";
import type { JobRunProvenance } from "../../data/jobPipelinePorts";
import { JobPipelineError } from "../../supra/supraflo/core/jobPipelineConfig";
import type { JobStageEventRecord } from "../../data/jobStageEventPorts";
import { resolveFeedJobWithUniverse, type FeedJobSurfaceView } from "@supra/tap";
import {
  resolveEnrichJob,
  type EnrichJobSurfaceView,
} from "../../supra/supraflo/adapters/enrichPipelineJobs";
import {
  resolveAnalyzeJob,
  type AnalyzeJobSurfaceView,
} from "../../supra/supraflo/adapters/analyzePipelineJobs";
import {
  resolveGenerateJob,
  type GenerateJobSurfaceView,
} from "../../supra/supraflo/adapters/generatePipelineJobs";
import type { DeliverJobSurfaceView } from "@supra/pub/jobs";
import {
  resolvePipelineChain,
  type PipelineChainSurfaceView,
} from "../../supra/supraflo/adapters/chainPipelineJobs";
import {
  bridgeRunComplete,
  bridgeRunFail,
  bridgeRunStart,
} from "../../supra/supraflo/adapters/runBridge";
import type { AsyncJobPorts } from "../../data/createAsyncJobPorts";
import { isFeedDispatchShape, parseRowPayload, resolveFeedDispatchJobId } from "@supra/tap";
import { resolveStuckRunAlertThresholdMs } from "../../config/stuckRunAlert";
import { MeshGatewayError, requireActingLogin } from "@supra/via/gateway-identity";
// #8143: Worker executors are lazy-loaded in the gateway getters below;
// static imports close an import cycle through the pipeline catalogs.

// ---------------------------------------------------------------------------
// Typed stubs — the seam. Gateway-local interfaces over the agents'
// real RPC surfaces (the getScreenerGateways/getResearchExecutor cast
// precedent); tests fake the namespace at this boundary.
// ---------------------------------------------------------------------------

export interface PaymentsAgentGatewayStub {
  budgetCheck(req: {
    operation: string;
    amountCents: number;
    agentId: string;
  }): Promise<{ allowed: boolean; reason?: string }>;
  todaySpent(): Promise<number>;
  listPayments(limit?: number): Promise<PaymentRecord[]>;
  /** Typed for surface completeness; NOT called by any gateway
   *  operation in this slice (see the header: S10/G5 owns the chat
   *  paid-request flow). */
  processPaidRequest(req: {
    agentId: string;
    operation: string;
    amountCents: number;
    idempotencyKey: string;
    paymentProof: string;
  }): Promise<PaymentRecord>;
}

/**
 * Issue #4467 — the job-status route context, built where the gateway live.
 * The acting login rides the verified request header (never a body
 * argument); the gateway refuse an anonymous call by name. Kept out of
 * orchestrator.ts so that file stays inside its standing size budget.
 */
export function jobStatusRouteContext(env: Env, request: Request): JobStatusRouteDeps {
  const actingLogin = request.headers.get("x-user-login");
  return {
    readJobStatus: (jobId) => getPipelineJobStatusViaGateway(env, jobId),
    controlJobStage: (jobId, stage, operation) =>
      controlPipelineStageViaGateway(env, actingLogin, jobId, stage, operation),
    replayJobRun: (jobId, runId, stage) =>
      replayPipelineRunViaGateway(env, actingLogin, jobId, runId, stage),
  };
}

export function getPaymentsAgentGateway(env: Env): PaymentsAgentGatewayStub {
  // #8143: Worker executor — no DO stub, no binding (lazy import).
  const load = async () =>
    (await import("../payments/workerExecutor")).createPaymentsWorkerExecutor(env);
  return {
    budgetCheck: async (req) => (await load()).budgetCheck(req),
    todaySpent: async () => (await load()).todaySpent(),
    listPayments: async (limit) => (await load()).listPayments(limit),
    processPaidRequest: async (req) => (await load()).processPaidRequest(req),
  };
}

// Scheduled-goal gateway section moved to SupraTik (#8306 slice D):
// src/supra/supratik/gateway/scheduledGoalsGateway.ts behind @supra/tik.
// Non-SupraTik meshGateways families stay here for CBO #8193 6c-1+.

// ---------------------------------------------------------------------------
// Worker-side pipeline dispatcher — the job pipeline's feed jobs (#3535)
// ---------------------------------------------------------------------------
// Issue #6796 — the pipeline control plane reaches the Worker-side
// dispatcher (getPipelineDispatcher), not the ScheduledAgent DO stub:
// the same verbs, over the same D1 stores, without a DO. The goal
// gateway above stay on the DO (slice C).

/**
 * Resolve a caller's feed-job name ("Yahoo", "Alpaca",
 * "Nasdaq-100", "SP100", "fundamentals", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * feed_job_not_found error — the gateway never guesses a job.
 *
 * Issue #7523 — returns the entry AND the universe a run of it
 * must pull: a retired fixed-universe name carries its universe
 * (the parameterized job + the retired name's universe); a live
 * name carries none, and the label is the retired name's label
 * when one resolved.
 */
function resolveFeedJobOrThrow(source: string) {
  const resolved = resolveFeedJobWithUniverse(source);
  if (!resolved) {
    throw new MeshGatewayError(
      "feed_job_not_found",
      `No feed job matches "${source}". Name a source (yahoo, alpaca, etrade, public), a universe (nasdaq100, sp100), "fundamentals", or an exact feed job id.`,
    );
  }
  return resolved;
}

export interface FeedJobRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: FeedJobSurfaceView;
}

/**
 * Run one feed job now through the pipeline host's control plane
 * and report its settled outcome + the merged status view (the
 * same view the UX surface renders — one source of truth). The
 * acting login threads into the per-login provider wiring
 * (E*TRADE / Public) exactly as a session dispatch would.
 */
export async function runFeedJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  runInputs?: Record<string, unknown>,
): Promise<FeedJobRunGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const { entry, universe, label } = resolveFeedJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  // Issue #7523 — a retired fixed-universe name carries its universe
  // into the run inputs (the #6682 carrier); a caller-named universe
  // wins over the retired name's universe.
  const callerUniverse =
    runInputs && typeof runInputs.universe === "string" && runInputs.universe.trim()
      ? runInputs.universe
      : undefined;
  const effectiveRunInputs = {
    ...(universe && !callerUniverse ? { universe } : {}),
    ...(runInputs ?? {}),
  };
  const run = await dispatcher.runPipelineJob(entry.jobId, {
    userLogin: login,
    // Issue #6682 — the one carrier binds these at dispatch.
    ...(Object.keys(effectiveRunInputs).length > 0 ? { runInputs: effectiveRunInputs } : {}),
  });
  const status = await dispatcher.getFeedJobSurfaceStatus(entry.jobId);
  return {
    jobId: entry.jobId,
    label: label ?? entry.label,
    runId: run.runId,
    state: run.state,
    ...(run.error ? { error: run.error } : {}),
    status,
  };
}

/**
 * Issue #6722 — the read bridge a caller supplies when it owns a
 * mas_async_jobs store (the MCP command's orchestrator instance
 * store, or the route's agent storage). Same handle shape as the
 * #3787 run bridge; absent → the view is served unjoined (no
 * dispatch row, no stuck flag). The gateway never invents a store:
 * without a handle there is nowhere honest to read the row from.
 */
export interface FeedJobDispatchReadBridge {
  ports: AsyncJobPorts;
  /** The mas_async_jobs session (the orchestrator instance id). */
  sessionId: string;
}

/**
 * Issue #6722 — join the current running dispatch async-job row
 * into a feed-job surface view (server-side, OrchestratorAgent
 * side: the ScheduledAgent host that builds the view has no
 * access to mas_async_jobs).
 *
 * A stuck dispatch shows up as pipeline "idle" while its async-job
 * row sits at "running" — the operator sees no feedback and clicks
 * Run again. When a running dispatch row for this job exists, the
 * view reports pipeline.state "running" (only when the gateway said
 * "idle" or "queued" — a terminal or paused state is the pipeline's
 * own verdict and is left alone) with a separate `stuck` flag:
 * stuck when the row carries the sweep's `stuck_alerted_at` claim
 * or has been running past the stuck-alert threshold. `state`
 * stays "running", never a new "stuck" state — both panels gate
 * Cancel on state === "running" || "queued" || "paused", so a
 * "stuck" state would hide Cancel exactly when it is needed.
 * `runStartedAt` keeps the gateway's value when present and falls
 * back to the dispatch row's started_at.
 *
 * Best-effort, like resolveFeedDispatchPipelineRunId: any failure
 * of the join (no bridge, no store, no row, no match) returns the
 * view unchanged — the panel must never fail because the join did.
 */
export async function attachFeedJobDispatch(
  env: Env,
  view: FeedJobSurfaceView,
  bridge: FeedJobDispatchReadBridge | undefined,
  nowMs: number = Date.now(),
): Promise<FeedJobSurfaceView> {
  if (!bridge || !view.pipeline) return view;
  try {
    // Oldest first (the sweep's order), so a re-run's fresh row
    // never shadows the stuck one; the cap is the sweep's default.
    const rows = (await bridge.ports.read.listRunning(bridge.sessionId, 100)) as unknown as Array<
      Record<string, unknown>
    >;
    for (const row of rows) {
      const payload = parseRowPayload(row);
      if (!payload) continue;
      if (!isFeedDispatchShape(String(row.capability), payload)) continue;
      if (resolveFeedDispatchJobId(env, String(row.capability), payload) !== view.jobId) continue;
      const stuckAlertedAt = typeof row.stuck_alerted_at === "string" ? row.stuck_alerted_at : null;
      const startedAt = typeof row.started_at === "string" ? row.started_at : null;
      const thresholdMs = resolveStuckRunAlertThresholdMs(env);
      const startedMs = startedAt ? Date.parse(startedAt) : Number.NaN;
      const ageStuck =
        thresholdMs > 0 && !Number.isNaN(startedMs) && nowMs - startedMs >= thresholdMs;
      const stuck = stuckAlertedAt !== null || ageStuck;
      const state =
        view.pipeline.state === "idle" || view.pipeline.state === "queued"
          ? "running"
          : view.pipeline.state;
      // The stuck flag rides only a running state: a terminal or
      // paused pipeline has its own verdict, and the sweep still
      // owns the row.
      return {
        ...view,
        pipeline: {
          ...view.pipeline,
          state,
          ...(state === "running" ? { stuck } : {}),
          runStartedAt: view.pipeline.runStartedAt ?? startedAt,
        },
      };
    }
    return view;
  } catch {
    return view;
  }
}

/** One feed job's merged status (dataset copy + pipeline state). */
export async function getFeedJobStatusViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  opts?: { dispatchBridge?: FeedJobDispatchReadBridge },
): Promise<FeedJobSurfaceView> {
  requireActingLogin(actingLogin);
  const { entry } = resolveFeedJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const view = await dispatcher.getFeedJobSurfaceStatus(entry.jobId);
  return attachFeedJobDispatch(env, view, opts?.dispatchBridge);
}

/** Every feed job's merged status, in catalog order. */
export async function listFeedJobsViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  opts?: { dispatchBridge?: FeedJobDispatchReadBridge },
): Promise<{ jobs: FeedJobSurfaceView[] }> {
  requireActingLogin(actingLogin);
  const dispatcher = getPipelineDispatcher(env);
  const views = await dispatcher.listFeedJobSurfaceStatuses();
  return {
    jobs: await Promise.all(
      views.map((view) => attachFeedJobDispatch(env, view, opts?.dispatchBridge)),
    ),
  };
}

export type FeedJobManagementAction = "pause" | "resume" | "cancel" | "retry";

export interface FeedJobManageGatewayResult {
  jobId: string;
  label: string;
  action: FeedJobManagementAction;
  /** The instance record for pause/cancel; the settled outcome for resume/retry. */
  instance?: JobInstanceRecord;
  run?: { runId: string; state: string; error?: string };
  status: FeedJobSurfaceView;
}

/**
 * Apply one management operation to a feed job through the same
 * control plane (pause at the next step boundary, resume from
 * the persisted checkpoint, cancel terminally, retry as a new
 * run). The control plane's own refusals (e.g. pausing a job
 * that is not running) propagate — the gateway never converts them
 * into a success shape.
 */
export async function manageFeedJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  action: FeedJobManagementAction,
  opts?: { dispatchBridge?: FeedJobDispatchReadBridge },
): Promise<FeedJobManageGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const { entry } = resolveFeedJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const base = { jobId: entry.jobId, label: entry.label, action };
  // Issue #6722 — the refreshed status carries the dispatch join,
  // same as the read paths above.
  const status = async () =>
    attachFeedJobDispatch(
      env,
      await dispatcher.getFeedJobSurfaceStatus(entry.jobId),
      opts?.dispatchBridge,
    );
  switch (action) {
    case "pause": {
      const instance = await dispatcher.pausePipelineJob(entry.jobId);
      return { ...base, instance, status: await status() };
    }
    case "cancel": {
      const instance = await dispatcher.cancelPipelineJob(entry.jobId);
      return { ...base, instance, status: await status() };
    }
    case "resume": {
      const run = await dispatcher.resumePipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await status() };
    }
    case "retry": {
      const run = await dispatcher.retryPipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await status() };
    }
  }
}

/** A feed job's schedule patch, in the engine's native shape (#3530 scheduling-config). */
export interface FeedJobSchedulePatch {
  enabled?: boolean;
  interval?: string;
  cron?: string;
}

export interface FeedJobScheduleGatewayResult {
  jobId: string;
  label: string;
  /** The stored schedule after the patch, as the surface view reports it. */
  schedule: FeedJobSurfaceView["schedule"];
  status: FeedJobSurfaceView;
}

/**
 * Configure one feed job's schedule through the pipeline host's
 * control plane (#3530 scheduling-config). The patch MERGES over
 * the stored schedule — fields the patch omits keep their stored
 * values, so disabling a schedule never loses its cadence and a
 * cadence change never flips its enablement — and is applied as
 * the engine's own configure patch ({ root: { schedule } }); no
 * parallel schedule shape exists anywhere in the chain. The
 * stored schedule the result reports is read back from the merged
 * status view: the same source the UX renders.
 */
export async function configureFeedJobScheduleViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  patch: FeedJobSchedulePatch,
): Promise<FeedJobScheduleGatewayResult> {
  requireActingLogin(actingLogin);
  const { entry } = resolveFeedJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const before = await dispatcher.getFeedJobSurfaceStatus(entry.jobId);
  const current = before.schedule;
  // An interval patch supersedes a stored cron and vice versa:
  // the engine's grammar carries one cadence mechanism per node.
  const interval = patch.interval ?? (patch.cron ? null : (current?.interval ?? null));
  const cron = patch.cron ?? (patch.interval ? null : (current?.cron ?? null));
  const schedule: JobScheduleConfig = {
    enabled: patch.enabled ?? current?.enabled ?? true,
    ...(interval ? { interval } : {}),
    ...(cron ? { cron } : {}),
  };
  await dispatcher.configurePipelineJob(entry.jobId, { root: { schedule } });
  const status = await dispatcher.getFeedJobSurfaceStatus(entry.jobId);
  return { jobId: entry.jobId, label: entry.label, schedule: status.schedule, status };
}

// ---------------------------------------------------------------------------
// ScheduledAgent gateway — the job pipeline's enrich jobs (#3536)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's enrich-job name ("yahoo enrich",
 * "enrich alpaca", "sp100 enrich", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * enrich_job_not_found error — the gateway never guesses a job.
 */
function resolveEnrichJobOrThrow(source: string) {
  const entry = resolveEnrichJob(source);
  if (!entry) {
    throw new MeshGatewayError(
      "enrich_job_not_found",
      `No enrich job matches "${source}". Name a source with its universe ("yahoo nasdaq100 enrich", "sp100 enrich", "enrich alpaca", "enrich etrade", "enrich public") or an exact enrich job id.`,
    );
  }
  return entry;
}

export interface EnrichJobRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: EnrichJobSurfaceView;
}

/**
 * Run one enrich job now through the pipeline host's control
 * plane (the same generic runPipelineJob RPC every job on the
 * plane dispatches through) and report its settled outcome +
 * the merged status view (the same view the UX renders).
 */
export async function runEnrichJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<EnrichJobRunGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolveEnrichJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const run = await dispatcher.runPipelineJob(entry.jobId, { userLogin: login });
  const status = await dispatcher.getEnrichJobSurfaceStatus(entry.jobId);
  return {
    jobId: entry.jobId,
    label: entry.label,
    runId: run.runId,
    state: run.state,
    ...(run.error ? { error: run.error } : {}),
    status,
  };
}

/** One enrich job's merged status (enriched copy + pipeline state). */
export async function getEnrichJobStatusViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<EnrichJobSurfaceView> {
  requireActingLogin(actingLogin);
  const entry = resolveEnrichJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  return dispatcher.getEnrichJobSurfaceStatus(entry.jobId);
}

/** Every enrich job's merged status, in catalog order. */
export async function listEnrichJobsViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
): Promise<{ jobs: EnrichJobSurfaceView[] }> {
  requireActingLogin(actingLogin);
  const dispatcher = getPipelineDispatcher(env);
  return { jobs: await dispatcher.listEnrichJobSurfaceStatuses() };
}

export type EnrichJobManagementAction = "pause" | "resume" | "cancel" | "retry";

export interface EnrichJobManageGatewayResult {
  jobId: string;
  label: string;
  action: EnrichJobManagementAction;
  instance?: JobInstanceRecord;
  run?: { runId: string; state: string; error?: string };
  status: EnrichJobSurfaceView;
}

/**
 * Apply one management operation to an enrich job through the
 * same control plane (the feed gateway's manage, transposed). The
 * control plane's own refusals propagate unchanged.
 */
export async function manageEnrichJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  action: EnrichJobManagementAction,
): Promise<EnrichJobManageGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolveEnrichJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const base = { jobId: entry.jobId, label: entry.label, action };
  switch (action) {
    case "pause": {
      const instance = await dispatcher.pausePipelineJob(entry.jobId);
      return { ...base, instance, status: await dispatcher.getEnrichJobSurfaceStatus(entry.jobId) };
    }
    case "cancel": {
      const instance = await dispatcher.cancelPipelineJob(entry.jobId);
      return { ...base, instance, status: await dispatcher.getEnrichJobSurfaceStatus(entry.jobId) };
    }
    case "resume": {
      const run = await dispatcher.resumePipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getEnrichJobSurfaceStatus(entry.jobId) };
    }
    case "retry": {
      const run = await dispatcher.retryPipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getEnrichJobSurfaceStatus(entry.jobId) };
    }
  }
}

// ---------------------------------------------------------------------------
// ScheduledAgent gateway — the job pipeline's analyze jobs (#3537)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's analyze-job name ("yahoo analyze",
 * "analyze alpaca", "sp100 analyze", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * analyze_job_not_found error — the gateway never guesses a job.
 */
function resolveAnalyzeJobOrThrow(source: string) {
  const entry = resolveAnalyzeJob(source);
  if (!entry) {
    throw new MeshGatewayError(
      "analyze_job_not_found",
      `No analyze job matches "${source}". Name a source with its universe ("yahoo nasdaq100 analyze", "sp100 analyze", "analyze alpaca", "analyze etrade", "analyze public") or an exact analyze job id.`,
    );
  }
  return entry;
}

export interface AnalyzeJobRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: AnalyzeJobSurfaceView;
}

/**
 * Run one analyze job now through the pipeline host's control
 * plane (the same generic runPipelineJob RPC every job on the
 * plane dispatches through) and report its settled outcome +
 * the merged status view (the same view the UX renders).
 */
export async function runAnalyzeJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<AnalyzeJobRunGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolveAnalyzeJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const run = await dispatcher.runPipelineJob(entry.jobId, { userLogin: login });
  const status = await dispatcher.getAnalyzeJobSurfaceStatus(entry.jobId);
  return {
    jobId: entry.jobId,
    label: entry.label,
    runId: run.runId,
    state: run.state,
    ...(run.error ? { error: run.error } : {}),
    status,
  };
}

/** One analyze job's merged status (analyzed copy + pipeline state). */
export async function getAnalyzeJobStatusViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<AnalyzeJobSurfaceView> {
  requireActingLogin(actingLogin);
  const entry = resolveAnalyzeJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  return dispatcher.getAnalyzeJobSurfaceStatus(entry.jobId);
}

/** Every analyze job's merged status, in catalog order. */
export async function listAnalyzeJobsViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
): Promise<{ jobs: AnalyzeJobSurfaceView[] }> {
  requireActingLogin(actingLogin);
  const dispatcher = getPipelineDispatcher(env);
  return { jobs: await dispatcher.listAnalyzeJobSurfaceStatuses() };
}

export type AnalyzeJobManagementAction = "pause" | "resume" | "cancel" | "retry";

export interface AnalyzeJobManageGatewayResult {
  jobId: string;
  label: string;
  action: AnalyzeJobManagementAction;
  instance?: JobInstanceRecord;
  run?: { runId: string; state: string; error?: string };
  status: AnalyzeJobSurfaceView;
}

/**
 * Apply one management operation to an analyze job through the
 * same control plane (the enrich gateway's manage, transposed).
 * The control plane's own refusals propagate unchanged.
 */
export async function manageAnalyzeJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  action: AnalyzeJobManagementAction,
): Promise<AnalyzeJobManageGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolveAnalyzeJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const base = { jobId: entry.jobId, label: entry.label, action };
  switch (action) {
    case "pause": {
      const instance = await dispatcher.pausePipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getAnalyzeJobSurfaceStatus(entry.jobId),
      };
    }
    case "cancel": {
      const instance = await dispatcher.cancelPipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getAnalyzeJobSurfaceStatus(entry.jobId),
      };
    }
    case "resume": {
      const run = await dispatcher.resumePipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getAnalyzeJobSurfaceStatus(entry.jobId) };
    }
    case "retry": {
      const run = await dispatcher.retryPipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getAnalyzeJobSurfaceStatus(entry.jobId) };
    }
  }
}

// ---------------------------------------------------------------------------
// ScheduledAgent gateway — the job pipeline's generate jobs (#3538)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's generate-job name ("yahoo generate",
 * "generate alpaca", "sp100 generate", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * generate_job_not_found error — the gateway never guesses a job.
 */
function resolveGenerateJobOrThrow(source: string) {
  const entry = resolveGenerateJob(source);
  if (!entry) {
    throw new MeshGatewayError(
      "generate_job_not_found",
      `No generate job matches "${source}". Name a source with its universe ("yahoo nasdaq100 generate", "sp100 generate", "generate alpaca", "generate etrade", "generate public") or an exact generate job id.`,
    );
  }
  return entry;
}

export interface GenerateJobRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: GenerateJobSurfaceView;
}

/**
 * Run one generate job now through the pipeline host's control
 * plane (the same generic runPipelineJob RPC every job on the
 * plane dispatches through) and report its settled outcome +
 * the merged status view (the same view the UX renders).
 */
export async function runGenerateJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<GenerateJobRunGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolveGenerateJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const run = await dispatcher.runPipelineJob(entry.jobId, { userLogin: login });
  const status = await dispatcher.getGenerateJobSurfaceStatus(entry.jobId);
  return {
    jobId: entry.jobId,
    label: entry.label,
    runId: run.runId,
    state: run.state,
    ...(run.error ? { error: run.error } : {}),
    status,
  };
}

/** One generate job's merged status (generated copy + pipeline state). */
export async function getGenerateJobStatusViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<GenerateJobSurfaceView> {
  requireActingLogin(actingLogin);
  const entry = resolveGenerateJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  return dispatcher.getGenerateJobSurfaceStatus(entry.jobId);
}

/** Every generate job's merged status, in catalog order. */
export async function listGenerateJobsViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
): Promise<{ jobs: GenerateJobSurfaceView[] }> {
  requireActingLogin(actingLogin);
  const dispatcher = getPipelineDispatcher(env);
  return { jobs: await dispatcher.listGenerateJobSurfaceStatuses() };
}

export type GenerateJobManagementAction = "pause" | "resume" | "cancel" | "retry";

export interface GenerateJobManageGatewayResult {
  jobId: string;
  label: string;
  action: GenerateJobManagementAction;
  instance?: JobInstanceRecord;
  run?: { runId: string; state: string; error?: string };
  status: GenerateJobSurfaceView;
}

/**
 * Apply one management operation to a generate job through the
 * same control plane (the analyze gateway's manage, transposed).
 * The control plane's own refusals propagate unchanged.
 */
export async function manageGenerateJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  action: GenerateJobManagementAction,
): Promise<GenerateJobManageGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolveGenerateJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const base = { jobId: entry.jobId, label: entry.label, action };
  switch (action) {
    case "pause": {
      const instance = await dispatcher.pausePipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getGenerateJobSurfaceStatus(entry.jobId),
      };
    }
    case "cancel": {
      const instance = await dispatcher.cancelPipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getGenerateJobSurfaceStatus(entry.jobId),
      };
    }
    case "resume": {
      const run = await dispatcher.resumePipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getGenerateJobSurfaceStatus(entry.jobId) };
    }
    case "retry": {
      const run = await dispatcher.retryPipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getGenerateJobSurfaceStatus(entry.jobId) };
    }
  }
}

// ---------------------------------------------------------------------------
// ScheduledAgent gateway — the job pipeline's deliver jobs (#3539)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's deliver-job name ("yahoo deliver",
 * "deliver alpaca", "sp100 deliver", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * deliver_job_not_found error — the gateway never guesses a job.
 */
async function resolveDeliverJobOrThrow(source: string) {
  // Lazy: static import closes a catalog cycle (#8143).
  const { resolveDeliverJob } = await import("@supra/pub/jobs");
  const entry = resolveDeliverJob(source);
  if (!entry) {
    throw new MeshGatewayError(
      "deliver_job_not_found",
      `No deliver job matches "${source}". Name a source with its universe ("yahoo nasdaq100 deliver", "sp100 deliver", "deliver alpaca", "deliver etrade", "deliver public") or an exact deliver job id.`,
    );
  }
  return entry;
}

export interface DeliverJobRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: DeliverJobSurfaceView;
}

/**
 * Run one deliver job now through the pipeline host's control
 * plane (the same generic runPipelineJob RPC every job on the
 * plane dispatches through) and report its settled outcome +
 * the merged status view (the same view the UX renders).
 */
export async function runDeliverJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<DeliverJobRunGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = await resolveDeliverJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const run = await dispatcher.runPipelineJob(entry.jobId, { userLogin: login });
  const status = await dispatcher.getDeliverJobSurfaceStatus(entry.jobId);
  return {
    jobId: entry.jobId,
    label: entry.label,
    runId: run.runId,
    state: run.state,
    ...(run.error ? { error: run.error } : {}),
    status,
  };
}

/** One deliver job's merged status (delivery copy + pipeline state). */
export async function getDeliverJobStatusViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<DeliverJobSurfaceView> {
  requireActingLogin(actingLogin);
  const entry = await resolveDeliverJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  return dispatcher.getDeliverJobSurfaceStatus(entry.jobId);
}

/** Every deliver job's merged status, in catalog order. */
export async function listDeliverJobsViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
): Promise<{ jobs: DeliverJobSurfaceView[] }> {
  requireActingLogin(actingLogin);
  const dispatcher = getPipelineDispatcher(env);
  return { jobs: await dispatcher.listDeliverJobSurfaceStatuses() };
}

export type DeliverJobManagementAction = "pause" | "resume" | "cancel" | "retry";

export interface DeliverJobManageGatewayResult {
  jobId: string;
  label: string;
  action: DeliverJobManagementAction;
  instance?: JobInstanceRecord;
  run?: { runId: string; state: string; error?: string };
  status: DeliverJobSurfaceView;
}

/**
 * Apply one management operation to a deliver job through the
 * same control plane (the generate gateway's manage, transposed).
 * The control plane's own refusals propagate unchanged.
 */
export async function manageDeliverJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  action: DeliverJobManagementAction,
): Promise<DeliverJobManageGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = await resolveDeliverJobOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const base = { jobId: entry.jobId, label: entry.label, action };
  switch (action) {
    case "pause": {
      const instance = await dispatcher.pausePipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getDeliverJobSurfaceStatus(entry.jobId),
      };
    }
    case "cancel": {
      const instance = await dispatcher.cancelPipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getDeliverJobSurfaceStatus(entry.jobId),
      };
    }
    case "resume": {
      const run = await dispatcher.resumePipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getDeliverJobSurfaceStatus(entry.jobId) };
    }
    case "retry": {
      const run = await dispatcher.retryPipelineJob(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getDeliverJobSurfaceStatus(entry.jobId) };
    }
  }
}

// ---------------------------------------------------------------------------
// ScheduledAgent gateway — the composed pipeline chains (#3540)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's chain name ("yahoo nasdaq100 pipeline",
 * "alpaca pipeline", an exact chain job id) to its catalog
 * entry. An ambiguous or unknown name is an honest
 * pipeline_chain_not_found error — the gateway never guesses.
 */
function resolvePipelineChainOrThrow(source: string) {
  const entry = resolvePipelineChain(source);
  if (!entry) {
    throw new MeshGatewayError(
      "pipeline_chain_not_found",
      `No pipeline chain matches "${source}". Name a source with its universe ("yahoo nasdaq100 pipeline", "sp100 pipeline", "alpaca pipeline", "etrade pipeline", "public pipeline") or an exact pipeline chain job id.`,
    );
  }
  return entry;
}

export interface PipelineChainRunGatewayResult {
  jobId: string;
  label: string;
  runId: string;
  state: string;
  error?: string;
  status: PipelineChainSurfaceView;
}

/**
 * Issue #3787: the bridge handle a caller supplies when it owns
 * a mas_async_jobs store for this chain run (the MCP command's
 * orchestrator instance store). Absent → the chain runs
 * unbridged (its own control-plane records still exist; only
 * its stuck coverage is off). The gateway never invents a store:
 * without a handle there is nowhere honest to write the row.
 */
export interface PipelineChainRunBridge {
  ports: AsyncJobPorts;
  /** The mas_async_jobs session (the orchestrator instance id). */
  sessionId: string;
}

/**
 * Run one feedsrc chain end-to-end through the pipeline
 * host's control plane (the chain dispatch refreshes the
 * chain definition from the stored stage definitions first)
 * and report its settled outcome + the end-to-end status view
 * (the same view the UX renders).
 *
 * Issue #3787: when a bridge handle is supplied, the run is
 * bridged into mas_async_jobs (insert + claim to `running`
 * before dispatch, settled from the run's terminal state
 * after) so the #3784 sweep owns stuck detection for it — a
 * dispatch that never settles leaves its row `running` for
 * the sweep to alert (30 min) and reap (2h). A dispatch that
 * throws fails the bridge row with the throw's message (the
 * run never started under this call). Non-terminal states
 * (running/queued/paused) leave the row `running` — the sweep
 * owns the verdict, including for a paused run (see the #3787
 * repair doc's known limitation).
 */
export async function runPipelineChainViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  opts?: { runBridge?: PipelineChainRunBridge },
): Promise<PipelineChainRunGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolvePipelineChainOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const bridge = opts?.runBridge;
  const nowIso = new Date().toISOString();
  const bridgeJobId = `chain:${entry.jobId}:${nowIso}:${crypto.randomUUID().slice(0, 8)}`;
  let bridged = false;
  if (bridge) {
    bridged = await bridgeRunStart(bridge.ports, {
      jobId: bridgeJobId,
      sessionId: bridge.sessionId,
      capability: "pipeline.chain",
      // Issue #4774: the entry label already carries the feedsrc
      // short id ("feedsrc — <lineage>"), so it IS the display
      // name — prefixing "Pipeline chain — " again would repeat it.
      displayName: entry.label,
      userLogin: login,
      trigger: "manual",
      chainJobId: entry.jobId,
      nowIso,
    });
  }
  let run: Awaited<ReturnType<typeof dispatcher.runPipelineChain>>;
  try {
    run = await dispatcher.runPipelineChain(entry.jobId, { userLogin: login });
  } catch (err) {
    if (bridged && bridge) {
      await bridgeRunFail(
        bridge.ports,
        bridgeJobId,
        err instanceof Error ? err.message : String(err),
      );
    }
    throw err;
  }
  if (bridged && bridge) {
    if (run.state === "completed") {
      await bridgeRunComplete(
        bridge.ports,
        bridgeJobId,
        JSON.stringify({ status: "completed", runId: run.runId, state: run.state }),
      );
    } else if (run.state === "failed" || run.state === "cancelled") {
      await bridgeRunFail(
        bridge.ports,
        bridgeJobId,
        run.error ?? `Pipeline chain run ${run.runId} ended with state "${run.state}".`,
      );
    }
    // running / queued / paused: leave the row running — the
    // #3784 sweep owns the stuck verdict.
  }
  const status = await dispatcher.getPipelineChainSurfaceStatus(entry.jobId);
  return {
    jobId: entry.jobId,
    label: entry.label,
    runId: run.runId,
    state: run.state,
    ...(run.error ? { error: run.error } : {}),
    status,
  };
}

/** One chain's end-to-end status (per-stage states + frontier). */
export async function getPipelineChainStatusViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
): Promise<PipelineChainSurfaceView> {
  requireActingLogin(actingLogin);
  const entry = resolvePipelineChainOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  return dispatcher.getPipelineChainSurfaceStatus(entry.jobId);
}

/**
 * Issue #4362 — drive one stage of one engine run through the dispatcher. The
 * acting login is required (the same operator gate the options stage tool
 * uses): stage control is never anonymous.
 */
export async function controlPipelineStageViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  jobId: string,
  stage: string,
  operation: "run" | "rerun" | "stop" | "resume" | "cancel",
): Promise<{
  jobId: string;
  stageId: string;
  nodePath: string;
  operation: string;
  state: string;
  runId: string | null;
}> {
  const login = requireActingLogin(actingLogin);
  return getPipelineDispatcher(env).controlPipelineStage(jobId, stage, operation, {
    userLogin: login,
  });
}

/**
 * Issue #4467 — replay one past run through the gateway: the engine mints a
 * new run from that run's recorded definition version. Same operator
 * gate as stage control — control is never anonymous — and the same host
 * seam, so there is no second execution path.
 */
export async function replayPipelineRunViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  jobId: string,
  runId: string,
  stage?: string | null,
): Promise<{
  jobId: string;
  replayedRunId: string;
  runId: string;
  state: string;
  stage?: string;
}> {
  const login = requireActingLogin(actingLogin);
  return getPipelineDispatcher(env).replayPipelineRun(jobId, runId, {
    userLogin: login,
    // Issue #6400 — one stage of that past run; absent means the whole run.
    ...(stage ? { stage } : {}),
  });
}

/**
 * Issue #5739 — drive one WHOLE engine job through the gateway: start /
 * pause / resume / cancel / retry. The stage tool (#4362) addresses one
 * stage of a run; this one addresses the job, and both reach the same
 * control plane (`JobPipelineControl`) through the same host. Same
 * operator gate: control is never anonymous.
 */
export const PIPELINE_JOB_OPERATIONS = ["start", "pause", "resume", "cancel", "retry"] as const;

export type PipelineJobOperation = (typeof PIPELINE_JOB_OPERATIONS)[number];

export interface PipelineJobControlResult {
  jobId: string;
  operation: PipelineJobOperation;
  /** The instance state after the operation (running / paused / cancelled / ...). */
  state: string;
  /** The run the operation concerned; null when the job has no live/last run. */
  runId: string | null;
  error?: string;
}

export async function controlPipelineJobViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  jobId: string,
  operation: PipelineJobOperation,
): Promise<PipelineJobControlResult> {
  const login = requireActingLogin(actingLogin);
  const dispatcher = getPipelineDispatcher(env);
  // The three dispatch verbs share one result shape; pause/cancel are
  // instance transitions below.
  if (operation === "start" || operation === "resume" || operation === "retry") {
    const dispatch =
      operation === "start"
        ? await dispatcher.runPipelineJob(jobId, { userLogin: login })
        : operation === "resume"
          ? await dispatcher.resumePipelineJob(jobId, { userLogin: login })
          : await dispatcher.retryPipelineJob(jobId, { userLogin: login });
    return {
      jobId: dispatch.jobId,
      operation,
      state: dispatch.state,
      runId: dispatch.runId,
      ...(dispatch.error ? { error: dispatch.error } : {}),
    };
  }
  const instance =
    operation === "pause"
      ? await dispatcher.pausePipelineJob(jobId)
      : await dispatcher.cancelPipelineJob(jobId);
  return {
    jobId: instance.jobId,
    operation,
    state: instance.state,
    runId: instance.currentRunId,
  };
}

/**
 * Issue #4361 — one engine job's status view through the ScheduledAgent
 * dispatcher. A job the engine does not know reads null (the caller refuses by
 * name); a gateway outage throws, so a caller never reports "not found" for
 * an unreachable host.
 */
export async function definePipelineJobFromSpecViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  specId: string,
  jobId: string,
  params: Record<string, unknown> = {},
  overrides: {
    stageParams?: Record<string, Record<string, unknown>>;
    stageModes?: Record<string, Partial<import("../../data/jobPipelinePorts").JobExecutionMode>>;
    stageSchedules?: Record<string, { intervalMinutes?: number; cron?: string }>;
    /** Issue #4775 S1 — per-stage per-unit deadline, in milliseconds. */
    stageTimeouts?: Record<string, number>;
    /** Issue #4781 S2 — per-stage fan-out cap. */
    stageMaxParallel?: Record<string, number>;
    /** Issue #4781 S2 — per-stage retry bucket. */
    stageRetryBuckets?: Record<
      string,
      import("../../supra/supraflo/ports/stageRunnerPorts").StageRetryBucket
    >;
    /** Issue #4781 S2 — per-stage processing overrides (checkpoint interval; #6755 shard keys). */
    stageProcessing?: Record<string, { checkpointEverySteps?: number; shards?: string[] }>;
  } = {},
): Promise<{ jobId: string; name: string; version: number; stages: number }> {
  const login = requireActingLogin(actingLogin);
  return getPipelineDispatcher(env).definePipelineJobFromSpec(specId, jobId, {
    userLogin: login,
    params,
    ...(overrides.stageParams ? { stageParams: overrides.stageParams } : {}),
    ...(overrides.stageModes ? { stageModes: overrides.stageModes } : {}),
    ...(overrides.stageSchedules ? { stageSchedules: overrides.stageSchedules } : {}),
    ...(overrides.stageTimeouts ? { stageTimeouts: overrides.stageTimeouts } : {}),
    ...(overrides.stageMaxParallel ? { stageMaxParallel: overrides.stageMaxParallel } : {}),
    ...(overrides.stageRetryBuckets ? { stageRetryBuckets: overrides.stageRetryBuckets } : {}),
    ...(overrides.stageProcessing ? { stageProcessing: overrides.stageProcessing } : {}),
  });
}

export async function setPipelineJobExecutionModeViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  jobId: string,
  mode: unknown,
): Promise<{ jobId: string; executionMode: Record<string, string>; appliedTo: "next-run" }> {
  requireActingLogin(actingLogin);
  return getPipelineDispatcher(env).setPipelineJobExecutionMode(jobId, mode);
}

export async function getPipelineJobStatusViaGateway(
  env: Env,
  jobId: string,
): Promise<JobStatusView | null> {
  try {
    return await getPipelineDispatcher(env).getPipelineJobStatus(jobId);
  } catch (error) {
    if (error instanceof JobPipelineError && error.code === "job_not_found") return null;
    throw error;
  }
}

/** Every chain's end-to-end status, in catalog order. */
export async function listPipelineChainsViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
): Promise<{ jobs: PipelineChainSurfaceView[] }> {
  requireActingLogin(actingLogin);
  const dispatcher = getPipelineDispatcher(env);
  return { jobs: await dispatcher.listPipelineChainSurfaceStatuses() };
}

export type PipelineChainManagementAction =
  "pause" | "resume" | "cancel" | "retry" | "stage_pause" | "stage_resume" | "stage_cancel";

export interface PipelineChainManageGatewayResult {
  jobId: string;
  label: string;
  action: PipelineChainManagementAction;
  stage?: string;
  instance?: JobInstanceRecord;
  run?: { runId: string; state: string; error?: string };
  status: PipelineChainSurfaceView;
}

/**
 * Apply one management operation to a pipeline chain through
 * the same control plane: pause / resume / cancel / retry of
 * the chain itself, and stop / resume / cancel of any single
 * stage inside its run (the #3549 stage operations, addressed
 * by stage kind through the chain's own definition). The
 * control plane's own refusals propagate unchanged.
 */
export async function managePipelineChainViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  source: string,
  action: PipelineChainManagementAction,
  stage?: string,
): Promise<PipelineChainManageGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const entry = resolvePipelineChainOrThrow(source);
  const dispatcher = getPipelineDispatcher(env);
  const base = { jobId: entry.jobId, label: entry.label, action };
  switch (action) {
    case "pause": {
      const instance = await dispatcher.pausePipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
      };
    }
    case "cancel": {
      const instance = await dispatcher.cancelPipelineJob(entry.jobId);
      return {
        ...base,
        instance,
        status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
      };
    }
    case "resume": {
      const run = await dispatcher.resumePipelineChain(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId) };
    }
    case "retry": {
      const run = await dispatcher.retryPipelineChain(entry.jobId, { userLogin: login });
      return { ...base, run, status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId) };
    }
    case "stage_pause":
    case "stage_resume":
    case "stage_cancel": {
      if (!stage || !stage.trim()) {
        throw new MeshGatewayError(
          "pipeline_chain_stage_required",
          `The ${action} operation on pipeline chain "${entry.jobId}" requires a stage (feed, enrich, analyze, generate, or deliver).`,
        );
      }
      const stageName = stage.trim().toLowerCase();
      if (action === "stage_pause") {
        const instance = await dispatcher.stopPipelineChainStage(entry.jobId, stageName);
        return {
          ...base,
          stage: stageName,
          instance,
          status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
        };
      }
      if (action === "stage_cancel") {
        const instance = await dispatcher.cancelPipelineChainStage(entry.jobId, stageName);
        return {
          ...base,
          stage: stageName,
          instance,
          status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
        };
      }
      const run = await dispatcher.resumePipelineChainStage(entry.jobId, stageName, {
        userLogin: login,
      });
      return {
        ...base,
        stage: stageName,
        run,
        status: await dispatcher.getPipelineChainSurfaceStatus(entry.jobId),
      };
    }
  }
}

// ---------------------------------------------------------------------------
// PaymentsAgent gateway — budget check + the read side
// ---------------------------------------------------------------------------

export interface PaymentBudgetGatewayResult {
  allowed: boolean;
  reason?: string;
  /** The spend bucket the check was evaluated against. */
  agentId: string;
  operation: string;
  amountCents: number;
}

/**
 * Ask PaymentsAgent whether the orchestrator spend bucket may
 * spend amountCents on operation. The guard's verdict propagates
 * as-is, denial reason included; the check records nothing (only
 * processPaidRequest records, after verification).
 */
export async function checkPaymentBudgetViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  input: { operation: string; amountCents: number },
): Promise<PaymentBudgetGatewayResult> {
  requireActingLogin(actingLogin);
  const gateway = getPaymentsAgentGateway(env);
  const verdict = await gateway.budgetCheck({
    operation: input.operation,
    amountCents: input.amountCents,
    agentId: AGENTIC_SPEND_AGENT_ID,
  });
  return {
    allowed: verdict.allowed,
    ...(verdict.reason !== undefined ? { reason: verdict.reason } : {}),
    agentId: AGENTIC_SPEND_AGENT_ID,
    operation: input.operation,
    amountCents: input.amountCents,
  };
}

export interface PaymentsOverviewGatewayResult {
  todaySpentCents: number;
  recentPayments: PaymentRecord[];
}

/** The payments read side a turn may show: today's total spend and
 *  the most recent ledger payments, both read by PaymentsAgent from
 *  the ledger of record. */
export async function getPaymentsOverviewViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  limit = 10,
): Promise<PaymentsOverviewGatewayResult> {
  requireActingLogin(actingLogin);
  const gateway = getPaymentsAgentGateway(env);
  const todaySpentCents = await gateway.todaySpent();
  const recentPayments = await gateway.listPayments(limit);
  return { todaySpentCents, recentPayments };
}
