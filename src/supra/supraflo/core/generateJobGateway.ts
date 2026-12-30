/** Generate-job gateway operations: resolve, run, status, list, manage. */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import type { JobInstanceRecord } from "../../../data/jobPipelinePorts";
import { resolveGenerateJob, type GenerateJobSurfaceView } from "../adapters/generatePipelineJobs";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";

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
