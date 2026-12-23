/**
 * SupraTik core — the DO-free firer (#7838, owner go).
 *
 * Mirrors pipelineTick (src/supra/supraflo/doors/pipelineTick.ts): one Worker
 * cron tick evaluates every stored unified schedule and dispatches
 * the due ones. The D1 record is the alarm (adapters/d1Alarms.ts);
 * this is the only clock. No Agents SDK alarm, no ScheduledAgent
 * RPC, no heartbeat alarm.
 *
 * Due rules, per active record (paused/deleted/disabled never fire):
 * - cron: isDue(cron, lastFiredAt, now) — the same predicate and
 *   anti-double-fire guard the goal tick and pipeline tick use,
 *   with the record's subDailyOptIn.
 * - interval: never-fired = due; otherwise lastFiredAt (or, before
 *   the first firing, createdAt) at least one interval ago.
 * - one-shot (scheduled/delayed): time reached and never fired.
 *   After a successful claim the record is consumed (state paused,
 *   definition.consumedAt) so it can never fire twice; a standalone
 *   alarm record is removed instead.
 * - declared tasks (_runDeclaredScheduledTask): the seeded record
 *   IS the declaration now; due evaluation is the same cron/
 *   interval rule and dispatch carries { taskId }.
 * - goal records: cron due against definition.lastRun/lastFiredAt,
 *   dispatched with callback "__goal" and the goal definition as
 *   payload — the dispatch port owns goal execution.
 *
 * Exactly-once: before dispatching, the firer claims the record by
 * compare-and-swap on updatedAt (store.claim), stamping
 * definition.lastFiredAt = now. Two concurrent ticks read the same
 * row; only the claim winner dispatches, the loser counts a skip.
 * A store without claim falls back to save-then-dispatch (single
 * tick hosts/tests) — production D1 always claims.
 *
 * Double-fire retirement: an alarm record linked from a management
 * record (alarmId) never fires separately, and records sharing one
 * alarmId fire once per tick. Legacy SDK alarms are not read here
 * at all — retirement cancels them on the host (serviceTriggers).
 *
 * Error isolation mirrors pipelineTick: one failing dispatch is
 * reported in errors and never stops the others. The claim stands
 * on failure (lastFiredAt stamped), so a wedged callback cannot
 * hot-loop every tick; the next due window retries it.
 */
import type {
  ScheduleStore,
  UnifiedScheduleRecord,
} from "../../../data/unifiedSchedulePorts";
import { isDue } from "../../../schedule";
import {
  DECLARED_TASK_CALLBACK,
  timingFromRecordDefinition,
} from "../../../services/unifiedScheduleManagement";
import { isD1AlarmRecord } from "../adapters/d1Alarms";

export interface UnifiedFirerResult {
  fired: number;
  skipped: number;
  /** Due records dispatch cannot execute — skipped UNCLAIMED (#7604). */
  unhandled: number;
  errors: Array<{ scheduleId: string; callback: string; reason: string }>;
}

export interface UnifiedFirerDeps {
  store: ScheduleStore;
  /** Execute one due schedule's callback. Throws on failure. */
  dispatch: (
    callback: string,
    payload: unknown,
    record: UnifiedScheduleRecord,
  ) => Promise<void>;
  /**
   * Dispatch-parity guard (#7604/#7605): when present and false for a
   * due record, the record is skipped WITHOUT claiming it, so an
   * unexecutable callback/goal operation cannot consume its claim.
   */
  canDispatch?: (
    callback: string,
    payload: unknown,
    record: UnifiedScheduleRecord,
  ) => boolean;
}

function lastFiredAt(record: UnifiedScheduleRecord): string | undefined {
  const def = record.definition ?? {};
  if (typeof def.lastFiredAt === "string") return def.lastFiredAt;
  if (record.kind === "goal" && typeof def.lastRun === "string")
    return def.lastRun;
  return undefined;
}

function recordCallback(record: UnifiedScheduleRecord): string {
  if (record.kind === "goal") return "__goal";
  return (
    record.callback ??
    (typeof record.definition?.callback === "string"
      ? record.definition.callback
      : "")
  );
}

