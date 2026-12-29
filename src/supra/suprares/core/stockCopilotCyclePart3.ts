/** One-home extraction #7614: scheduledTasksCopilot -> src/supra/suprares/core/stockCopilotCycle (Facade/Adapter/Strategy seams preserved, deps injected). */
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { AgentContext } from "agents";
import type { SettingsReader } from "../../../data/settingsReadPorts";
import type { DatabaseORM } from "../../../orm";
import type {
  ThinkScheduledTaskContext,
  ThinkScheduledTasks,
} from "../../../actors/thinkAdapter";
import type { Env } from "../../../types";
import type { ScreenerExecutionContext } from "./screenerBaselineBinding";
import { COPILOT_BROKER_ID, resolveCopilotTradingSelection } from "../../../agents/copilotTradingMode";
import { brokerCopilotCapability, isCopilotBroker, type BrokerId } from "../../../trading";
import type { CommercialStore } from "../../../data/commercialPorts";
import {
  createStockCopilotActivityPort,
  createStockCopilotControlPort,
  createStockCopilotMemoryPort,
  createStockCopilotPositionPort,
} from "../../../data/createStockCopilotStorePorts";
import { MarketDataResearchService } from "../../../services/marketDataResearch";
import {
  copilotUniverseFromEnv,
  isStockCopilotPaperEnabled,
  runStockCopilotCycle,
} from "../../../services/stockCopilot";
import { isAroundTheClock, resolveCopilotSessions } from "../../../services/stockCopilotSessions";
import {
  DEFAULT_STOCK_COPILOT_SCHEDULE,
  resolveCopilotCadence,
} from "../../../services/stockCopilotCadence";
import { resolveCopilotExecutionMode } from "../../../services/stockCopilotExecutionMode";
import {
  resolveCopilotUniverseFull,
  resolveCopilotStrategies,
} from "../../../services/stockCopilotConfiguration";
import { createD1IndexListStore } from "../../../data/d1IndexListAdapter";
import {
  classifyCopilotNonDeclaration,
  copilotCycleErrorCode,
  copilotCycleLedgerOutcome,
  type CopilotNonDeclarationCause,
} from "../../../services/scheduleWatchdog";
import { nameLedgerWriteFailure, recordScheduleCallbackRun } from "../../supratik/core/scheduleCallbackRunRecords";
import type { ScheduledCallbackOutcome } from "../../supratik/core/scheduleCallbackTypes";
import { createD1UnifiedSchedulePorts } from "@supra/tik";
import {
  filterUndeclaredTasks,
  seedDeclaredTaskRecords,
} from "../../../services/unifiedScheduleManagement";
import { TradingPlatformRegistry } from "../../../trading";
import type { UniversalEnvContext } from "../../../config/environment";
import { STOCK_COPILOT_TASK_ID, emitCopilotNotDeclared } from "./stockCopilotCyclePart1";
import { ScheduledTasksCopilotDeps, runStockCopilotCycleCore } from "./stockCopilotCyclePart2";
/**
 * Run one cycle for the instance's login. Best-effort by design — the
 * handler must never throw (a thrown handler invites engine retries
 * that could double-fire a cycle), and the cycle itself already
 * collects per-symbol failures into its result instead of throwing.
 *
 * Issue #3121 (SupraTik phase 1, item 4) — the wrapper runs on the
 * dispatch host (ScheduledAgent): the kill-switch + firing-rate reads
 * land on ITS sql, and the D1 ledger row is written from there. The
 * cycle itself runs where its state lives — through the
 * `executeCopilotCycle` port (the orchestrator entry point) when the
 * caller supplies it, or locally via `runStockCopilotCycleCore` when
 * it does not (direct callers and the module tests).
 */
export async function runStockCopilotCycleForInstance(
  // #6983: the composed pair leads every handler signature (see emitCopilotNotDeclared).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksCopilotDeps,
  executionContext: ScreenerExecutionContext,
  taskCtx: ThinkScheduledTaskContext,
): Promise<void> {
  void execution;
  void universal;
  const userLogin = executionContext.userLogin;
  // Issue #3788: Think task firings are recorded in the runs ledger
  // (recordScheduleCallbackRun, the orchestrator-schedule seam) with
  // the cycle result's status mapped to the ledger outcome — "ok" is
  // the only success, every refusal state is a skip. The per-firing
  // stock_copilot.cycle audit still fires inside, unchanged. A cycle
  // that throws records a failure and rethrows to the handler, whose
  // catch audits it with a code.
  // Issue #4001: ALL firing setup happens INSIDE the recorded
  // callback below. Before this fix the selection / platform /
  // sessions / universe resolution ran before the wrapper, so a
  // throw in any of them skipped the ledger entirely and the firing
  // died with zero trace (the 9:05 slot). Inside the wrapper, any
  // such throw records a named failure ledger row.
  await recordScheduleCallbackRun(
    "stock-copilot-paper-cycle",
    { scheduleId: STOCK_COPILOT_TASK_ID, trigger: "scheduled" },
    { id: taskCtx.taskId },
    async () => {
      if (deps.executeCopilotCycle) {
        return deps.executeCopilotCycle({
          userLogin,
          taskId: taskCtx.taskId,
          scheduledFor: taskCtx.scheduledFor,
          occurrenceKey: taskCtx.occurrenceKey,
          idempotencyKey: taskCtx.idempotencyKey,
        });
      }
      return runStockCopilotCycleCore(execution, universal, deps, executionContext, taskCtx);
    },
    {
      // Issue #4001 (follow-up): the 13:05/14:05 firings ran cleanly
      // and left no ledger row, and the ledger store swallows its own
      // failures — so a production-only write failure is named here as
      // an audit event instead of vanishing. The next firing either
      // leaves the row or names the error.
      // Issue #5085 (S6): the shared namer replaces the inline
      // audit-only hook — same event name and payload shape (taskId
      // included), plus the coded OBS-1020 log line.
      onRecordFailure: nameLedgerWriteFailure(
        deps.audit,
        "stock_copilot.ledger_write_failed",
        { taskId: taskCtx.taskId },
      ),
      // Issue #6482 — the Worker env for the kill-switch + firing-rate
      // resolution at the one choke point.
      env: deps.env,
    },
  );
}
