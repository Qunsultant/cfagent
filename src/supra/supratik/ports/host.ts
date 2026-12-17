/**
 * SupraTik ports — the ScheduledAgent host port (#7606).
 *
 * The one seam between the extracted SupraTik services and the
 * Durable Object that still hosts them until the firer cutover
 * (#7604) and host retirement (#7607), both owner-gated. The
 * services own every deterministic behaviour; the host supplies
 * only what a DO isolate uniquely provides today: env bindings,
 * DO storage/SQL, the SDK scheduler (alarm plane, #7605), and
 * the Think turn facet. Nothing in core/ports/config reads DO
 * storage, names an *_AGENT binding, or arms an alarm directly —
 * those arrive through this port, wired by adapters/doHost.ts.
 *
 * Residency, stated plainly: service code invoked from an SDK
 * alarm callback or an RPC still executes in the DO isolate
 * until #7604/#7605/#7607 land. This port is what makes that
 * swap a wiring change instead of a rewrite.
 */
import type { AgentContext } from "agents";
import type {
  ThinkTurnConfig,
  ThinkTurnContext,
} from "../../../actors/thinkAdapter";
import type { Env } from "../../../types";
import type { GoalFiringMarker } from "../../../services/goalFiringClaims";
import type { ActiveAgenticLoop } from "../config/host";

import type {
  ThinkScheduledTasks,
  ThinkStepContext,
} from "../../../actors/thinkAdapter";
import type { SynthesizedSchedule } from "../../../agentic/jobSynthesis";
import type {
  ScreenerExecutionContext,
} from "../../../agents/orchestrator/scheduleMaintenance";
import type {
  ScheduleWatchdogSweepResult,
} from "../../../agents/orchestrator/scheduleWatchdog";
import type { ScheduledA2AOutcome } from "../../../agents/scheduledA2aDispatch";
import type { CompletionFiringResult } from "../../../agents/scheduledTasksCompletion";
import type {
  PipelineChainSurfaceView,
  PipelineCompletionNote,
} from "../../../agents/scheduledTasksPipeline";
import type { TradingMode } from "../../../config/modeSwitch";
import type { ReconcileReport } from "../../../data/chainScheduleProjection";
import type { HaltReader } from "../../../data/governancePorts";
import type {
  JobDefinition,
  JobInstanceRecord,
  JobRunProvenance,
} from "../../../data/jobPipelinePorts";
import type { JobRunTrigger } from "../../../data/jobRunRecordPorts";
import type { JobStageEventRecord } from "../../../data/jobStageEventPorts";
import type {
  CompiledChain,
  CompiledChainStep,
} from "../../../orchestrate";
import type {
  ScheduledGoal,
  ScheduleTick,
} from "../../../schedule";
import type {
  AgentScheduleExecutorDeps,
  PendingScheduleApproval,
} from "../../../services/agentScheduleCapability";
import type { AnalyzeJobSurfaceView } from "../../../services/analyzePipelineJobs";
import type { CompletionEvent } from "../../../services/completionTrigger";
import type { DeliverJobSurfaceView } from "../../../services/deliverPipelineJobs";
import type { EnrichJobSurfaceView } from "../../../services/enrichPipelineJobs";
import type { GenerateJobSurfaceView } from "../../../services/generatePipelineJobs";
import type { ChainRunResult } from "../../../services/goalChainRunner";
import type {
  JobStagesRead,
  JobStatusView,
} from "../../../services/jobPipelineEngine";
import type { JobRunRecord } from "../../../services/jobRunRecords";
import type {
  AutonomousOptionsAnalysisOptions,
  AutonomousStrategyDiscoveryOptions,
} from "../../../services/scheduledTasks";
import type { AsyncJobPayload } from "../../../types";
import type { ScheduledAgentCronOpts } from "../config/host";
import type { FeedJobSurfaceView } from "@supra/tap";
import type { ScheduleStore, UnifiedScheduleRecord } from "../../../data/unifiedSchedulePorts";
import type { GoalScheduleService } from "../../../services/goalScheduleService";
import type { ScheduleCallbackRecordFailure } from "../../../agents/orchestrator/scheduleCallbackRunRecords";
import type { ScheduledTasksPipelineDeps } from "../../../agents/scheduledTasksPipeline";
import type { SchedulesRouteDeps } from "../../../server/routes/handlers/schedules";
import type { ScheduleMaintenanceDeps } from "../../../agents/orchestrator/scheduleMaintenance";
import type { ScheduleWatchdogDeps } from "../../../agents/orchestrator/scheduleWatchdog";
import type { ScheduledTasksObserveDeps } from "../../../agents/orchestrator/scheduledTasksObserve";
import type {
  CopilotCycleExecutionArgs,
  ScheduledTasksCopilotDeps,
} from "../../../agents/orchestrator/scheduledTasksCopilot";
import type {
  ScheduleCallbackExecutionResult,
  ScheduledCallbackOutcome,
} from "../../../agents/orchestrator/scheduledCallbacks";
import type { AsyncJobsDeps } from "../../supraflo/index";
import type { AsyncJobSubmission } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import type { BudgetCheckPort } from "./budget";
import type { ReportDispatchDeps } from "../../../agents/orchestrator/reportDispatch";
import type { ResearchPublishDeps } from "../../../agents/orchestrator/researchPublish";
import type { AutopilotDeps } from "../../../agents/orchestrator/autopilot";
import type { ResearchScheduleRunDeps } from "../core/research";
import type { ScheduleBindingGuardDeps } from "../../../agents/orchestrator/scheduleBindingGuard";
import type { GoalScheduleAuditEvent } from "../../../services/consolidatedScheduling";
import type { ChainScheduleTransition } from "../../../data/chainScheduleProjection";
import type {
  AgentScheduleLoopSettingsResolution,
} from "../../../services/agentScheduleLoopSettings";
import type { NlqPortsDeps } from "../../../agents/orchestrator/nlqPorts";
import type { NLQSchedulingPort, NLQStockScreenPort } from "../../../agents/nlq";
import type { ScreenerDoors } from "../../suprares/doors/screenerDoors";
import type { AgentGoalScheduleAdapter } from "../../../services/agentScheduleCapability";
import type {
  AgenticLoopRunOutcome,
} from "../config/host";

import type { D1ScheduleTickHistoryAdapter } from "../../../data/d1ScheduleTickHistoryAdapter";
import type { PendingScheduleApprovalPort } from "../../../data/d1PendingScheduleApprovalsAdapter";
import type { ScheduledCallbacksDeps } from "../core/callbacks";
import type { ResearchAgent } from "../../../agents/research-agent";

/**
 * Worker bindings the extracted services may read, named and typed
 * (#7606 refactor on touch): services never read the raw Worker
 * env or name a binding directly — the DO host adapter resolves
 * each binding here, and whole-env downstream factories receive it
 * only through workerEnv() below.
 */
