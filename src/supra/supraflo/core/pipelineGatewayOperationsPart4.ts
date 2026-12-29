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

// ---------------------------------------------------------------------------
// ScheduledAgent door — the job pipeline's analyze jobs (#3537)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's analyze-job name ("yahoo analyze",
 * "analyze alpaca", "sp100 analyze", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * analyze_job_not_found error — the door never guesses a job.
 */
export function resolveAnalyzeJobOrThrow(source: string) {
  const entry = resolveAnalyzeJob(source);
  if (!entry) {
    throw new MeshDoorError(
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
 * same control plane (the enrich door's manage, transposed).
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
// ScheduledAgent door — the job pipeline's generate jobs (#3538)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's generate-job name ("yahoo generate",
 * "generate alpaca", "sp100 generate", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * generate_job_not_found error — the door never guesses a job.
 */
export function resolveGenerateJobOrThrow(source: string) {
  const entry = resolveGenerateJob(source);
  if (!entry) {
    throw new MeshDoorError(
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
