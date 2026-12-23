/**
 * Issue #6796 (SupraFlo R2 parity slice A1) — the Worker-side
 * pipeline dispatcher.
 *
 * The MCP/API control plane reaches the pipeline through this
 * dispatcher, not through the ScheduledAgent DO stub
 * (getScheduledAgentDoor / SCHEDULED_AGENT binding): the
 * dispatcher builds a Worker-side pipeline context from env
 * alone (no agentCtx, no DO storage) and calls the ctx-taking
 * module operations in src/supra/supraflo/core/scheduledTasksPipeline.ts —
 * the same verbs the DO methods delegate to, over the same D1
 * stores. Dispatch and control plane run without the
 * ScheduledAgent DO.
 *
 * Test seam: PIPELINE_DISPATCHER_SEAMS on env carries
 * `{ control?, startWorkflow?, workflowStatus?, dispatcher? }` — the
 * composition seams of ScheduledTasksPipelineDeps, plus a whole-
 * dispatcher override for suites that fake the control plane
 * itself (the *_job_tools suites mirror the plane over an
 * in-memory control harness, as they faked the DO stub before
 * #6796; the dispatcher suite exercises the real dispatcher).
 * It is read here only; it is NEVER set in production, and the
 * dispatcher never sets it. A test that injects a control
 * owns that control's definitions (ensure + chain refresh are
 * skipped for an injected control, exactly as the module
 * operations define).
 */
import {
  cancelPipelineChainStage,
  cancelPipelineJob,
  configurePipelineJob,
  controlPipelineStage,
  definePipelineJobFromSpec,
  fireCompletionSchedules,
  getAnalyzeJobSurfaceStatus,
  getDeliverJobSurfaceStatus,
  getEnrichJobSurfaceStatus,
  getFeedJobSurfaceStatus,
  getGenerateJobSurfaceStatus,
  getPipelineChainSurfaceStatus,
  getPipelineJobStatus,
  getPipelineRunStages,
  handlePipelineCompletion,
  listAnalyzeJobSurfaceStatuses,
  listDeliverJobSurfaceStatuses,
  listEnrichJobSurfaceStatuses,
  listFeedJobSurfaceStatuses,
  listGenerateJobSurfaceStatuses,
  listPipelineChainSurfaceStatuses,
  listPipelineCompletions,
  listPipelineJobs,
  listStageEvents,
  pausePipelineJob,
  recordStageEvent,
  replayPipelineRun,
  resumePipelineChain,
  resumePipelineChainStage,
  resumePipelineJob,
  retryPipelineChain,
  retryPipelineJob,
  runPipelineChain,
  runPipelineJob,
  runPipelineStage,
  setPipelineJobExecutionMode,
  startPipelineJobDispatch,
  awaitPipelineJobDispatchOutcome,
  startPipelineJobWorkflow,
  stopPipelineChainStage,
  type PipelineCompletionNote,
  type PipelineRunOutcome,
  type ScheduledTasksPipelineDeps,
} from "../core/scheduledTasksPipeline";
import type { JobPipelineControl } from "../../../services/jobPipelineEngine";
import type { JobDefinition, JobInstanceRecord } from "../../../data/jobPipelinePorts";
import type { JobStatusView } from "../../../services/jobPipelineEngine";
import type { JobStagesRead } from "../../../services/jobPipelineEngine";
import type { JobStageEventRecord } from "../../../data/jobStageEventPorts";
import type { FeedJobSurfaceView } from "@supra/tap";
import type { EnrichJobSurfaceView } from "../../../services/enrichPipelineJobs";
import type { AnalyzeJobSurfaceView } from "../../../services/analyzePipelineJobs";
import type { GenerateJobSurfaceView } from "../../../services/generatePipelineJobs";
import type { DeliverJobSurfaceView } from "@supra/pub/jobs";
import type { PipelineChainSurfaceView } from "../../../services/chainPipelineJobs";
import type { CompletionEvent } from "../../../services/completionTrigger";
import type { CompletionFiringResult } from "../../../agents/scheduledTasksCompletion";
import type { Env } from "../../../types";
import {
  loadFeedJobConfigSnapshotOrDefaults,
  type ResolvedFeedJobConfig,
} from "@supra/tap";
import type {
  PipelineDispatchStart,
  PipelineWorkflowDispatchOutcome,
} from "../core/scheduledTasksPipeline";

