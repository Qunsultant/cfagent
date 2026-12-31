// @vitest-environment node
/**
 * Issue #7424 — the watchdog marker stores live in D1, not DO storage.
 *
 * Pins:
 * - The first-seen map round-trips through D1 (stamp, update, prune).
 * - The goal-firing marker round-trips through D1 (running blocks,
 *   completed frees, malformed reads as no marker).
 * - `claimGoalFiring` / `releaseGoalFiring` keep their guard semantics
 *   over the D1-backed seams (double-claim refused, release frees,
 *   stale marker takeover).
 * - `watchdogMissedSchedules` reads first-seen from the D1 store when
 *   `firstSeenStore` is passed — a schedule first seen after its
 *   expected tick is not flagged; the same schedule with an old
 *   first-seen stamp is flagged. The DO-backed `storage` double is
 *   never consulted on that path.
 *
 * The stores run over a MockD1Database (node:sqlite); the 0004
 * migration provisions the tables in the fixture.
 */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

import {
  watchdogMissedSchedules,
  type MissedScheduleAlertInfo,
  type ScheduleWatchdogDeps,
  type ScheduleWatchdogSchedule,
} from "../src/supra/supratik/core/scheduleWatchdog";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore  } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";
import { goalFiringMarkers } from "../src/data/drizzleSchema";
import { MockD1Database } from "./mock-d1";
import {
  claimGoalFiring,
  GOAL_FIRING_STALE_MS,
  releaseGoalFiring,
  type GoalFiringMarker,
} from "../src/services/goalFiringClaims";
import {
  createFirstSeenStoreD1,
  createGoalFiringMarkerStoreD1,
  createWatchdogMarkerDb,
} from "../src/supra/supratik/core/goals";

/** SqlStorage-shaped executor over node:sqlite (same shim as #3784). */
function makeSql(db: DatabaseSync) {
  return {
    exec: (query: string, ...args: unknown[]) => {
      const stmt = db.prepare(query);
      if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
        return stmt.all(...(args as never[])) as unknown[];
      }
      const info = stmt.run(...(args as never[]));
      const out = [] as unknown[] & { rowsWritten?: number };
      out.rowsWritten = Number(info.changes);
      return out;
    },
  };
}

const NOW = Date.parse("2026-11-09T02:35:00.000Z");
const RECORDED = ["autonomousMarketScreen", "executeAsyncJob"];

