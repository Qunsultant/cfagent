/**
 * Issue #6926 — the Workflow Runs schedule reader is D1
 * (readScheduleItemsFromD1), not the ORCHESTRATOR_AGENT stub
 * (readScheduleItemsFromOrchestrator, deleted with its only caller).
 *
 * Pinned here: a planted D1 unified-schedule record reads back as
 * a schedule list item (id/kind/state/callback/payload/cron); the
 * handler's DEFAULT reader — no injected scheduleReader — serves
 * the D1 row as a scheduled run; an unbound AGENT_DB fails loud
 * by name (the handler names it in storeErrors, never hides the
 * other runs). Legacy DO alarms with no D1 record are not in the
 * system of record and do not surface.
 */
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import { MockSqlStorage } from "./mock-sql";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import {
  handleWorkflowRunsRoutes,
  readScheduleItemsFromD1,
} from "../src/server/routes/handlers/workflowRuns";

async function plantSchedule(mock: MockD1Database) {
  const store = createD1UnifiedSchedulePorts({ d1: mock as never }).unifiedSchedules;
  await store.save({
    id: "sched-nightly",
    kind: "schedule",
    state: "active",
    callback: "runResearchSchedule",
    ownerLogin: "analyst",
    definition: {
      type: "interval",
      callback: "runResearchSchedule",
      intervalSeconds: 3600,
      payload: { userLogin: "analyst", description: "Nightly research" },
    },
    createdAt: "2026-11-30T00:00:00.000Z",
    updatedAt: "2026-11-30T00:00:00.000Z",
  } as never);
  return store;
}

describe("readScheduleItemsFromD1 (#6926)", () => {
  it("reads a planted D1 schedule record as a list item", async () => {
    const mock = new MockD1Database();
    await plantSchedule(mock);
    const items = (await readScheduleItemsFromD1({ AGENT_DB: mock } as never)) as Array<
      Record<string, unknown>
    >;
    const row = items.find((i) => i.id === "sched-nightly");
    expect(row).toMatchObject({
      callback: "runResearchSchedule",
      type: "interval",
      intervalSeconds: 3600,
    });
    expect(row?.payload).toEqual({ userLogin: "analyst", description: "Nightly research" });
  });

  it("fails loud by name when AGENT_DB is unbound", async () => {
    await expect(readScheduleItemsFromD1({} as never)).rejects.toThrow(
      /AGENT_DB is not bound/,
    );
  });

  it("a fresh D1 table reads the migration-seeded built-in goals, never the DO alarms", async () => {
    const mock = new MockD1Database();
    const items = (await readScheduleItemsFromD1({ AGENT_DB: mock } as never)) as Array<
      Record<string, unknown>
    >;
    // Migration 0092 seeds the built-in goals and #6799 (migration
    // 0103) retires the two index-refresh goals, leaving seven (the
    // five system seeds are Recreate steps only, never
    // migration-applied), so a fresh store is never empty — and none
    // of the seven carries a DO alarm: no alarmId, no DO provenance.
    // Issue #7353 — migration 0002 adds the restored screen row
    // 36T9yF2WQ (paused, no alarm, system provenance), so a fresh
    // store holds eight seeded rows, still none with a DO alarm.
    expect(items.map((i) => i.id).sort()).toEqual(
      [
        "36T9yF2WQ",
        "autopilot-monthly-evaluation",
        "daily-qa-sweep",
        "daily-social-post",
        "opportunity-hunt",
        "resource-cap-alert",
        "resource-daily-rollup",
        "resource-dashboard-comparison",
        "nightly-research",
        "retention",
        "schedule-watchdog",
        "sweep-stale-async-jobs",
        "token-renewal",
      ].sort(),
    );
    for (const item of items) {
      expect(item.alarmId ?? null).toBeNull();
    }
  });
});

describe("GET /workflow-runs default schedule reader (#6926)", () => {
  it("serves the planted D1 row as a scheduled run with no injected reader", async () => {
    const mock = new MockD1Database();
    await plantSchedule(mock);
    const sql = new MockSqlStorage();
    const res = await handleWorkflowRunsRoutes(
      undefined,
      undefined,
      {
        ensureTables: () => sql,
        userLogin: "analyst",
        env: { AGENT_DB: mock },
      } as never,
      new Request("https://agent.internal/workflow-runs", { method: "GET" }),
      new URL("https://agent.internal/workflow-runs"),
      "/workflow-runs",
      "session-1",
    );
    expect(res).not.toBeNull();
    const body = (await res!.json()) as {
      runs: Array<Record<string, unknown>>;
      storeErrors?: Record<string, string>;
    };
    const row = body.runs.find((r) => r.id === "sched-nightly") as
      | Record<string, unknown>
      | undefined;
    expect(row).toMatchObject({ lifecycle: "scheduled", source: "schedule" });
    expect(body.storeErrors?.schedules).toBeUndefined();
  });
});