/** The test-only seams, carried on env (never set in production). */
export interface PipelineDispatcherSeams {
  control?: JobPipelineControl;
  startWorkflow?: ScheduledTasksPipelineDeps["startWorkflow"];
  workflowStatus?: ScheduledTasksPipelineDeps["workflowStatus"];
  /** Whole-dispatcher override (see the module header). */
  dispatcher?: PipelineDispatcher;
}

export const PIPELINE_DISPATCHER_SEAMS_ENV = "PIPELINE_DISPATCHER_SEAMS";

function readSeams(env: Env): PipelineDispatcherSeams {
  return (
    (env as unknown as Record<string, unknown>)[PIPELINE_DISPATCHER_SEAMS_ENV] as
      | PipelineDispatcherSeams
      | undefined
  ) ?? {};
}

/**
 * Issue #6796 — the test-only seams for one env, shared by the
 * dispatcher and the Worker-side tick (one seam mechanism, never
 * two). Never set in production.
 */
export function readPipelineDispatcherSeams(env: Env): PipelineDispatcherSeams {
  return readSeams(env);
}

/** The Worker-side pipeline dispatcher: the control-plane verbs, minus the DO. */
export interface PipelineDispatcher {
  runPipelineJob(
    jobId: string,
    opts?: Parameters<typeof runPipelineJob>[4],
  ): Promise<PipelineRunOutcome>;
  pausePipelineJob(jobId: string): Promise<JobInstanceRecord>;
  getPipelineJobStatus(jobId: string): Promise<JobStatusView>;
  resumePipelineJob(
    jobId: string,
    opts?: Parameters<typeof resumePipelineJob>[4],
  ): Promise<PipelineRunOutcome>;
  runPipelineStage(
    jobId: string,
    opts?: Parameters<typeof runPipelineStage>[4],
  ): Promise<PipelineRunOutcome>;
  cancelPipelineJob(jobId: string): Promise<JobInstanceRecord>;
  retryPipelineJob(
    jobId: string,
    opts?: Parameters<typeof retryPipelineJob>[4],
  ): Promise<PipelineRunOutcome>;
  configurePipelineJob(jobId: string, patch: unknown): Promise<JobDefinition>;
  getFeedJobSurfaceStatus(jobId: string): Promise<FeedJobSurfaceView>;
  listFeedJobSurfaceStatuses(): Promise<FeedJobSurfaceView[]>;
  getEnrichJobSurfaceStatus(jobId: string): Promise<EnrichJobSurfaceView>;
  listEnrichJobSurfaceStatuses(): Promise<EnrichJobSurfaceView[]>;
  getAnalyzeJobSurfaceStatus(jobId: string): Promise<AnalyzeJobSurfaceView>;
  listAnalyzeJobSurfaceStatuses(): Promise<AnalyzeJobSurfaceView[]>;
  getGenerateJobSurfaceStatus(jobId: string): Promise<GenerateJobSurfaceView>;
  listGenerateJobSurfaceStatuses(): Promise<GenerateJobSurfaceView[]>;
  getDeliverJobSurfaceStatus(jobId: string): Promise<DeliverJobSurfaceView>;
  listDeliverJobSurfaceStatuses(): Promise<DeliverJobSurfaceView[]>;
  runPipelineChain(
    jobId: string,
    opts?: Parameters<typeof runPipelineChain>[4],
  ): Promise<PipelineRunOutcome>;
  resumePipelineChain(
    jobId: string,
    opts?: Parameters<typeof resumePipelineChain>[4],
  ): Promise<PipelineRunOutcome>;
  retryPipelineChain(
    jobId: string,
    opts?: Parameters<typeof retryPipelineChain>[4],
  ): Promise<PipelineRunOutcome>;
  getPipelineChainSurfaceStatus(jobId: string): Promise<PipelineChainSurfaceView>;
  listPipelineChainSurfaceStatuses(): Promise<PipelineChainSurfaceView[]>;
  getPipelineRunStages(jobIds: string[]): Promise<Record<string, JobStagesRead>>;
  definePipelineJobFromSpec(
    specId: string,
    jobId: string,
    opts?: Parameters<typeof definePipelineJobFromSpec>[5],
  ): Promise<{ jobId: string; name: string; version: number; stages: number }>;
  setPipelineJobExecutionMode(
    jobId: string,
    mode: unknown,
  ): Promise<{ jobId: string; executionMode: Record<string, string>; appliedTo: "next-run" }>;
  recordStageEvent(event: JobStageEventRecord): Promise<boolean>;
  listStageEvents(runId: string): Promise<JobStageEventRecord[]>;
  controlPipelineStage(
    jobId: string,
    stage: string,
    operation: "run" | "rerun" | "stop" | "resume" | "cancel",
    opts?: { userLogin?: string },
  ): Promise<{
    jobId: string;
    stageId: string;
    nodePath: string;
    operation: string;
    state: string;
    runId: string | null;
  }>;
  replayPipelineRun(
    jobId: string,
    runId: string,
    opts?: { userLogin?: string; stage?: string },
  ): Promise<{
    jobId: string;
    replayedRunId: string;
    runId: string;
    state: string;
    stage?: string;
  }>;
  stopPipelineChainStage(jobId: string, stage: string): Promise<JobInstanceRecord>;
  resumePipelineChainStage(
    jobId: string,
    stage: string,
    opts?: { userLogin?: string },
  ): Promise<PipelineRunOutcome>;
  cancelPipelineChainStage(jobId: string, stage: string): Promise<JobInstanceRecord>;
  startPipelineJobDispatch(
    jobId: string,
    opts?: Parameters<typeof startPipelineJobDispatch>[4],
  ): Promise<PipelineDispatchStart>;
  awaitPipelineJobDispatchOutcome(
    jobId: string,
    dispatchId: string,
    residency?: string,
  ): Promise<PipelineWorkflowDispatchOutcome>;
  startPipelineJobWorkflow(
    jobId: string,
    opts?: Parameters<typeof startPipelineJobWorkflow>[4],
  ): Promise<{ instanceId: string }>;
  recordPipelineCompletion(note: PipelineCompletionNote): Promise<void>;
  listPipelineCompletions(jobId?: string): Promise<PipelineCompletionNote[]>;
  fireCompletionSchedules(event: CompletionEvent): Promise<CompletionFiringResult>;
  listPipelineJobs(): Promise<JobDefinition[]>;
}

