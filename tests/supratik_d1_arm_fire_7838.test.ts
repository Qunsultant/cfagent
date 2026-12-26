/**
 * #7838 — SupraTik arm/fire DO-free: D1 ScheduleAlarms
 * (arm = state + floor + dedupe, cancel, list/get), the firer
 * (due cron/interval/one-shot, paused/deleted skip, claim
 * exactly-once, error isolation), and the Worker schedules
 * context create/resume over D1 records.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { InMemoryUnifiedScheduleStore } from "../src/supra/supratik/adapters/inMemoryUnifiedScheduleAdapter";
import type { UnifiedScheduleRecord } from "../src/supra/supratik/ports/unifiedSchedulePorts";
import { createD1ScheduleAlarms } from "../src/supra/supratik/adapters/d1Alarms";
import { fireDueUnifiedSchedules } from "../src/supra/supratik/core/fireDueUnifiedSchedules";
import {
  pauseUnifiedSchedule,
  resumeUnifiedSchedule,
} from "../src/services/unifiedScheduleManagement";
import { createWorkerSchedulesRouteContext } from "../src/server/routes/workerSchedulesContext";
import { MockD1Database } from "./mock-d1";
import type { Env } from "../src/types";

const T0 = new Date("2026-12-17T12:00:00.000Z");
const MONTH = 2_592_000;

function record(partial: Partial<UnifiedScheduleRecord>): UnifiedScheduleRecord {
  return {
    id: "r1",
    kind: "screen",
    state: "active",
    callback: "autonomousMarketScreen",
    definition: {
      type: "interval",
      intervalSeconds: 3600,
      callback: "autonomousMarketScreen",
      payload: { userLogin: "alice" },
    },
    alarmId: null,
    pausedAt: null,
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
    ...partial,
  };
}

describe("#7838 D1 ScheduleAlarms", () => {
  it("arm writes an active D1 record; list/get read it; cancel retires it", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    const alarms = createD1ScheduleAlarms(store, { now: () => T0, resolveFloor: () => 60 });
    const alarm = await alarms.arm(
      { type: "interval", intervalSeconds: 3600 },
      "autonomousMarketScreen",
      { userLogin: "alice" },
    );
    expect(alarm.callback).toBe("autonomousMarketScreen");
    const stored = await store.get(alarm.id);
    expect(stored?.state).toBe("active");
    expect(stored?.definition.d1Alarm).toBe(true);
    expect((await alarms.list()).map((a) => a.id)).toEqual([alarm.id]);
    expect((await alarms.get(alarm.id))?.id).toBe(alarm.id);
    expect(await alarms.cancel(alarm.id)).toBe(true);
    expect(await alarms.list()).toEqual([]);
    expect(await store.get(alarm.id)).toBeUndefined();
  });

  it("arm refuses below the floor and dedupes identical idempotent arms", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    const alarms = createD1ScheduleAlarms(store, { now: () => T0 });
    await expect(
      alarms.arm({ type: "interval", intervalSeconds: 3600 }, "cb", {}),
    ).rejects.toThrow();
    expect((await alarms.checkFloor?.({ type: "interval", intervalSeconds: 3600 }))?.ok).toBe(false);
    const a = await alarms.arm({ type: "interval", intervalSeconds: MONTH }, "cb", { x: 1 });
    const b = await alarms.arm({ type: "interval", intervalSeconds: MONTH }, "cb", { x: 1 });
    expect(b.id).toBe(a.id);
    expect(await store.list()).toHaveLength(1);
    const c = await alarms.arm(
      { type: "interval", intervalSeconds: MONTH },
      "cb",
      { x: 1 },
      { idempotent: false },
    );
    expect(c.id).not.toBe(a.id);
  });

  it("cancel flips a linked management record to paused", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    const alarms = createD1ScheduleAlarms(store, { now: () => T0, resolveFloor: () => 60 });
    const alarm = await alarms.arm({ type: "interval", intervalSeconds: 3600 }, "cb", {});
    await store.save(record({ id: "mgmt", alarmId: alarm.id }));
    expect(await alarms.cancel(alarm.id)).toBe(true);
    expect((await store.get("mgmt"))?.state).toBe("paused");
  });

  it("pause/resume through the management service arm and cancel D1 records", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    const alarms = createD1ScheduleAlarms(store, { now: () => T0, resolveFloor: () => 60 });
    await store.save(record({ id: "s1", state: "paused", pausedAt: T0.toISOString() }));
    const resumed = await resumeUnifiedSchedule({ store, alarms }, "s1", T0.toISOString());
    expect(resumed.ok).toBe(true);
    if (resumed.ok) {
      expect(resumed.record.state).toBe("active");
      expect(resumed.record.alarmId).toBeTruthy();
      expect(await alarms.get(resumed.record.alarmId as string)).toBeTruthy();
    }
    const paused = await pauseUnifiedSchedule({ store, alarms }, "s1", T0.toISOString());
    expect(paused.ok).toBe(true);
    expect((await store.get("s1"))?.state).toBe("paused");
    expect(await alarms.list()).toEqual([]);
  });
});

describe("#7838 fireDueUnifiedSchedules", () => {
  it("fires due interval/cron/one-shot, skips paused/deleted/not-due", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save(record({ id: "interval-due" }));
    await store.save(record({ id: "paused", state: "paused" }));
    await store.save(record({ id: "deleted", state: "deleted" }));
    await store.save(
      record({
        id: "cron-due",
        definition: { type: "cron", cron: "0 12 * * *", callback: "autonomousMarketScreen", payload: {}, subDailyOptIn: true },
      }),
    );
    await store.save(
      record({
        id: "oneshot",
        definition: { type: "scheduled", time: Math.floor(T0.getTime() / 1000) - 60, callback: "executeAsyncJob", payload: { jobId: "j1" } },
        callback: "executeAsyncJob",
      }),
    );
    await store.save(
      record({
        id: "not-due",
        createdAt: T0.toISOString(),
        updatedAt: T0.toISOString(),
      }),
    );
    const fired: string[] = [];
    const result = await fireDueUnifiedSchedules(
      { store, dispatch: async (_cb, _p, r) => { fired.push(r.id); } },
      T0,
    );
    expect(fired.sort()).toEqual(["cron-due", "interval-due", "oneshot"]);
    expect(result.fired).toBe(3);
    expect(result.errors).toEqual([]);
    // One-shot consumed: paused + lastFiredAt, never refires.
    expect((await store.get("oneshot"))?.state).toBe("paused");
    const again = await fireDueUnifiedSchedules(
      { store, dispatch: async (_cb, _p, r) => { fired.push(r.id); } },
      new Date(T0.getTime() + 60_000),
    );
    expect(again.fired).toBe(0);
  });

  it("claim is exactly-once across concurrent ticks and errors isolate", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save(record({ id: "a" }));
    await store.save(record({ id: "b", callback: "boom", definition: { type: "interval", intervalSeconds: 3600, callback: "boom", payload: {} } }));
    await store.save(record({ id: "c" }));
    let count = 0;
    const dispatch = async (cb: string) => {
      count += 1;
      if (cb === "boom") throw new Error("kaboom");
    };
    const [r1, r2] = await Promise.all([
      fireDueUnifiedSchedules({ store, dispatch }, T0),
      fireDueUnifiedSchedules({ store, dispatch }, T0),
    ]);
    // Each record dispatched once across both ticks; boom isolated.
    expect(count).toBe(3);
    expect(r1.fired + r2.fired).toBe(2);
    expect(r1.errors.length + r2.errors.length).toBe(1);
  });

  it("linked alarm record does not double-fire; declared task fires from seeded record", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    const alarms = createD1ScheduleAlarms(store, { now: () => T0, resolveFloor: () => 60 });
    const alarm = await alarms.arm({ type: "interval", intervalSeconds: 3600 }, "autonomousMarketScreen", { userLogin: "alice" });
    await store.save(record({ id: "mgmt", alarmId: alarm.id }));
    await store.save(
      record({
        id: "stock-copilot-paper-cycle",
        callback: "_runDeclaredScheduledTask",
        definition: { type: "interval", intervalSeconds: 3600, callback: "_runDeclaredScheduledTask", payload: { taskId: "stock-copilot-paper-cycle" } },
      }),
    );
    const fired: string[] = [];
    const result = await fireDueUnifiedSchedules(
      { store, dispatch: async (_cb, _p, r) => { fired.push(r.id); } },
      T0,
    );
    expect(fired.sort()).toEqual(["mgmt", "stock-copilot-paper-cycle"]);
    expect(result.errors).toEqual([]);
  });
});

describe("#7838 Worker schedules context", () => {
  it("create/resume primitives arm D1 records with the D1 settings floor", async () => {
    const d1 = new MockD1Database();
    const env = { AGENT_DB: d1 } as unknown as Env;
    // #7530: the floor resolves from D1 mas_settings (no settingsSql
    // snapshot executor); seed the managed value pre-arm.
    d1.sqlite
      .prepare("INSERT INTO mas_settings (key, value, updated_at) VALUES (?, ?, ?)")
      .run("schedule.minIntervalSeconds", "60", "2026-12-17T12:00:00.000Z");
    const ctx = createWorkerSchedulesRouteContext({
      env,
      userLogin: "alice",
      audit: () => undefined,
    });
    expect(ctx.agentCtx).toBeUndefined();
    const armed = await ctx.scheduleEvery(3600, "autonomousMarketScreen", { userLogin: "alice" });
    expect(armed.id).toBeTruthy();
    expect((await ctx.listSchedules()).map((s) => s.id)).toContain(armed.id);
    expect((await ctx.getScheduleById(armed.id))?.id).toBe(armed.id);
    expect(await ctx.cancelSchedule(armed.id)).toBe(true);
    expect((await ctx.listSchedules()).map((s) => s.id)).not.toContain(armed.id);
    expect(ctx.settingsSql).toBeUndefined();
    const row = await d1
      .prepare("SELECT value FROM mas_settings WHERE key = ?")
      .bind("schedule.minIntervalSeconds")
      .first<{ value: string }>();
    expect(row?.value).toBe("60");
  });
});
