/**
 * SupraTik async-job alarm retirement (#7506, slice 2c fix).
 *
 * Single responsibility: retire the async-job alarms still armed on a
 * host that no longer arms them. SupraTik is the ONLY scheduling
 * capability, and this is a service (Worker + D1, API/MCP over it) —
 * never SupraFlo (SupraFlo executes jobs; it does not own alarms or
 * schedules) and never an agent/DO (no deterministic code in agents).
 * Issue #7893: the Orchestrator's gated legacy-legs path calls
 * retireAsyncJobAlarmsOnStart here (managed setting
 * `orchestrator.legacyOnStartLegsEnabled`, default OFF; removal
 * #7897 after the #7506 inventory proof) — never onStart, and the
 * agent holds no retirement logic itself. The function name keeps
 * its historical OnStart suffix until #7897 deletes it.
 *
 * Field-level zod: the recovery result and the retirement outcome are
 * zod schemas (one schema feeds API + MCP); the TS types are inferred.
 * Standalone/light: importing this module never pulls the estate.
 */
import { z } from "zod";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supratik",
});

/** Issue #7506 (slice 2c) — what one queued-job recovery actually
 *  re-armed, so alarm retirement can keep the local wakeup of a job
 *  whose remote re-arm failed instead of cancelling it blind. */
export const AsyncJobRecoveryResultSchema = z.object({
  rearmedJobIds: z.array(z.string()),
  failedJobIds: z.array(z.string()),
});
export type AsyncJobRecoveryResult = z.infer<typeof AsyncJobRecoveryResultSchema>;

/**
 * Issue #7506 (slice 2c) — retire the async-job alarms still armed
 * on a host that no longer arms them (the Orchestrator, after arming
 * moved to ScheduledAgent/SupraTik). Called only after
 * recoverQueuedAsyncJobs re-armed this session's queued rows on the
 * scheduler host: an `executeAsyncJob` alarm is cancelled when its
 * job re-armed remotely or is no longer queued, and KEPT when its
 * remote re-arm failed (the forwarding shim is still its wakeup —
 * a kept alarm is reported, never silently dropped).
 * `sweepStaleAsyncJobs` alarms cancel unconditionally: the sweep is
 * a stored schedule on ScheduledAgent and the system-schedule
 * retirement already cancels this host's copy. The host is re-listed
 * afterwards, so `remaining` is proof, not an assumption — the
 * forwarding shims (superseded by ScheduledAgent's dispatch) stay
 * until a post-deploy inventory shows it
 * empty on every instance (issue #6566: a missing callback crashes
 * the alarm, so deletion before that proof is the failure shape).
 */
export const ASYNC_JOB_ALARM_CALLBACKS: readonly string[] = [
  "executeAsyncJob",
  "sweepStaleAsyncJobs",
];

export const AsyncJobAlarmRetirementSchema = z.object({
  cancelled: z.array(z.string()),
  remaining: z.array(z.string()),
});
export type AsyncJobAlarmRetirement = z.infer<typeof AsyncJobAlarmRetirementSchema>;

/** The host port retirement operates on: list + cancel, nothing else. */
export interface AsyncJobAlarmRetirementHost {
  listSchedules: () => Promise<unknown[]>;
  cancelSchedule: (id: string) => Promise<boolean>;
}

export async function retireAsyncJobAlarms(
  host: AsyncJobAlarmRetirementHost,
  recovery: AsyncJobRecoveryResult,
): Promise<AsyncJobAlarmRetirement> {
  const failed = new Set(recovery.failedJobIds);
  const alarmsOf = (rows: unknown[]) =>
    rows
      .map((row) => (row ?? {}) as { id?: unknown; callback?: unknown; payload?: unknown })
      .filter(
        (row): row is { id: string; callback: string; payload?: unknown } =>
          typeof row.id === "string" &&
          typeof row.callback === "string" &&
          ASYNC_JOB_ALARM_CALLBACKS.includes(row.callback),
      );
  const cancelled: string[] = [];
  for (const alarm of alarmsOf(await host.listSchedules())) {
    const payload = (alarm.payload ?? {}) as { jobId?: unknown };
    if (
      alarm.callback === "executeAsyncJob" &&
      typeof payload.jobId === "string" &&
      failed.has(payload.jobId)
    ) {
      continue;
    }
    try {
      if (await host.cancelSchedule(alarm.id)) cancelled.push(alarm.id);
    } catch {
      // Best-effort: the re-list below reports it remaining and the
      // next onStart retries.
    }
  }
  return { cancelled, remaining: alarmsOf(await host.listSchedules()).map((a) => a.id) };
}

/** The onStart port: the queued recovery plus the alarm host, in one call. */
export interface AsyncJobAlarmRetirementOnStartHost extends AsyncJobAlarmRetirementHost {
  recoverQueued: () => Promise<AsyncJobRecoveryResult>;
}

/**
 * Issue #7506 (slice 2c, fix) — the onStart alarm-retirement
 * sequence, in the SupraTik service: re-arm this session's queued
 * rows on the scheduler host, then retire this instance's leftover
 * async-job alarms, keeping the local wakeup of any job whose
 * remote re-arm failed, and log the re-listed remainder as the
 * retirement proof trail. Best-effort inside the caller's guard: a
 * retirement failure cancels nothing further and the next start
 * retries (the caller keeps its try/catch).
 */
export async function retireAsyncJobAlarmsOnStart(
  host: AsyncJobAlarmRetirementOnStartHost,
): Promise<AsyncJobAlarmRetirement> {
  const recovery = await host.recoverQueued();
  const retired = await retireAsyncJobAlarms(
    { listSchedules: host.listSchedules, cancelSchedule: host.cancelSchedule },
    recovery,
  );
  structuredLog.info("orchestrator.on_start_async_job_alarms_retired", {
    message: "[OrchestratorAgent][onStart] Async-job alarms retired to ScheduledAgent.",
    cancelled: retired.cancelled,
    remaining: retired.remaining,
  });
  return retired;
}
