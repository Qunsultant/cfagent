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
import { A2AInputError } from "./a2aDispatchPart1";
/**
 * Issue #4249: a schedule.* request refused by the chat-channel
 * gate. Carries the coded refusal (FEATURE_DISABLED, or
 * SCHEDULE_CHANNELS_BOTH_OFF when both channels are off) and the
 * flag behind the refused channel, so the dispatcher can report the
 * coded outcome instead of a generic validation error.
 */
export class A2AFeatureDisabledError extends Error {
  readonly flag: string;
  readonly refusalCode: ScheduleChannelRefusalCode;
  constructor(flag: string, refusalCode: ScheduleChannelRefusalCode, message: string) {
    super(`${refusalCode}: ${message}`);
    this.flag = flag;
    this.refusalCode = refusalCode;
  }
}

export type MasTools = ReturnType<typeof createMAS>;

export type MasToolName =
  | "searchKnowledge"
  | "draftPayment"
  | "createTaskDraft"
  | "confirmDraft"
  | "rememberFact"
  | "recallFacts";

/**
 * Invoke one MAS tool with the production call shape (searchHub.ts):
 * the args natively, plus ToolExecutionOptions carrying a fresh
 * toolCallId, a user message with the natural-language argument, and
 * an empty context.
 */
export async function executeMasTool(
  mas: MasTools,
  toolName: MasToolName,
  args: Record<string, unknown>,
  content: string,
): Promise<unknown> {
  const tool = mas[toolName] as unknown as {
    execute: (
      a: Record<string, unknown>,
      o: {
        toolCallId: string;
        messages: Array<{ role: "user"; content: string }>;
        context: Record<string, unknown>;
      },
    ) => Promise<unknown>;
  };
  return tool.execute(args, {
    toolCallId: crypto.randomUUID(),
    messages: [{ role: "user", content }],
    context: {},
  });
}

export function stringArg(args: Record<string, unknown>, key: string): string | null {
  const value = args[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

/** Parse an A2A schedule timing object into the capability's timing shape. */
export function scheduleTimingArg(args: Record<string, unknown>): AgentSdkTiming {
  const timing = args.timing;
  if (!timing || typeof timing !== "object" || Array.isArray(timing)) {
    throw new A2AInputError(
      'Schedule operations require a "timing" object: { type: "cron", cron } | { type: "interval", intervalSeconds } | { type: "scheduled", time } | { type: "delayed", delayInSeconds }.',
    );
  }
  const t = timing as Record<string, unknown>;
  if (t.type === "cron" && typeof t.cron === "string" && t.cron.trim().length > 0) {
    return { type: "cron", cron: t.cron };
  }
  if (t.type === "interval" && typeof t.intervalSeconds === "number" && t.intervalSeconds > 0) {
    return { type: "interval", intervalSeconds: t.intervalSeconds };
  }
  if (t.type === "scheduled" && typeof t.time === "number" && Number.isFinite(t.time)) {
    return { type: "scheduled", time: t.time };
  }
  if (t.type === "delayed" && typeof t.delayInSeconds === "number" && t.delayInSeconds > 0) {
    return { type: "delayed", delayInSeconds: t.delayInSeconds };
  }
  throw new A2AInputError(
    'Schedule "timing" must be { type: "cron", cron } | { type: "interval", intervalSeconds } | { type: "scheduled", time } | { type: "delayed", delayInSeconds }.',
  );
}

export function scheduleTimingArgOptional(args: Record<string, unknown>): AgentSdkTiming | undefined {
  return args.timing === undefined ? undefined : scheduleTimingArg(args);
}
