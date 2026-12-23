/**
 * SupraTik adapters — D1 ScheduleAlarms (#7838, owner go: arm/fire
 * DO-free). The ScheduleAlarms port over the D1 unified-schedules
 * store: arming IS a stored record (state active), cancelling
 * retires it, and the Worker firer
 * (../core/fireDueUnifiedSchedules) is the only clock. No Agents
 * SDK alarm, no Durable Object.
 *
 * Record model: an arm writes one alarm record
 * (definition.d1Alarm === true, id = alarmId) carrying the timing,
 * callback and payload. The management service then links its own
 * record to that alarmId (resume/create/update/reconcile all do),
 * so the firer fires the linked record once and skips the alarm
 * record; a standalone arm (NLQ/async one-shot, no management
 * record) fires from the alarm record itself. Cancel deletes an
 * alarm record and flips a linked management record to paused —
 * pause/delete/update in the management service already save their
 * own state first, so cancel never resurrects or duplicates a row.
 *
 * Floor + dedupe mirror makeScheduleAlarmsPort: arm refuses a
 * below-floor cron/interval through refuseBelowFloorTiming before
 * writing anything, and an idempotent arm (the default) returns
 * the existing identical active alarm instead of writing a second.
 */
import type {
  ScheduleStore,
  UnifiedScheduleRecord,
} from "../../../data/unifiedSchedulePorts";
import { DEFAULT_SCHEDULE_MIN_INTERVAL_SECONDS } from "../../../config/scheduleFrequencyFloor";
import {
  refuseBelowFloorTiming,
  type ScheduleFloorTiming,
} from "../../../services/scheduleFrequencyFloor";
import { canonicalJsonWithoutProvenance } from "../../../services/scheduleDedupe";
import {
  timingFromRecordDefinition,
  type ResolvedScheduleTiming,
  type ScheduleAlarmLike,
  type ScheduleAlarms,
} from "../../../services/unifiedScheduleManagement";

export interface D1ScheduleAlarmsOptions {
  /** Effective floor resolver (managed setting > env > default). */
  resolveFloor?: () => Promise<number>;
  now?: () => Date;
  /** Alarm id factory (tests); default crypto.randomUUID. */
  newId?: () => string;
}

function floorTiming(timing: ResolvedScheduleTiming): ScheduleFloorTiming {
  return timing.type === "cron"
    ? { type: "cron", cron: timing.cron }
    : timing.type === "interval"
      ? { type: "interval", intervalSeconds: timing.intervalSeconds }
      : { type: "scheduled", time: timing.time };
}

export function isD1AlarmRecord(record: UnifiedScheduleRecord): boolean {
  return record.definition?.d1Alarm === true;
}

function recordCallback(record: UnifiedScheduleRecord): string {
  return (
    record.callback ??
    (typeof record.definition?.callback === "string"
      ? record.definition.callback
      : "")
  );
}

/** The alarm shape one stored record presents as. */
export function d1RecordToAlarm(record: UnifiedScheduleRecord): ScheduleAlarmLike {
  const def = record.definition ?? {};
  const timing = timingFromRecordDefinition(def);
  return {
    id: isD1AlarmRecord(record) ? record.id : (record.alarmId ?? record.id),
    callback: recordCallback(record),
    ...(timing ? { type: timing.type } : {}),
    ...(timing?.type === "cron" ? { cron: timing.cron } : {}),
    ...(timing?.type === "interval"
      ? { intervalSeconds: timing.intervalSeconds }
      : {}),
    ...(timing && (timing.type === "scheduled" || timing.type === "delayed")
      ? { time: timing.time }
      : {}),
    ...(def.payload !== undefined ? { payload: def.payload } : {}),
  };
}

function sameTiming(
  a: ResolvedScheduleTiming | null,
  b: ResolvedScheduleTiming,
): boolean {
  if (!a || a.type !== b.type) return false;
  if (a.type === "cron" && b.type === "cron") return a.cron === b.cron;
  if (a.type === "interval" && b.type === "interval")
    return a.intervalSeconds === b.intervalSeconds;
  if (
    (a.type === "scheduled" || a.type === "delayed") &&
    (b.type === "scheduled" || b.type === "delayed")
  )
    return a.time === b.time;
  return false;
}

/**
 * Build the D1 ScheduleAlarms port over one unified-schedules
 * store. The store is the D1 adapter in production
 * (createD1UnifiedSchedulePorts) and the in-memory adapter in tests.
 */
