// superseded-by: src/supra/suprares/core/strategyScanObserve.ts (one-home extraction #7614); zero callers, archived proof-based.
/**
 * Issue #2693 (#2494 Think adoption, screener slice 1): observe-only
 * adoption of Think's code-declared scheduled tasks
 * (getScheduledTasks) for the options strategy-scan baseline.
 *
 * Ownership split (#7406): this product module owns WHAT is
 * declared — the strategy-scan task, its schedule, and the
 * screener execution-context gate. SupraTik owns WHEN — declared
 * task seeding/filtering and occurrence recording live in
 * src/supra/supratik/core/declaredTaskObserve.ts.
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
 */

import type { AgentContext } from "agents";
import type { AgentName, Env } from "../../types";
import {
  recordDeclaredTaskObserveOccurrence,
  seedAndFilterDeclaredTasks,
  type DeclaredTaskObserveOccurrence,
} from "../../supra/supratik/core/declaredTaskObserve";
import type { ThinkScheduledTaskContext, ThinkScheduledTasks } from "../../actors/thinkAdapter";
import type { ScreenerExecutionContext } from "./scheduleMaintenance";
import type { UniversalEnvContext } from "../../config/environment";

/** The one code-declared task this slice arms (observe-only). */
export const STRATEGY_SCAN_OBSERVE_TASK_ID = "options-strategy-scan-observe";
/**
 * Think's interval grammar has no cron form; "every 1 hour" is the
 * closest declaration to the baseline's hourly cadence. Its firing
 * phase is anchored at reconcile time and is NOT :35 — the phase is
 * what the occurrence ledger exists to observe.
 */
export const STRATEGY_SCAN_OBSERVE_SCHEDULE = "every 1 hour" as const;
/** DO-storage key for the capped occurrence ledger. */
export const STRATEGY_SCAN_OBSERVE_LEDGER_KEY = "screener:strategy-scan-observe:occurrences";
/** Ledger cap — the ScheduledAgent tickHistory pattern (newest 50). */
export const STRATEGY_SCAN_OBSERVE_LEDGER_CAP = 50;

/** One recorded firing of the observe task. */
export type StrategyScanObserveOccurrence = DeclaredTaskObserveOccurrence;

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
  audit: (
    type: string,
    agent: AgentName | "judge" | "nlq" | "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
}

/**
 * Record one firing of the observe task via SupraTik, then emit
 * the product audit record carrying the occurrence's identity
 * fields + firing phase. Best-effort — never throws.
 */
export async function recordStrategyScanObserveOccurrence(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksObserveDeps,
  taskCtx: ThinkScheduledTaskContext,
): Promise<void> {
  void execution;
  void universal;
  const occurrence = await recordDeclaredTaskObserveOccurrence(
    deps.agentCtx,
    STRATEGY_SCAN_OBSERVE_LEDGER_KEY,
    STRATEGY_SCAN_OBSERVE_LEDGER_CAP,
    taskCtx,
  );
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
 * screener execution context. SupraTik seeds the stored row and
 * filters paused/deleted tasks (#4351/#6503).
 */
export async function declareStrategyScanObserveTasks(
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
  return seedAndFilterDeclaredTasks(deps.env?.AGENT_DB, tasks, [
    {
      taskId: STRATEGY_SCAN_OBSERVE_TASK_ID,
      schedule: STRATEGY_SCAN_OBSERVE_SCHEDULE,
      ownerLogin: executionContext.userLogin,
    },
  ]);
}
