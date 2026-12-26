/**
 * SupraTik core — Observe/copilot declaration contexts, direct copilot cycle, binding guard, strategy-scan maintenance (#7614/#7615).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 * Exit #7734: superseded by in-process rider doors in src/supra/supratik/doors/.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import type { ScheduleBindingGuardDeps } from "./scheduleBindingGuard";
import type { ScheduledCallbackOutcome } from "./scheduleCallbackTypes";
import type {
  CopilotCycleExecutionArgs,
  ScheduledTasksCopilotDeps,
} from "../../../agents/orchestrator/scheduledTasksCopilot";
import type { ScheduledTasksObserveDeps } from "../../../agents/orchestrator/scheduledTasksObserve";
import {
  getStoredExecutionContext as getScreenerExecutionContext,
  removeUnownedBaselineSchedules,
} from "./scheduleMaintenance";
// Product entry (#7406): screener context/keys/cron and the
// broker-binding Strategy stay orchestrator-owned; its
// ensureStrategyScanSchedule delegates to the SupraTik lifecycle.
import {
  ensureStrategyScanSchedule,
  SCREENER_EXECUTION_CONTEXT_KEY,
  STRATEGY_SCAN_CRON,
  type ScreenerExecutionContext,
} from "../../../agents/orchestrator/scheduleMaintenance";
import { executeCopilotCycleDirect as executeCopilotCycleDirectCore } from "../core/copilot";

export const scheduledAgentContextsService = {
  /** Issue #3121 (SupraTik phase 1, item 4) — ports for the observe declaration (./orchestrator/scheduledTasksObserve.ts), moved as-is from OrchestratorAgent. */
  scheduledTasksObserveContext(this: ScheduledAgentRuntime): ScheduledTasksObserveDeps {
    return {
      agentCtx: this.host.ctx,
      env: this.host.workerEnv(),
      getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
    };
  },

  /** Issue #3121 (SupraTik phase 1, item 4) — ports for the copilot declaration (./orchestrator/scheduledTasksCopilot.ts), moved as-is from OrchestratorAgent. Issue #7215 — the execute port is the direct in-process executor below now: the one Stock Copilot loop runs on this host through `runStockCopilotCycleCore`, not through the orchestrator RPC. */
  scheduledTasksCopilotContext(this: ScheduledAgentRuntime): ScheduledTasksCopilotDeps {
    return {
      env: this.host.workerEnv(),
      agentCtx: this.host.ctx,
      getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
      getOrm: () => this.getOrm(),
      readSettingRaw: (key) => this.readSettingRaw(key),
      executeCopilotCycle: (args) => this.executeCopilotCycleDirect(args),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
    };
  },

  /**
   * Issue #7215 — run one copilot cycle directly on this host
   * (core/copilot.ts): the firing probe lands on this host's
   * storage first, then the one loop core runs against this
   * host's ports. Deliberately NOT a recording wrapper: the
   * caller already recorded.
   */
  async executeCopilotCycleDirect(this: ScheduledAgentRuntime, 
    args: CopilotCycleExecutionArgs,
  ): Promise<ScheduledCallbackOutcome> {
    return executeCopilotCycleDirectCore(
      {
        env: this.host.workerEnv(),
        agentCtx: this.host.ctx,
        storage: this.host.storage,
        getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
        getOrm: () => this.getOrm(),
        readSettingRaw: (key) => this.readSettingRaw(key),
        audit: (type, agent, payload) => this.audit(type, agent, payload),
      },
      args,
    );
  },

  /**
   * Issue #3121 (SupraTik phase 1, item 2) — the schedule-callback
   * methods, moved from OrchestratorAgent. The dispatch (methods +
   * recording) lives here now. Issue #7215 — the domain execution
   * runs directly on this host now for runResearchSchedule,
   * runWorkflowStage, autoRenewETradeTokens, autonomousMarketScreen,
   * autonomousGoalScreen, autonomousStrategyDiscovery and
   * collectIvHistory (in-process module calls behind their doors);
   * the remaining executions still ride the deprecated
   * `executeScheduleCallbackOnOrchestrator` RPC (see its @deprecated
   * note). Each method records its run through
   * `recordScheduleCallbackRun` against this host's sql (kill-switch,
   * paused/deleted gate, D1 ledger row — the wiring flag resolved in
   * item 1). The SDK fires these as method.call(this, payload,
   * schedule), so the schedule object arrives as the second argument
   * and the wrapper records the run against schedule.id (manual
   * triggers resolve via the payload's stamped scheduleId instead).
   * The methods stay Promise<void> (the sweeps return their result
   * objects).
   */

  /** The host surface the binding guard reads: env, the ORM, the saved screener context. */
  scheduleBindingGuardDeps(this: ScheduledAgentRuntime): ScheduleBindingGuardDeps {
    return {
      env: this.host.workerEnv(),
      getOrm: () => this.getOrm(),
      getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
    };
  },

  // Issue #992: extracted to ./orchestrator/scheduleMaintenance.ts (ensureStrategyScanSchedule);
  // Issue #3121 (SupraTik phase 1, item 6 — moved from OrchestratorAgent):
  // the hourly strategy-scan baseline arm lives here now, with the
  // dispatch it arms for. The orchestrator keeps a deprecated
  // forwarding shim; the arm is recorded once, on this host.
  async ensureStrategyScanSchedule(this: ScheduledAgentRuntime, context: ScreenerExecutionContext): Promise<void> {
    return ensureStrategyScanSchedule(undefined, undefined, this.scheduleMaintenanceContext(), STRATEGY_SCAN_CRON, context);
  },

  // Issue #992: extracted to ./orchestrator/scheduleMaintenance.ts (removeUnownedBaselineSchedules);
  async removeUnownedBaselineSchedules(this: ScheduledAgentRuntime): Promise<void> {
    return removeUnownedBaselineSchedules(undefined, undefined, this.scheduleMaintenanceContext());
  },

  /** The screener identity a scheduled run executes as (stored per host instance). */
  async getScreenerExecutionContext(this: ScheduledAgentRuntime): Promise<ScreenerExecutionContext | undefined> {
    return getScreenerExecutionContext(undefined, undefined, this.scheduleMaintenanceContext(), SCREENER_EXECUTION_CONTEXT_KEY) as Promise<ScreenerExecutionContext | undefined>;
  },
};
