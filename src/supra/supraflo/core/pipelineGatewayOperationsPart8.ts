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
import { PipelineJobOperation, PipelineJobControlResult } from "./pipelineGatewayOperationsPart7";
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
    stageRetryBuckets?: Record<
      string,
      import("../ports/stageRunnerPorts").StageRetryBucket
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
