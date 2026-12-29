/** One-home extraction #7614: a2aDispatch -> src/supra/supravia/core/a2aDispatch (Facade/Adapter/Strategy seams preserved, deps injected). */
import { createMAS, type MASOptions } from "../../../agents/mas";
import { AGENT_ERROR_CATALOG, AgentErrorCode } from "../../../aspects/errorCodes";
import type { Env } from "../../../types";
import { createFeatureFlagPort } from "../../../features/createFeatureFlagPort";
import type { FeatureFlagPort } from "../../../features/featureFlagPorts";
import {
  authorizeScheduleChannel,
  type ScheduleChannelRefusalCode,
} from "../../../features/scheduleChannelFlags";
import {
  type AgentScheduleActionRequest,
  type AgentScheduleActionResult,
  type AgentSchedulePrincipal,
  type AgentSdkTiming,
} from "../../../services/agentScheduleCapability";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { A2ADataResult } from "./a2aDispatchPart1";
import { A2AOutcome } from "./a2aDispatchPart4";
export function successText(data: A2ADataResult): string {
  const result = (data.result ?? {}) as Record<string, unknown>;
  switch (data.operation) {
    case "search.query":
      return `search.query completed: ${typeof result.count === "number" ? result.count : 0} result(s) from the knowledge search.`;
    case "payments.draft":
      return "payments.draft completed: payment draft created with status awaiting_confirmation. NO FUNDS HAVE BEEN MOVED — nothing executes until a human approves it via payments.confirm.";
    case "payments.confirm":
      return `payments.confirm completed${typeof result.status === "string" ? `: draft ${result.status}` : ""}.`;
    case "tasks.create":
      return "tasks.create completed: an UNPERSISTED task draft was created (status draft). No tracked task exists until a human confirms the draft.";
    case "memory.remember":
      return `memory.remember completed: fact stored under key "${String(result.key ?? "")}".`;
    case "memory.recall":
      return `memory.recall completed: ${typeof result.count === "number" ? result.count : 0} fact(s) recalled.`;
    case "nlq.execute":
      return "nlq.execute completed: the natural-language query was planned and executed.";
    case "schedule.create":
      return `schedule.create completed: schedule "${String(result.scheduleId ?? "")}" armed with agent provenance.`;
    case "schedule.list":
      return `schedule.list completed: ${Array.isArray(result.schedule) ? result.schedule.length : 0} schedule(s).`;
    case "schedule.update":
      return `schedule.update completed: schedule "${String(result.scheduleId ?? "")}" updated.`;
    case "schedule.pause":
      return `schedule.pause completed: schedule "${String(result.scheduleId ?? "")}" paused.`;
    case "schedule.resume":
      return `schedule.resume completed: schedule "${String(result.scheduleId ?? "")}" resumed.`;
    case "schedule.trigger":
      return `schedule.trigger completed: schedule "${String(result.scheduleId ?? "")}" triggered.`;
    case "schedule.delete":
      return `schedule.delete completed: schedule "${String(result.scheduleId ?? "")}" deleted.`;
    default:
      return `${data.operation ?? "orchestrator operation"} completed.`;
  }
}

/** Wrap a dispatch result in the collected { text, data } outcome. */
export function a2aOutcome(
  data: A2ADataResult,
): A2AOutcome {
  if (!data.ok) {
    return {
      text: `${data.operation ?? "orchestrator operation"} failed: ${data.error ?? "unknown error"}`,
      data,
    };
  }
  return { text: successText(data), data };
}
