// @vitest-environment node
/**
 * Issue #3121 (SupraTik phase 1, item 3) — the onStart reconcile +
 * watchdog moved to ScheduledAgent, and the old-alarm retirement on
 * the orchestrator.
 *
 * What this pins:
 *  1. ScheduledAgent.runServiceTriggers runs the #6503 reconcile: a missing
 *     system record is seeded paused, an active record whose alarm
 *     died is re-armed at its stored timing, a live alarm for a
 *     record with no alarmId is adopted, and a stale sub-floor arm
 *     for a system callback is cancelled. The ledger-sweep seed is
 *     skipped with no stored screener context.
 *  2. `watchdogMissedSchedules` runs on ScheduledAgent: a missed
 *     cron firing is flagged once (claim row in D1, heartbeat row),
 *     and a second sweep flags nothing (exactly-once claim).
 *  3. `retireSystemScheduleAlarms` cancels, on the orchestrator's
 *     own alarms, a system alarm by record claim or by non-creatable
 *     system callback — and never a user alarm, including a
 *     runResearchSchedule alarm the nightly-research record does not
 *     claim.
 *  4. OrchestratorAgent.onStart runs the retirement (not the
 *     reconcile): old system alarms are cancelled, nothing is
 *     re-armed there, and the one-shot sweeps still run through the
 *     item-2 shims.
 *
 * Harness: the item-2 pattern — mocked `agents` / `@cloudflare/
 * ai-chat` bases, real agents over in-memory SQLite + MockD1, SDK
 * schedule methods stubbed on the instance.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({
  AIChatAgent: class MockAIChatAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));
vi.mock("agents", () => ({
  routeAgentRequest: async () => null,
  Agent: class MockAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
    async onStart() {}
    async schedule(_when: unknown, _callback: string, _payload?: unknown, _options?: unknown) {
      return { id: "mock-schedule" };
    }
    async scheduleEvery(_intervalSeconds: number, _callback: string, _payload?: unknown) {
      return { id: "mock-schedule" };
    }
  },
}));

import { DatabaseSync } from "node:sqlite";
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { OrchestratorWorkerHost as OrchestratorAgent } from "../src/supra/supravia/adapters/orchestratorWorkerHost";
import { PortThink } from "../src/actors/thinkAdapter";

// The mocked `agents` base never reaches Think: the real
// `@cloudflare/think` Think class sits between PortThink and the
// SDK Agent, so `super.onStart` in ScheduledAgent.runServiceTriggers has
// nothing to resolve to under the mocks. Stand in for the SDK
// lifecycle hook on the parent prototype (production resolves it
// through the real Agent).
(PortThink.prototype as unknown as Record<string, unknown>).onStart = async () => {};
import { MockD1Database } from "./mock-d1";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore  } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";
import {
  createFirstSeenStoreD1,
  createWatchdogMarkerDb,
} from "../src/supra/supratik/core/goals";
import { retireSystemScheduleAlarms } from "../src/services/unifiedScheduleManagement";

/** Minimal exec-only SqlStorage over in-memory SQLite (cf. item-2 file). */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    stmt.run(...(params as never[]));
    return [];
  }
}

const NOW_ISO = "2026-11-09T02:35:00.000Z";
const MONTH_SECONDS = 2_592_000;

function systemRecord(
  id: string,
  callback: string,
  state: "active" | "paused",
  alarmId: string | null,
) {
  return {
    id,
    kind: "internal" as const,
    state,
    callback,
    definition: { type: "interval", intervalSeconds: MONTH_SECONDS, callback },
    alarmId,
    pausedAt: state === "paused" ? NOW_ISO : null,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
  };
}

