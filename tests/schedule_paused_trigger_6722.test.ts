/**
 * Issue #6722 — switch-gated paused run-now (manual model).
 *
 * The stale-async-job sweep stays a paused monthly stored schedule
 * and is run by hand when needed. The single-row trigger verb
 * refuses a paused record with 409 unless the paused-trigger switch
 * is on; with the switch on it dispatches the record's own callback
 * directly (a paused record is not armed, so the alarm lookup would
 * 404). Default OFF — deploying this slice changes no behaviour.
 *
 * Each test below asserts the POST-build behaviour and FAILS on the
 * pre-build tree (the verb refuses unconditionally there).
 */
import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { triggerUnifiedSchedule } from "../src/services/unifiedScheduleManagement";
import {
  resolveEffectiveSchedulePausedTriggerEnabled,
  writeScheduleManagedSetting,
} from "../src/services/scheduleControls";
import {
  parseScheduleAllowPausedTrigger,
  resolveScheduleAllowPausedTrigger,
  SCHEDULE_ALLOW_PAUSED_TRIGGER_SETTING_KEY,
} from "../src/config/schedulePausedTrigger";
import type { UnifiedScheduleRecord } from "../src/supra/supratik/ports/unifiedSchedulePorts";
import { InMemoryUnifiedScheduleStore } from "../src/supra/supratik/adapters/inMemoryUnifiedScheduleAdapter";

const NOW = "2026-11-28T13:00:00.000Z";
const MONTHLY_SECONDS = 2_592_000;

/** node:sqlite double for the SqlStorage seam (same shape as #2337 / #6503). */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  get sql(): SqliteTestStorage {
    return this;
  }
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    stmt.run(...(params as never[]));
    return [];
  }
}

function alarmsStub(overrides: Record<string, unknown> = {}): any {
  return {
    list: async () => [],
    get: async () => undefined,
    cancel: async () => true,
    arm: async () => ({ id: "alarm-1", callback: "autoRenewETradeTokens" }),
    ...overrides,
  };
}

