/** One-home extraction #7614: scheduledTasksCopilot -> src/supra/suprares/core/stockCopilotCycle (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { ThinkScheduledTaskContext, ThinkScheduledTasks } from "../../../actors/thinkAdapter";
import type { ScreenerExecutionContext } from "./screenerBaselineBinding";
import { isStockCopilotPaperEnabled } from "../../../services/stockCopilot";
import { resolveCopilotCadence } from "../../../services/stockCopilotCadence";
import {
  classifyCopilotNonDeclaration,
  copilotCycleErrorCode,
} from "../../../services/scheduleWatchdog";
import { createD1UnifiedSchedulePorts } from "@supra/tik/callbacks";
import {
  filterUndeclaredTasks,
  seedDeclaredTaskRecords,
} from "../../../services/unifiedScheduleManagement";
import type { UniversalEnvContext } from "../../../config/environment";
import {
  STOCK_COPILOT_TASK_ID,
  CopilotProbeStorage,
  recordCopilotCycleFiringAttempt,
  emitCopilotNotDeclared,
} from "./stockCopilotCyclePart1";
import type { ScheduledTasksCopilotDeps } from "./stockCopilotCyclePart1";
import { runStockCopilotCycleForInstance } from "./stockCopilotCyclePart3";
/**
 * The getScheduledTasks() contribution for OrchestratorAgent: exactly
 * one copilot cycle task, and only on flag-enabled instances holding
 * a login context. Re-declaring is a no-op shape-wise (Think
 * reconciles by task id + schedule hash).
 */
export async function declareStockCopilotTasks(
  // #6983: the composed pair leads every handler signature (see emitCopilotNotDeclared).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksCopilotDeps,
): Promise<ThinkScheduledTasks> {
  void execution;
  void universal;
  // Issue #3788: every non-declaration path emits an auditable signal
  // with its cause class, so "copilot never ran" is distinguishable
  // from "copilot ran and did nothing". The signal is deduped on
  // change of cause class (or 24h) so declaration reconciliation
  // never spams audit.
  if (!isStockCopilotPaperEnabled(deps.env)) {
    await emitCopilotNotDeclared(execution, universal, deps, "flag_off");
    return {};
  }
  let executionContext: ScreenerExecutionContext | undefined;
  let contextError = false;
  try {
    executionContext = await deps.getScreenerExecutionContext();
  } catch {
    contextError = true;
  }
  const cause = classifyCopilotNonDeclaration({
    flagEnabled: true,
    contextError,
    hasLogin: Boolean(executionContext?.userLogin),
  });
  if (cause) {
    await emitCopilotNotDeclared(execution, universal, deps, cause);
    return {};
  }
  if (!executionContext?.userLogin) {
    // Unreachable in practice: the classifier returns
    // "no_login_context" for this case and we returned above. Kept
    // as a type-level guard so the handler below receives a defined
    // context with a login.
    return {};
  }
  const cadence = await resolveCopilotCadence({
    env: deps.env,
    readSettingRaw: deps.readSettingRaw,
  });
  const tasks: ThinkScheduledTasks = {
    [STOCK_COPILOT_TASK_ID]: {
      schedule: cadence.effective as any,
      handler: async (taskCtx: ThinkScheduledTaskContext): Promise<void> => {
        // Issue #4001 (follow-up): the dispatch-boundary probe. The
        // 11:05 slot ran under the #4008 fix and left zero trace, so
        // the firing is marked in DO KV storage — a sink the sql
        // write path cannot swallow — before any cycle work runs. A
        // later firing with a probe but no ledger row names the sql
        // write path; a firing with no probe names the
        // declaration/dispatch path. Best-effort: the write never
        // throws, so it cannot break the cycle.
        await recordCopilotCycleFiringAttempt(
          deps.agentCtx?.storage as unknown as CopilotProbeStorage | undefined,
          {
            taskId: taskCtx.taskId,
            scheduledFor: taskCtx.scheduledFor,
            occurrenceKey: taskCtx.occurrenceKey,
            receivedAt: new Date().toISOString(),
          },
        );
        await runStockCopilotCycleForInstance(
          execution,
          universal,
          deps,
          executionContext,
          taskCtx,
        ).catch((err: unknown) => {
          // Issue #3788: best-effort still — a throw here would invite
          // a retry double-fire — but no longer silent: the failure
          // is audited with an error CODE, never a swallowed message.
          deps.audit("stock_copilot.cycle_failed", "orchestrator", {
            code: copilotCycleErrorCode(err),
            taskId: taskCtx.taskId,
            userLogin: executionContext!.userLogin,
          });
        });
      },
    },
  };
  // Issue #6503 (step 11) — the declaration seeds exactly one stored
  // D1 row first (id = task id, active), then goes through the one
  // declaration filter (#4351) this declarer previously skipped: a
  // paused or deleted copilot row is NOT declared, so the operator's
  // decision survives every restart and a deleted task never
  // resurrects. The seed never overwrites an existing row. No store
  // (AGENT_DB unbound) declares as before. Flag-off instances never
  // reach here, so no row is seeded while the flag is off; the row
  // seeds on the first reconcile after the flag flips on.
  const d1 = deps.env?.AGENT_DB;
  if (!d1) return tasks;
  const { unifiedSchedules } = createD1UnifiedSchedulePorts({ d1 });
  await seedDeclaredTaskRecords(
    unifiedSchedules,
    [
      {
        taskId: STOCK_COPILOT_TASK_ID,
        schedule: cadence.effective,
        ownerLogin: executionContext.userLogin,
      },
    ],
    new Date().toISOString(),
  );
  return filterUndeclaredTasks(unifiedSchedules, tasks);
}
