/**
 * Issue #6796 (SupraFlo R2 parity slice A1) — the Worker-side
 * pipeline dispatcher.
 *
 * The MCP/API control plane reaches the pipeline through this
 * dispatcher, not through the ScheduledAgent DO stub
 * (getScheduledAgentDoor / SCHEDULED_AGENT binding): the
 * dispatcher builds a Worker-side pipeline context from env
 * alone (no agentCtx, no DO storage) and calls the ctx-taking
 * module operations in src/agents/scheduledTasksPipeline.ts —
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
} from "./scheduledTasksPipeline";
import type { JobPipelineControl } from "../services/jobPipelineEngine";
import type { JobDefinition, JobInstanceRecord } from "../data/jobPipelinePorts";
import type { JobStatusView } from "../services/jobPipelineEngine";
import type { JobStagesRead } from "../services/jobPipelineEngine";
import type { JobStageEventRecord } from "../data/jobStageEventPorts";
import type { FeedJobSurfaceView } from "../services/feedPipelineJobs";
import type { EnrichJobSurfaceView } from "../services/enrichPipelineJobs";
import type { AnalyzeJobSurfaceView } from "../services/analyzePipelineJobs";
import type { GenerateJobSurfaceView } from "../services/generatePipelineJobs";
import type { DeliverJobSurfaceView } from "../services/deliverPipelineJobs";
import type { PipelineChainSurfaceView } from "../services/chainPipelineJobs";
import type { CompletionEvent } from "../services/completionTrigger";
import type { CompletionFiringResult } from "./scheduledTasksCompletion";
import type { Env } from "../types";
import type {
  PipelineDispatchStart,
  PipelineWorkflowDispatchOutcome,
} from "./scheduledTasksPipeline";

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
  return {
    runPipelineJob: (jobId, opts) => runPipelineJob(undefined, undefined, ctx, jobId, opts),
    pausePipelineJob: (jobId) => pausePipelineJob(undefined, undefined, ctx, jobId),
    getPipelineJobStatus: (jobId) => getPipelineJobStatus(undefined, undefined, ctx, jobId),
    resumePipelineJob: (jobId, opts) => resumePipelineJob(undefined, undefined, ctx, jobId, opts),
    runPipelineStage: (jobId, opts) => runPipelineStage(undefined, undefined, ctx, jobId, opts),
    cancelPipelineJob: (jobId) => cancelPipelineJob(undefined, undefined, ctx, jobId),
    retryPipelineJob: (jobId, opts) => retryPipelineJob(undefined, undefined, ctx, jobId, opts),
    configurePipelineJob: (jobId, patch) => configurePipelineJob(undefined, undefined, ctx, jobId, patch),
    getFeedJobSurfaceStatus: (jobId) => getFeedJobSurfaceStatus(undefined, undefined, ctx, jobId),
    listFeedJobSurfaceStatuses: () => listFeedJobSurfaceStatuses(undefined, undefined, ctx),
    getEnrichJobSurfaceStatus: (jobId) => getEnrichJobSurfaceStatus(undefined, undefined, ctx, jobId),
    listEnrichJobSurfaceStatuses: () => listEnrichJobSurfaceStatuses(undefined, undefined, ctx),
    getAnalyzeJobSurfaceStatus: (jobId) => getAnalyzeJobSurfaceStatus(undefined, undefined, ctx, jobId),
    listAnalyzeJobSurfaceStatuses: () => listAnalyzeJobSurfaceStatuses(undefined, undefined, ctx),
    getGenerateJobSurfaceStatus: (jobId) => getGenerateJobSurfaceStatus(undefined, undefined, ctx, jobId),
    listGenerateJobSurfaceStatuses: () => listGenerateJobSurfaceStatuses(undefined, undefined, ctx),
    getDeliverJobSurfaceStatus: (jobId) => getDeliverJobSurfaceStatus(undefined, undefined, ctx, jobId),
    listDeliverJobSurfaceStatuses: () => listDeliverJobSurfaceStatuses(undefined, undefined, ctx),
    runPipelineChain: (jobId, opts) => runPipelineChain(undefined, undefined, ctx, jobId, opts),
    resumePipelineChain: (jobId, opts) => resumePipelineChain(undefined, undefined, ctx, jobId, opts),
    retryPipelineChain: (jobId, opts) => retryPipelineChain(undefined, undefined, ctx, jobId, opts),
    getPipelineChainSurfaceStatus: (jobId) => getPipelineChainSurfaceStatus(undefined, undefined, ctx, jobId),
    listPipelineChainSurfaceStatuses: () => listPipelineChainSurfaceStatuses(undefined, undefined, ctx),
    getPipelineRunStages: (jobIds) => getPipelineRunStages(undefined, undefined, ctx, jobIds),
    definePipelineJobFromSpec: (specId, jobId, opts) =>
      definePipelineJobFromSpec(undefined, undefined, ctx, specId, jobId, opts),
    setPipelineJobExecutionMode: (jobId, mode) => setPipelineJobExecutionMode(undefined, undefined, ctx, jobId, mode),
    recordStageEvent: (event) => recordStageEvent(undefined, undefined, ctx, event),
    listStageEvents: (runId) => listStageEvents(undefined, undefined, ctx, runId),
    controlPipelineStage: (jobId, stage, operation, opts) =>
      controlPipelineStage(undefined, undefined, ctx, jobId, stage, operation, opts),
    replayPipelineRun: (jobId, runId, opts) => replayPipelineRun(undefined, undefined, ctx, jobId, runId, opts),
    stopPipelineChainStage: (jobId, stage) => stopPipelineChainStage(undefined, undefined, ctx, jobId, stage),
    resumePipelineChainStage: (jobId, stage, opts) =>
      resumePipelineChainStage(undefined, undefined, ctx, jobId, stage, opts),
    cancelPipelineChainStage: (jobId, stage) => cancelPipelineChainStage(undefined, undefined, ctx, jobId, stage),
    startPipelineJobDispatch: (jobId, opts) => startPipelineJobDispatch(undefined, undefined, ctx, jobId, opts),
    awaitPipelineJobDispatchOutcome: (jobId, dispatchId, residency) =>
      awaitPipelineJobDispatchOutcome(undefined, undefined, ctx, jobId, dispatchId, residency),
    startPipelineJobWorkflow: (jobId, opts) => startPipelineJobWorkflow(undefined, undefined, ctx, jobId, opts),
    recordPipelineCompletion: (note) => handlePipelineCompletion(undefined, undefined, ctx, note),
    listPipelineCompletions: (jobId) => listPipelineCompletions(undefined, undefined, ctx, jobId),
    fireCompletionSchedules: (event) => fireCompletionSchedules(undefined, undefined, ctx, event),
    listPipelineJobs: () => listPipelineJobs(undefined, undefined, ctx),
  };
}
