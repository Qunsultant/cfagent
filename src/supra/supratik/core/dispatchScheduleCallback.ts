/**
 * SupraTik core — Worker-side schedule callback dispatch (#7838).
 *
 * The firer and the Worker schedules context dispatch through the
 * orchestrator's existing non-recording execution entry
 * (executeScheduleCallback on the shared instance) — the same
 * entry ScheduledAgent's recorded wrappers RPC'd to. No
 * ScheduledAgent leg remains in the dispatch path.
 *
 * Declared tasks: the stock-copilot cycle dispatches to
 * executeCopilotCycle (its execution home). The strategy-scan
 * observe task only recorded occurrences on the scheduling host;
 * with no host it has no execution home yet, so dispatch refuses
 * by name (the firer isolates it) instead of fabricating a run.
 * Goal records dispatch by operation through executeScheduleCallback
 * when the operation names a callback; an operation with no
 * callback home refuses by name the same way.
 */
import { SHARED_ORCHESTRATOR_INSTANCE } from "@supra/sec/identity/serviceIdentity";
import { orchestratorAgentBinding } from "../../../config/envBindings";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { actorGateway } from "../../../services/cloudflareActorGateway";
import type { OrchestratorScheduleExecutionStub } from "../../../agents/orchestrator/scheduledCallbacks";
import { DECLARED_TASK_CALLBACK } from "../../../services/unifiedScheduleManagement";
import {
  CREATABLE_SCHEDULE_CALLBACKS,
  INTERNAL_RECORDED_SCHEDULE_CALLBACKS,
} from "../../../agents/orchestrator/scheduleCallbacks";

/**
 * Callbacks the Worker dispatch can actually execute (#7604/#7605
 * dispatch parity): the orchestrator switch cases, derived from the
 * existing creatable + internal-recorded lists plus the two sweep
 * cases, minus runPipelineJobSchedule (direct ScheduledAgent door,
 * no orchestrator case). retention and watchdogMissedSchedules have
 * no case either. Anything outside this set must never be claimed
 * by the firer — dispatch would throw after the claim consumed it.
 */
export const WORKER_EXECUTABLE_CALLBACKS: ReadonlySet<string> = new Set([
  ...CREATABLE_SCHEDULE_CALLBACKS.filter((c) => c !== "runPipelineJobSchedule"),
  ...INTERNAL_RECORDED_SCHEDULE_CALLBACKS,
  "sweepStaleLedgerTasks",
  "sweepStaleAsyncJobs",
]);

/** True only when dispatchScheduleCallbackFromWorker can execute it. */
export function canDispatchScheduleCallbackFromWorker(
  callback: string,
  payload: unknown,
): boolean {
  if (callback === DECLARED_TASK_CALLBACK) {
    return (
      !!payload &&
      typeof payload === "object" &&
      (payload as Record<string, unknown>).taskId ===
        "stock-copilot-paper-cycle"
    );
  }
  if (callback === "__goal") {
    const operation = (payload as Record<string, unknown> | null)?.operation;
    return typeof operation === "string" && WORKER_EXECUTABLE_CALLBACKS.has(operation);
  }
  return WORKER_EXECUTABLE_CALLBACKS.has(callback);
}
import type { Env } from "../../../types";

interface CopilotCycleStub {
  executeCopilotCycle(args: Record<string, unknown>): Promise<unknown>;
}

export async function dispatchScheduleCallbackFromWorker(
  env: Env,
  callback: string,
  payload: unknown,
): Promise<void> {
  if (callback === DECLARED_TASK_CALLBACK) {
    const taskId =
      payload && typeof payload === "object"
        ? (payload as Record<string, unknown>).taskId
        : undefined;
    if (taskId === "stock-copilot-paper-cycle") {
      const stub = actorGateway.stub<CopilotCycleStub>(
        orchestratorAgentBinding(env),
        SHARED_ORCHESTRATOR_INSTANCE,
      );
      await stub.executeCopilotCycle({});
      return;
    }
    throw new BusinessError(
      `Declared task '${String(taskId)}' has no Worker dispatch home yet (#7838): its handler recorded occurrences on the retired scheduling host.`,
    );
  }
  const effectiveCallback =
    callback === "__goal"
      ? typeof (payload as Record<string, unknown> | null)?.operation === "string"
        ? ((payload as Record<string, unknown>).operation as string)
        : ""
      : callback;
  if (!effectiveCallback) {
    throw new BusinessError("Goal schedule has no operation to dispatch (#7838).");
  }
  const stub = actorGateway.stub<OrchestratorScheduleExecutionStub>(
    orchestratorAgentBinding(env),
    SHARED_ORCHESTRATOR_INSTANCE,
  );
  await stub.executeScheduleCallback(effectiveCallback, payload);
}
