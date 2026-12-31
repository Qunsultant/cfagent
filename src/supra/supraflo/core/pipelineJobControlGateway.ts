/** Pipeline-job control contract and operations: control, define, execution mode, status, chain list. */
import type { Env } from "../../../types";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import type { JobInstanceRecord } from "../../../data/jobPipelinePorts";
import type { JobStatusView } from "./jobPipelineEngine";
import { JobPipelineError } from "./jobPipelineConfig";
import { type PipelineChainSurfaceView } from "../adapters/chainPipelineJobs";
import { requireActingLogin } from "@supra/via/door-identity";

export const PIPELINE_JOB_ACTIONS = ["start", "pause", "resume", "cancel", "retry"] as const;

export type PipelineJobOperation = (typeof PIPELINE_JOB_ACTIONS)[number];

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
 * name); a door outage throws, so a caller never reports "not found" for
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
    stageModes?: Record<string, Partial<import("../../../data/jobPipelinePorts").JobExecutionMode>>;
    stageSchedules?: Record<string, { intervalMinutes?: number; cron?: string }>;
    /** Issue #4775 S1 — per-stage per-unit deadline, in milliseconds. */
    stageTimeouts?: Record<string, number>;
    /** Issue #4781 S2 — per-stage fan-out cap. */
    stageMaxParallel?: Record<string, number>;
    /** Issue #4781 S2 — per-stage retry bucket. */
    stageRetryBuckets?: Record<string, import("../ports/stageRunnerPorts").StageRetryBucket>;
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
