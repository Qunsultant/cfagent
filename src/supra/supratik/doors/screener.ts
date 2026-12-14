/**
 * SupraTik doors — ScreenerAgent door (#7425). Still the DO stub through the one door factory until the Worker search/chat door lands; coordinated with CEO #5828.
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import { createScreenerAgentDoor } from "../../../agents/scheduledTasksPipelineDoors";
import type { ScreenerAgent } from "../../../agents/screener-agent";

export const scheduledAgentScreenerService = {
  getScreenerAgent(this: ScheduledAgentRuntime, userLogin?: string): ScreenerAgent {
    // Issue #1185: per-owner instances; naming/owner resolution lives
    // in ./screenerAgentName (fail closed without an identity).
    // Issue #7215 — the stub is built through the one screener
    // door factory (./scheduledTasksPipelineDoors.ts) now, so the
    // SCREENER_AGENT binding is named in exactly one place. The
    // door is still the DO stub: no Worker search/chat door exists
    // for the ScreenerAgent task methods yet (open decision,
    // #7216/#7217 family) — the move lands when the search/chat
    // service behind the chat/MCP door exposes them.
    return createScreenerAgentDoor(this.host.env)(userLogin);
  },
};