function pausedSweepRecord(): UnifiedScheduleRecord {
  return {
    id: "sweep-stale-async-jobs",
    kind: "internal",
    state: "paused",
    callback: "sweepStaleAsyncJobs",
    definition: {
      type: "interval",
      intervalSeconds: MONTHLY_SECONDS,
      callback: "sweepStaleAsyncJobs",
    } as unknown as UnifiedScheduleRecord["definition"],
    ownerLogin: null,
    provenance: { origin: "system", createdBy: "system", reason: "sweep-stale-async-jobs", createdAt: NOW },
    alarmId: null,
    pausedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe("6722 switch: parse + resolve (managed > env > default OFF)", () => {
  it("parses on/true/1 and off/false/0, booleans pass through, anything else is undefined", () => {
    expect(parseScheduleAllowPausedTrigger("on")).toBe(true);
    expect(parseScheduleAllowPausedTrigger("TRUE")).toBe(true);
    expect(parseScheduleAllowPausedTrigger("1")).toBe(true);
    expect(parseScheduleAllowPausedTrigger(true)).toBe(true);
    expect(parseScheduleAllowPausedTrigger("off")).toBe(false);
    expect(parseScheduleAllowPausedTrigger("FALSE")).toBe(false);
    expect(parseScheduleAllowPausedTrigger("0")).toBe(false);
    expect(parseScheduleAllowPausedTrigger(false)).toBe(false);
    expect(parseScheduleAllowPausedTrigger("maybe")).toBe(undefined);
    expect(parseScheduleAllowPausedTrigger(undefined)).toBe(undefined);
    expect(parseScheduleAllowPausedTrigger(1)).toBe(undefined);
  });

  it("defaults OFF with no managed value and no env carrier", () => {
    const storage = new SqliteTestStorage();
    const resolved = resolveEffectiveSchedulePausedTriggerEnabled(storage.sql as never, {});
    expect(resolved.enabled).toBe(false);
    expect(resolved.source).toBe("default");
    expect(resolved.default).toBe(false);
  });

  it("env carrier turns it on", () => {
    const storage = new SqliteTestStorage();
    const resolved = resolveEffectiveSchedulePausedTriggerEnabled(storage.sql as never, {
      SCHEDULE_ALLOW_PAUSED_TRIGGER: "on",
    });
    expect(resolved.enabled).toBe(true);
    expect(resolved.source).toBe("env");
  });

  it("managed setting beats the env carrier", () => {
    const storage = new SqliteTestStorage();
    writeScheduleManagedSetting(
      storage.sql as never,
      SCHEDULE_ALLOW_PAUSED_TRIGGER_SETTING_KEY,
      "off",
    );
    const resolved = resolveEffectiveSchedulePausedTriggerEnabled(storage.sql as never, {
      SCHEDULE_ALLOW_PAUSED_TRIGGER: "on",
    });
    expect(resolved.enabled).toBe(false);
    expect(resolved.source).toBe("managed");
    expect(resolved.managed).toBe(false);
    expect(resolved.env).toBe(true);
  });

  it("the pure resolver mirrors the same precedence", () => {
    expect(resolveScheduleAllowPausedTrigger({})).toBe(false);
    expect(resolveScheduleAllowPausedTrigger({ env: "on" })).toBe(true);
    expect(resolveScheduleAllowPausedTrigger({ managed: "off", env: "on" })).toBe(false);
  });
});

describe("6722 trigger verb: paused rows and the switch", () => {
  it("paused row + flag absent → 409, run not called (today's behaviour, pinned)", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save(pausedSweepRecord());
    const seen: Array<{ callback: string; payload: unknown }> = [];
    const result = await triggerUnifiedSchedule(
      { store, alarms: alarmsStub() },
      "sweep-stale-async-jobs",
      async (callback, payload) => {
        seen.push({ callback, payload });
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(409);
    expect(seen).toHaveLength(0);
  });

  it("paused row + flag false → 409, run not called", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save(pausedSweepRecord());
    const seen: Array<{ callback: string; payload: unknown }> = [];
    const result = await triggerUnifiedSchedule(
      { store, alarms: alarmsStub(), allowPausedTrigger: false },
      "sweep-stale-async-jobs",
      async (callback, payload) => {
        seen.push({ callback, payload });
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(409);
    expect(seen).toHaveLength(0);
  });

  it("paused row + flag true + NO alarm → dispatches the record's callback directly", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save(pausedSweepRecord());
    const seen: Array<{ callback: string; payload: unknown }> = [];
    const result = await triggerUnifiedSchedule(
      { store, alarms: alarmsStub(), allowPausedTrigger: true },
      "sweep-stale-async-jobs",
      async (callback, payload) => {
        seen.push({ callback, payload });
      },
    );
    expect(result.ok).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0].callback).toBe("sweepStaleAsyncJobs");
    expect(seen[0].payload).toEqual({
      trigger: "triggered",
      scheduleId: "sweep-stale-async-jobs",
    });
    if (result.ok) {
      expect(result.scheduleId).toBe("sweep-stale-async-jobs");
      expect(result.callback).toBe("sweepStaleAsyncJobs");
    }
  });

  it("paused row + flag true + alarm present → still dispatches the record's callback directly (alarm lookup skipped)", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save({ ...pausedSweepRecord(), alarmId: "alarm-1" });
    const seen: Array<{ callback: string; payload: unknown }> = [];
    const result = await triggerUnifiedSchedule(
      {
        store,
        alarms: alarmsStub({
          get: async () => ({
            id: "alarm-1",
            callback: "someOtherCallback",
            payload: { marker: "from-alarm" },
          }),
        }),
        allowPausedTrigger: true,
      },
      "sweep-stale-async-jobs",
      async (callback, payload) => {
        seen.push({ callback, payload });
      },
    );
    expect(result.ok).toBe(true);
    expect(seen).toHaveLength(1);
    // The record's callback wins over the alarm's — the switch path
    // never consults the alarm.
    expect(seen[0].callback).toBe("sweepStaleAsyncJobs");
    expect(seen[0].payload).toEqual({
      trigger: "triggered",
      scheduleId: "sweep-stale-async-jobs",
    });
  });

  it("active row + flag true → normal path unchanged (alarm payload path taken)", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save({ ...pausedSweepRecord(), state: "active", alarmId: "alarm-1" });
    const seen: Array<{ callback: string; payload: unknown }> = [];
    const result = await triggerUnifiedSchedule(
      {
        store,
        alarms: alarmsStub({
          get: async () => ({
            id: "alarm-1",
            callback: "sweepStaleAsyncJobs",
            payload: { marker: "from-alarm" },
          }),
        }),
        allowPausedTrigger: true,
      },
      "sweep-stale-async-jobs",
      async (callback, payload) => {
        seen.push({ callback, payload });
      },
    );
    expect(result.ok).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0].callback).toBe("sweepStaleAsyncJobs");
    expect(seen[0].payload).toEqual({
      marker: "from-alarm",
      trigger: "triggered",
      scheduleId: "sweep-stale-async-jobs",
    });
  });

  it("paused row + flag true + no callback anywhere → 404, run not called", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    const record = pausedSweepRecord();
    delete record.callback;
    record.definition = {
      type: "interval",
      intervalSeconds: MONTHLY_SECONDS,
    } as unknown as UnifiedScheduleRecord["definition"];
    await store.save(record);
    const seen: Array<{ callback: string; payload: unknown }> = [];
    const result = await triggerUnifiedSchedule(
      { store, alarms: alarmsStub(), allowPausedTrigger: true },
      "sweep-stale-async-jobs",
      async (callback, payload) => {
        seen.push({ callback, payload });
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(404);
    expect(seen).toHaveLength(0);
  });
});
