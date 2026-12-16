/**
 * SupraTik doors — ScreenerDoors door (#7425). CEO #5828 retired the ScreenerAgent DO; this delegates to the SupraRes screener doors, same as main's host did.
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import { createScreenerDoors, type ScreenerDoors } from "../../suprares/doors/screenerDoors";

export const scheduledAgentScreenerService = {
  getScreenerDoors(this: ScheduledAgentRuntime, userLogin?: string): ScreenerDoors {
    return createScreenerDoors(this.host.workerEnv() as never, { userLogin });
  },
};