export interface ScheduledAgentBindings {
  readonly agentDb: D1Database;
  readonly orchestratorAgent: DurableObjectNamespace;
  readonly researchAgent: DurableObjectNamespace | undefined;
}

/** The DO/Think surfaces the extracted services may touch, and nothing else. */
export interface ScheduledAgentHostPort {
  readonly bindings: ScheduledAgentBindings;
  /**
   * The whole Worker env, for downstream factories that still take
   * it whole. Direct binding reads go through `bindings` above.
   */
  workerEnv(): Env & Record<string, unknown>;
  /** String-valued Worker env entries (Slack delivery config). */
  slackEnv(): Record<string, string | undefined>;
  readonly ctx: AgentContext;
  readonly storage: DurableObjectStorage;
  readonly sql: SqlStorage;
  sessionId(): string;
  schedule(
    when: Date | string | number,
    callback: string,
    payload?: unknown,
    options?: unknown,
  ): Promise<any>;
  scheduleEvery(
    intervalSeconds: number,
    callback: string,
    payload?: unknown,
    options?: unknown,
  ): Promise<any>;
  listSchedules(criteria?: unknown): Promise<any[]>;
  getScheduleById(id: string): Promise<any>;
  cancelSchedule(id: string): Promise<boolean>;
  /** Think declared-task reconcile (internal_reconcileScheduledTasks). */
  reconcileScheduledTasks(): Promise<void>;
  /** Optional public reconcile hook the schedules routes probe for. */
  reconcileDeclaredTasks?: () => Promise<void>;
  superOnStart(props?: Record<string, unknown>): Promise<void>;
  superBeforeTurn(
    ctx: ThinkTurnContext,
  ): Promise<ThinkTurnConfig | void>;
  readonly activeTurn?: { requestId?: string } | null;
  lifecycleStart(): Promise<void>;
  runTurn(input: unknown): Promise<{
    status: string;
    [key: string]: unknown;
  }>;
  runAgentTool(cls: unknown, options?: unknown): Promise<any>;
  keepAliveWhile?: <T>(work: () => Promise<T>) => Promise<T>;
}

/**
 * Per-instance isolate state the services share by reference.
 * Owned by the runtime facade (adapters/doHost.ts), never by the
 * agent file: firing claims, the active agentic loop, its turn
 * queue, and the duplicate-slot dedup sets.
 */
export interface ScheduledAgentHostState {
  goalFiringClaims: Map<string, GoalFiringMarker>;
  activeAgenticLoop?: ActiveAgenticLoop;
  agenticLoopTurnQueue: Promise<void>;
  scheduledOptionsSlots?: Set<string>;
  scheduledDiscoverySlots?: Set<string>;
}

export function createScheduledAgentHostState(): ScheduledAgentHostState {
  return {
    goalFiringClaims: new Map<string, GoalFiringMarker>(),
    agenticLoopTurnQueue: Promise.resolve(),
  };
}

/**
 * The public ScheduledAgent surface — every RPC and SDK alarm
 * callback name, with its exact signature. Stored SDK schedule
 * rows resolve callbacks by string on the agent instance, so
 * these names are contract: renaming or dropping one silently
 * breaks armed alarms. The thin agent wrapper installs
 * delegates for exactly this surface (plus the formerly-private
 * helpers the services call through the runtime facade).
 */
export interface ScheduledAgentServiceSurface {
  /** Per-run history for one goal (newest first), or all goals. */
  listJobRuns(jobId?: string, limit?: number): Promise<JobRunRecord[]>;
  /** One goal's newest run, or undefined when it never ran. */
  getLatestJobRun(jobId: string): Promise<JobRunRecord | undefined>;
  /**
   * Think scheduled-task declarations: the observe + copilot
   * declarations moved here in SupraTik phase 1 item 4. The observe
   * handler records occurrences on this host; the copilot handler
   * records the firing here and RPCs the cycle to the orchestrator's
   * `executeCopilotCycle` entry point, where the cycle state lives.
   * The pipeline declares nothing here (#6796): the Worker-side tick
   * (fireDuePipelineSchedules) fires from the same spec set
   * (collectPipelineScheduleSpecs), so the schedules cannot
   * double-fire.
   */
  getScheduledTasks(): Promise<ThinkScheduledTasks>;
  /**
   * Issue #4002: Cloudflare Agents lifecycle — settle the
   * pipeline runs orphaned by a host restart. A live run cannot
   * survive its host's death, so any instance still marked
   * `running` at start is settled as failed with a named orphan
   * error, and the job is dispatchable again (a re-armed feed
   * run from the Orchestrator's onStart recovery depends on
   * this: the dispatch forces this host to start, and onStart
   * precedes any dispatch). Best-effort by the same rule as the
   * Orchestrator's onStart recoveries: a settle failure is
   * logged and never fails startup.
   */
  onStart(props?: Record<string, unknown>): Promise<void>;
  // ---------------------------------------------------------------------
  // Issue #3121 (SupraTik phase 1, item 1) — the /api/schedules route
  // family, mounted on this host. The routes module
  // (src/server/routes/handlers/schedules.ts) is unchanged; only the host
  // changed, so the paths and contracts are the same ones the
  // orchestrator served. The management surface (list/create/cancel/
  // pause/resume/controls/flags/runs) executes here against the D1
  // unified store and this host's settings/alarms. The execution
  // branches whose data still lives on the orchestrator (retention)
  // delegate to the
  // shared orchestrator instance instead — see
  // isDelegatedScheduleExecutionPath below — until their data moves
  // (item 5, or P5/#4239 for retention). The manual callback triggers
  // (:id/trigger, bulk trigger) and trigger-screen/trigger-renew run
  // here through the callback methods (item 2).
  // ---------------------------------------------------------------------

