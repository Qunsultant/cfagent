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
import { resolveGenerateJobOrThrow, GenerateJobRunGatewayResult } from "./pipelineGatewayOperationsPart4";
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
 * same control plane (the analyze door's manage, transposed).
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
// ScheduledAgent door — the job pipeline's deliver jobs (#3539)
// ---------------------------------------------------------------------------

/**
 * Resolve a caller's deliver-job name ("yahoo deliver",
 * "deliver alpaca", "sp100 deliver", an exact job id) to its
 * catalog entry. An ambiguous or unknown name is an honest
 * deliver_job_not_found error — the door never guesses a job.
 */
export async function resolveDeliverJobOrThrow(source: string) {
  // Lazy: static import closes a catalog cycle (#8143).
  const { resolveDeliverJob } = await import("@supra/pub/jobs");
  const entry = resolveDeliverJob(source);
  if (!entry) {
    throw new MeshDoorError(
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