describe("watchdog marker stores in D1 (#7424)", () => {
  it("first-seen store: empty load, stamp, update, prune", async () => {
    const d1 = new MockD1Database();
    const store = createFirstSeenStoreD1(
      createWatchdogMarkerDb(d1 as never),
    );
    expect(await store.load()).toEqual({});

    await store.save({ "sched-1": "2026-11-09T02:00:00.000Z" });
    expect(await store.load()).toEqual({
      "sched-1": "2026-11-09T02:00:00.000Z",
    });

    await store.save({
      "sched-1": "2026-11-09T02:10:00.000Z",
      "sched-2": "2026-11-09T02:10:00.000Z",
    });
    expect(await store.load()).toEqual({
      "sched-1": "2026-11-09T02:10:00.000Z",
      "sched-2": "2026-11-09T02:10:00.000Z",
    });

    await store.save({ "sched-2": "2026-11-09T02:10:00.000Z" });
    expect(await store.load()).toEqual({
      "sched-2": "2026-11-09T02:10:00.000Z",
    });
  });

  it("marker store: round-trip, overwrite, malformed reads as no marker", async () => {
    const d1 = new MockD1Database();
    const db = createWatchdogMarkerDb(d1 as never);
    const store = createGoalFiringMarkerStoreD1(db);
    expect(await store.readMarker("goal-1")).toBeUndefined();

    const running: GoalFiringMarker = {
      runId: "goal:goal-1:1000",
      startedMs: 1000,
      triggeredBy: "scheduled",
      status: "running",
    };
    await store.writeMarker("goal-1", running);
    expect(await store.readMarker("goal-1")).toEqual(running);

    await store.writeMarker("goal-1", { ...running, status: "completed" });
    expect(await store.readMarker("goal-1")).toEqual({
      ...running,
      status: "completed",
    });

    // A row whose status is not a known value reads as no marker.
    await db.insert(goalFiringMarkers).values({
      goalId: "goal-bad",
      runId: "goal:goal-bad:1000",
      startedMs: 1000,
      triggeredBy: "scheduled",
      status: "weird",
    });
    expect(await store.readMarker("goal-bad")).toBeUndefined();
  });

  it("claim/release keep guard semantics over the D1 seams", async () => {
    const d1 = new MockD1Database();
    const store = createGoalFiringMarkerStoreD1(
      createWatchdogMarkerDb(d1 as never),
    );
    const inMemory = new Map<string, GoalFiringMarker>();
    const seams = {
      readMarker: () => store.readMarker("goal-1"),
      writeMarker: (marker: GoalFiringMarker) =>
        store.writeMarker("goal-1", marker),
    };

    const first = await claimGoalFiring(inMemory, {
      goalId: "goal-1",
      triggeredBy: "scheduled",
      nowMs: 1000,
      ...seams,
    });
    expect(first.claimed).toBe(true);

    const second = await claimGoalFiring(new Map(), {
      goalId: "goal-1",
      triggeredBy: "manual",
      nowMs: 2000,
      ...seams,
    });
    expect(second).toEqual({ claimed: false, runId: first.runId });

    await releaseGoalFiring(inMemory, {
      goalId: "goal-1",
      runId: first.runId,
      writeMarker: seams.writeMarker,
    });
    const third = await claimGoalFiring(new Map(), {
      goalId: "goal-1",
      triggeredBy: "manual",
      nowMs: 3000,
      ...seams,
    });
    expect(third.claimed).toBe(true);

    // A stale running marker is takeover-eligible.
    await store.writeMarker("goal-1", {
      runId: "goal:goal-1:4000",
      startedMs: 4000,
      triggeredBy: "scheduled",
      status: "running",
    });
    const takeover = await claimGoalFiring(new Map(), {
      goalId: "goal-1",
      triggeredBy: "scheduled",
      nowMs: 4000 + GOAL_FIRING_STALE_MS + 1,
      ...seams,
    });
    expect(takeover.claimed).toBe(true);
  });

  it("sweep reads first-seen from the D1 store, never the DO storage double", async () => {
    const schedules: ScheduleWatchdogSchedule[] = [
      { id: "sched-1", callback: "autonomousMarketScreen", type: "cron", cron: "0 6 * * *" },
    ];
    const db = new DatabaseSync(":memory:");
    const sql = makeSql(db);
    const d1 = new MockD1Database();
    const ledger = new D1JobRunRecordStore(
      createD1JobRunRecordDb(d1 as never),
    );
    const firstSeenStore = createFirstSeenStoreD1(
      createWatchdogMarkerDb(d1 as never),
    );
    const alerts: MissedScheduleAlertInfo[] = [];
    const audits: Array<{ type: string; payload: Record<string, unknown> }> =
      [];
    // The DO-backed storage double holds a STALE first-seen stamp;
    // the sweep must not read it — the D1 store is the source.
    const staleFirstSeen = new Map<string, unknown>([
      ["sched-1", "2026-11-01T00:00:00.000Z"],
    ]);
    const ctx = {
      env: { AGENT_DB: d1 },
      sql: sql as never,
      storage: {
        get: async (k: string) => staleFirstSeen.get(k),
        put: async (k: string, v: unknown) => void staleFirstSeen.set(k, v),
      },
      firstSeenStore,
      listSchedules: async () => schedules,
      audit: (type: string, _agent: unknown, payload: Record<string, unknown>) => {
        audits.push({ type, payload });
      },
      notifyMissedSchedule: async (info: MissedScheduleAlertInfo) => {
        alerts.push(info);
      },
    } as unknown as ScheduleWatchdogDeps;

    // First sweep: D1 first-seen is empty, so the schedule is stamped
    // now (after its 06:00 expected tick) and not flagged — and the
    // stamp lands in D1, not in the DO double.
    const first = await watchdogMissedSchedules(undefined, undefined, ctx, {
      recordedCallbacks: RECORDED,
      nowMs: NOW,
    });
    expect(first.examined).toBe(1);
    expect(first.missed).toBe(0);
    expect(alerts).toHaveLength(0);
    expect(await firstSeenStore.load()).toEqual({
      "sched-1": new Date(NOW).toISOString(),
    });
    expect(staleFirstSeen.get("sched-1")).toBe("2026-11-01T00:00:00.000Z");

    // Second sweep, same tick, with first-seen rewound in D1 to
    // before the expected tick: the schedule is now flagged.
    await firstSeenStore.save({ "sched-1": "2026-11-08T05:00:00.000Z" });
    const second = await watchdogMissedSchedules(undefined, undefined, ctx, {
      recordedCallbacks: RECORDED,
      nowMs: NOW,
    });
    expect(second.missed).toBe(1);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].scheduleId).toBe("sched-1");
    const detection = audits.filter((a) => a.type === "schedule.missed_fire");
    expect(detection).toHaveLength(1);
  });
});