function isDueRecord(record: UnifiedScheduleRecord, now: Date): boolean {
  const def = record.definition ?? {};
  const last = lastFiredAt(record);
  if (record.kind === "goal") {
    if (typeof def.cron !== "string" || !def.cron) return false;
    return isDue(def.cron, last, now, typeof def.timeZone === "string" ? def.timeZone : undefined, {
      subDailyOptIn: def.subDailyOptIn === true,
    });
  }
  const timing = timingFromRecordDefinition(def);
  if (!timing) return false;
  if (timing.type === "cron") {
    return isDue(timing.cron, last, now, undefined, {
      subDailyOptIn: def.subDailyOptIn === true,
    });
  }
  if (timing.type === "interval") {
    if (!(timing.intervalSeconds > 0)) return false;
    const baseline = last ?? record.createdAt;
    const baselineMs = Date.parse(baseline);
    if (!Number.isFinite(baselineMs)) return !last;
    // A never-fired interval schedule is due on the first tick at
    // or after one interval from creation — arming never fires
    // instantly into the tick that created it, and a schedule
    // armed long before the firer existed fires on the first tick.
    return now.getTime() - baselineMs >= timing.intervalSeconds * 1000;
  }
  // One-shot: due when its time is reached and it never fired.
  return !last && timing.time * 1000 <= now.getTime();
}

function isOneShot(record: UnifiedScheduleRecord): boolean {
  const timing = timingFromRecordDefinition(record.definition ?? {});
  return timing?.type === "scheduled" || timing?.type === "delayed";
}

/**
 * Fire every due unified schedule once. Best-effort per record:
 * a dispatch failure is reported, never thrown.
 */
export async function fireDueUnifiedSchedules(
  deps: UnifiedFirerDeps,
  now: Date,
): Promise<UnifiedFirerResult> {
  const result: UnifiedFirerResult = { fired: 0, skipped: 0, unhandled: 0, errors: [] };
  const records = await deps.store.list();
  const linkedAlarmIds = new Set(
    records
      .filter((r) => !isD1AlarmRecord(r) && r.alarmId)
      .map((r) => r.alarmId as string),
  );
  const firedAlarmIds = new Set<string>();
  const nowIso = now.toISOString();

  for (const record of records) {
    const callback = recordCallback(record);
    if (record.state !== "active" || !callback) {
      result.skipped += 1;
      continue;
    }
    // Linked alarm record: the management record fires, not both.
    if (isD1AlarmRecord(record) && linkedAlarmIds.has(record.id)) {
      result.skipped += 1;
      continue;
    }
    // One firing per alarmId per tick (idempotent-arm dedupe can
    // link two records to one alarm; the SDK fired it once).
    const alarmKey = record.alarmId ?? record.id;
    if (firedAlarmIds.has(alarmKey)) {
      result.skipped += 1;
      continue;
    }
    let due: boolean;
    try {
      due = isDueRecord(record, now);
    } catch {
      due = false;
    }
    if (!due) {
      result.skipped += 1;
      continue;
    }
    const payload =
      record.kind === "goal"
        ? { ...(record.definition ?? {}), scheduleId: record.id }
        : callback === DECLARED_TASK_CALLBACK
          ? {
              ...((record.definition?.payload as Record<string, unknown>) ?? {}),
              scheduleId: record.id,
            }
          : record.definition?.payload;
    if (deps.canDispatch && !deps.canDispatch(callback, payload, record)) {
      result.unhandled += 1;
      result.skipped += 1;
      continue;
    }
    // Claim exactly-once before dispatch.
    const oneShot = isOneShot(record);
    const claimed: UnifiedScheduleRecord = {
      ...record,
      ...(oneShot && !isD1AlarmRecord(record)
        ? { state: "paused" as const, pausedAt: nowIso }
        : {}),
      definition: {
        ...(record.definition ?? {}),
        lastFiredAt: nowIso,
        ...(oneShot ? { consumedAt: nowIso } : {}),
      },
      updatedAt: nowIso,
    };
    try {
      if (deps.store.claim) {
        const won = await deps.store.claim(claimed, record.updatedAt);
        if (!won) {
          result.skipped += 1;
          continue;
        }
      } else {
        await deps.store.save(claimed);
      }
    } catch (error) {
      result.errors.push({
        scheduleId: record.id,
        callback,
        reason: error instanceof Error ? error.message : String(error),
      });
      continue;
    }
    firedAlarmIds.add(alarmKey);
    try {
      await deps.dispatch(callback, payload, claimed);
      result.fired += 1;
      if (oneShot && isD1AlarmRecord(record)) {
        // A consumed standalone one-shot leaves no row behind.
        await deps.store.remove(record.id).catch(() => false);
      }
    } catch (error) {
      result.errors.push({
        scheduleId: record.id,
        callback,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return result;
}
