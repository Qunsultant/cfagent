/** Deliver-job gateway operations: resolve, run, status, list, manage. */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import type { JobInstanceRecord } from "../../../data/jobPipelinePorts";
import type { DeliverJobSurfaceView } from "@supra/pub/jobs";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";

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
 * same control plane (the generate door's manage, transposed).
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
// ScheduledAgent door — the composed pipeline chains (#3540)
// ---------------------------------------------------------------------------
