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
import { resolveFeedJobOrThrow } from "./pipelineGatewayOperationsPart1";
import { FeedJobSchedulePatch, FeedJobScheduleGatewayResult } from "./pipelineGatewayOperationsPart2";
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
// ScheduledAgent door — the job pipeline's enrich jobs (#3536)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's enrich-job name ("yahoo enrich",
 * "enrich alpaca", "sp100 enrich", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * enrich_job_not_found error — the door never guesses a job.
 */
export function resolveEnrichJobOrThrow(source: string) {
  const entry = resolveEnrichJob(source);
  if (!entry) {
    throw new MeshDoorError(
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
 * same control plane (the feed door's manage, transposed). The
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