function makeScheduledHarness(opts: {
  alarms?: Array<Record<string, unknown>>;
  context?: Record<string, unknown>;
} = {}) {
  const store = new Map<string, unknown>();
  if (opts.context) store.set("screener:execution-context", opts.context);
  const sql = new SqliteTestStorage();
  const ctx = {
    id: "scheduled-default",
    storage: {
      get: async (k: string) => (store.has(k) ? store.get(k) : undefined),
      put: async (k: string, v: unknown) => void store.set(k, v),
      sql,
    },
  };
  const alarms: Array<Record<string, unknown>> = [...(opts.alarms ?? [])];
  const forwarded: Request[] = [];
  const d1 = new MockD1Database();
  const env = {
    AGENT_DB: d1,
    ORCHESTRATOR_AGENT: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (req: Request) => {
          forwarded.push(req);
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        },
        // Issue #3121 (SupraTik phase 1, item 5) — onStart now runs
        // the sweep one-shot, whose fan-out RPCs the orchestrator's
        // sweep; the stub returns empty counts.
        executeScheduleCallback: async (callback: string) => {
          if (callback === "sweepStaleAsyncJobs") {
            return {
              outcome: { outcome: "success", descriptor: "sweep complete" },
              result: { examined: 0, alerted: 0, reaped: 0 },
            };
          }
          return { outcome: { outcome: "success" } };
        },
      }),
    },
    IAAA_PDP_ENABLED: "0",
  } as any;
  const agent = new ScheduledAgent(ctx as any, env);
  (agent as any).listSchedules = vi.fn(async () => [...alarms]);
  (agent as any).getScheduleById = vi.fn(async (id: string) =>
    alarms.find((a) => a.id === id),
  );
  (agent as any).cancelSchedule = vi.fn(async (id: string) => {
    const i = alarms.findIndex((a) => a.id === id);
    if (i < 0) return false;
    alarms.splice(i, 1);
    return true;
  });
  (agent as any).schedule = vi.fn(async (_when: unknown, callback: string, payload?: unknown) => {
    const id = `alarm-armed-${callback}`;
    alarms.push({ id, callback, payload });
    return { id, callback, payload };
  });
  (agent as any).scheduleEvery = vi.fn(
    async (intervalSeconds: number, callback: string, payload?: unknown) => {
      const id = `alarm-armed-${callback}`;
      alarms.push({ id, callback, payload, intervalSeconds });
      return { id, callback, payload, intervalSeconds };
    },
  );
  return { agent, store, sql, d1, alarms, forwarded };
}

async function listUnified(d1: MockD1Database) {
  return createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules.list();
}

async function latestLedgerRow(d1: MockD1Database, jobId: string) {
  return new D1JobRunRecordStore(createD1JobRunRecordDb(d1 as never)).latestByJob(jobId);
}

