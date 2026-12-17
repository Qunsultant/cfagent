/**
 * SupraTik core — Declared tasks + onStart recoveries/reconciles, in load-bearing order (#7622).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import type { ThinkScheduledTasks } from "../../../actors/thinkAdapter";
import { declareStockCopilotTasks } from "../../../agents/orchestrator/scheduledTasksCopilot";
import { declareStrategyScanObserveTasks } from "../../../agents/orchestrator/scheduledTasksObserve";
import {
  ensureStrategyScanSchedule,
  getScreenerExecutionContext,
  removeUnownedBaselineSchedules,
} from "../../../agents/orchestrator/scheduleMaintenance";
import { watchdogMissedSchedules } from "../../../agents/orchestrator/scheduleWatchdog";
import { settleOrphanedPipelineRuns } from "../../../agents/scheduledTasksPipeline";
import { createD1UnifiedSchedulePorts } from "../../../data/createUnifiedSchedulePorts";
import { ensureFrameworkQueueIndexes } from "../../../data/frameworkQueueIndexSchema";
import { makeScheduleAlarmsPort } from "../../../server/routes/handlers/schedules";
import { armHeartbeatAlarm } from "../../../services/heartbeatClock";
import { resolveEffectiveScheduleFloor } from "../../../services/scheduleControls";
import { reconcileSystemScheduleRecords } from "../../../services/unifiedScheduleManagement";
import {
  boundedPipelineHostStartupLeg,
  structuredLog,
} from "../config/host";

export const scheduledAgentOnStartService = {
  /**
   * Think scheduled-task declarations: the observe + copilot
   * declarations moved here in SupraTik phase 1 item 4. The observe
   * handler records occurrences on this host; the copilot handler
   * records the firing here and RPCs the cycle to the orchestrator's
   * `executeCopilotCycle` entry point, where the cycle state lives.
   * The pipeline declares nothing here (#6796): the Worker-side tick
   * (fireDuePipelineSchedules) fires from the same spec set
   * (collectPipelineScheduleSpecs), so the schedules cannot
   * double-fire.
   */
  async getScheduledTasks(this: ScheduledAgentRuntime): Promise<ThinkScheduledTasks> {
    const observeTasks = await declareStrategyScanObserveTasks(undefined, undefined, 
      this.scheduledTasksObserveContext(),
    );
    const copilotTasks = await declareStockCopilotTasks(undefined, undefined, 
      this.scheduledTasksCopilotContext(),
    );
    return { ...observeTasks, ...copilotTasks };
  },

  /**
   * Issue #4002: Cloudflare Agents lifecycle — settle the
   * pipeline runs orphaned by a host restart. A live run cannot
   * survive its host's death, so any instance still marked
   * `running` at start is settled as failed with a named orphan
   * error, and the job is dispatchable again (a re-armed feed
   * run from the Orchestrator's onStart recovery depends on
   * this: the dispatch forces this host to start, and onStart
   * precedes any dispatch). Best-effort by the same rule as the
   * Orchestrator's onStart recoveries: a settle failure is
   * logged and never fails startup.
   */
  async onStart(this: ScheduledAgentRuntime, props?: Record<string, unknown>): Promise<void> {
    await this.host.superOnStart(props);
    // Issue #3121 (SupraTik phase 1, item 1) — the schedules routes
    // and the callback-run wrapper read the managed settings
    // (kill-switch, firing rate) from mas_settings on THIS host's
    // storage now; ensure the table here (and per request in
    // onRequest) so a fresh instance never reads a missing table.
    // Best-effort like the legs below: a failed ensure is logged,
    // never fails startup — the per-request ensure retries loudly.
    try {
      await this.ensureScheduleTables();
    } catch (error) {
      structuredLog.error("scheduledAgent.on_start_schedule_tables_failed", {
        message: "[ScheduledAgent][onStart] Could not ensure the schedule settings table (the per-request ensure will retry):",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      const { settled } = await boundedPipelineHostStartupLeg(
        this.feedEnvStrings(),
        () => settleOrphanedPipelineRuns(undefined, undefined, this.pipelineContext()),
      );
      if (settled.length > 0) {
        structuredLog.info("scheduledAgent.on_start_orphaned_pipeline_runs_settled", {
          message: `[ScheduledAgent][onStart] Settled ${settled.length} orphaned pipeline run(s) from a host restart:`,
          settled,
        });
      }
    } catch (error) {
      structuredLog.error("scheduledAgent.on_start_orphaned_pipeline_runs_settle_failed", {
        message: "[ScheduledAgent][onStart] Could not settle orphaned pipeline runs:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    // Issue #4234 (ADR 0030) — arm the one recurring heartbeat alarm
    // (`scheduleEvery`, `onCron` in-process). Best-effort by the same
    // rule as the recoveries above: the ensure-pattern is idempotent
    // (a present alarm is a no-op), and a failed arm is logged and
    // never fails startup — the hourly Worker watchdog re-arms a
    // missing alarm, so a missed arm here is recovered within the
    // hour.
    try {
      const result = await boundedPipelineHostStartupLeg(
        this.feedEnvStrings(),
        () => armHeartbeatAlarm(this, this.host.workerEnv()),
      );
      structuredLog.info("scheduledAgent.on_start_heartbeat_alarm", {
        message: `[ScheduledAgent][onStart] Heartbeat alarm ${result.armed ? "armed" : "already armed"}.`,
      });
    } catch (error) {
      structuredLog.error("scheduledAgent.on_start_heartbeat_alarm_failed", {
        message: "[ScheduledAgent][onStart] Could not arm the heartbeat alarm — the hourly watchdog will re-arm it:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      // Issue #3788 (SupraTik phase 1, item 3 — moved from
      // OrchestratorAgent): run the missed-schedule watchdog once,
      // on the same maintenance path as the reconcile below.
      // Best-effort: a watchdog problem never blocks startup. The
      // recurring watchdog itself is a stored schedule now (issue
      // #6503): the reconcile below seeds it, it does not arm here.
      await this.watchdogMissedSchedules();
    } catch (error) {
      structuredLog.warn("scheduledAgent.on_start_schedule_watchdog_failed", {
        message: "[ScheduledAgent][onStart] Schedule watchdog setup failed:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      // Issue #6503 (SupraTik phase 1, item 3 — moved from
      // OrchestratorAgent): seed + reconcile the six stored system
      // schedules (token-renewal, retention, nightly-research, the
      // two sweeps, the watchdog): missing records are created
      // paused on the monthly interval, stale sub-floor arms are
      // cancelled, and an active record whose alarm died is
      // re-armed at its stored timing. Best-effort: a reconcile
      // failure never blocks startup; the next start retries. The
      // old per-user orchestrator alarms for these six are retired
      // by the orchestrator's own onStart
      // (retireSystemScheduleAlarms) — this host only ever sees its
      // own alarms.
      const context = await this.getScreenerExecutionContext().catch(() => undefined);
      const floorSeconds = resolveEffectiveScheduleFloor(this.host.sql, this.host.workerEnv()).seconds;
      const reconciled = await reconcileSystemScheduleRecords(
        {
          store: createD1UnifiedSchedulePorts({
            d1: this.host.bindings.agentDb,
          }).unifiedSchedules,
          alarms: makeScheduleAlarmsPort(
            {
              listSchedules: () => this.host.listSchedules(),
              getScheduleById: (id) => this.host.getScheduleById(id),
              cancelSchedule: (id) => this.host.cancelSchedule(id),
              schedule: (when, callback, payload, options) =>
                this.host.schedule(when, callback as never, payload, options),
              scheduleEvery: (intervalSeconds, callback, payload) =>
                this.host.scheduleEvery(intervalSeconds, callback as never, payload),
            },
            { resolveFloor: () => floorSeconds },
          ),
        },
        new Date().toISOString(),
        { userLogin: context?.userLogin ?? null, intervalSeconds: floorSeconds },
      );
      structuredLog.info("scheduledAgent.on_start_system_schedules_reconciled", {
        message: "[ScheduledAgent][onStart] System schedules reconciled.",
        seeded: reconciled.seeded,
        armed: reconciled.armed,
        adopted: reconciled.adopted,
        cancelledStaleAlarms: reconciled.cancelledStaleAlarms,
        cancelledByConfig: reconciled.cancelledByConfig,
        skippedLedgerSweepNoUser: reconciled.skippedLedgerSweepNoUser,
      });
    } catch (error) {
      structuredLog.warn("scheduledAgent.on_start_system_schedules_reconcile_failed", {
        message: "[ScheduledAgent][onStart] System schedule reconciliation failed:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      // Issue #2280 (SupraTik phase 1, item 3): the framework alarm
      // queue (cf_agents_jobs) has no index on time, so every alarm
      // scans it. Create the seek indexes on THIS host's queue: the
      // schedule reconciliation above has forced the framework table
      // to exist by touching the queue, and the framework creates it
      // lazily. Best-effort: a failure never blocks startup; the
      // next start retries. (The orchestrator keeps its own call —
      // its queue still exists until items 4/5/6 retire its alarms.)
      ensureFrameworkQueueIndexes(this.host.sql);
    } catch (error) {
      structuredLog.warn("scheduledAgent.on_start_framework_queue_index_failed", {
        message: "[ScheduledAgent][onStart] Framework queue index setup failed:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      // Issue #3899 (RC1) (SupraTik phase 1, item 4 — moved from
      // OrchestratorAgent): re-reconcile the Think scheduled-task
      // declaration after start — a cold start landing after the
      // stored screener context exists (a redeploy, an eviction)
      // must re-evaluate the declaration against it, or the copilot
      // task stays undeclared until the next reconcile. Best-effort
      // by the same rule as every reconcile: a failure is logged,
      // never thrown — startup must never block because the
      // scheduler could not be re-armed.
      await this.host.reconcileScheduledTasks();
    } catch (error) {
      structuredLog.warn("scheduledAgent.on_start_declared_tasks_reconcile_failed", {
        message: "[ScheduledAgent][onStart] Could not reconcile the declared scheduled tasks:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      // Issue #3121 (SupraTik phase 1, item 5) — re-arm this host's
      // queued async jobs (feed jobs minted here) at start. Same leg
      // as the orchestrator's, session-scoped: each host recovers
      // its own rows, so the orchestrator's legs stay for its rows.
      // Best-effort: a recovery failure never blocks startup.
      await this.recoverQueuedAsyncJobs();
    } catch (error) {
      structuredLog.error("scheduledAgent.on_start_queued_async_jobs_reschedule_failed", {
        message: "[ScheduledAgent][onStart] Could not reschedule queued async jobs:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      // Issue #3907 (SupraTik phase 1, item 5) — fail fast this
      // host's orphaned `running` rows whose executor died with the
      // DO. Same leg as the orchestrator's, its own try/catch so a
      // bad row never fails startup.
      await this.recoverStaleRunningAsyncJobs();
    } catch (error) {
      structuredLog.error("scheduledAgent.on_start_stale_running_async_jobs_recovery_failed", {
        message: "[ScheduledAgent][onStart] Could not recover stale running async jobs:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      // Issue #3784 (SupraTik phase 1, item 5) — run the
      // stale-async-job sweep once at start, on the same maintenance
      // path as the recoveries above. Session-scoped (this host's
      // rows) plus the shared orchestrator's rows via the method's
      // fan-out. Best-effort: a sweep problem never blocks startup.
      await this.sweepStaleAsyncJobs();
    } catch (error) {
      structuredLog.warn("scheduledAgent.on_start_stale_async_job_sweep_failed", {
        message: "[ScheduledAgent][onStart] Stale async-job sweep setup failed:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      // Issue #275 (SupraTik phase 1, item 6 — moved from
      // OrchestratorAgent): the hourly full-catalog strategy scan
      // rides the same authenticated maintenance path (armed once
      // per user). With no stored context the unowned baselines are
      // cleaned instead. Best-effort: a maintenance problem never
      // blocks startup. migrateLegacyScreenSchedules does NOT move
      // (item 6: host-bound legacy cleanup — it can only cancel
      // alarms on the host it runs on, and the legacy alarms live
      // on the orchestrator); ensureIvHistoryCollectionRecord does
      // NOT move either (record-only adoption of an alarm that only
      // exists on the orchestrator — nothing arms collectIvHistory
      // anywhere). Both stay on the orchestrator's onStart.
      const context = await this.getScreenerExecutionContext().catch(() => undefined);
      if (context?.userLogin) {
        await this.ensureStrategyScanSchedule(context);
      } else {
        await this.removeUnownedBaselineSchedules();
      }
    } catch (error) {
      structuredLog.warn("scheduledAgent.on_start_schedule_maintenance_failed", {
        message: "[ScheduledAgent][onStart] Schedule maintenance failed:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
    try {
      // Issue #618 (SupraTik phase 1, item 6 — moved from
      // OrchestratorAgent): run the stale-ledger sweep once at
      // start, on the same maintenance path. Unlike the async-job
      // sweep above (session-scoped rows, additive), the ledger
      // sweep targets the same shared tables whichever host fires
      // it, so it runs here only — the orchestrator's leg is
      // removed, not kept. The execution still runs on the
      // orchestrator via the method's RPC; the recurring sweep is
      // the stored schedule the reconcile seeds above.
      // Best-effort: a sweep problem never blocks startup.
      const context = await this.getScreenerExecutionContext();
      if (context?.userLogin) {
        await this.sweepStaleLedgerTasks({ userLogin: context.userLogin });
      }
    } catch (error) {
      structuredLog.warn("scheduledAgent.on_start_stale_task_sweep_failed", {
        message: "[ScheduledAgent][onStart] Stale-task sweep setup failed:",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
};
