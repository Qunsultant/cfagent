/**
 * SupraTik doors — Pipeline RPC delegates (#7616). The Worker pipeline dispatcher is the production door; these delegates keep the legacy RPC surface resolving until host retirement (#7607).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { ScheduledAgentRuntime } from "../ports/host";
import type { CompletionFiringResult } from "../../../agents/scheduledTasksCompletion";
import {
  awaitFeedJobDispatchOutcome,
  cancelPipelineChainStage,
  cancelPipelineJob,
  configurePipelineJob,
  controlPipelineStage,
  createScheduledAgentPipelineControl,
  definePipelineJobFromSpec,
  ensureScheduledAgentPipelineJobs,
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
  startFeedJobDispatch,
  startPipelineJobWorkflow,
  stopPipelineChainStage,
  type PipelineChainSurfaceView,
  type PipelineCompletionNote,
  type ScheduledTasksPipelineDeps,
} from "../../supraflo/core/scheduledTasksPipeline";
import { createPipelineDoDoors } from "../../supraflo/doors/scheduledTasksPipelineDoors";
import type {
  JobDefinition,
  JobInstanceRecord,
  JobRunProvenance  } from "@supra/flo/data/ports/jobPipelinePorts";
import {
  normalizeJobRunTrigger,
  type JobRunTrigger  } from "@supra/flo/data/ports/jobRunRecordPorts";
import type { JobStageEventRecord   } from "@supra/flo/data/ports/jobStageEventPorts";
import type { AnalyzeJobSurfaceView } from "../../supraflo/adapters/analyzePipelineJobs";
import type { CompletionEvent } from "../../../services/completionTrigger";
import type { DeliverJobSurfaceView } from "@supra/pub/jobs";
import type { EnrichJobSurfaceView } from "../../supraflo/adapters/enrichPipelineJobs";
import type { GenerateJobSurfaceView } from "../../supraflo/adapters/generatePipelineJobs";
import {
  resolveRunNowTrigger,
  type JobStagesRead,
  type JobStatusView,
} from "../../supraflo/core/jobPipelineEngine";
import { buildFeedRunInputDefinition } from "../../../services/runInputCarrier";
import { structuredLog } from "../config/host";
import {
  buildFeedJobRegistry,
  FEED_JOB_CODES,
  FeedJobTimeoutError,
  loadFeedJobConfigSnapshotOrDefaults,
  withFeedDeadline,
  type FeedJobSurfaceView,
} from "@supra/tap";

export const scheduledAgentPipelineService = {
  /* ---------------------------------------------------------------- */
  /* Job pipeline host (#3543, consumed by #3535)                      */
  /*                                                                    */
  /* This agent manages/controls the pipeline (host decision on       */
  /* #3543). The methods below are the RPC door the invoking          */
  /* surfaces (Orchestrator doors, UX routes, the queue consumer)     */
  /* call; every one delegates to the ONE control plane built by      */
  /* ./scheduledTasksPipeline.ts over this agent's storage — no       */
  /* second implementation of any J1 operation exists here.           */
  /* ---------------------------------------------------------------- */

  pipelineContext(this: ScheduledAgentRuntime): ScheduledTasksPipelineDeps {
    return {
      env: this.host.workerEnv(),
      // The AgentContext type itself is named in
      // ./scheduledTasksPipeline.ts — this class file never
      // imports the agents package directly (conformance #1738).
      agentCtx: this.host.ctx as unknown as ScheduledTasksPipelineDeps["agentCtx"],
      doors: createPipelineDoDoors(this.host.workerEnv()),
    };
  },

  /** String-valued env entries (the registries' knob source). */
  feedEnvStrings(this: ScheduledAgentRuntime): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(this.host.workerEnv() as Record<string, unknown>)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  },

  /** True when the job id is a feed-catalog job (#4171 residency routing). */
  isFeedPipelineJob(this: ScheduledAgentRuntime, jobId: string): boolean {
    return buildFeedJobRegistry(this.feedEnvStrings()).get(jobId) !== undefined;
  },

  /** Run one pipeline job now and settle it; returns the outcome view. */
  async runPipelineJob(this: ScheduledAgentRuntime, 
    jobId: string,
    opts?: {
      userLogin?: string;
      trigger?: JobRunTrigger;
      /** Issue #6557 — the firing schedule payload's provenance. */
      provenance?: JobRunProvenance | null;
      /**
       * Issue #6682 — dispatch run inputs (universe/symbols/source/…),
       * bound by the one carrier into an ephemeral spec definition.
       * Absent ⇒ the job's own definition runs, as before.
       */
      runInputs?: Record<string, unknown>;
    },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
    return runPipelineJob(undefined, undefined, this.pipelineContext(), jobId, opts);
  },

  /**
   * Issue #6715 — start one feed operation in the configured
   * residency without awaiting its outcome. Queued HTTP
   * delivery calls this in the request/door path before the
   * async wrapper is submitted, so the run exists durably
   * before any executor can claim (and die holding) the
   * wrapper.
   */
  async startFeedPipelineJobDispatch(this: ScheduledAgentRuntime, 
    jobId: string,
    opts?: {
      operation?: "run" | "resume" | "retry";
      userLogin?: string;
      trigger?: JobRunTrigger;
      provenance?: JobRunProvenance | null;
      runInputs?: Record<string, unknown>;
    },
  ): Promise<{ jobId: string; dispatchId: string; residency: string }> {
    if (!this.isFeedPipelineJob(jobId)) {
      throw new BusinessError("FAILURE_FEED_JOB_DISPATCH_REFUSED", { jobId });
    }
    // #6799 — the feed-job config resolves once per dispatch
    // and rides the dispatch context; a transport failure
    // reading the rows degrades to env + file defaults
    // (logged, never fails the dispatch).
    const feedJobConfig = await loadFeedJobConfigSnapshotOrDefaults(
      this.host.workerEnv(),
      (err) =>
        structuredLog.warn(
          "scheduledAgent.feed_job_config_load_failed",
          {
            message: `[scheduled-agent] feed-job config could not be read — dispatching this feed job on env + file defaults: ${err instanceof Error ? err.message : String(err)}`,
          },
        ),
    );
    // The snapshot always resolves (the degrade path returns
    // env + file defaults), so its timeouts are the bound.
    const timeouts = feedJobConfig.timeouts;
    const doorBoundMs = timeouts.executionMs + timeouts.captureMs;
    const startWork = async (): Promise<{ jobId: string; dispatchId: string; residency: string }> => {
      const ctx = this.pipelineContext();
      ctx.feedJobConfig = feedJobConfig;
      const control = createScheduledAgentPipelineControl(undefined, undefined, ctx, opts?.userLogin);
      await ensureScheduledAgentPipelineJobs(undefined, undefined, ctx, control);
      const operation = opts?.operation ?? "run";
      let dispatchJobId = jobId;
      let trigger: JobRunTrigger | undefined;
      if (operation === "run") {
        const carried = buildFeedRunInputDefinition(jobId, opts?.runInputs, opts?.userLogin);
        dispatchJobId = carried ? carried.ephemeralJobId : jobId;
        if (carried) {
          await control.defineJob(carried.config);
        }
        const definition = await control.getDefinition(jobId);
        trigger =
          opts?.trigger !== undefined
            ? normalizeJobRunTrigger(opts.trigger)
            : resolveRunNowTrigger(definition);
      }
      const started = await startFeedJobDispatch(undefined, undefined, ctx, dispatchJobId, {
        ...(trigger ? { trigger } : {}),
        ...(opts?.userLogin ? { userLogin: opts.userLogin } : {}),
        ...(opts?.provenance ? { provenance: opts.provenance } : {}),
        operation,
      });
      return { jobId, dispatchId: started.dispatchId, residency: started.residency };
    };
    try {
      return await withFeedDeadline(
        startWork(),
        doorBoundMs,
        FEED_JOB_CODES.deadlineExceeded,
      );
    } catch (error) {
      if (error instanceof FeedJobTimeoutError) {
        throw new BusinessError("FAILURE_FEED_JOB_DISPATCH_DEADLINE", {
          jobId,
          doorBoundMs,
          feedCode: FEED_JOB_CODES.deadlineExceeded,
        });
      }
      throw error;
    }
  },

  /**
   * Issue #6715 — await one already-started feed dispatch's
   * outcome in its stamped residency. The queued-delivery
   * executor calls this through the route's outcome mode; it
   * never starts a second run.
   */
  async awaitFeedPipelineJobDispatch(this: ScheduledAgentRuntime, 
    jobId: string,
    dispatchId: string,
    residency?: string,
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
    if (!this.isFeedPipelineJob(jobId)) {
      throw new BusinessError("FAILURE_FEED_JOB_DISPATCH_REFUSED", {
        jobId,
        detail: "no run outcome was read",
      });
    }
    const outcome = await awaitFeedJobDispatchOutcome(undefined, undefined, 
      this.pipelineContext(),
      jobId,
      dispatchId,
      residency,
    );
    return {
      jobId,
      runId: outcome.runId,
      state: outcome.state,
      ...(outcome.error ? { error: outcome.error } : {}),
    };
  },

  /**
   * Issue #3121 #3310 — run one pipeline job stage now and settle
   * it; the scoped dispatch (scopePath = the stage's node path)
   * with the dispatching schedule id threaded, so the terminal run
   * record joins to the schedule and to the workflow instance.
   * Same door idiom as runPipelineJob: build control, ensure,
   * dispatch. The engine refuses a retired scope (fail-closed).
   */
  async runPipelineStage(this: ScheduledAgentRuntime, 
    jobId: string,
    opts?: { nodePath?: string; userLogin?: string; scheduleId?: string; trigger?: JobRunTrigger },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
    return runPipelineStage(undefined, undefined, this.pipelineContext(), jobId, opts);
  },

  /**
   * Reconfigure one pipeline job (#3530 scheduling-config): the
   * patch merges into the stored raw config through the engine's
   * configureJob — the schedule route's write path. Same door
   * idiom as every RPC here: build control, ensure, dispatch.
   */
  async configurePipelineJob(this: ScheduledAgentRuntime, jobId: string, patch: unknown): Promise<JobDefinition> {
    return configurePipelineJob(undefined, undefined, this.pipelineContext(), jobId, patch);
  },

  /** Pause a running pipeline job (honored at the next step boundary). */
  async pausePipelineJob(this: ScheduledAgentRuntime, jobId: string): Promise<JobInstanceRecord> {
    return pausePipelineJob(undefined, undefined, this.pipelineContext(), jobId);
  },

  /** Resume a paused pipeline job from its persisted checkpoint. */
  async resumePipelineJob(this: ScheduledAgentRuntime, 
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
    return resumePipelineJob(undefined, undefined, this.pipelineContext(), jobId, opts);
  },

  /** Cancel a pipeline job (terminal). */
  async cancelPipelineJob(this: ScheduledAgentRuntime, jobId: string): Promise<JobInstanceRecord> {
    return cancelPipelineJob(undefined, undefined, this.pipelineContext(), jobId);
  },

  /** Retry a pipeline job's last run as a new run. */
  async retryPipelineJob(this: ScheduledAgentRuntime, 
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
    return retryPipelineJob(undefined, undefined, this.pipelineContext(), jobId, opts);
  },

  /** The control plane's status view for one job. */
  async getPipelineJobStatus(this: ScheduledAgentRuntime, jobId: string): Promise<JobStatusView> {
    return getPipelineJobStatus(undefined, undefined, this.pipelineContext(), jobId);
  },

  /**
   * Issue #4359 — the Workflow Runs stage read: one batch call for the
   * page's engine job ids. Same projection as getPipelineJobStatus
   * (control.getJobStages), never a second stage-read mechanism. An
   * unknown id is skipped, never invented into a stage list.
   */
  async getPipelineRunStages(this: ScheduledAgentRuntime, jobIds: string[]): Promise<Record<string, JobStagesRead>> {
    return getPipelineRunStages(undefined, undefined, this.pipelineContext(), jobIds);
  },

  /**
   * Issue #4360 — persist one stage publication durably. The queue
   * consumer calls this once per `job.stage.*` envelope; the store's
   * dedup makes a re-delivery a no-op rather than a second row.
   */
  async recordStageEvent(this: ScheduledAgentRuntime, event: JobStageEventRecord): Promise<boolean> {
    return recordStageEvent(undefined, undefined, this.pipelineContext(), event);
  },

  /**
   * Issue #4362 — drive one stage of one stock (engine) run from the
   * stock surface: run / rerun / stop / resume / cancel, addressed by the
   * same stage vocabulary the status read uses (stage id, kind, or node
   * path). The engine's own control-plane methods do the work; an unknown
   * job or stage refuses by name with the stages that exist, and a
   * terminal stage refuses with its current state — never a silent no-op.
   */
  async controlPipelineStage(this: ScheduledAgentRuntime, 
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
  }> {
    return controlPipelineStage(undefined, undefined, this.pipelineContext(), jobId, stage, operation, opts);
  },

  /**
   * Issue #4467 — replay a past run: a NEW run of the definition version
   * the original executed, with the original's trigger. The engine's own
   * `replayRun` does the work; this is the host seam behind the door, and
   * it shares `createScheduledAgentPipelineControl` with every other
   * control verb, so the operator identity and store residency are the
   * same as stage control.
   *
   * Issue #6400 — the SAME seam, narrowed to one stage by `opts.stage`
   * (the engine's `replayStage`): that stage's own work becomes its own new
   * run. The stage is addressed by its stage id (`job:2` — the id the runs
   * view and the stage tools show) or by the node path itself. Both are
   * self-describing, so neither is resolved against TODAY's definition
   * vocabulary: the replay executes the RECORDED version's tree, and a
   * name resolved against a newer tree could point at a different stage.
   */
  async replayPipelineRun(this: ScheduledAgentRuntime, 
    jobId: string,
    runId: string,
    opts?: { userLogin?: string; stage?: string },
  ): Promise<{
    jobId: string;
    replayedRunId: string;
    runId: string;
    state: string;
    stage?: string;
  }> {
    return replayPipelineRun(undefined, undefined, this.pipelineContext(), jobId, runId, opts);
  },

  /** Issue #4360 — a run's recorded stage events, in recorded order. */
  async listStageEvents(this: ScheduledAgentRuntime, runId: string): Promise<JobStageEventRecord[]> {
    return listStageEvents(undefined, undefined, this.pipelineContext(), runId);
  },

  /**
   * Issue #4363 — set a job's execution mode for its NEXT run. The mode is
   * fixed at start, so a live run refuses by name with the next-run-only
   * rule; a terminal/idle job takes the new mode and the next dispatch uses
   * it (the definition is versioned, so the change is a new version).
   */
  async setPipelineJobExecutionMode(this: ScheduledAgentRuntime, 
    jobId: string,
    mode: unknown,
  ): Promise<{ jobId: string; executionMode: Record<string, string>; appliedTo: "next-run" }> {
    return setPipelineJobExecutionMode(undefined, undefined, this.pipelineContext(), jobId, mode);
  },

  /**
   * Issue #4366 — define an engine job from the externalized definition
   * spec. The spec is validated on load (the catalogue's own resolver),
   * so an invalid definition refuses here, before any schedule can point
   * at it. The resolved definition is versioned by the engine as usual.
   */
  async definePipelineJobFromSpec(this: ScheduledAgentRuntime, 
    specId: string,
    jobId: string,
    opts?: {
      userLogin?: string;
      params?: Record<string, unknown>;
      /** Issue #4466 — per-stage values the flow collected, keyed by stage kind. */
      stageParams?: Record<string, Record<string, unknown>>;
      stageModes?: Record<string, Partial<import("@supra/flo/data/ports/jobPipelinePorts").JobExecutionMode>>;
      /** Issue #4479 — per-stage cadence: minutes or a cron expression. */
      stageSchedules?: Record<string, { intervalMinutes?: number; cron?: string }>;
      /** Issue #4775 S1 — per-stage per-unit deadline, in milliseconds. */
      stageTimeouts?: Record<string, number>;
      /** Issue #4781 S2 — per-stage fan-out cap. */
      stageMaxParallel?: Record<string, number>;
      /** Issue #4781 S2 — per-stage retry bucket. */
      stageRetryBuckets?: Record<
        string,
        import("../../supraflo/ports/stageRunnerPorts").StageRetryBucket
      >;
      /** Issue #4781 S2 — per-stage processing overrides (checkpoint interval; #6755 shard keys). */
      stageProcessing?: Record<string, { checkpointEverySteps?: number; shards?: string[] }>;
    },
  ): Promise<{ jobId: string; name: string; version: number; stages: number }> {
    return definePipelineJobFromSpec(undefined, undefined, this.pipelineContext(), specId, jobId, opts);
  },

  /** Every pipeline job definition this host manages. */
  async listPipelineJobs(this: ScheduledAgentRuntime): Promise<JobDefinition[]> {
    return listPipelineJobs(undefined, undefined, this.pipelineContext());
  },

  /** One feed job's merged surface status (dataset + pipeline). */
  async getFeedJobSurfaceStatus(this: ScheduledAgentRuntime, jobId: string): Promise<FeedJobSurfaceView> {
    return getFeedJobSurfaceStatus(undefined, undefined, this.pipelineContext(), jobId);
  },

  /** Every feed job's merged surface status, in catalog order. */
  async listFeedJobSurfaceStatuses(this: ScheduledAgentRuntime): Promise<FeedJobSurfaceView[]> {
    return listFeedJobSurfaceStatuses(undefined, undefined, this.pipelineContext());
  },

  /** One enrich job's merged surface status (dataset + pipeline, #3536). */
  async getEnrichJobSurfaceStatus(this: ScheduledAgentRuntime, jobId: string): Promise<EnrichJobSurfaceView> {
    return getEnrichJobSurfaceStatus(undefined, undefined, this.pipelineContext(), jobId);
  },

  /** Every enrich job's merged surface status, in catalog order (#3536). */
  async listEnrichJobSurfaceStatuses(this: ScheduledAgentRuntime): Promise<EnrichJobSurfaceView[]> {
    return listEnrichJobSurfaceStatuses(undefined, undefined, this.pipelineContext());
  },

  /** One analyze job's merged surface status (dataset + pipeline, #3537). */
  async getAnalyzeJobSurfaceStatus(this: ScheduledAgentRuntime, jobId: string): Promise<AnalyzeJobSurfaceView> {
    return getAnalyzeJobSurfaceStatus(undefined, undefined, this.pipelineContext(), jobId);
  },

  /** Every analyze job's merged surface status, in catalog order (#3537). */
  async listAnalyzeJobSurfaceStatuses(this: ScheduledAgentRuntime): Promise<AnalyzeJobSurfaceView[]> {
    return listAnalyzeJobSurfaceStatuses(undefined, undefined, this.pipelineContext());
  },

  /** One generate job's merged surface status (dataset + pipeline, #3538). */
  async getGenerateJobSurfaceStatus(this: ScheduledAgentRuntime, jobId: string): Promise<GenerateJobSurfaceView> {
    return getGenerateJobSurfaceStatus(undefined, undefined, this.pipelineContext(), jobId);
  },

  /** Every generate job's merged surface status, in catalog order (#3538). */
  async listGenerateJobSurfaceStatuses(this: ScheduledAgentRuntime): Promise<GenerateJobSurfaceView[]> {
    return listGenerateJobSurfaceStatuses(undefined, undefined, this.pipelineContext());
  },

  /** One deliver job's merged surface status (dataset + pipeline, #3539). */
  async getDeliverJobSurfaceStatus(this: ScheduledAgentRuntime, jobId: string): Promise<DeliverJobSurfaceView> {
    return getDeliverJobSurfaceStatus(undefined, undefined, this.pipelineContext(), jobId);
  },

  /** Every deliver job's merged surface status, in catalog order (#3539). */
  async listDeliverJobSurfaceStatuses(this: ScheduledAgentRuntime): Promise<DeliverJobSurfaceView[]> {
    return listDeliverJobSurfaceStatuses(undefined, undefined, this.pipelineContext());
  },

  /** One pipeline chain's end-to-end surface status (#3540): per-stage states + the frontier, one query. */
  async getPipelineChainSurfaceStatus(this: ScheduledAgentRuntime, 
    jobId: string,
  ): Promise<PipelineChainSurfaceView> {
    return getPipelineChainSurfaceStatus(undefined, undefined, this.pipelineContext(), jobId);
  },

  /** Every pipeline chain's end-to-end surface status, in catalog order (#3540). */
  async listPipelineChainSurfaceStatuses(this: ScheduledAgentRuntime): Promise<PipelineChainSurfaceView[]> {
    return listPipelineChainSurfaceStatuses(undefined, undefined, this.pipelineContext());
  },

  /**
   * Run one pipeline chain end-to-end (#3540). The chain's
   * definition is refreshed from the stage jobs' stored
   * definitions first, so a stage reconfigured through the
   * control plane is what the chain runs.
   */
  async runPipelineChain(this: ScheduledAgentRuntime, 
    jobId: string,
    opts?: { userLogin?: string; trigger?: JobRunTrigger },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
    return runPipelineChain(undefined, undefined, this.pipelineContext(), jobId, opts);
  },

  /** Resume a paused pipeline chain from its persisted checkpoint (#3540). */
  async resumePipelineChain(this: ScheduledAgentRuntime, 
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
    return resumePipelineChain(undefined, undefined, this.pipelineContext(), jobId, opts);
  },

  /** Retry a pipeline chain's last run as a new run (#3540). */
  async retryPipelineChain(this: ScheduledAgentRuntime, 
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
    return retryPipelineChain(undefined, undefined, this.pipelineContext(), jobId, opts);
  },

  /** Stop (pause) one stage of a pipeline chain's run — resumable, never a failure (#3540). */
  async stopPipelineChainStage(this: ScheduledAgentRuntime, 
    jobId: string,
    stage: string,
  ): Promise<JobInstanceRecord> {
    return stopPipelineChainStage(undefined, undefined, this.pipelineContext(), jobId, stage);
  },

  /** Resume the stopped stage of a pipeline chain's run from its checkpoint (#3540). */
  async resumePipelineChainStage(this: ScheduledAgentRuntime, 
    jobId: string,
    stage: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }> {
    return resumePipelineChainStage(undefined, undefined, this.pipelineContext(), jobId, stage, opts);
  },

  /** Cancel one stage of a pipeline chain's run — terminal for that stage; its downstream never proceeds (#3540). */
  async cancelPipelineChainStage(this: ScheduledAgentRuntime, 
    jobId: string,
    stage: string,
  ): Promise<JobInstanceRecord> {
    return cancelPipelineChainStage(undefined, undefined, this.pipelineContext(), jobId, stage);
  },

  /**
   * The queue consumer's intake: record one routed completion —
   * then the stage hand-offs: a completed feed job dispatches
   * the enrich job consuming it (#3536), a completed enrich
   * job dispatches the analyze job consuming it (#3537), a
   * completed analyze job dispatches the generate job consuming
   * it (#3538), and a completed generate job dispatches the
   * deliver job consuming it (#3539) (best-effort; the
   * recording never depends on a dispatch). Deliver is the end
   * of the chain: its completions dispatch nothing.
   */
  async recordPipelineCompletion(this: ScheduledAgentRuntime, note: PipelineCompletionNote): Promise<void> {
    return handlePipelineCompletion(undefined, undefined, this.pipelineContext(), note);
  },

  /**
   * Issue #4425 — fire the owner-defined completion triggers this terminal
   * event matches.
   *
   * Distinct from the four fixed data-pipeline dispatches above: those are
   * the feed pipeline's own wiring (feed → enrich → analyze → generate →
   * deliver), not owner-definable. This door is the generic binding — any
   * target job whose raw config carries `completionTrigger` — and it reuses
   * the same control plane, so a fired target is an ordinary scheduled run.
   * The result names what fired and what could not, so the consumer's log
   * says why a chained schedule did not run.
   */
  async fireCompletionSchedules(this: ScheduledAgentRuntime, event: CompletionEvent): Promise<CompletionFiringResult> {
    return fireCompletionSchedules(undefined, undefined, this.pipelineContext(), event);
  },

  /** Recorded pipeline completions, newest first. */
  async listPipelineCompletions(this: ScheduledAgentRuntime, 
    jobId?: string,
  ): Promise<PipelineCompletionNote[]> {
    return listPipelineCompletions(undefined, undefined, this.pipelineContext(), jobId);
  },

  /** Dispatch a run as a JobPipelineWorkflow instance (ids-only payload). */
  async startPipelineJobWorkflow(this: ScheduledAgentRuntime, 
    jobId: string,
    opts?: { trigger?: JobRunTrigger; scopePath?: string },
  ): Promise<{ instanceId: string }> {
    return startPipelineJobWorkflow(undefined, undefined, this.pipelineContext(), jobId, opts ?? {});
  },
};
