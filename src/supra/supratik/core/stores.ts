/**
 * SupraTik core — Goal/schedule stores, run ledger reads/writes, tick history, approvals store (#7614-#7622 extraction).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { ScheduledAgentRuntime } from "../ports/host";
import type { ScheduleCallbackRecordFailure } from "../../../agents/orchestrator/scheduleCallbackRunRecords";
import {
  GOAL_RUN_JOB_RUN_RECORD_CAP_ENV_VAR,
  resolveGoalRunJobRunRecordCap,
} from "../../../config/goalRunRetention";
import {
  createJobRunRecordAdapter,
  recordLedgerRunD1,
  resolveLedgerAttribution,
} from "../../../data/createJobRunRecordPorts";
import { createD1UnifiedSchedulePorts } from "../../../data/createUnifiedSchedulePorts";
import { createD1PendingScheduleApprovalPort } from "../../../data/d1PendingScheduleApprovalsAdapter";
import { createD1ScheduleTickHistoryAdapter } from "../../../data/d1ScheduleTickHistoryAdapter";
import type {
  ScheduleStore,
  UnifiedScheduleRecord,
} from "../../../data/unifiedSchedulePorts";
import type {
  ScheduledGoal,
  ScheduleTick,
} from "../../../schedule";
import type { AgentScheduleLoopSettingsResolution } from "../../../services/agentScheduleLoopSettings";
import {
  createGoalScheduleService,
  loadGoalRecordsFromStore,
  saveGoalsToStore,
  type GoalScheduleService,
} from "../../../services/goalScheduleService";
import {
  buildJobRunRecord,
  type JobRunRecord,
} from "../../../services/jobRunRecords";
import { structuredLog } from "../config/host";

export const scheduledAgentStoresService = {
  /**
   * Issue #6503 — the unified schedule store for this DO is D1 ONLY
   * (owner direction 2026-11-25, FAIL CLOSED): built from the bound
   * AGENT_DB, and it THROWS when the binding is absent — no DO
   * fallback, no KV fallback. Deploy must bind AGENT_DB on this host.
   * The DO `unified_schedules` table and the `"goals"` KV key are
   * never read or written; D1 starts empty (NO-COPY).
   */
  async unifiedScheduleStore(this: ScheduledAgentRuntime): Promise<ScheduleStore> {
    return createD1UnifiedSchedulePorts({ d1: this.host.bindings.agentDb }).unifiedSchedules;
  },

  async getGoals(this: ScheduledAgentRuntime): Promise<ScheduledGoal[]> {
    return (await this.loadGoalRecords()).goals;
  },

  /**
   * Issue #6935 slice 5 — the goal load/save live once in the
   * Worker-side goal service (`src/services/goalScheduleService.ts`).
   * This host's methods delegate to it, passing this host's D1 store;
   * the firing engine (`onCron`,
   * `triggerGoal`) and the approval/tick paths call these wrappers
   * exactly as before.
   */
  async loadGoalRecords(this: ScheduledAgentRuntime): Promise<{
    goals: ScheduledGoal[];
    records: UnifiedScheduleRecord[];
  }> {
    return loadGoalRecordsFromStore(await this.unifiedScheduleStore());
  },

  async saveGoals(this: ScheduledAgentRuntime, 
    goals: ScheduledGoal[],
    existing?: UnifiedScheduleRecord[],
  ): Promise<void> {
    return saveGoalsToStore(
      await this.unifiedScheduleStore(),
      goals,
      existing,
    );
  },

  /**
   * Issue #6935 slice 5 — the goal service bound to this host's D1
   * store. The agent's goal methods
   * delegate to it; the firing/approval/tick parts stay here. The
   * optional gate is the pre-resolved agentic-loop resolution for
   * `addGoal` (the agent reads the owner-managed settings through
   * its Orchestrator stub); callers that pass none get the service's
   * fail-closed refusal for agentic-loop creates.
   */
  async goalService(this: ScheduledAgentRuntime, 
    agenticLoopGate?: AgentScheduleLoopSettingsResolution | null,
  ): Promise<GoalScheduleService> {
    return createGoalScheduleService({
      env: this.host.workerEnv(),
      store: await this.unifiedScheduleStore(),
      ...(agenticLoopGate !== undefined ? { agenticLoopGate } : {}),
    });
  },

  /**
   * Issue #6503 step 13 — the goal-run retention cap, resolved
   * from this agent's env (the managed leg needs the cross-DO
   * mirror follow-up: this agent's storage cannot see the
   * orchestrator's mas_settings, so a managed
   * `goalRun.jobRunRecordCap` does not reach the ledger yet;
   * env/default governs until then — 500 records).
   */
  jobRunRecordCap(this: ScheduledAgentRuntime): number {
    return resolveGoalRunJobRunRecordCap({
      env: (this.host.workerEnv() as unknown as Record<string, unknown> | undefined)?.[
        GOAL_RUN_JOB_RUN_RECORD_CAP_ENV_VAR
      ],
    });
  },

  /**
   * Issue #7320 slice 2 — the tick-history store: D1
   * (`schedule_tick_history`, migration 0002), fail-closed when
   * AGENT_DB is unbound — no DO fallback, no KV fallback. Deploy
   * must bind AGENT_DB on this host (already true for the goals
   * store, #6503).
   */
  tickHistoryStore(this: ScheduledAgentRuntime) {
    return createD1ScheduleTickHistoryAdapter({ d1: this.host.bindings.agentDb });
  },

  /** The D1 pending-approvals port (same fail-closed binding). */
  approvalsStore(this: ScheduledAgentRuntime) {
    return createD1PendingScheduleApprovalPort({ d1: this.host.bindings.agentDb });
  },

  /**
   * Record one cron tick (append-only; the store caps reads at 50).
   * Best-effort — see the swallow rule in the body.
   */
  async recordTick(this: ScheduledAgentRuntime, tick: ScheduleTick): Promise<void> {
    // Best-effort: the tick already happened (or failed to run); a
    // tick write that cannot reach D1 is logged, never thrown — a
    // lost tick record must not crash the alarm (the same swallow
    // rule as the audit post below).
    try {
      await this.tickHistoryStore().recordTick(tick);
    } catch (error) {
      structuredLog.error("scheduledAgent.tick_record_failed", {
        message: `[ScheduledAgent][onCron] Could not record tick: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }
  },

  /**
   * Issue #2964 — per-run result records. Issue #6926 — the home
   * is the D1 run ledger (`job_run_records`, via
   * createJobRunRecordAdapter): the ScheduledAgent's goal rows
   * write and read there, alongside the engine's rows, so the one
   * merged ledger read (/api/ledger/runs) needs no DO half. The
   * old home (OrchestratorAgent DO SQLite, shared instance, reached
   * through the ledger post) keeps its pre-cutover rows, unread —
   * no backfill, no migration, no projection. Issue #6101 (step 9,
   * Q6) retires the legacy DO key-value `"jobRunRecords"` key: no
   * read or write touches it, and no contents are migrated —
   * pre-cutover KV rows stay in storage, unread. Recording never
   * breaks a tick: a failed or absent store returns false (the
   * caller hears about it through the boolean / onRecordFailure
   * hook), so a run that happened but left no record is still
   * visible via the tick.
   */
  async getJobRuns(this: ScheduledAgentRuntime): Promise<JobRunRecord[]> {
    const store = createJobRunRecordAdapter(this.host.workerEnv());
    if (!store) return [];
    return store.listRecent(this.jobRunRecordCap());
  },

  /**
   * Issue #5085 (S6): returns whether the row landed. Recording
   * never breaks the tick — but a swallowed store failure is
   * unobservable, so a caller that supplied a hook hears about it
   * (best-effort; a throwing hook is swallowed too). Callers that
   * need the claim (the watchdog sweep) skip their alert when the
   * row did not land, so the finding recurs next tick and the claim
   * is retried rather than alerting without a claim.
   */
  async recordJobRun(this: ScheduledAgentRuntime, 
    record: Omit<JobRunRecord, "system">,
    onRecordFailure?: (failure: ScheduleCallbackRecordFailure) => void,
  ): Promise<boolean> {
    try {
      // Issue #5102 (F5 of #5094): the scheduled agent's rows are
      // scheduling records — the tick loop carries no firing binding
      // in scope (goals carry creation provenance, not a binding),
      // and F3's rule forbids a fresh ambient read at fire time, so
      // these rows stamp explicit nulls and still record. The
      // brokered execution a goal dispatches records its own tuple
      // through its own write site (schedule callback payload,
      // broker preview/execute, policy verdict).
      const built = buildJobRunRecord({
        system: "scheduled-agent-goal",
        accountType: record.accountType ?? null,
        accountId: record.accountId ?? null,
        bindingScope: record.bindingScope ?? null,
        bindingSource: record.bindingSource ?? null,
        ...record,
      });
      const store = createJobRunRecordAdapter(this.host.workerEnv());
      // Issue #6926 — the D1 run ledger is the only home: no
      // store, or a failed write, means the row did not land
      // (false + the hook), never a ledger-post row. The throw
      // routes through the catch below so onRecordFailure hears
      // about it. The D1 insert is retry-safe by key (the unique
      // index on (jobId, started, finished)): a retry of the same
      // identity is a no-op, so the watchdog's exactly-once claim
      // (the row IS the claim for (goal, expected tick)) holds
      // exactly as it did on the ledger post.
      if (!store) {
        throw new BusinessError("FAILURE_LEDGER_STORE_UNAVAILABLE");
      }
      // S1 (#6115, §4) — the scheduled agent's records carry no
      // tenant/platform; the attribution (resolveLedgerAttribution,
      // always total) fills both before the store write, so the NOT
      // NULL columns are never null. A direct store.record here
      // would stamp nulls and violate.
      await recordLedgerRunD1(store, built, resolveLedgerAttribution(this.host.workerEnv()));
      return true;
    } catch (err) {
      if (onRecordFailure) {
        try {
          onRecordFailure({
            jobId: record.jobId,
            operation: record.operation,
            outcome: record.outcome,
            error: err instanceof Error ? err.message : String(err),
          });
        } catch {
          // Reporting a failed record must never break the tick either.
        }
      }
      return false;
    }
  },

  /** Per-run history for one goal (newest first), or all goals. */
  async listJobRuns(this: ScheduledAgentRuntime, jobId?: string, limit: number = 50): Promise<JobRunRecord[]> {
    const runs = await this.getJobRuns();
    const filtered = jobId ? runs.filter((r) => r.jobId === jobId) : runs;
    return filtered.slice(0, Math.max(1, Math.min(200, limit)));
  },

  /** One goal's newest run, or undefined when it never ran. */
  async getLatestJobRun(this: ScheduledAgentRuntime, jobId: string): Promise<JobRunRecord | undefined> {
    const runs = await this.getJobRuns();
    return runs.find((r) => r.jobId === jobId);
  },
};
