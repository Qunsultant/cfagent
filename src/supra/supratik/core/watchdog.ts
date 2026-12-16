/**
 * SupraTik core — Missed-schedule watchdog (#7614/#7622 extraction).
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import { nameLedgerWriteFailure } from "../../../agents/orchestrator/scheduleCallbackRunRecords";
import { RECORDED_SCHEDULE_CALLBACKS } from "../../../agents/orchestrator/scheduleCallbacks";
import { getScreenerExecutionContext } from "../../../agents/orchestrator/scheduleMaintenance";
import {
  formatMissedScheduleAlertDetail,
  watchdogMissedSchedules,
  type ScheduleWatchdogDeps,
  type ScheduleWatchdogSweepResult,
} from "../../../agents/orchestrator/scheduleWatchdog";
import { postSlackText } from "../../../agents/resourceGoals";
import { fetchSlackPost } from "@supra/pub";
import { resolveMissedScheduleGraceMs } from "../../../config/missedScheduleAlert";
import { renderChannelText } from "../../../outcomes/outcomeAspects";
import type { ScheduledGoal } from "../../../schedule";
import type { JobRunRecord } from "../../../services/jobRunRecords";
import {
  findMissedGoalFiring,
  missedFiringDetail,
  SCHEDULE_WATCHDOG_HEARTBEAT_JOB_ID,
} from "../../../services/scheduleWatchdog";
import type { ScheduledAgentCronOpts } from "../config/host";
import {
  createFirstSeenStoreD1,
  createWatchdogMarkerDb,
} from "../core/goals";

export const scheduledAgentWatchdogService = {
  /**
   * Issue #3788 — the goals watchdog, run at the end of every onCron
   * tick (after the due-goal loop, so runs recorded on this tick are
   * visible). For each enabled goal it asks the pure core whether the
   * goal missed its most recent expected tick; every finding emits
   * all three signals, claim-first in ledger order:
   *   1. a runs-ledger record (outcome "skipped", detail
   *      "missed-fire: ..." / "invalid-cron: ...") — the record IS
   *      the exactly-once claim for (goal, expected tick);
   *   2. a durable audit event (schedule.goal.missed_fire, code
   *      missed_fire / invalid_cron) through the lifecycle sink;
   *   3. a Slack alert through the existing postSlackText seam
   *      (webhook first, bot token second — the #1819 seam).
   * The watchdog NEVER stamps lastRun (the alert branch's rule: a
   * missed fire must not suppress the next evaluation) and never
   * fails the tick: per-goal try/catch, and a Slack failure is a
   * tick error, not a tick failure. A grace of 0 disables it
   * entirely (no findings, no heartbeat).
   *
   * The heartbeat: one ledger row per tick (job
   * schedule-watchdog-heartbeat, outcome success, examined/missed
   * counts). No heartbeat in 24h means the tick path itself is dead
   * — the Worker cron triggers are deployment-only and have no
   * per-trigger watchdog of their own. The heartbeat shares the
   * 500-record cap with goal runs (documented trade-off: ~48
   * heartbeat rows a day against ~7 days of retained history at
   * current goal volume; the 50-tick history stays the
   * short-term proof either way).
   */
  async runScheduleWatchdog(this: ScheduledAgentRuntime, 
    now: Date,
    goals: ScheduledGoal[],
    opts?: ScheduledAgentCronOpts,
  ): Promise<{ examined: number; missed: number; errors: string[] }> {
    const result = { examined: 0, missed: 0, errors: [] as string[] };
    const graceMs = resolveMissedScheduleGraceMs(this.host.workerEnv() as { MISSED_SCHEDULE_GRACE_MINUTES?: string });
    if (graceMs <= 0) return result;
    // Issue #5085 (S6): the audit half of the shared ledger-write
    // namer for this agent — the goal-schedule audit sink accepts
    // any string event type, so schedule.ledger_write_failed posts
    // through it (fire-and-forget; the sink swallows its own
    // failures, so naming a failed write can never fail the tick).
    const auditLedgerWriteFailure = (
      type: string,
      agent: "orchestrator",
      payload: Record<string, unknown>,
    ): void => {
      void this.postScheduleAuditEvent({ type, agent, payload });
    };
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const runs = await this.getJobRuns().catch(() => [] as JobRunRecord[]);
    const runsByGoal = new Map<string, JobRunRecord[]>();
    for (const run of runs) {
      const list = runsByGoal.get(run.jobId) ?? [];
      list.push(run);
      runsByGoal.set(run.jobId, list);
    }
    // First-seen attribution (same rule as the durable-schedule
    // sweep): a goal first observed after its expected tick is never
    // flagged for that tick. Stamped once per id, pruned to live goals.
    // Issue #7424 — the map lives in D1 behind the FirstSeenStore
    // port now (createFirstSeenStoreD1); the DO key is orphaned dead
    // data, never read again.
    let firstSeen: Record<string, string> = {};
    try {
      const firstSeenStore = createFirstSeenStoreD1(
        createWatchdogMarkerDb(this.host.bindings.agentDb),
      );
      firstSeen = await firstSeenStore.load();
      let changed = false;
      for (const goal of goals) {
        if (!(goal.id in firstSeen)) {
          firstSeen[goal.id] = nowIso;
          changed = true;
        }
      }
      for (const id of Object.keys(firstSeen)) {
        if (!goals.some((g) => g.id === id)) {
          delete firstSeen[id];
          changed = true;
        }
      }
      if (changed) await firstSeenStore.save(firstSeen);
    } catch {
      // A first-seen failure fails closed to "unseen": no finding can
      // be attributed, but the sweep still runs and heartbeats.
      firstSeen = {};
    }
    for (const goal of goals) {
      if (!goal.enabled) continue;
      result.examined++;
      try {
        const firstSeenAtMs = firstSeen[goal.id] ? Date.parse(firstSeen[goal.id]) : undefined;
        const finding = findMissedGoalFiring({
          goal,
          runs: runsByGoal.get(goal.id) ?? [],
          firstSeenAtMs: Number.isFinite(firstSeenAtMs) ? firstSeenAtMs : undefined,
          nowMs,
          graceMs,
        });
        if (!finding) continue;
        const detail = missedFiringDetail(goal.id, finding, goal.cron);
        // Claim-first: the ledger record is the exactly-once claim.
        // Issue #5085 (S6): a failed claim write is named (audit +
        // coded OBS-1020) through the shared namer instead of
        // vanishing — and the goal is skipped this tick, so the
        // finding recurs next tick and the claim is retried rather
        // than alerting without a claim.
        const claimed = await this.recordJobRun(
          {
            jobId: goal.id,
            operation: goal.operation,
            started: nowIso,
            finished: nowIso,
            outcome: "skipped",
            triggeredBy: "scheduled",
            trigger: "scheduled",
            scheduleId: goal.id,
            asyncJobId: null,
            workflowId: null,
            detail,
          },
          nameLedgerWriteFailure(auditLedgerWriteFailure, "schedule.ledger_write_failed", {
            goalId: goal.id,
          }),
        );
        if (!claimed) continue;
        result.missed++;
        await this.auditGoalLifecycle("schedule.goal.missed_fire", goal.id, {
          operation: goal.operation,
          expectedTick: finding.expectedTickIso,
          lastRun: finding.lastRunIso ?? null,
          code: finding.code,
        });
        const text = renderChannelText(
          "missed_schedule_alert",
          "slack",
          {
            scheduleId: goal.id,
            kind: "goal",
            expectedTick: finding.expectedTickIso ?? "never (cron unparseable)",
            lastRun: finding.lastRunIso ?? "never",
            detail,
          },
          "legacy_missed_schedule_alert",
        );
        const delivered = await postSlackText({
          post: opts?.watchdogSlackPost ?? fetchSlackPost,
          env: this.host.slackEnv(),
          text,
        });
        if (!delivered.ok) {
          result.errors.push(
            `${goal.id}: missed-fire Slack alert undelivered: ${delivered.error ?? "unknown delivery failure"}`,
          );
        }
      } catch (err) {
        // Per-goal try/catch: one bad goal never fails the tick or
        // the watchdog's remaining goals.
        result.errors.push(
          `${goal.id}: schedule watchdog failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    // Heartbeat: the tick ran, with examined counts. Best-effort.
    // Issue #5085 (S6): a failed heartbeat write is named (audit +
    // coded OBS-1020) through the shared namer instead of vanishing
    // silently.
    await this.recordJobRun(
      {
        jobId: SCHEDULE_WATCHDOG_HEARTBEAT_JOB_ID,
        operation: "schedule.watchdog_heartbeat",
        started: nowIso,
        finished: nowIso,
        outcome: "success",
        triggeredBy: "scheduled",
        trigger: "scheduled",
        scheduleId: null,
        asyncJobId: null,
        workflowId: null,
        detail: `examined=${result.examined} missed=${result.missed}`,
      },
      nameLedgerWriteFailure(auditLedgerWriteFailure, "schedule.ledger_write_failed"),
    );
    return result;
  },

  /**
   * Issue #3121 (SupraTik phase 1, item 3) — the missed-schedule
   * watchdog context, moved as-is from OrchestratorAgent. The
   * module reads the missed-fire grace from THIS host's
   * mas_settings (where the schedules-home controls write after
   * item 1), the first-seen map from THIS host's storage, the
   * alarm list from THIS host's SDK schedules, and the ledger from
   * D1 — so the sweep watches the schedules this host owns.
   */
  async scheduleWatchdogContext(this: ScheduledAgentRuntime): Promise<ScheduleWatchdogDeps> {
    const ownerLogin = (await this.getScreenerExecutionContext())?.userLogin;
    return {
      // String env plus the typed D1 binding: the sweep resolves
      // its ledger/paused-state stores from the D1 binding, which
      // the string-only Slack env alone would strip.
      env: { ...this.host.slackEnv(), AGENT_DB: this.host.bindings.agentDb },
      sql: this.host.sql,
      storage: this.host.storage,
      // Issue #7424 — the first-seen map lives in D1 now; the sweep
      // prefers this store and only falls back to `storage` (the
      // deprecated DO-backed path, superseded by
      // `src/supra/supratik/core/goals.ts`) when it is absent.
      firstSeenStore: createFirstSeenStoreD1(
        createWatchdogMarkerDb(this.host.bindings.agentDb),
      ),
      listSchedules: () => this.host.listSchedules(),
      audit: (type, agent, payload) => this.audit(type, agent, payload),
      ...(ownerLogin ? { userLogin: ownerLogin } : {}),
      notifyMissedSchedule: async (info) => {
        // Issue #3788: missed-schedule alert via postSlackText (the
        // #2567 stuck-run seam: catalog text, webhook first, bot
        // token second). Detection + the exactly-once claim live in
        // scheduleWatchdog.watchdogMissedSchedules; this hook is
        // delivery only, and audits its own outcome.
        const text = renderChannelText("missed_schedule_alert", "slack", {
          scheduleId: info.scheduleId, kind: "schedule", callback: info.callback,
          expectedTick: info.expectedTick, lastRun: info.lastRun ?? "never",
          detail: formatMissedScheduleAlertDetail(info),
        }, "legacy_missed_schedule_alert");
        const result = await postSlackText({ post: fetchSlackPost, env: this.host.slackEnv(), text });
        this.audit(result.ok ? "schedule.missed_fire_alert" : "schedule.missed_fire_alert_failed", "orchestrator", {
          scheduleId: info.scheduleId,
          callback: info.callback,
          ...(result.ok ? { method: result.method } : { error: result.error }),
        });
      },
    };
  },

  /**
   * Issue #3121 (SupraTik phase 1, item 3) — the missed-schedule
   * watchdog, moved from OrchestratorAgent. A stored system schedule
   * in its own right (the reconcile seeds it); the SDK invokes it by
   * name, so it stays public. NOT a recorded callback: it returns
   * its sweep result directly and never goes through
   * recordScheduleCallbackRun.
   */
  async watchdogMissedSchedules(this: ScheduledAgentRuntime): Promise<ScheduleWatchdogSweepResult> {
    return watchdogMissedSchedules(undefined, undefined, await this.scheduleWatchdogContext(), {
      recordedCallbacks: RECORDED_SCHEDULE_CALLBACKS,
    });
  },
};
