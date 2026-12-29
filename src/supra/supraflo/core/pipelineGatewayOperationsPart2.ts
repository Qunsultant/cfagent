/** One-home extraction #7614: meshDoors -> src/supra/supraflo/core/pipelineGatewayOperations (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { Env } from "../../../types";
import type { ScheduledGoal, ScheduleTick } from "../../../schedule";
import { getPipelineDispatcher } from "../doors/pipelineDispatcher";
import { AGENTIC_SPEND_AGENT_ID, type PaymentRecord } from "../../../payments/ledger";
import type { JobStatusRouteDeps } from "../../../server/routes/handlers/jobStatus";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import type {
  JobDefinition,
  JobInstanceRecord,
  JobScheduleConfig,
} from "../../../data/jobPipelinePorts";
import type { JobStagesRead, JobStatusView } from "./jobPipelineEngine";
import type { JobRunTrigger } from "../../../data/jobRunRecordPorts";
import type { JobRunProvenance } from "../../../data/jobPipelinePorts";
import { JobPipelineError } from "./jobPipelineConfig";
import type { JobStageEventRecord } from "../../../data/jobStageEventPorts";
import { resolveFeedJobWithUniverse, type FeedJobSurfaceView } from "@supra/tap";
import {
  resolveEnrichJob,
  type EnrichJobSurfaceView,
} from "../adapters/enrichPipelineJobs";
import {
  resolveAnalyzeJob,
  type AnalyzeJobSurfaceView,
} from "../adapters/analyzePipelineJobs";
import {
  resolveGenerateJob,
  type GenerateJobSurfaceView,
} from "../adapters/generatePipelineJobs";
import type { DeliverJobSurfaceView } from "@supra/pub/jobs";
import {
  resolvePipelineChain,
  type PipelineChainSurfaceView,
} from "../adapters/chainPipelineJobs";
import {
  bridgeRunComplete,
  bridgeRunFail,
  bridgeRunStart,
} from "../adapters/runBridge";
import type { AsyncJobPorts } from "../../../data/createAsyncJobPorts";
import { isFeedDispatchShape, parseRowPayload, resolveFeedDispatchJobId } from "@supra/tap";
import { resolveStuckRunAlertThresholdMs } from "../../../config/stuckRunAlert";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import { resolveFeedJobOrThrow, FeedJobDispatchReadBridge } from "./pipelineGatewayOperationsPart1";
/**
 * Issue #6722 — join the current running dispatch async-job row
 * into a feed-job surface view (server-side, OrchestratorAgent
 * side: the ScheduledAgent host that builds the view has no
 * access to mas_async_jobs).
 *
 * A stuck dispatch shows up as pipeline "idle" while its async-job
 * row sits at "running" — the operator sees no feedback and clicks
 * Run again. When a running dispatch row for this job exists, the
 * view reports pipeline.state "running" (only when the door said
 * "idle" or "queued" — a terminal or paused state is the pipeline's
 * own verdict and is left alone) with a separate `stuck` flag:
 * stuck when the row carries the sweep's `stuck_alerted_at` claim
 * or has been running past the stuck-alert threshold. `state`
 * stays "running", never a new "stuck" state — both panels gate
 * Cancel on state === "running" || "queued" || "paused", so a
 * "stuck" state would hide Cancel exactly when it is needed.
 * `runStartedAt` keeps the door's value when present and falls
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
 * that is not running) propagate — the door never converts them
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
