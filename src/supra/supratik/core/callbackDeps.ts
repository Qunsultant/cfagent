/**
 * SupraTik core — Direct scheduled-callback deps construction (#7615).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import {
  getStoredExecutionContext as getScreenerExecutionContext,
  removeUnownedBaselineSchedules,
} from "./scheduleMaintenance";
import { scheduleScreenerFollowups } from "../../supraflo/index";
import { createDirectScheduledCallbacksDeps } from "../core/callbacks";

export const scheduledAgentCallbackDepsService = {
  /**
   * Issue #7215 — the direct scheduled-callback deps for this
   * host (core/callbacks.ts): the module functions in
   * ./orchestrator/scheduledCallbacks run IN PROCESS through
   * these deps. The follow-up bridge is wired through this
   * host's async-job surface, so the follow-up chain runs where
   * the run ran; `waitUntilStable` is trivially true (this host
   * runs no chat turns).
   */
  directScheduledCallbacksDeps(this: ScheduledAgentRuntime) {
    return createDirectScheduledCallbacksDeps({
      env: this.host.workerEnv(),
      agentCtx: this.host.ctx,
      self: this,
      getScreenerExecutionContext: () => this.getScreenerExecutionContext(),
      removeUnownedBaselineSchedules: () => this.removeUnownedBaselineSchedules(),
      getOrm: () => this.getOrm(),
      sessionKey: () => this.sessionKey(),
      scheduledDiscoverySlots: (this.state.scheduledDiscoverySlots ??= new Set<string>()),
      scheduleScreenerFollowups: (outcome, userLogin, chainReport) =>
        scheduleScreenerFollowups(undefined, undefined, this.asyncJobsContext(), outcome, userLogin, chainReport),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
    });
  },
};
