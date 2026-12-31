/**
 * SupraTik-owned schedule-callback contract types (#7406 slice C).
 *
 * Split from `src/supra/supratik/core/scheduledCallbackHandlers.ts`: the
 * callback outcome/broker contract and the host dispatch stub
 * shapes are SupraTik's (it decides when a callback fires, records
 * the outcome, and owns the dispatch channel), while the callback
 * bodies themselves are riders that stay with their owners
 * (screener, broker, workflow) in the orchestrator folder. The
 * rider file imports these types; it no longer defines them.
 */
import type { JobRunOutcome   } from "@supra/flo/data/ports/jobRunRecordPorts";
import type { EffectiveModeSource } from "../../../services/scheduledEffectiveMode";
import type { ScheduleWatchdogSweepResult } from "./scheduleWatchdog";

/**
 * Issue #2964 — the outcome a scheduled callback reports to its
 * recording wrapper. The callbacks deliberately never throw for a
 * failed or skipped run (platform callback retry is not used for
 * scheduled jobs — see the failure contract on
 * ScheduledTasksService), so a throw-based record would mark every
 * failed screen as a success. The outcome object carries the truth
 * instead: success with a descriptor (+ artifact refs), failure
 * with error text, skipped with its reason. The orchestrator
 * methods stay Promise<void> — they record, then discard.
 */
export interface ScheduledCallbackOutcome {
  outcome: JobRunOutcome;
  detail?: string;
  descriptor?: string;
  error?: string;
  artifactRefs?: string[];
  // Issue #6301 — the resolved binding the run executed under, so the
  // runs ledger records the broker/mode instead of reading "—". The
  // fire-time guard stamps these on the outcome (resolved from the
  // one defaults home when the payload is blank); the recording
  // wrapper copies them onto the record, winning over the payload
  // stamp when present.
  brokerId?: string;
  mode?: "live" | "paper";
  modeSource?: EffectiveModeSource;
}

/**
 * Issue #6301 — the resolved binding a callback outcome carries for
 * the ledger: the broker + mode the run executed under, with the
 * resolver leg that produced the mode when known.
 */
export interface ScheduledCallbackBroker {
  brokerId: string;
  mode: "live" | "paper";
  modeSource?: EffectiveModeSource;
}

/**
 * Issue #3121 (SupraTik phase 1, item 2) — the schedule-callback RPC
 * surface between the two schedule hosts.
 *
 * The dispatch (methods + recording) lives on ScheduledAgent; the
 * domain execution stays on the orchestrator until the goals
 * conversion / R2 dispatch relocates it. The two stubs below are the
 * typed channels for that split — both go through the internal stub
 * channel (`actorGateway.stub`, the same pattern as the retention
 * fetch and `ledgerPost`), not the control-plane door in meshDoors
 * (the callbacks are not control-plane operations):
 *
 * - `ScheduledAgentScheduleCallbackStub` — the 15 callback methods as
 *   they now live on ScheduledAgent. The orchestrator's methods are
 *   @deprecated shims forwarding through this stub (superseded by the ScheduledAgent callback methods), so an alarm armed
 *   on a per-user orchestrator instance keeps firing until item 3
 *   retires the old alarms.
 * - `OrchestratorScheduleExecutionStub` — the one non-recording
 *   execution entry point on the shared orchestrator instance.
 *   ScheduledAgent's methods record the run, then RPC the execution
 *   here. The envelope carries the outcome for the recording wrapper
 *   and, for the sweeps, the result object the method returns.
 */
export interface ScheduledAgentScheduleCallbackStub {
  runPipelineJobSchedule(payload: unknown, schedule?: { id?: unknown }): Promise<void>;
  runResearchSchedule(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  retention(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  runWorkflowStage(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  autoRenewETradeTokens(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  autonomousMarketScreen(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  autonomousGoalScreen(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  autonomousOptionsAnalysis(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  autonomousStrategyDiscovery(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  collectIvHistory(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  expireStaleOrderDraft(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  sendScheduledReminder(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  executeAsyncJob(payload?: unknown, schedule?: { id?: unknown }): Promise<void>;
  sweepStaleLedgerTasks(payload?: unknown): Promise<{
    userLogin: string | null;
    researchSwept: number;
    screenerSwept: number;
    researchPruned: number;
    screenerPruned: number;
  }>;
  sweepStaleAsyncJobs(
    payload?: unknown,
  ): Promise<{ examined: number; alerted: number; reaped: number }>;
}

export interface ScheduleCallbackExecutionResult {
  outcome: ScheduledCallbackOutcome | void;
  /** The sweeps' result object, for the method to return to its caller. */
  result?: unknown;
}

export interface OrchestratorScheduleExecutionStub {
  executeScheduleCallback(
    callback: string,
    payload?: unknown,
  ): Promise<ScheduleCallbackExecutionResult>;
}

/**
 * Issue #3121 (SupraTik phase 1, item 3) — the missed-schedule
 * watchdog as it now lives on ScheduledAgent. NOT a recorded
 * callback (it returns its sweep result directly); the
 * orchestrator's method is a @deprecated shim forwarding through
 * this stub (superseded by ScheduledAgent.watchdogMissedSchedules), so an old watchdog alarm keeps sweeping until the
 * item-3 retirement cancels it.
 */
export interface ScheduledAgentWatchdogStub {
  watchdogMissedSchedules(): Promise<ScheduleWatchdogSweepResult>;
}
