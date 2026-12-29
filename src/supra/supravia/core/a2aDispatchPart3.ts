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
import { A2AOperation, A2ADeps, A2AInputError } from "./a2aDispatchPart1";
import { A2AFeatureDisabledError, stringArg, scheduleTimingArg, scheduleTimingArgOptional } from "./a2aDispatchPart2";
/**
 * Issue #3122 — one schedule.* operation through the agent schedule
 * capability. The capability owns PDP, classification, the approval
 * gate, provenance, and the ledger row; this function only translates
 * the A2A args into a capability request. A capability refusal
 * surfaces as the operation's failure with the capability's reason —
 * never as a fabricated success.
 */
export async function executeScheduleOperation(
  env: Env,
  operation: A2AOperation,
  args: Record<string, unknown>,
  deps: A2ADeps,
): Promise<unknown> {
  // Issue #4249 — the chat entry-point gate runs FIRST: the
  // schedule.* ops are the chat channel, gated by "schedule_chat"
  // (default ON). A disabled channel refuses with the coded outcome
  // before any capability or principal check runs, so nothing about
  // the request is evaluated and nothing executes. The gate sits at
  // this entry point only — the capability itself stays ungated.
  const authorization = await authorizeScheduleChannel(
    deps.flagPort ?? createFeatureFlagPort(env),
    "chat",
  );
  if (!authorization.allowed) {
    throw new A2AFeatureDisabledError(
      authorization.flag,
      authorization.code,
      authorization.message,
    );
  }
  if (!deps.agentScheduleExecute) {
    throw new Error("Agent schedule capability is not configured for this dispatch context.");
  }
  const principal = deps.schedulePrincipal;
  if (!principal) {
    throw new A2AInputError(
      "Schedule operations require a principal login carried by the A2A envelope (issue #4143); this envelope carries none, so the action was refused, not executed.",
    );
  }
  const tenantId = resolveIaaaTenant(env);
  const scheduleId = (op: string): string => {
    const id = stringArg(args, "scheduleId");
    if (id === null) {
      throw new A2AInputError(
        `Operation "${op}" requires a non-empty string "scheduleId" argument.`,
      );
    }
    return id;
  };
  // Issue #3121 #3310 — the schedule.* ops accept an optional kind
  // arg: "sdk" (the default) or "workflow-stage" (with jobId +
  // nodePath). No new ops: the mesh census is unchanged.
  const kindArg = args.kind === "workflow-stage" ? "workflow-stage" : "sdk";
  const stageAddress = (op: string): { jobId: string; nodePath: string } => {
    const jobId = stringArg(args, "jobId");
    const nodePath = stringArg(args, "nodePath");
    if (jobId === null || nodePath === null) {
      throw new A2AInputError(
        `Operation "${op}" with kind "workflow-stage" requires non-empty string "jobId" and "nodePath" arguments.`,
      );
    }
    return { jobId, nodePath };
  };

  let request: AgentScheduleActionRequest;
  switch (operation) {
    case "schedule.create": {
      if (kindArg === "workflow-stage") {
        const { jobId, nodePath } = stageAddress(operation);
        request = {
          action: "create",
          kind: "workflow-stage",
          principal,
          tenantId,
          jobId,
          nodePath,
          timing: scheduleTimingArg(args),
          ...(typeof args.reason === "string" ? { reason: args.reason } : {}),
          ...(typeof args.budgetCents === "number" ? { budgetCents: args.budgetCents } : {}),
          ...(args.isExternalSend === true ? { isExternalSend: true } : {}),
        };
        break;
      }
      const callback = stringArg(args, "callback");
      if (callback === null) {
        throw new A2AInputError(
          'Operation "schedule.create" requires a non-empty string "callback" argument.',
        );
      }
      request = {
        action: "create",
        kind: "sdk",
        principal,
        tenantId,
        callback,
        timing: scheduleTimingArg(args),
        ...(args.payload !== undefined ? { payload: args.payload } : {}),
        ...(typeof args.budgetCents === "number" ? { budgetCents: args.budgetCents } : {}),
        ...(args.isExternalSend === true ? { isExternalSend: true } : {}),
      };
      break;
    }
    case "schedule.list":
      request = { action: "list", kind: kindArg, principal, tenantId };
      break;
    case "schedule.update":
      if (kindArg === "workflow-stage") {
        request = {
          action: "update",
          kind: "workflow-stage",
          principal,
          tenantId,
          scheduleId: scheduleId(operation),
          ...(scheduleTimingArgOptional(args) !== undefined
            ? { timing: scheduleTimingArgOptional(args)! }
            : {}),
          ...(typeof args.reason === "string" ? { reason: args.reason } : {}),
        };
        break;
      }
      request = {
        action: "update",
        kind: "sdk",
        principal,
        tenantId,
        scheduleId: scheduleId(operation),
        ...(scheduleTimingArgOptional(args) !== undefined
          ? { timing: scheduleTimingArgOptional(args)! }
          : {}),
        ...(args.payload !== undefined ? { payload: args.payload } : {}),
      };
      break;
    case "schedule.pause":
      request = { action: "pause", kind: kindArg, principal, tenantId, scheduleId: scheduleId(operation) };
      break;
    case "schedule.resume":
      request = { action: "resume", kind: kindArg, principal, tenantId, scheduleId: scheduleId(operation) };
      break;
    case "schedule.trigger":
      request = { action: "trigger", kind: kindArg, principal, tenantId, scheduleId: scheduleId(operation) };
      break;
    case "schedule.delete":
      request = { action: "delete", kind: kindArg, principal, tenantId, scheduleId: scheduleId(operation) };
      break;
    default:
      throw new A2AInputError(`Unknown schedule operation: "${operation}".`);
  }
  const out = await deps.agentScheduleExecute(request);
  if (!out.ok) throw new Error(out.reason);
  return out;
}
