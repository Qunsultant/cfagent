/** One-home extraction #7614: scheduledCallbacks -> src/supra/supratik/core/scheduledCallbackHandlers (Facade/Adapter/Strategy seams preserved, deps injected). */
import { screenerEventsQueue } from "../../../config/screenerEventsQueue";
import { ScheduledTasksService } from "../../../services/scheduledTasks";
import { buildOptionsDiscoveryPorts } from "../../../data/createOptionsDiscoveryPorts";
import { resolveScheduledLogin } from "@supra/tik/callbacks";
import { getPipelineDispatcher } from "./pipelineDispatcher";
import { workflowStageId } from "../../supraflo/core/workflowStageSchedule";
import type { JobRunTrigger } from "../../../data/jobRunRecordPorts";
import { normalizeJobRunTrigger } from "../../../data/jobRunRecordPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import {
  type ScheduledCallbackOutcome,
  auditCallbackDenial,
  resolveCallbackDispatch,
  type ScheduledCallbacksDeps,
} from "@supra/tik/callbacks";

/**
 * Cloudflare Agents Scheduled Callback: Dispatches a user reminder
 */
export async function sendScheduledReminder(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload: { reminderId: string; message: string; userLogin?: string },
): Promise<void> {
  void execution;
  void universal;
  if (!payload?.reminderId) return;
  // #2331 slice 2: dispatch enforcement, before construction. Chat
  // delivery is not brokerage, so a provisioned service identity may
  // deliver; an unprovisioned one and the shared address may not.
  const dispatch = await resolveCallbackDispatch(
    execution,
    universal,
    deps,
    payload.userLogin || deps.sessionKey(),
    false,
  );
  if ("denied" in dispatch) {
    auditCallbackDenial(execution, universal, deps, "sendScheduledReminder", dispatch);
    return;
  }
  const service = new ScheduledTasksService(
    deps.env,
    deps.getOrm(),
    dispatch.login,
    (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
    undefined,
    undefined,
    undefined,
    deps.scheduleScreenerFollowups,
    undefined,
    undefined,
    screenerEventsQueue(deps.env),
  );
  const res = await service.dispatchReminder(payload.reminderId, payload.message);
  if (typeof (deps.self as any).broadcast === "function") {
    try {
      // Issue #123 (F19): the broadcast mirrors the dispatch result —
      // a reminder whose chat-history delivery failed is broadcast in
      // the same message family with success: false + the error (the
      // #112 failure-surfacing pattern), never as a fired reminder.
      (deps.self as any).broadcast(
        JSON.stringify(
          res.success
            ? {
                type: "scheduled_reminder",
                reminderId: payload.reminderId,
                message: payload.message,
                timestamp: res.timestamp,
              }
            : {
                type: "scheduled_reminder",
                reminderId: payload.reminderId,
                message: payload.message,
                success: false,
                error: res.error,
                timestamp: res.timestamp,
              },
        ),
      );
    } catch {
      // Non-critical broadcast error
    }
  }
}

/**
 * Issue #3121 #3310 — the per-stage workflow firing callback
 * (internal-only, recorded). An SDK alarm on a stage-schedule
 * carries the stage address (jobId + nodePath + stageId) and the
 * schedule id; the delegate dispatches the scoped run through
 * the ScheduledAgent door (`runPipelineStage`) and reports the
 * run id as the descriptor, so the wrapper's per-run row and the
 * engine's terminal record join on the same run. Dispatch
 * enforcement runs first (#2331 slice 2): a firing with no
 * identity is skipped, never run. A retired or missing stage
 * fails the firing with the named refusal (the engine's
 * assertScopeNotRetired) — returned as a failure outcome, never
 * thrown, so the alarm does not retry a stage that can never run.
 * The callback never throws for a failed or skipped run (the
 * #2964 contract: platform callback retry is not used for
 * scheduled jobs).
 */
export async function runWorkflowStage(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload?: {
    jobId?: string;
    nodePath?: string;
    stageId?: string;
    scheduleId?: string;
    trigger?: JobRunTrigger;
    userLogin?: string;
  },
  schedule?: { id?: unknown },
): Promise<ScheduledCallbackOutcome> {
  void execution;
  void universal;
  const jobId = typeof payload?.jobId === "string" ? payload.jobId.trim() : "";
  const nodePath = typeof payload?.nodePath === "string" ? payload.nodePath : "";
  if (!jobId) {
    return { outcome: "failure", error: "A stage firing requires a jobId naming its workflow." };
  }
  if (!nodePath) {
    return { outcome: "failure", error: "A stage firing requires a nodePath naming its stage." };
  }
  // Issue #4767 — the stage firing's trigger, all five modes;
  // an absent trigger means the schedule fired it ("scheduled"
  // is the default caller), never a silent "manual".
  const trigger = normalizeJobRunTrigger(payload?.trigger ?? "scheduled");
  const savedContext = await deps.getScreenerExecutionContext();
  const userLogin = resolveScheduledLogin(payload?.userLogin, savedContext?.userLogin);
  const dispatch = await resolveCallbackDispatch(execution, universal, deps, userLogin, false);
  if ("denied" in dispatch) {
    auditCallbackDenial(execution, universal, deps, "runWorkflowStage", dispatch);
    return { outcome: "skipped", detail: `dispatch denied (${dispatch.reason})` };
  }
  const scheduleId =
    (typeof payload?.scheduleId === "string" && payload.scheduleId) ||
    (typeof schedule?.id === "string" ? schedule.id : undefined);
  const stageId =
    typeof payload?.stageId === "string" && payload.stageId
      ? payload.stageId
      : workflowStageId(nodePath);
  try {
    const dispatcher = getPipelineDispatcher(deps.env);
    const result = await dispatcher.runPipelineStage(jobId, {
      nodePath,
      userLogin: dispatch.login,
      ...(scheduleId ? { scheduleId } : {}),
      trigger,
    });
    if (result.state === "failed" || result.error) {
      return {
        outcome: "failure",
        descriptor: result.runId,
        error: result.error ?? `Stage run ${result.runId} failed.`,
      };
    }
    return {
      outcome: "success",
      descriptor: result.runId,
      detail: `stage ${stageId} of job ${jobId} ran as ${result.runId}`,
    };
  } catch (err) {
    return { outcome: "failure", error: err instanceof Error ? err.message : String(err) };
  }
}
