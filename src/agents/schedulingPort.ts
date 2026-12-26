/**
 * Issue #109: narrow port over the hosting Agent's Cloudflare Agents
 * scheduling API. The orchestrator binds its own schedule /
 * scheduleEvery / cancelSchedule / listSchedules methods into this
 * shape and injects it through the NLQ execution deps, so scheduling
 * plans arm REAL SDK schedules (persisted in cf_agent_schedules) and
 * return REAL schedule ids. Contexts without a port (e.g. the MCP
 * facade) get honest failures from the scheduling executor instead of
 * fabricated success.
 *
 * Leaf contract home: scheduling consumers outside the NLQ tree
 * read the port type without importing the NLQ graph.
 */
import type { AgentScheduleItem } from "../types";

export interface NLQSchedulingPort {
  schedule(
    when: Date | string | number,
    callback: string,
    payload?: unknown,
    options?: { idempotent?: boolean },
  ): Promise<AgentScheduleItem>;
  scheduleEvery(
    intervalSeconds: number,
    callback: string,
    payload?: unknown,
  ): Promise<AgentScheduleItem>;
  cancelSchedule(id: string): Promise<boolean>;
  listSchedules(): Promise<AgentScheduleItem[]>;
}
