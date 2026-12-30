/** Enrich-job gateway operations: resolve, run, status, list, manage. */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import type { JobInstanceRecord } from "../../../data/jobPipelinePorts";
import { resolveEnrichJob, type EnrichJobSurfaceView } from "../adapters/enrichPipelineJobs";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";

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
