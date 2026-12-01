/**
 * Issue #2693 (#2494 Think adoption, screener slice 1): observe-only
 * adoption of Think's code-declared scheduled tasks
 * (getScheduledTasks) for the options strategy-scan baseline —
 * extracted from OrchestratorAgent (src/agents/orchestrator.ts) in
 * the #992 pattern. The class owns storage and audit; this module
 * owns the declaration and the occurrence recording, through the
 * explicit context below.
 *
 * OBSERVE ONLY. The declared task's handler records each occurrence
 * and NEVER dispatches the scan: the existing "35 * * * *" Agents
 * SDK cron row (STRATEGY_SCAN_CRON, armed by
 * scheduleMaintenance.ts) keeps firing autonomousOptionsAnalysis
 * exactly as today. Think's interval grammar cannot express the
 * :35 cron and the SDK typings do not specify an interval task's
 * firing phase, so this slice collects the production evidence
 * (observed phase + cadence stability) for the follow-up
 * dispatch-flip decision — a separate owner decision, not part of
 * this slice.
 *
 * The declaration is gated on the instance's stored screener
 * execution context: the per-login instances that hold the baseline
 * SDK row are exactly the instances holding that context, and
 * context-less instances declare nothing.
 */

import type { AgentContext } from "agents";
import type { AgentName, Env } from "../../types";
import { createD1UnifiedSchedulePorts } from "../../data/createUnifiedSchedulePorts";
import {
  filterUndeclaredTasks,
  seedDeclaredTaskRecords,
} from "../../services/unifiedScheduleManagement";
import type {
  ThinkScheduledTaskContext,
  ThinkScheduledTasks,
} from "../../actors/thinkAdapter";
import type { ScreenerExecutionContext } from "./scheduleMaintenance";
import type { UniversalEnvContext } from "../../config/environment";

/** The one code-declared task this slice arms (observe-only). */
export const STRATEGY_SCAN_OBSERVE_TASK_ID = "options-strategy-scan-observe";
/**
 * Think's interval grammar has no cron form; "every 1 hour" is the
 * closest declaration to the baseline's hourly cadence. Its firing
 * phase is anchored at reconcile time and is NOT :35 — the phase is
 * what the occurrence ledger below exists to observe.
 */
export const STRATEGY_SCAN_OBSERVE_SCHEDULE = "every 1 hour" as const;
/** DO-storage key for the capped occurrence ledger. */
export const STRATEGY_SCAN_OBSERVE_LEDGER_KEY = "screener:strategy-scan-observe:occurrences";
/** Ledger cap — the ScheduledAgent tickHistory pattern (newest 50). */
export const STRATEGY_SCAN_OBSERVE_LEDGER_CAP = 50;

/** One recorded firing of the observe task. */
export interface StrategyScanObserveOccurrence {
  taskId: string;
  scheduledFor: number;
  occurrenceKey: string;
  idempotencyKey: string;
  /** Minute of the hour (UTC) the occurrence was scheduled for. */
  phaseMinuteUtc: number;
  recordedAt: string;
}

/**
 * Ports the observe functions receive from the class. Storage and
 * audit ownership stay in OrchestratorAgent; these are bound views
 * of the class's own members. There is deliberately NO dispatch
 * port: the handler cannot invoke the scan through this context.
 */
export interface ScheduledTasksObserveDeps {
  agentCtx: AgentContext;
  /** Issue #6503 — the Worker env, so the declaration filter reads
   *  the D1 schedule store (AGENT_DB). Absent on hosts without a
   *  binding; the filter then declares as before. */
  env?: Env;
  getScreenerExecutionContext: () => Promise<ScreenerExecutionContext | undefined>;
  audit: (type: string, agent: AgentName | "judge" | "nlq" | "orchestrator", payload: Record<string, unknown>) => void;
}

/**
 * Record one firing of the observe task: append to the capped
 * DO-storage ledger (newest first) and emit the audit record
 * carrying the occurrence's identity fields + firing phase.
 * Best-effort by design — the handler must never throw (a thrown
 * handler invites engine retries that would double-record), and the
 * class's audit() already swallows its own failures.
 */