  onRequest(request: Request): Promise<Response>;
  /**
   * Issue #3121 (SupraTik phase 1, item 3) — the missed-schedule
   * watchdog, moved from OrchestratorAgent. A stored system schedule
   * in its own right (the reconcile seeds it); the SDK invokes it by
   * name, so it stays public. NOT a recorded callback: it returns
   * its sweep result directly and never goes through
   * recordScheduleCallbackRun.
   */
  watchdogMissedSchedules(): Promise<ScheduleWatchdogSweepResult>;
  // Issue #992: extracted to ./orchestrator/scheduleMaintenance.ts (ensureStrategyScanSchedule);
  // Issue #3121 (SupraTik phase 1, item 6 — moved from OrchestratorAgent):
  // the hourly strategy-scan baseline arm lives here now, with the
  // dispatch it arms for. The orchestrator keeps a deprecated
  // forwarding shim; the arm is recorded once, on this host.
  ensureStrategyScanSchedule(context: ScreenerExecutionContext): Promise<void>;
  runPipelineJobSchedule(payload: unknown, schedule?: { id?: unknown }): Promise<void>;
  /**
   * Issue #6298 (#6029 (a)) — the OODA research run as a stored schedule.
   *
   * It fires through `runResearchAndPublish`, the SAME path a manual run uses,
   * because that path is the one place the six stage dependencies are wired.
   * Routing it through `runPipelineJobSchedule` instead would land on the
   * ScheduledAgent door, whose research deps are the fail-closed defaults and
   * would stop at `FAILURE_RESEARCH_DEPS_MISSING` — a hollow run, which is the
   * outcome #6029 forbids.
   *
   * The payload carries the owner (`userLogin`, falling back to the configured
   * service identity, exactly like the other scheduled callbacks) and the
   * ledger job id — `nightly-research` — so a scheduled run keeps the run
   * ledger join an operator already reads. An unowned firing is skipped, never
   * run as "default": `dispatchResearchEngineRun` refuses that login anyway.
   *
   * Issue #7215: the login is resolved here (from this host's stored
   * screener context) and the research execution runs directly on
   * this host now (core/research.ts) — the same module function the
   * orchestrator's switch case runs.
   */
  runResearchSchedule(
    payload?: { userLogin?: string; jobId?: string; trigger?: string },
    schedule?: { id?: unknown },
  ): Promise<void>;
  // Issue #6503 — the retention firing callback: a stored
  // `retention` schedule fires through the SDK alarm plane like
  // every other stored schedule. Issue #7215 — the retention pass
  // runs directly on this host now (core/retention.ts): the same
  // single entry point, `runRetentionEntryPoint`, called
  // in-process with an in-process fetch of this host's
  // trigger-retention route (so this host's tables are pruned,
  // not the orchestrator's). The run is recorded once, by the
  // recordScheduleCallbackRun wrapper keyed by schedule id — the
  // entry point's own dispatch row is the same firing's dispatch
  // record, not a second one. The Worker 04:00 cron still fires
  // the orchestrator pass through the entry point; the delegated
  // trigger-retention route stays until the store-table moves
  // (#7216/#7217) give every table a D1 home.
  retention(payload?: { userLogin?: string }, schedule?: { id?: unknown }): Promise<void>;
  // Issue #3121 #3310: extracted to ./orchestrator/scheduledCallbacks.ts (runWorkflowStage);
  // the method records its own run (recordScheduleCallbackRun,
  // mirroring the four creatable callbacks) — the per-stage
  // workflow firing callback, internal-only. The delegate reports
  // the run id as its descriptor; a throw records failure and
  // rethrows (the delegate itself never throws for a failed or
  // skipped run — see the #2964 contract in scheduledCallbacks).
  // Issue #7215: the SDK schedule id rides in payload.scheduleId
  // (the delegate prefers it over the schedule argument) — the
  // delegate runs in-process now, no RPC.
  runWorkflowStage(payload?: {
    jobId?: string;
    nodePath?: string;
    stageId?: string;
    scheduleId?: string;
    trigger?: "manual" | "scheduled";
    userLogin?: string;
  }, schedule?: { id?: unknown }): Promise<void>;
  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (autoRenewETradeTokens);
  // Issue #3788: the method records its own run (recordScheduleCallbackRun,
  // mirroring the four creatable callbacks) — before this slice, SDK
  // firings of this internal-only callback left no per-run record
  // (the #2964 carried gap), so the schedule watchdog could not
  // observe it. The delegate reports no outcome, so a completed
  // invocation records success; a throw records failure and rethrows.
  autoRenewETradeTokens(payload?: { userLogin?: string; env?: string }, schedule?: { id?: unknown }): Promise<void>;
  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (autonomousMarketScreen);
  // Issue #5100 (F3 of #5094): fire-time binding enforcement — the one
  // enforcement point for the four account-scoped schedule callbacks
  // (see ./orchestrator/scheduleBindingGuard.ts, the one implementation
  // both schedule hosts use). Issue #6301: the guard's resolved binding
  // is stamped onto the outcome so the runs ledger records the run's
  // broker/mode.
  autonomousMarketScreen(payload?: {
    sector?: string;
    universe?: string;
    maxItems?: number;
    broadcast?: boolean;
    trigger?: JobRunTrigger;
    userLogin?: string;
    environment?: TradingMode;
    emailTo?: string;
    slackChannel?: string;
    webhookUrl?: string;
    pushToSlack?: boolean;
    filters?: import("../../../types").StockScreenerFilter;
    provider?: import("../../../trading").StockScreenProvider;
    stageChain?: import("../../../types").StageChainConfig;
    /** Issue #2373 (slice C): schedule kind + submission
     *  authorization, forwarded to the scheduled callback. */
    scheduleKind?: "one_off" | "recurring";
    authorizedAtSubmission?: boolean;
    /** Issue #5100 (F3 of #5094): the binding tuple stamped at
     *  creation; the fire-time guard re-validates it. */
    brokerId?: string;
    mode?: "live" | "paper";
    accountType?: string;
    accountId?: string;
  }, schedule?: { id?: unknown }): Promise<void>;
  // Consolidation C1 (issue #1201): extracted to ./orchestrator/scheduledCallbacks.ts (autonomousGoalScreen);
  // Issue #2964: recording wrapper, same pattern as autonomousMarketScreen.
  autonomousGoalScreen(payload?: {
    goalKind?: string;
    direction?: string;
    scenarioId?: string;
    symbols?: string[];
    assetClasses?: ("stocks" | "options")[];
    trigger?: "manual" | "scheduled";
    userLogin?: string;
    environment?: TradingMode;
    emailTo?: string;
    slackChannel?: string;
    pushToSlack?: boolean;
    /** Issue #2373 (slice C): schedule kind + submission
     *  authorization, forwarded to the scheduled callback. */
    scheduleKind?: "one_off" | "recurring";
    authorizedAtSubmission?: boolean;
    /** Issue #5100 (F3 of #5094): the binding tuple stamped at
     *  creation; the fire-time guard re-validates it. */
    brokerId?: string;
    mode?: "live" | "paper";
    accountType?: string;
    accountId?: string;
  }, schedule?: { id?: unknown }): Promise<void>;
  /**
   * Cloudflare Agents Scheduled Callback: Autonomous Options Intelligence
   * Runs cross-symbol options discovery and dispatches omnichannel push alerts
   *
   * Item 2: the dispatch moved here — waitForPendingTurn, the unowned
   * check, the binding guard, and the duplicate-minute-slot suppression
   * all run on this host. The service execution, the orchestrator-run
   * record, and the client broadcast stay on the orchestrator (the
   * execute RPC, with the resolved userLogin/environment riding the
   * payload).
   */
  autonomousOptionsAnalysis(payload?: AutonomousOptionsAnalysisOptions, schedule?: { id?: unknown }): Promise<void>;
  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (autonomousStrategyDiscovery);
  // Issue #2964: recording wrapper, same pattern as autonomousMarketScreen.
  autonomousStrategyDiscovery(payload?: AutonomousStrategyDiscoveryOptions, schedule?: { id?: unknown }): Promise<void>;
  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (collectIvHistory);
  // Issue #3788: records its own run — see the token-renewal wrapper above
  // (the #2964 carried gap for internal-only callbacks).
  collectIvHistory(payload?: { symbols?: string[]; environment?: TradingMode; userLogin?: string }, schedule?: { id?: unknown }): Promise<void>;
  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (expireStaleOrderDraft);
  // Issue #3788: records its own run — see the token-renewal wrapper above
  // (the #2964 carried gap for internal-only callbacks).
  expireStaleOrderDraft(payload: { orderId: string; userLogin?: string }, schedule?: { id?: unknown }): Promise<void>;
  // Issue #992: extracted to ./orchestrator/scheduledCallbacks.ts (sendScheduledReminder);
  // Issue #4186: records its own run — see the token-renewal wrapper above
  // (the #3394 carried gap — the NLQ-armed reminder callback).
  // The SDK fires this as method.call(this, payload, schedule), so the
  // schedule object arrives as the second argument and the wrapper records
  // the run against schedule.id (manual triggers resolve via the payload's
  // stamped scheduleId instead). The delegate reports no outcome, so a
  // completed invocation records success; a throw records failure and rethrows.
  sendScheduledReminder(payload: { reminderId: string; message: string; userLogin?: string }, schedule?: { id?: unknown }): Promise<void>;
  // Issue #992: extracted to ../supra/supraflo/core/asyncJobs.ts (executeAsyncJob);
  // Issue #3788: records its own run — see the token-renewal wrapper above
  // (the #2964 carried gap for internal-only callbacks). Every
  // invocation of this method is a firing (SDK schedule or manual
  // trigger route), so recording here cannot double-record: the
  // trigger route treats recorded callbacks as self-recording.
  executeAsyncJob(payload: AsyncJobPayload, schedule?: { id?: unknown }): Promise<void>;
  // Issue #3784: extracted to ../supra/supraflo/core/asyncJobs.ts
  // (sweepStaleAsyncJobs) — the scheduled callback that applies the
  // read path's reap + stuck alert to stale `running` rows without
  // a read. Armed from onStart beside the #618 ledger sweep.
  // Issue #3121 #4242: the method records its own run
  // (recordScheduleCallbackRun, the #3394 wrapper, mirroring the
  // ledger sweep) — before this slice, SDK firings of the sweep left
  // no per-run ledger record, so the home could not show its last
  // run. The sweep-result object maps to an outcome through
  // staleAsyncJobSweepOutcome (counts in detail); the wrapper's
  // schedule is the normalized record id, never the SDK alarm id.
  // Item 5: the sweep fans out to both sessions the scheduler knows
  // — this host's rows (feed jobs minted here) locally, and the
  // shared orchestrator's rows (followup jobs minted there) via the
  // execute RPC. Per-user sessions keep start-time recovery only
  // (their onStart legs stay — see the item-5 design note).
  sweepStaleAsyncJobs(payload?: unknown): Promise<{ examined: number; alerted: number; reaped: number }>;
  // Issue #618 (R4 follow-up): Cloudflare Agents Scheduled Callback
  // that closes stale research and screener task records (#615) for
  // this instance's user. Each ledger is swept in isolation so one
  // failure cannot block the other; swept tasks end escalated, never
  // auto-rerun.
  // Item 2: the execution (`sweepStaleLedgerTasksUnrecorded`) stays on
  // the orchestrator; the arming moves in item 3.
  sweepStaleLedgerTasks(payload?: { userLogin?: string }): Promise<{ userLogin: string | null; researchSwept: number; screenerSwept: number; researchPruned: number; screenerPruned: number }>;
  beforeTurn(
    ctx: ThinkTurnContext,
  ): Promise<ThinkTurnConfig | void>;
  onStepEnd(ctx: ThinkStepContext): Promise<void>;
  /** Run one pipeline job now and settle it; returns the outcome view. */
  runPipelineJob(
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
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  /**
   * Issue #6715 — start one feed operation in the configured
   * residency without awaiting its outcome. Queued HTTP
   * delivery calls this in the request/door path before the
   * async wrapper is submitted, so the run exists durably
   * before any executor can claim (and die holding) the
   * wrapper.
   */
  startFeedPipelineJobDispatch(
    jobId: string,
    opts?: {
      operation?: "run" | "resume" | "retry";
      userLogin?: string;
      trigger?: JobRunTrigger;
      provenance?: JobRunProvenance | null;
      runInputs?: Record<string, unknown>;
    },
  ): Promise<{ jobId: string; dispatchId: string; residency: string }>;
  /**
   * Issue #6715 — await one already-started feed dispatch's
   * outcome in its stamped residency. The queued-delivery
   * executor calls this through the route's outcome mode; it
   * never starts a second run.
   */
  awaitFeedPipelineJobDispatch(
    jobId: string,
    dispatchId: string,
    residency?: string,
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  /**
   * Issue #3121 #3310 — run one pipeline job stage now and settle
   * it; the scoped dispatch (scopePath = the stage's node path)
   * with the dispatching schedule id threaded, so the terminal run
   * record joins to the schedule and to the workflow instance.
   * Same door idiom as runPipelineJob: build control, ensure,
   * dispatch. The engine refuses a retired scope (fail-closed).
   */
  runPipelineStage(
    jobId: string,
    opts?: { nodePath?: string; userLogin?: string; scheduleId?: string; trigger?: JobRunTrigger },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  /**
   * Reconfigure one pipeline job (#3530 scheduling-config): the
   * patch merges into the stored raw config through the engine's
   * configureJob — the schedule route's write path. Same door
   * idiom as every RPC here: build control, ensure, dispatch.
   */
  configurePipelineJob(jobId: string, patch: unknown): Promise<JobDefinition>;
  /** Pause a running pipeline job (honored at the next step boundary). */
  pausePipelineJob(jobId: string): Promise<JobInstanceRecord>;
  /** Resume a paused pipeline job from its persisted checkpoint. */
  resumePipelineJob(
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  /** Cancel a pipeline job (terminal). */
  cancelPipelineJob(jobId: string): Promise<JobInstanceRecord>;
  /** Retry a pipeline job's last run as a new run. */
  retryPipelineJob(
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  /** The control plane's status view for one job. */
  getPipelineJobStatus(jobId: string): Promise<JobStatusView>;
  /**
   * Issue #4359 — the Workflow Runs stage read: one batch call for the
   * page's engine job ids. Same projection as getPipelineJobStatus
   * (control.getJobStages), never a second stage-read mechanism. An
   * unknown id is skipped, never invented into a stage list.
   */
  getPipelineRunStages(jobIds: string[]): Promise<Record<string, JobStagesRead>>;
  /**
   * Issue #4360 — persist one stage publication durably. The queue
   * consumer calls this once per `job.stage.*` envelope; the store's
   * dedup makes a re-delivery a no-op rather than a second row.
   */
  recordStageEvent(event: JobStageEventRecord): Promise<boolean>;
  /**
   * Issue #4362 — drive one stage of one stock (engine) run from the
   * stock surface: run / rerun / stop / resume / cancel, addressed by the
   * same stage vocabulary the status read uses (stage id, kind, or node
   * path). The engine's own control-plane methods do the work; an unknown
   * job or stage refuses by name with the stages that exist, and a
   * terminal stage refuses with its current state — never a silent no-op.
   */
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
  /** Issue #4360 — a run's recorded stage events, in recorded order. */
  listStageEvents(runId: string): Promise<JobStageEventRecord[]>;
  /**
   * Issue #4363 — set a job's execution mode for its NEXT run. The mode is
   * fixed at start, so a live run refuses by name with the next-run-only
   * rule; a terminal/idle job takes the new mode and the next dispatch uses
   * it (the definition is versioned, so the change is a new version).
   */
  setPipelineJobExecutionMode(
    jobId: string,
    mode: unknown,
  ): Promise<{ jobId: string; executionMode: Record<string, string>; appliedTo: "next-run" }>;
  /**
   * Issue #4366 — define an engine job from the externalized definition
   * spec. The spec is validated on load (the catalogue's own resolver),
   * so an invalid definition refuses here, before any schedule can point
   * at it. The resolved definition is versioned by the engine as usual.
   */
  definePipelineJobFromSpec(
    specId: string,
    jobId: string,
    opts?: {
      userLogin?: string;
      params?: Record<string, unknown>;
      /** Issue #4466 — per-stage values the flow collected, keyed by stage kind. */
      stageParams?: Record<string, Record<string, unknown>>;
      stageModes?: Record<string, Partial<import("../../../data/jobPipelinePorts").JobExecutionMode>>;
      /** Issue #4479 — per-stage cadence: minutes or a cron expression. */
      stageSchedules?: Record<string, { intervalMinutes?: number; cron?: string }>;
      /** Issue #4775 S1 — per-stage per-unit deadline, in milliseconds. */
      stageTimeouts?: Record<string, number>;
      /** Issue #4781 S2 — per-stage fan-out cap. */
      stageMaxParallel?: Record<string, number>;
      /** Issue #4781 S2 — per-stage retry bucket. */
      stageRetryBuckets?: Record<
        string,
        import("../../../workflows/stageRunnerPorts").StageRetryBucket
      >;
      /** Issue #4781 S2 — per-stage processing overrides (checkpoint interval; #6755 shard keys). */
      stageProcessing?: Record<string, { checkpointEverySteps?: number; shards?: string[] }>;
    },
  ): Promise<{ jobId: string; name: string; version: number; stages: number }>;
  /** Every pipeline job definition this host manages. */
  listPipelineJobs(): Promise<JobDefinition[]>;
  /** One feed job's merged surface status (dataset + pipeline). */
  getFeedJobSurfaceStatus(jobId: string): Promise<FeedJobSurfaceView>;
  /** Every feed job's merged surface status, in catalog order. */
  listFeedJobSurfaceStatuses(): Promise<FeedJobSurfaceView[]>;
  /** One enrich job's merged surface status (dataset + pipeline, #3536). */
  getEnrichJobSurfaceStatus(jobId: string): Promise<EnrichJobSurfaceView>;
  /** Every enrich job's merged surface status, in catalog order (#3536). */
  listEnrichJobSurfaceStatuses(): Promise<EnrichJobSurfaceView[]>;
  /** One analyze job's merged surface status (dataset + pipeline, #3537). */
  getAnalyzeJobSurfaceStatus(jobId: string): Promise<AnalyzeJobSurfaceView>;
  /** Every analyze job's merged surface status, in catalog order (#3537). */
  listAnalyzeJobSurfaceStatuses(): Promise<AnalyzeJobSurfaceView[]>;
  /** One generate job's merged surface status (dataset + pipeline, #3538). */
  getGenerateJobSurfaceStatus(jobId: string): Promise<GenerateJobSurfaceView>;
  /** Every generate job's merged surface status, in catalog order (#3538). */
  listGenerateJobSurfaceStatuses(): Promise<GenerateJobSurfaceView[]>;
  /** One deliver job's merged surface status (dataset + pipeline, #3539). */
  getDeliverJobSurfaceStatus(jobId: string): Promise<DeliverJobSurfaceView>;
  /** Every deliver job's merged surface status, in catalog order (#3539). */
  listDeliverJobSurfaceStatuses(): Promise<DeliverJobSurfaceView[]>;
  /** One pipeline chain's end-to-end surface status (#3540): per-stage states + the frontier, one query. */
  getPipelineChainSurfaceStatus(
    jobId: string,
  ): Promise<PipelineChainSurfaceView>;
  /** Every pipeline chain's end-to-end surface status, in catalog order (#3540). */
  listPipelineChainSurfaceStatuses(): Promise<PipelineChainSurfaceView[]>;
  /**
   * Run one pipeline chain end-to-end (#3540). The chain's
   * definition is refreshed from the stage jobs' stored
   * definitions first, so a stage reconfigured through the
   * control plane is what the chain runs.
   */
  runPipelineChain(
    jobId: string,
    opts?: { userLogin?: string; trigger?: JobRunTrigger },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  /** Resume a paused pipeline chain from its persisted checkpoint (#3540). */
  resumePipelineChain(
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  /** Retry a pipeline chain's last run as a new run (#3540). */
  retryPipelineChain(
    jobId: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  /** Stop (pause) one stage of a pipeline chain's run — resumable, never a failure (#3540). */
  stopPipelineChainStage(
    jobId: string,
    stage: string,
  ): Promise<JobInstanceRecord>;
  /** Resume the stopped stage of a pipeline chain's run from its checkpoint (#3540). */
  resumePipelineChainStage(
    jobId: string,
    stage: string,
    opts?: { userLogin?: string },
  ): Promise<{ jobId: string; runId: string; state: string; error?: string }>;
  /** Cancel one stage of a pipeline chain's run — terminal for that stage; its downstream never proceeds (#3540). */
  cancelPipelineChainStage(
    jobId: string,
    stage: string,
  ): Promise<JobInstanceRecord>;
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
  recordPipelineCompletion(note: PipelineCompletionNote): Promise<void>;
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
  fireCompletionSchedules(event: CompletionEvent): Promise<CompletionFiringResult>;
  /** Recorded pipeline completions, newest first. */
  listPipelineCompletions(
    jobId?: string,
  ): Promise<PipelineCompletionNote[]>;
  /** Dispatch a run as a JobPipelineWorkflow instance (ids-only payload). */
  startPipelineJobWorkflow(
    jobId: string,
    opts?: { trigger?: JobRunTrigger; scopePath?: string },
  ): Promise<{ instanceId: string }>;
  /**
   * Cron entrypoint, invoked by the Workers runtime on each
   * triggers.crons tick. Evaluates due goals and dispatches work.
   *
   * Issue #1391: production calls onCron() with 0 arguments across the
   * Durable Object RPC boundary; the agent reads this.env directly.
   * Passing the Worker Env across the DO RPC boundary throws DataCloneError
   * because binding objects cannot be serialized.
   *
   * For backwards compatibility with unit tests, onCron accepts either
   * onCron(), onCron(opts), or onCron(env, opts).
   */
  onCron(
    envOrOpts?: Env | ScheduledAgentCronOpts,
    maybeOpts?: ScheduledAgentCronOpts,
  ): Promise<ScheduleTick>;
  /**
   * Owner-removed built-in goal ids, in removal order. Issue #6935
   * slice 5 — the record lives once in the goal service (the D1
   * `deleted` rows). Issue #7320 slice 2 removed the legacy
   * `removedBuiltinGoals` KV list: no schedules data lives in the
   * DO anymore (alarms excepted), so there is no KV list to union.
   */
  listRemovedBuiltinGoalIds(): Promise<string[]>;
  /** List all scheduled goals. */
  listGoals(): Promise<ScheduledGoal[]>;
  /** Recent cron tick history, newest first. */
  getTickHistory(limit?: number): Promise<ScheduleTick[]>;
  /**
   * Issue #4234 (ADR 0030) — the heartbeat re-arm primitive: the
   * #618/#3788 ensure-pattern for the recurring `onCron` alarm.
   * Skip when an `onCron` schedule already exists; `scheduleEvery`
   * when absent; on force, cancel the existing `onCron` schedules
   * only (other callbacks are left alone) and re-create. The SDK's
   * `scheduleEvery` is itself idempotent, so calling this from
   * `onStart` is safe. Refuses a non-positive interval instead of
   * arming a broken alarm.
   * Issue #6861 slice 1 — the arm carries its source: the payload
   * is stamped with the system provenance for the heartbeat alarm
   * (kind `system`, job `onCron`, origin "heartbeat alarm"), so a
   * newly armed row never reads Unknown on the Schedules home. The
   * live row armed before this stamp keeps its empty payload; it
   * reads the same source through the `onCron` rule in
   * `resolveScheduleSource`, which names the callback's job.
   */
  ensureHeartbeatAlarm(
    intervalSeconds: number,
    opts?: { force?: boolean },
  ): Promise<{ armed: boolean; alreadyArmed: boolean }>;
  /**
   * Add a new scheduled goal. The operation must exist in the
   * orchestrate.ts catalog; the cron expression uses five fields with
   * lists, ranges, and steps in every field ("0 9 * * 1-5"). An
   * optional IANA timeZone reads the cron wall-clock in that zone;
   * without one the historical UTC behavior applies.
   *
   * Issue #6935 slice 5 — the validation, save, and lifecycle audit
   * live once in the goal service; this method only resolves the
   * agentic-loop gate (the owner-managed settings read through the
   * Orchestrator stub, which the Worker cannot do) and clears the
   * legacy KV removal entry on an explicit re-add of a removed
   * built-in goal. The lifecycle event is emitted by the service
   * through the D1 audit port, not by this method anymore.
   */
  addGoal(goal: {
    id: string;
    name: string;
    cron: string;
    operation: string;
    budgetCents: number;
    enabled?: boolean;
    executionMode?: "deterministic" | "agentic-loop";
    timeZone?: string;
    provenance?: unknown;
    /**
     * Issue #4235 — explicit owner opt-in to a sub-daily cadence
     * for this goal. Without it a sub-daily cron is refused (the
     * default is at most once per day); with it the opt-in is
     * recorded on the goal and the tick's per-tick guard applies.
     */
    subDailyOptIn?: boolean;
    /**
     * Issue #3121 S3 (#3312) — the acting principal for the
     * lifecycle audit event, threaded by the entry path (the
     * session login on the route path, the edge-authenticated
     * caller on the A2A path). Validated, never trusted raw: a
     * non-string actor is dropped, never recorded.
     */
    actor?: unknown;
  }): Promise<ScheduledGoal>;
  /**
   * Remove a scheduled goal by ID. Issue #6935 slice 5 — delegates
   * to the goal service (D1 tombstone + D1 lifecycle audit); only an
   * actual removal is a lifecycle event, a miss is a state answer.
   */
  removeGoal(id: string, actor?: string | null): Promise<boolean>;
  /** Enable or disable a goal by ID. Issue #6935 slice 5 — delegates to the goal service. */
  setGoalEnabled(
    id: string,
    enabled: boolean,
    actor?: string | null,
  ): Promise<boolean>;
  /**
   * Issue #2223 (final slice): A2A door, cfpay signature — the edge
   * dispatcher (src/a2a) resolves the "scheduled" name to this
   * class on the LIVE "default" instance (never the bare name: a
   * virgin instance would seed the built-in goals config and serve
   * plausible-looking wrong state) and calls this with the parsed
   * body + origin (a Request cannot cross the DO RPC boundary).
   * Thin delegation to the dispatch module (./scheduledA2aDispatch);
   * the bound methods are injected here because they are
   * class-bound. Returns the collected { text, data } outcome.
   */
  handleA2A(
    body: unknown,
    origin: string,
    attribution?: { caller?: string } | null,
  ): Promise<ScheduledA2AOutcome>;
  /** List all synthesized schedule/job records (pending + approved). */
  listSynthesizedSchedules(): Promise<SynthesizedSchedule[]>;
  /**
   * Synthesize a schedule/job record from a compiled chain. Always
   * pending (see src/agentic/jobSynthesis.ts — the confirmation
   * gate); duplicate ids are rejected.
   */
  synthesizeSchedule(
    chain: CompiledChain,
    opts: { cron?: string | null; id?: string; timeZone?: string },
  ): Promise<SynthesizedSchedule>;
  /**
   * Issue #1651 (slice 1): operator/maintenance reconciliation
   * of the chain/schedule projection against current DO state.
   * This method is a thin delegating wrapper: it supplies this
   * agent's own synthesized records and the agent provenance, and
   * the Worker-side service (src/services/privacyReconcileService.ts)
   * runs the reconcile. The route path (POST /api/chains/reconcile)
   * calls the service directly over the D1 source home instead —
   * issue #6935 (slice 6, D7). Called deliberately by an operator
   * (via the admin-gated route), never on boot, deploy, or tick.
   * Returns the report so the operator sees exactly what changed.
   * The route threads the operator's login as `actor` for the
   * audit row (issue #2426); a caller that supplies none is
   * recorded under SCHEDULED_AGENT_AUDIT_ACTOR.
   */
  reconcileChainScheduleProjection(
    tenantId?: string,
    actor?: string,
  ): Promise<ReconcileReport>;
  /**
   * Approve one synthesized record (pending → approved). The ONLY
   * transition to live; unknown ids throw; re-approving is a no-op.
   */
  approveSynthesizedSchedule(
    id: string,
  ): Promise<SynthesizedSchedule>;
  /**
   * Kill one synthesized record (pending/approved → killed). Phase 6
   * (#1468): killed is terminal and the record never fires
   * (`shouldFireSynthesized` fires ONLY approved records); killing
   * removes nothing, so killed schedules stay enumerable via
   * `listSynthesizedSchedules` and auditable. Unknown ids throw;
   * re-killing is a no-op.
   */
  killSynthesizedSchedule(
    id: string,
  ): Promise<SynthesizedSchedule>;
  /**
   * Issue #1517 (Lane 1): materialize ONE approved recurring record
   * as a goals-list entry. The ONLY transition from synthesized
   * record to schedulable goal: approval alone creates nothing (see
   * above), and this method refuses pending, killed, and one-shot
   * records via `materializeSynthesizedRecord`. Idempotent: a
   * goal already materialized for this id is returned unchanged,
   * never duplicated; a goal id already used by a non-chain goal
   * throws. Materializing creates no job, no async-job row, and no
   * shard job — the goal fires later, through the governed `onCron`
   * branch, when its cron is due.
   */
  materializeSynthesizedSchedule(
    id: string,
  ): Promise<ScheduledGoal>;
  /**
   * Issue #1517 (Lane 1) + #1523 (Lane 2): fire ONE one-shot
   * synthesized record directly. Recurring records are refused
   * here — they must materialize first and fire via `onCron`, so
   * there is exactly one firing path per kind. The governed
   * decision runs before the PaymentsAgent budget check and
   * before any job descriptor is created; a blocked or
   * budget-rejected firing consumes nothing and leaves `firedAt`
   * unset, so it can be retried. With a supplied leg executor,
   * legs run after the budget check and before the descriptor —
   * an executor failure likewise consumes nothing. A successful
   * firing consumes the record (`firedAt` set) and returns the
   * job descriptor id plus the run result.
   */
  fireSynthesizedSchedule(
    id: string,
    opts?: {
      halted?: boolean;
      sql?: any;
      haltReader?: HaltReader;
      tenantId?: string;
      chainExecutor?: (step: CompiledChainStep) => Promise<unknown>;
    },
  ): Promise<{
    fired: boolean;
    reason: string;
    jobId?: string;
    record: SynthesizedSchedule;
    execution?: ChainRunResult;
  }>;
  /**
   * Manually trigger evaluation of a single goal.
   *
   * Issue #1391:
   * 1. env is optional over the DO RPC boundary; if omitted, reads this.env.
   * 2. Evaluates the goal even if it is currently disabled (e.g. daily-social-post
   *    shipped disabled by default). It temporarily enables the goal in storage
   *    for this firing, and restores its original enabled state afterwards so
   *    that the daily recurring schedule remains disabled.
   */
  triggerGoal(
    id: string,
    env?: Env,
    actor?: string | null,
  ): Promise<ScheduleTick>;
  /**
   * Issue #3121 (SupraTik phase 1, item 7) — the full-shape agent
   * schedule executor deps, built on this host via the shared
   * builder (./orchestrator/agentScheduleExecutor): the sdk +
   * stages adapters arm on this host's SDK scheduler, and the goal
   * ops are direct local calls (goalScheduleAdapter above), not
   * door RPCs. This is the NLQ executor's capability when NLQ
   * execution runs on this host (async jobs use the ctx ports
   * instead). Distinct from agentScheduleExecutorDeps() (the
   * goals-only deps the loop tool uses); unifying the two is a
   * D5 follow-up.
   */
  agentScheduleExecutorDepsForDo(): AgentScheduleExecutorDeps;
  /** List pending goal approvals (the queue the approval UI reads, #4142). */
  listPendingGoalApprovals(): Promise<PendingScheduleApproval[]>;
  /**
   * Decide a pending goal approval. Approve arms the recorded goal
   * definition through the capability under the original requester's
   * principal (the approver is PDP-checked for action:approve on the
   * route before this is called); reject arms nothing. The state
   * machine is enforced here (pending → decided, once). A failed
   * arming throws and leaves the approval pending, so the approver
   * can retry once the cause is fixed.
   */
  approvePendingGoalApproval(
    id: string,
    decidedBy: string,
  ): Promise<{
    approval: PendingScheduleApproval;
    scheduleId?: string;
    continuation?: ScheduleTick;
  }>;
  /** Reject a pending goal approval; arms nothing. */
  rejectPendingGoalApproval(id: string, decidedBy: string): Promise<PendingScheduleApproval>;
}

/**
 * The formerly-private helper surface the services call through
 * the runtime facade. Names and signatures are the original
 * class privates, verbatim; they are not RPC contract.
 */
export interface ScheduledAgentInternalSurface {
  unifiedScheduleStore(): Promise<ScheduleStore>;
  ledgerPost(): ((req: Request) => Promise<Response>) | null;
  getGoals(): Promise<ScheduledGoal[]>;
  loadGoalRecords(): Promise<{
    goals: ScheduledGoal[];
    records: UnifiedScheduleRecord[];
  }>;
  saveGoals(
    goals: ScheduledGoal[],
    existing?: UnifiedScheduleRecord[],
  ): Promise<void>;
  goalService(
    agenticLoopGate?: AgentScheduleLoopSettingsResolution | null,
  ): Promise<GoalScheduleService>;
  jobRunRecordCap(): number;
  tickHistoryStore(): D1ScheduleTickHistoryAdapter;
  approvalsStore(): PendingScheduleApprovalPort;
  recordTick(tick: ScheduleTick): Promise<void>;
  getJobRuns(): Promise<JobRunRecord[]>;
  recordJobRun(
    record: Omit<JobRunRecord, "system">,
    onRecordFailure?: (failure: ScheduleCallbackRecordFailure) => void,
  ): Promise<boolean>;
  runScheduleWatchdog(
    now: Date,
    goals: ScheduledGoal[],
    opts?: ScheduledAgentCronOpts,
  ): Promise<{ examined: number; missed: number; errors: string[] }>;
  pipelineContext(): ScheduledTasksPipelineDeps;
  feedEnvStrings(): Record<string, string>;
  isFeedPipelineJob(jobId: string): boolean;
  schedulesRouteContext(): SchedulesRouteDeps;
  scheduleMaintenanceContext(): ScheduleMaintenanceDeps;
  scheduleWatchdogContext(): Promise<ScheduleWatchdogDeps>;
  readSettingRaw(key: string): string | null;
  scheduledTasksObserveContext(): ScheduledTasksObserveDeps;
  scheduledTasksCopilotContext(): ScheduledTasksCopilotDeps;
  executeCopilotCycleDirect(
    args: CopilotCycleExecutionArgs,
  ): Promise<ScheduledCallbackOutcome>;
  executeCopilotCycleOnOrchestrator(
    args: CopilotCycleExecutionArgs,
  ): Promise<ScheduledCallbackOutcome>;
  asyncJobsContext(): AsyncJobsDeps;
  submitAsyncJob(
    job: AsyncJobSubmission,
  ): Promise<{ jobId: string; status: "queued"; statusUrl: string }>;
  recoverQueuedAsyncJobs(): Promise<void>;
  recoverStaleRunningAsyncJobs(): Promise<{ examined: number; failed: number }>;
  audit(type: string, agent: string, payload: Record<string, unknown>): void;
  sessionKey(): string;
  ensureScheduleTables(): Promise<void>;
  getOrm(): DatabaseORM;
  writeSetting(key: string, value: string): void;
  budgetCheckPort(): BudgetCheckPort;
  directScheduledCallbacksDeps(): ScheduledCallbacksDeps;
  getResearchAgent(userLogin?: string): ResearchAgent | null;
  reportDispatchContext(): ReportDispatchDeps;
  sendReportEmail(
    recipient: string,
    title: string,
    fileName: string,
    attachmentBase64: string,
    userLogin: string,
  ): Promise<boolean>;
  sendReportWebhook(
    title: string,
    query: string,
    sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>,
    userLogin: string,
  ): Promise<{ success: boolean; status?: number; error?: string; notConfigured?: boolean }>;
  getReportDispatchHitl(): Promise<boolean>;
  createReportConfirmation(
    kind: "email" | "webhook",
    payloadJson: string,
    reportId?: string | null,
    createdBy?: string | null,
  ): string | Promise<string>;
  researchPublishContext(): ResearchPublishDeps;
  runResearchAndPublish(
    trigger: "manual" | "scheduled",
    userLogin?: string,
    selection?: unknown,
  ): Promise<{
    success: boolean;
    error?: string;
    reportId?: string | null;
    created?: boolean;
    emailed?: boolean;
    report?: unknown;
    taskId?: string | null;
    executionPath?: unknown;
  }>;
  autopilotContext(): AutopilotDeps;
  getAutopilotState(): Promise<{ running: boolean }>;
  incrementAutopilotOrdersToday(): Promise<void>;
  directResearchRunDeps(): ResearchScheduleRunDeps;
  getScreenerExecutionContext(): Promise<ScreenerExecutionContext | undefined>;
  removeUnownedBaselineSchedules(): Promise<void>;
  scheduleBindingGuardDeps(): ScheduleBindingGuardDeps;
  executeScheduleCallbackOnOrchestrator(
    callback: string,
    payload?: unknown,
  ): Promise<ScheduleCallbackExecutionResult>;
  delegateScheduleExecutionToOrchestrator(request: Request): Promise<Response>;
  runAlarmTickWork(userLogin: string): Promise<void>;
  postScheduleAuditEvent(event: {
    type: string;
    agent: string;
    payload: Record<string, unknown>;
  }): Promise<void>;
  auditGoalLifecycle(
    event: GoalScheduleAuditEvent,
    goalId: string,
    extra?: {
      operation?: string;
      enabled?: boolean;
      /** Issue #3788: the missed-fire finding's expected tick (ISO). */
      expectedTick?: string;
      /** Issue #3788: the goal's last run (ISO), or null when never. */
      lastRun?: string | null;
      /** Issue #3788: the finding code (missed_fire / invalid_cron). */
      code?: string;
    },
    actor?: string | null,
  ): Promise<void>;
  getSynthesized(): Promise<SynthesizedSchedule[]>;
  saveSynthesized(
    records: SynthesizedSchedule[],
  ): Promise<void>;
  projectSynthesized(
    record: SynthesizedSchedule,
    transition: ChainScheduleTransition,
  ): Promise<void>;
  executeChainForRecord(
    chain: CompiledChain,
    chainExecutor: (step: CompiledChainStep) => Promise<unknown>,
    project?: { chainId: string; tenantId: string; writer: string },
  ): Promise<ChainRunResult>;
  getAgentScheduleLoopSettingsForLogin(
    login: string,
  ): Promise<AgentScheduleLoopSettingsResolution>;
  hasPendingAgenticLoopApproval(scheduleId: string): Promise<boolean>;
  withAgenticLoopTurn<T>(work: () => Promise<T>): Promise<T>;
  requestAgenticLoopContinuationApproval(
    goal: ScheduledGoal,
    active: ActiveAgenticLoop,
  ): Promise<string>;
  runBoundedAgenticLoop(
    goal: ScheduledGoal,
  ): Promise<AgenticLoopRunOutcome>;
  nlqPortsContext(): NlqPortsDeps;
  nlqSchedulingPort(): NLQSchedulingPort;
  nlqStockScreenPort(): NLQStockScreenPort;
  getScreenerDoors(userLogin?: string): ScreenerDoors;
  goalScheduleAdapter(): AgentGoalScheduleAdapter;
  agentScheduleExecutorDeps(): AgentScheduleExecutorDeps;
}

/**
 * The runtime the extracted services execute against: the host
 * port, the shared isolate state, and every service method
 * (public and formerly-private) resolved through one facade, so
 * internal calls honour instance overrides exactly as class
 * method dispatch did. The facade is built in adapters/doHost.ts.
 * Scheduler delegates and base-class surface (broadcast,
 * keepAliveWhile) resolve through the same facade.
 */
export interface ScheduledAgentRuntime
  extends ScheduledAgentServiceSurface,
    ScheduledAgentInternalSurface {
  readonly host: ScheduledAgentHostPort;
  readonly state: ScheduledAgentHostState;
  schedule: ScheduledAgentHostPort["schedule"];
  scheduleEvery: ScheduledAgentHostPort["scheduleEvery"];
  listSchedules: ScheduledAgentHostPort["listSchedules"];
  getScheduleById: ScheduledAgentHostPort["getScheduleById"];
  cancelSchedule: ScheduledAgentHostPort["cancelSchedule"];
  [method: string]: any;
}
