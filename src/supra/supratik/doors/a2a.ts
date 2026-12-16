/**
 * SupraTik doors — A2A door (#7619).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import {
  dispatchScheduledA2A,
  scheduledA2AOutcome,
  type ScheduledA2AOutcome,
} from "../../../agents/scheduledA2aDispatch";

export const scheduledAgentA2aService = {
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
  async handleA2A(this: ScheduledAgentRuntime, 
    body: unknown,
    origin: string,
    attribution?: { caller?: string } | null,
  ): Promise<ScheduledA2AOutcome> {
    void origin; // reserved for per-origin policy (cfpay parity); unused in v1
    // Issue #3121 S3 (#3312) — the A2A actor for the lifecycle audit
    // events the mutation methods emit: the edge-authenticated
    // caller identity (`a2a-credential:<surface>`, two-part
    // attribution, #2426 S16), threaded into the bound methods.
    // Reads carry no actor. A missing/blank caller records no actor
    // — never an invented one.
    const actor =
      typeof attribution?.caller === "string" && attribution.caller.trim()
        ? attribution.caller
        : undefined;
    const data = await dispatchScheduledA2A(this.host.workerEnv(), body, {
      executor: {
        listGoals: () => this.listGoals(),
        getTickHistory: (limit) => this.getTickHistory(limit),
        addGoal: (goal) => this.addGoal({ ...goal, actor }),
        removeGoal: (id) => this.removeGoal(id, actor),
        setGoalEnabled: (id, enabled) => this.setGoalEnabled(id, enabled, actor),
        triggerGoal: (id) => this.triggerGoal(id, undefined, actor),
      },
    });
    return scheduledA2AOutcome(data);
  },
};