export async function recordStrategyScanObserveOccurrence(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksObserveDeps,
  taskCtx: ThinkScheduledTaskContext,
): Promise<void> {
  void execution;
  void universal;
  const occurrence: StrategyScanObserveOccurrence = {
    taskId: taskCtx.taskId,
    scheduledFor: taskCtx.scheduledFor,
    occurrenceKey: taskCtx.occurrenceKey,
    idempotencyKey: taskCtx.idempotencyKey,
    phaseMinuteUtc: new Date(taskCtx.scheduledFor).getUTCMinutes(),
    recordedAt: new Date().toISOString(),
  };
  const storage = deps.agentCtx?.storage;
  if (storage && typeof storage.get === "function" && typeof storage.put === "function") {
    try {
      const existing =
        (await storage.get<StrategyScanObserveOccurrence[]>(STRATEGY_SCAN_OBSERVE_LEDGER_KEY)) ?? [];
      await storage.put(STRATEGY_SCAN_OBSERVE_LEDGER_KEY, [occurrence, ...existing].slice(0, STRATEGY_SCAN_OBSERVE_LEDGER_CAP));
    } catch {
      // Ledger write failed: fall through to the audit record,
      // which is the second evidence surface for the same firing.
    }
  }
  const executionContext = await deps.getScreenerExecutionContext().catch(() => undefined);
  deps.audit("schedule.observe_occurrence", "orchestrator", {
    taskId: occurrence.taskId,
    scheduledFor: occurrence.scheduledFor,
    occurrenceKey: occurrence.occurrenceKey,
    idempotencyKey: occurrence.idempotencyKey,
    phaseMinuteUtc: occurrence.phaseMinuteUtc,
    userLogin: executionContext?.userLogin,
  });
}

/**
 * The getScheduledTasks() declaration for OrchestratorAgent:
 * exactly one observe-only task, and only on instances holding a
 * screener execution context. Re-declaring is a no-op shape-wise
 * (Think reconciles by task id + schedule hash), so repeated
 * startup reconciliation changes nothing.
 */
export async function declareStrategyScanObserveTasks(
  // #6983: the composed pair leads every handler signature (see recordStrategyScanObserveOccurrence).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksObserveDeps,
): Promise<ThinkScheduledTasks> {
  void execution;
  void universal;
  const executionContext = await deps.getScreenerExecutionContext();
  if (!executionContext?.userLogin) return {};
  const tasks: ThinkScheduledTasks = {
    [STRATEGY_SCAN_OBSERVE_TASK_ID]: {
      schedule: STRATEGY_SCAN_OBSERVE_SCHEDULE,
      handler: async (taskCtx: ThinkScheduledTaskContext): Promise<void> => {
        await recordStrategyScanObserveOccurrence(execution, universal, deps, taskCtx);
      },
    },
  };
  // Issue #4351 — a declared task the user paused or deleted is NOT declared:
  // Think cancels the schedule of a task it no longer sees, and never re-arms
  // it, so the user's decision survives every restart. No store
  // (AGENT_DB unbound — issue #6503, D1 only) declares as before.
  // Issue #6503 (step 11) — the declaration seeds exactly one stored
  // D1 row first (id = task id, active): the stored row, not the
  // declaration, is the source of truth for firing afterwards. The
  // seed never overwrites an existing row, so a paused row stays
  // paused and a deleted tombstone stays deleted across reconciles.
  const d1 = deps.env?.AGENT_DB;
  if (!d1) return tasks;
  const { unifiedSchedules } = createD1UnifiedSchedulePorts({ d1 });
  await seedDeclaredTaskRecords(
    unifiedSchedules,
    [
      {
        taskId: STRATEGY_SCAN_OBSERVE_TASK_ID,
        schedule: STRATEGY_SCAN_OBSERVE_SCHEDULE,
        ownerLogin: executionContext.userLogin,
      },
    ],
    new Date().toISOString(),
  );
  return filterUndeclaredTasks(unifiedSchedules, tasks);
}
