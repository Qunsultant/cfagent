/**
 * Issue #6796 (SupraFlo R2 parity slice A1) — the Worker-side
 * pipeline tick.
 *
 * The Worker cron (`*\/30`, wrangler.jsonc) fires due pipeline
 * schedules WITHOUT the ScheduledAgent DO alarm: the tick
 * collects the specs from the control plane
 * (collectPipelineScheduleSpecs — the same set the Think
 * declarations used to carry), drops the specs the owner
 * paused or deleted (the D1 unified-schedules filter, #4351),
 * skips a job whose instance is already running/queued (the
 * engine claim is the exactly-once gate; the tick never fires
 * into it), fires an interval spec when its last D1 run
 * started at least one interval ago (never-run = due), fires
 * a cron spec through isDue (sub-daily opt-in), and dispatches
 * each due spec through the widened scheduled dispatch (R2 by
 * default). One failing dispatch never stops the others.
 *
 * The pipeline leg runs ONLY from this Worker tick: the DO's
 * getScheduledTasks returns {} (no Think declarations, no
 * double-fire). The DO's onCron still evaluates goals and
 * discrete jobs (slice C owns that move).
 */
import {
  collectPipelineScheduleSpecs,
  createScheduledAgentPipelineControl,
  dispatchScheduledPipelineJob,
  pipelineScheduleTaskId,
  type ScheduledTasksPipelineDeps,
} from "../../../agents/scheduledTasksPipeline";
import { readPipelineDispatcherSeams } from "../doors/pipelineDispatcher";
import { createD1UnifiedSchedulePorts } from "../../../data/createUnifiedSchedulePorts";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore,
} from "../../../data/d1JobRunRecordAdapter";
import {
  declaredTaskIntervalSeconds,
  filterUndeclaredTasks,
  seedDeclaredTaskRecords,
} from "../../../services/unifiedScheduleManagement";
import { isDue } from "../../../schedule";
import { loadFeedJobConfigSnapshotOrDefaults } from "@supra/tap";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import type { Env } from "../../../types";

/** Module logger on the S2 structured-logging seam (#3515 S3 ratchet). */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/pipelineTick",
});

export interface PipelineTickResult {
  /** Specs dispatched this tick. */
  fired: number;
  /** Specs evaluated but not dispatched (not due / running / paused). */
  skipped: number;
  /** Specs whose dispatch threw, with the reason — the tick never fails for one job. */
  errors: Array<{ jobId: string; reason: string }>;
}

/**
 * Fire every due pipeline schedule once. Best-effort per spec:
 * a dispatch failure is reported, never thrown, so one wedged
 * job cannot starve the other 120 specs. No AGENT_DB ⇒ no
 * specs ⇒ an empty result, never a throw.
 */
export async function fireDuePipelineSchedules(
  env: Env,
  now: Date,
): Promise<PipelineTickResult> {
  const result: PipelineTickResult = { fired: 0, skipped: 0, errors: [] };
  const seams = readPipelineDispatcherSeams(env);
  // #6799 — the feed-job config resolves once per tick (one D1
  // read) and rides the tick's context, so every feed run this
  // tick shares one snapshot. A transport failure reading the
  // rows degrades to env + file defaults (the previous behavior)
  // and is logged, never fails the tick; an invalid stored row
  // still throws, by name.
  const feedJobConfig = await loadFeedJobConfigSnapshotOrDefaults(env, (err) =>
    structuredLog.warn("pipeline_tick.feed_job_config_load_failed", {
      message: `[pipeline-tick] feed-job config could not be read — running this tick on env + file defaults: ${err instanceof Error ? err.message : String(err)}`,
    }),
  );
  const ctx: ScheduledTasksPipelineDeps = {
    env,
    feedJobConfig,
    ...(seams.control ? { control: seams.control } : {}),
    ...(seams.startWorkflow ? { startWorkflow: seams.startWorkflow } : {}),
    ...(seams.workflowStatus ? { workflowStatus: seams.workflowStatus } : {}),
  };
  const specs = await collectPipelineScheduleSpecs(undefined, undefined, ctx);
  if (specs.length === 0) return result;
  // Issue #4351 — one declaration filter for every firer: a
  // pipeline task the user paused or deleted is not fired, so
  // the D1 unified store (#6503) gates the tick exactly as it
  // gated the Think declarations.
  const d1 = ctx.env.AGENT_DB;
  if (!d1) return result;
  const { unifiedSchedules } = createD1UnifiedSchedulePorts({ d1 });
  const declared: Record<string, (typeof specs)[number]> = {};
  for (const spec of specs) {
    declared[pipelineScheduleTaskId(spec)] = spec;
  }
  // #7523 — seed one unified_schedules row per declared pipeline
  // spec before firing, through the existing declared-task seeder.
  // The dispatch stamps run_schedule_id = pipeline-job:<jobId>, an
  // FK to unified_schedules; nobody seeded that row, so every
  // scheduled pipeline firing failed the instance insert under FK
  // enforcement. Seeding never overwrites an operator row, so a
  // pause/delete still wins in the filter below.
  await seedDeclaredTaskRecords(
    unifiedSchedules,
    specs
      .filter((spec) => spec.cron ?? spec.interval)
      .map((spec) => ({
        taskId: pipelineScheduleTaskId(spec),
        schedule: (spec.cron ?? spec.interval) as string,
      })),
    now.toISOString(),
  );
  const eligible = await filterUndeclaredTasks(unifiedSchedules, declared);
  const control = createScheduledAgentPipelineControl(undefined, undefined, ctx);
  const runStore = new D1JobRunRecordStore(createD1JobRunRecordDb(d1 as never, env));
  const nowMs = now.getTime();
  for (const spec of specs) {
    const taskId = pipelineScheduleTaskId(spec);
    if (!eligible[taskId]) {
      result.skipped += 1;
      continue;
    }
    const schedule = spec.cron ?? spec.interval;
    if (!schedule) {
      result.skipped += 1;
      continue;
    }
    try {
      // A live run holds the instance: never fire into it.
      const view = await control.getJob(spec.jobId);
      const state = view.instance?.state;
      if (state === "running" || state === "queued") {
        result.skipped += 1;
        continue;
      }
      const lastRun = await runStore.latestByJob(spec.jobId);
      const lastStarted = lastRun?.started;
      let due: boolean;
      if (spec.cron) {
        due = isDue(spec.cron, lastStarted, now, undefined, { subDailyOptIn: true });
      } else {
        const intervalSeconds = declaredTaskIntervalSeconds(schedule);
        if (intervalSeconds === null) {
          result.skipped += 1;
          continue;
        }
        // Never-run = due; otherwise the last run must be at
        // least one interval old.
        due =
          !lastStarted ||
          nowMs - Date.parse(lastStarted) >= intervalSeconds * 1000;
      }
      if (!due) {
        result.skipped += 1;
        continue;
      }
      await dispatchScheduledPipelineJob(undefined, undefined, ctx, spec.jobId, spec.nodePath, taskId);
      result.fired += 1;
    } catch (error) {
      result.errors.push({
        jobId: spec.jobId,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return result;
}