/**
 * Build the Worker-side dispatcher for this env. The context
 * carries no agentCtx: every verb it runs is D1 + env, and the
 * DO-storage completion log is never written from here (the
 * Worker intake fires hand-offs only).
 */
export function getPipelineDispatcher(env: Env): PipelineDispatcher {
  const seams = readSeams(env);
  if (seams.dispatcher) return seams.dispatcher;
  const ctx: ScheduledTasksPipelineDeps = {
    env,
    ...(seams.control ? { control: seams.control } : {}),
    ...(seams.startWorkflow ? { startWorkflow: seams.startWorkflow } : {}),
    ...(seams.workflowStatus ? { workflowStatus: seams.workflowStatus } : {}),
  };
  // #7422 — the dispatcher never carried feedJobConfig, so the
  // switch could never engage on MCP/REST runs: the factory
  // defaulted OFF without ever reading the D1 row, and ON never
  // engaged. Load the snapshot once per dispatcher instance
  // (memoized: one D1 config read per request, not per verb) and
  // set it on the shared ctx before any verb runs, so every verb
  // sees the same resolved switch value. A fresh dispatcher per
  // request means a UX toggle takes effect on the next request.
  // The load degrades to file defaults (switch OFF) when the
  // config store is unavailable — it never reads the definitions
  // store itself.
  let feedJobConfigPromise: Promise<ResolvedFeedJobConfig> | null = null;
  const ensureFeedJobConfig = (): Promise<ResolvedFeedJobConfig> => {
    feedJobConfigPromise ??= loadFeedJobConfigSnapshotOrDefaults(env).then(
      (config) => {
        ctx.feedJobConfig = config;
        return config;
      },
    );
    return feedJobConfigPromise;
  };
  const withFeedJobConfig = <Args extends unknown[], R>(
    fn: (
      execution: undefined,
      universal: undefined,
      deps: ScheduledTasksPipelineDeps,
      ...args: Args
    ) => Promise<R>,
  ): ((...args: Args) => Promise<R>) => {
    return async (...args: Args) => {
      await ensureFeedJobConfig();
      return fn(undefined, undefined, ctx, ...args);
    };
  };
  return {
    runPipelineJob: withFeedJobConfig(runPipelineJob),
    pausePipelineJob: withFeedJobConfig(pausePipelineJob),
    getPipelineJobStatus: withFeedJobConfig(getPipelineJobStatus),
    resumePipelineJob: withFeedJobConfig(resumePipelineJob),
    runPipelineStage: withFeedJobConfig(runPipelineStage),
    cancelPipelineJob: withFeedJobConfig(cancelPipelineJob),
    retryPipelineJob: withFeedJobConfig(retryPipelineJob),
    configurePipelineJob: withFeedJobConfig(configurePipelineJob),
    getFeedJobSurfaceStatus: withFeedJobConfig(getFeedJobSurfaceStatus),
    listFeedJobSurfaceStatuses: withFeedJobConfig(listFeedJobSurfaceStatuses),
    getEnrichJobSurfaceStatus: withFeedJobConfig(getEnrichJobSurfaceStatus),
    listEnrichJobSurfaceStatuses: withFeedJobConfig(listEnrichJobSurfaceStatuses),
    getAnalyzeJobSurfaceStatus: withFeedJobConfig(getAnalyzeJobSurfaceStatus),
    listAnalyzeJobSurfaceStatuses: withFeedJobConfig(listAnalyzeJobSurfaceStatuses),
    getGenerateJobSurfaceStatus: withFeedJobConfig(getGenerateJobSurfaceStatus),
    listGenerateJobSurfaceStatuses: withFeedJobConfig(listGenerateJobSurfaceStatuses),
    getDeliverJobSurfaceStatus: withFeedJobConfig(getDeliverJobSurfaceStatus),
    listDeliverJobSurfaceStatuses: withFeedJobConfig(listDeliverJobSurfaceStatuses),
    runPipelineChain: withFeedJobConfig(runPipelineChain),
    resumePipelineChain: withFeedJobConfig(resumePipelineChain),
    retryPipelineChain: withFeedJobConfig(retryPipelineChain),
    getPipelineChainSurfaceStatus: withFeedJobConfig(getPipelineChainSurfaceStatus),
    listPipelineChainSurfaceStatuses: withFeedJobConfig(listPipelineChainSurfaceStatuses),
    getPipelineRunStages: withFeedJobConfig(getPipelineRunStages),
    definePipelineJobFromSpec: withFeedJobConfig(definePipelineJobFromSpec),
    setPipelineJobExecutionMode: withFeedJobConfig(setPipelineJobExecutionMode),
    recordStageEvent: withFeedJobConfig(recordStageEvent),
    listStageEvents: withFeedJobConfig(listStageEvents),
    controlPipelineStage: withFeedJobConfig(controlPipelineStage),
    replayPipelineRun: withFeedJobConfig(replayPipelineRun),
    stopPipelineChainStage: withFeedJobConfig(stopPipelineChainStage),
    resumePipelineChainStage: withFeedJobConfig(resumePipelineChainStage),
    cancelPipelineChainStage: withFeedJobConfig(cancelPipelineChainStage),
    startPipelineJobDispatch: withFeedJobConfig(startPipelineJobDispatch),
    awaitPipelineJobDispatchOutcome: withFeedJobConfig(awaitPipelineJobDispatchOutcome),
    startPipelineJobWorkflow: withFeedJobConfig(startPipelineJobWorkflow),
    recordPipelineCompletion: withFeedJobConfig(handlePipelineCompletion),
    listPipelineCompletions: withFeedJobConfig(listPipelineCompletions),
    fireCompletionSchedules: withFeedJobConfig(fireCompletionSchedules),
    listPipelineJobs: withFeedJobConfig(listPipelineJobs),
  };
}