export function createD1ScheduleAlarms(
  store: ScheduleStore,
  opts?: D1ScheduleAlarmsOptions,
): ScheduleAlarms {
  const now = opts?.now ?? (() => new Date());
  const floorSeconds = async () =>
    (await opts?.resolveFloor?.()) ?? DEFAULT_SCHEDULE_MIN_INTERVAL_SECONDS;

  const activeAlarms = async (): Promise<ScheduleAlarmLike[]> => {
    const records = await store.list();
    const alarms: ScheduleAlarmLike[] = [];
    for (const record of records) {
      if (record.state !== "active") continue;
      if (!recordCallback(record)) continue;
      if (!timingFromRecordDefinition(record.definition ?? {})) continue;
      // A linked management record is represented by its alarm
      // record (the join key listUnifiedScheduleItems uses). A
      // record whose alarmId names no D1 alarm record carries a
      // dead legacy SDK alarm: it must NOT present itself as a
      // live alarm, or reconcile never re-arms it (#7838).
      if (!isD1AlarmRecord(record)) {
        continue;
      }
      alarms.push(d1RecordToAlarm(record));
    }
    return alarms;
  };

  return {
    list: activeAlarms,
    get: async (id) => (await activeAlarms()).find((a) => a.id === id),
    cancel: async (id) => {
      const records = await store.list();
      const alarmRecord = records.find(
        (r) => isD1AlarmRecord(r) && r.id === id,
      );
      let cancelled = false;
      if (alarmRecord) {
        cancelled = await store.remove(alarmRecord.id);
      }
      // Flip any active management record linked to this alarm to
      // paused, so a bare cancel (retirement, reconcile) can never
      // leave an active record the firer would still fire. The
      // management pause/delete paths save their state before
      // cancelling, so this only touches records still active.
      for (const record of records) {
        if (isD1AlarmRecord(record)) continue;
        if (record.alarmId !== id && record.id !== id) continue;
        if (record.state !== "active") continue;
        const nowIso = now().toISOString();
        await store.save({
          ...record,
          state: "paused",
          pausedAt: nowIso,
          updatedAt: nowIso,
        });
        cancelled = true;
      }
      return cancelled;
    },
    checkFloor: async (timing) => {
      const refusal = refuseBelowFloorTiming(floorTiming(timing), await floorSeconds());
      return refusal.ok ? { ok: true } : { ok: false, message: refusal.message };
    },
    arm: async (timing, callback, payload, options) => {
      const refusal = refuseBelowFloorTiming(floorTiming(timing), await floorSeconds());
      if (!refusal.ok) throw refusal.error;
      const idempotent = options?.idempotent ?? true;
      if (idempotent) {
        const records = await store.list();
        const duplicate = records.find(
          (record) =>
            isD1AlarmRecord(record) &&
            record.state === "active" &&
            recordCallback(record) === callback &&
            sameTiming(timingFromRecordDefinition(record.definition ?? {}), timing) &&
            canonicalJsonWithoutProvenance(record.definition?.payload ?? null) ===
              canonicalJsonWithoutProvenance(payload ?? null),
        );
        if (duplicate) return d1RecordToAlarm(duplicate);
      }
      const nowIso = now().toISOString();
      const id = opts?.newId?.() ?? crypto.randomUUID();
      const record: UnifiedScheduleRecord = {
        id,
        kind: "screen",
        state: "active",
        callback,
        definition: {
          type: timing.type,
          callback,
          ...(timing.type === "cron" ? { cron: timing.cron } : {}),
          ...(timing.type === "interval"
            ? { intervalSeconds: timing.intervalSeconds }
            : {}),
          ...(timing.type === "scheduled" || timing.type === "delayed"
            ? { time: timing.time }
            : {}),
          ...(payload !== undefined ? { payload } : {}),
          ...(options?.idempotent === false ? { idempotent: false } : {}),
          d1Alarm: true,
        },
        alarmId: id,
        pausedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await store.save(record);
      return d1RecordToAlarm(record);
    },
  };
}

/**
 * The SDK-shaped scheduling surface over the D1 alarms port, for
 * hosts whose deps still speak schedule/scheduleEvery/list/cancel
 * (NLQ ports, async-job arming, schedules route context). Every
 * arm is a D1 record; one-shots are consumed by the firer.
 */
export function createD1SchedulingPort(
  store: ScheduleStore,
  opts?: D1ScheduleAlarmsOptions,
): {
  schedule: (
    when: Date | string | number,
    callback: string,
    payload?: unknown,
    options?: { idempotent?: boolean },
  ) => Promise<ScheduleAlarmLike>;
  scheduleEvery: (
    intervalSeconds: number,
    callback: string,
    payload?: unknown,
  ) => Promise<ScheduleAlarmLike>;
  cancelSchedule: (id: string) => Promise<boolean>;
  listSchedules: () => Promise<ScheduleAlarmLike[]>;
  getScheduleById: (id: string) => Promise<ScheduleAlarmLike | undefined>;
  alarms: ScheduleAlarms;
} {
  const alarms = createD1ScheduleAlarms(store, opts);
  return {
    alarms,
    schedule: (when, callback, payload, options) =>
      alarms.arm(
        typeof when === "string"
          ? { type: "cron", cron: when }
          : {
              type: "scheduled",
              time: Math.floor(
                (when instanceof Date ? when.getTime() : Number(when)) / 1000,
              ),
            },
        callback,
        payload,
        options,
      ),
    scheduleEvery: (intervalSeconds, callback, payload) =>
      alarms.arm({ type: "interval", intervalSeconds }, callback, payload),
    cancelSchedule: (id) => alarms.cancel(id),
    // Schedule list = D1 alarm records + managed records they do
    // not represent (active/paused): the firer fires records, so
    // a record with no alarm record is still a live schedule.
    listSchedules: async () => {
      const [alarmList, records] = await Promise.all([alarms.list(), store.list()]);
      const represented = new Set(alarmList.map((a) => a.id));
      const items = [...alarmList];
      for (const record of records) {
        if (isD1AlarmRecord(record)) continue;
        if (record.state !== "active" && record.state !== "paused") continue;
        if (!recordCallback(record)) continue;
        if (record.alarmId && represented.has(record.alarmId)) continue;
        if (represented.has(record.id)) continue;
        items.push({ ...d1RecordToAlarm(record), id: record.id });
      }
      return items;
    },
    getScheduleById: async (id) => {
      const alarm = await alarms.get(id);
      if (alarm) return alarm;
      const record = await store.get(id);
      return record && !isD1AlarmRecord(record)
        ? { ...d1RecordToAlarm(record), id: record.id }
        : undefined;
    },
  };
}