describe("SupraTik phase 1 item 3 — onStart reconcile + watchdog on ScheduledAgent (#3121)", () => {
  it("onStart reconciles the six system schedules: re-arm, adopt, seed paused, skip the ledger sweep with no user", async () => {
    const { agent, d1 } = makeScheduledHarness({
      alarms: [
        // Live alarm for the nightly-research record, which carries
        // no alarmId: adopted, not re-armed.
        { id: "alarm-live-research", callback: "runResearchSchedule", cron: "0 6 * * *" },
      ],
    });
    const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
    // Active, alarm dead (not in the list): re-armed.
    await store.save(systemRecord("token-renewal", "autoRenewETradeTokens", "active", "alarm-dead-1"));
    // Active, no alarmId, live alarm above: adopted.
    await store.save(systemRecord("nightly-research", "runResearchSchedule", "active", null));
    // Paused: left alone, never armed.
    await store.save(systemRecord("retention", "retention", "paused", null));
    // sweep-stale-ledger-tasks, sweep-stale-async-jobs and
    // schedule-watchdog are missing: seeded paused — except the
    // ledger sweep, which has no stored user to stamp (no screener
    // context on this host yet), so it is skipped, not seeded.

    await agent.runServiceTriggers();

    const records = new Map((await listUnified(d1)).map((r) => [r.id, r]));
    expect(records.get("token-renewal")?.alarmId).toBeTruthy();
    expect(records.get("token-renewal")?.alarmId).not.toBe("alarm-dead-1"); // #7838 re-armed in D1
    expect(records.get("nightly-research")?.alarmId).toBeTruthy(); // #7838 D1 alarm, SDK alarm retired
    expect(records.get("retention")?.state).toBe("paused");
    // A NULL alarm_id reads back as undefined (the row mapper's
    // shape); the pin is that the paused record was never armed.
    expect(records.get("retention")?.alarmId).toBeUndefined();
    // nightly-research was planted active and adopted its live alarm
    // above, so it stays active; only the two missing non-ledger
    // specs are seeded paused here.
    for (const id of ["sweep-stale-async-jobs", "schedule-watchdog"]) {
      expect(records.get(id)?.state).toBe("paused");
    }
    expect(records.has("sweep-stale-ledger-tasks")).toBe(false);
    // #7838: arming is a D1 alarm record, never an SDK scheduleEvery.
    const alarmRecords = [...records.values()].filter(
      (r) => (r.definition as any)?.d1Alarm === true,
    );
    expect(alarmRecords.length).toBeGreaterThan(0);
    expect(alarmRecords.some((r) => ((r as any).callback ?? (r.definition as any)?.callback) === "retention")).toBe(false);
  });

  it("onStart cancels a stale sub-floor arm for a system callback", async () => {
    const { agent, d1 } = makeScheduledHarness();
    // Pre-consolidation 15-minute arm as a D1 alarm record (#7838):
    // below the monthly floor, claimed by no record — stale, cancelled.
    const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
    await store.save({
      id: "alarm-stale-1",
      kind: "screen",
      state: "active",
      callback: "autoRenewETradeTokens",
      definition: { type: "interval", intervalSeconds: 900, callback: "autoRenewETradeTokens", d1Alarm: true },
      alarmId: "alarm-stale-1",
      pausedAt: null,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    } as never);
    await agent.runServiceTriggers();
    const after = new Map((await listUnified(d1)).map((r) => [r.id, r]));
    expect(after.has("alarm-stale-1")).toBe(false);
    const records = new Map((await listUnified(d1)).map((r) => [r.id, r]));
    expect(records.get("token-renewal")?.state).toBe("paused");
  });

  it("watchdogMissedSchedules flags a missed cron firing once, then never again for that tick", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW_ISO));
    try {
      const { agent, forwarded, d1 } = makeScheduledHarness({
        alarms: [
          { id: "sched-1", callback: "autonomousMarketScreen", type: "cron", cron: "0 6 * * *" },
        ],
        context: { userLogin: "octocat", environment: "PROD" },
      });
      // Issue #7424 — the first-seen map lives in D1 now: seed it
      // through the FirstSeenStore port, not the DO storage double
      // (which the watchdog no longer reads).
      await createFirstSeenStoreD1(createWatchdogMarkerDb(d1 as never)).save({
        "sched-1": new Date(Date.parse(NOW_ISO) - 2 * 24 * 60 * 60 * 1000).toISOString(),
      });

      const first = await agent.watchdogMissedSchedules();
      expect(first.examined).toBe(1);
      expect(first.missed).toBe(1);
      expect(first.alerted).toBe(1);
      const claim = await latestLedgerRow(d1, "sched-1");
      expect(claim?.outcome).toBe("skipped");
      expect(claim?.detail).toMatch(/^missed-fire: expected 2026-11-08T06:00:00.000Z/);
      const heartbeat = await latestLedgerRow(d1, "schedule-watchdog-heartbeat");
      expect(heartbeat?.outcome).toBe("success");
      expect(heartbeat?.detail).toContain("examined=1");
      // Issue #7215 — the detection audit lands in D1 mas_events
      // through this host's audit funnel now (direct D1 write, no
      // stub fetch to the orchestrator's audit route).
      await vi.advanceTimersByTimeAsync(0);
      const auditRows = d1.sqlite
        .prepare("SELECT type FROM mas_events WHERE type = 'schedule.missed_fire'")
        .all() as Array<{ type: string }>;
      expect(auditRows.length).toBeGreaterThanOrEqual(1);

      const second = await agent.watchdogMissedSchedules();
      expect(second.missed).toBe(0);
      expect(second.alerted).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("SupraTik phase 1 item 3 — old-alarm retirement (#3121)", () => {
  it("retireSystemScheduleAlarms cancels system alarms by claim or by non-creatable callback, never user alarms", async () => {
    const d1 = new MockD1Database();
    const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
    await store.save(systemRecord("token-renewal", "autoRenewETradeTokens", "active", "alarm-old-renewal"));
    await store.save(systemRecord("nightly-research", "runResearchSchedule", "active", "alarm-old-research"));
    await store.save(systemRecord("retention", "retention", "paused", "alarm-old-retention"));
    const alarms: Array<Record<string, unknown>> = [
      { id: "alarm-old-renewal", callback: "autoRenewETradeTokens", intervalSeconds: MONTH_SECONDS },
      { id: "alarm-old-research", callback: "runResearchSchedule" },
      { id: "alarm-old-retention", callback: "retention" },
      // Unclaimed internal callback: system by name alone.
      { id: "alarm-orphan-sweep", callback: "sweepStaleAsyncJobs", intervalSeconds: MONTH_SECONDS },
      // User alarms: never touched — including a runResearchSchedule
      // alarm the nightly-research record does not claim.
      { id: "alarm-user-screen", callback: "autonomousMarketScreen", payload: { userLogin: "octocat" } },
      { id: "alarm-user-research", callback: "runResearchSchedule", payload: { userLogin: "octocat", sector: "Technology" } },
    ];
    const cancelled: string[] = [];
    const result = await retireSystemScheduleAlarms({
      store,
      alarms: {
        list: async () => [...alarms],
        get: async (id: string) => alarms.find((a) => a.id === id) as never,
        cancel: async (id: string) => {
          const i = alarms.findIndex((a) => a.id === id);
          if (i < 0) return false;
          alarms.splice(i, 1);
          cancelled.push(id);
          return true;
        },
        arm: async () => {
          throw new Error("retirement never arms");
        },
      } as never,
    });
    expect(result.cancelled.sort()).toEqual(
      ["alarm-old-renewal", "alarm-old-research", "alarm-old-retention", "alarm-orphan-sweep"].sort(),
    );
    expect(cancelled.sort()).toEqual(result.cancelled.sort());
    expect(alarms.map((a) => a.id).sort()).toEqual(
      ["alarm-user-screen", "alarm-user-research"].sort(),
    );
  });

  it("OrchestratorAgent.onStart is empty: no alarm retirement, no sweep, nothing re-armed (#7893)", async () => {
    const d1 = new MockD1Database();
    const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
    await store.save(systemRecord("token-renewal", "autoRenewETradeTokens", "active", "alarm-old-renewal"));
    await store.save(systemRecord("nightly-research", "runResearchSchedule", "active", "alarm-old-research"));
    const storageMap = new Map<string, unknown>([
      ["screener:execution-context", { userLogin: "octocat", environment: "PROD" }],
    ]);
    const sql = new SqliteTestStorage();
    const ctx = {
      storage: {
        sql,
        get: async (key: string) => storageMap.get(key),
        put: async (key: string, value: unknown) => void storageMap.set(key, value),
      },
      id: { toString: () => "orchestrator-test" },
    } as any;
    const alarms: Array<Record<string, unknown>> = [
      { id: "alarm-old-renewal", callback: "autoRenewETradeTokens", intervalSeconds: MONTH_SECONDS },
      { id: "alarm-old-research", callback: "runResearchSchedule" },
      { id: "alarm-user-screen", callback: "autonomousMarketScreen", payload: { userLogin: "octocat" } },
    ];
    const sweepLedger = vi.fn(async () => ({ userLogin: "octocat", researchSwept: 0, screenerSwept: 0, researchPruned: 0, screenerPruned: 0 }));
    const sweepAsync = vi.fn(async () => ({ examined: 0, alerted: 0, reaped: 0 }));
    const env = {
      AGENT_DB: d1,
      SCHEDULED_AGENT: {
        idFromName: (name: string) => name,
        get: () => ({ sweepStaleLedgerTasks: sweepLedger, sweepStaleAsyncJobs: sweepAsync }),
      },
      ORCHESTRATOR_AGENT: {
        idFromName: (name: string) => name,
        get: () => ({ fetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }) }),
      },
      IAAA_PDP_ENABLED: "0",
    } as any;
    const agent: any = Object.create(OrchestratorAgent.prototype);
    agent.ctx = ctx;
    agent.env = env;
    agent.broadcast = vi.fn();
    agent.listSchedules = vi.fn(async () => [...alarms]);
    agent.getScheduleById = vi.fn(async (id: string) => alarms.find((a) => a.id === id));
    agent.cancelSchedule = vi.fn(async (id: string) => {
      const i = alarms.findIndex((a) => a.id === id);
      if (i < 0) return false;
      alarms.splice(i, 1);
      return true;
    });
    agent.schedule = vi.fn(async () => ({ id: "orch-sched-stub" }));
    agent.scheduleEvery = vi.fn(async () => ({ id: "orch-sched-every-stub" }));
    // Legs outside item 3's scope are no-ops here: the test pins
    // the retirement leg, not the legacy maintenance, the Think
    // reconcile, or the async-job recovery.
    for (const m of [
      "ensureTables",
      "migrateLegacyScreenSchedules",
      "ensureStrategyScanSchedule",
      "ensureIvHistoryCollectionRecord",
      "removeUnownedBaselineSchedules",
      "reconcileCopilotScheduledTasks",
      "pruneSupersededDeclaredTaskAlarms",
      "recoverQueuedAsyncJobs",
      "recoverStaleRunningAsyncJobs",
      "ensureMeshMcpDiscovery",
    ]) {
      agent[m] = vi.fn(async () => undefined);
    }

    await agent.onStart();

    // #7893: onStart is an explicit no-op — alarm retirement is
    // gated behind orchestrator.legacyOnStartLegsEnabled (default
    // OFF, removal #7897), never on wake.
    expect(agent.cancelSchedule).not.toHaveBeenCalled();
    expect(agent.schedule).not.toHaveBeenCalled();
    expect(agent.scheduleEvery).not.toHaveBeenCalled();
    // The async one-shot sweep still runs, through the item-2 shim.
    // The ledger one-shot does NOT run here anymore (SupraTik phase
    // 1, item 6): it moved to ScheduledAgent's onStart with the
    // job's home — the ledger sweep targets shared tables, so a
    // second one-shot here would be pure duplication.
    expect(sweepLedger).not.toHaveBeenCalled();
    expect(sweepAsync).not.toHaveBeenCalled(); // #7893: recovery rides the stored-schedule sweep, not wake
  });
});
