// @vitest-environment node
/**
 * Issue #3121 (SupraTik phase 1, item 6) — schedule maintenance on
 * ScheduledAgent: the strategy-scan arm + the ledger-sweep one-shot.
 *
 * What this pins:
 *  1. ScheduledAgent.onStart arms the strategy scan when a stored
 *     screener context exists (and does not clean unowned baselines).
 *  2. ScheduledAgent.onStart cleans unowned baselines when no stored
 *     context exists (and does not arm the scan).
 *  3. ScheduledAgent.onStart runs the ledger-sweep one-shot for the
 *     stored user.
 *  4. OrchestratorAgent.onStart no longer arms the scan or sweeps the
 *     ledger — but still runs the legacy migration + the IV adoption
 *     (both host-bound to its own alarms), and still runs the async
 *     sweep one-shot (session-scoped, additive).
 *  5. migrateLegacyScreenSchedules stays on the orchestrator (source
 *     pin): no call on ScheduledAgent, call kept in the
 *     orchestrator's onStart.
 *  6. The orchestrator's ensureStrategyScanSchedule is a forwarding
 *     shim to ScheduledAgent (source pin), not a second arm.
 *  7. ensureIvHistoryCollectionRecord stays on the orchestrator
 *     (source pin): adoption of an alarm that only exists there.
 *
 * Harness: the item-3/5 pattern — mocked `agents` / `@cloudflare/
 * ai-chat` bases, real agents over in-memory SQLite + MockD1, SDK
 * schedule methods stubbed on the instance, the orchestrator RPC
 * stubbed in-process.
 */
import { describe, it, expect, vi, afterEach } from "vitest";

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
import { readFileSync } from "node:fs";
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { OrchestratorWorkerHost as OrchestratorAgent } from "../src/supra/supravia/adapters/orchestratorWorkerHost";
import { PortThink } from "../src/actors/thinkAdapter";

// The mocked `agents` base never reaches Think: the real
// `@cloudflare/think` Think class sits between PortThink and the
// SDK Agent, so `super.onStart` in ScheduledAgent.onStart has
// nothing to resolve to under the mocks. Stand in for the SDK
// lifecycle hook on the parent prototype (production resolves it
// through the real Agent).
(PortThink.prototype as unknown as Record<string, unknown>).onStart = async () => {};
import { MockD1Database } from "./mock-d1";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore  } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";

/** Minimal exec-only SqlStorage over in-memory SQLite (cf. item-3 file). */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    // The queue adapters read `rowsWritten` off the exec result
    // (claim / reap guards) — a bare [] would make every guarded
    // write read as 0 rows and silently no-op (item-5 lesson).
    const info = stmt.run(...(params as never[]));
    const out = [] as unknown[] & { rowsWritten?: number };
    out.rowsWritten = Number(info.changes);
    return out;
  }
}

function makeScheduledHarness(opts: {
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
      delete: async (k: string) => void store.delete(k),
      sql,
    },
  };
  const alarms: Array<Record<string, unknown>> = [];
  const forwarded: Request[] = [];
  const rpcCalls: Array<{ callback: string; payload: unknown }> = [];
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
        executeScheduleCallback: async (callback: string, payload?: unknown) => {
          rpcCalls.push({ callback, payload });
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
  (agent as any).schedule = vi.fn(async (when: unknown, callback: string, payload?: unknown) => {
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
  return { agent, store, sql, d1, alarms, forwarded, rpcCalls };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SupraTik phase 1 item 6 — schedule maintenance on ScheduledAgent (#3121)", () => {
  it("onStart arms the strategy scan when a stored context exists", async () => {
    const { agent } = makeScheduledHarness({
      context: { userLogin: "owner", environment: "PROD" },
    });
    const arm = vi.fn(async () => undefined);
    const clean = vi.fn(async () => undefined);
    (agent as any).ensureStrategyScanSchedule = arm;
    (agent as any).removeUnownedBaselineSchedules = clean;
    (agent as any).sweepStaleLedgerTasks = vi.fn(async () => ({}));
    await agent.runServiceTriggers();
    expect(arm).toHaveBeenCalledTimes(1);
    expect(arm).toHaveBeenCalledWith({ userLogin: "owner", environment: "PROD" });
    expect(clean).not.toHaveBeenCalled();
  });

  it("onStart cleans unowned baselines when no stored context exists", async () => {
    const { agent } = makeScheduledHarness();
    const arm = vi.fn(async () => undefined);
    const clean = vi.fn(async () => undefined);
    (agent as any).ensureStrategyScanSchedule = arm;
    (agent as any).removeUnownedBaselineSchedules = clean;
    (agent as any).sweepStaleLedgerTasks = vi.fn(async () => ({}));
    await agent.runServiceTriggers();
    expect(clean).toHaveBeenCalledTimes(1);
    expect(arm).not.toHaveBeenCalled();
  });

  it("onStart runs the ledger-sweep one-shot for the stored user", async () => {
    const { agent } = makeScheduledHarness({
      context: { userLogin: "owner", environment: "PROD" },
    });
    const sweep = vi.fn(async () => ({
      userLogin: "owner",
      researchSwept: 0,
      screenerSwept: 0,
      researchPruned: 0,
      screenerPruned: 0,
    }));
    (agent as any).ensureStrategyScanSchedule = vi.fn(async () => undefined);
    (agent as any).sweepStaleLedgerTasks = sweep;
    await agent.runServiceTriggers();
    expect(sweep).toHaveBeenCalledTimes(1);
    expect(sweep).toHaveBeenCalledWith({ userLogin: "owner" });
  });

  it("orchestrator onStart is empty: no scan arm, no ledger sweep, no migrate/IV on wake (#7893)", async () => {
    const d1 = new MockD1Database();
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
    const alarms: Array<Record<string, unknown>> = [];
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
    agent.cancelSchedule = vi.fn(async () => true);
    agent.schedule = vi.fn(async () => ({ id: "orch-sched-stub" }));
    agent.scheduleEvery = vi.fn(async () => ({ id: "orch-sched-every-stub" }));
    const migrate = vi.fn(async () => undefined);
    const arm = vi.fn(async () => undefined);
    const adoptIv = vi.fn(async () => undefined);
    const clean = vi.fn(async () => undefined);
    agent.migrateLegacyScreenSchedules = migrate;
    agent.ensureStrategyScanSchedule = arm;
    agent.ensureIvHistoryCollectionRecord = adoptIv;
    agent.removeUnownedBaselineSchedules = clean;
    for (const m of [
      "ensureTables",
      "reconcileCopilotScheduledTasks",
      "pruneSupersededDeclaredTaskAlarms",
      "recoverQueuedAsyncJobs",
      "recoverStaleRunningAsyncJobs",
      "ensureMeshMcpDiscovery",
    ]) {
      agent[m] = vi.fn(async () => undefined);
    }

    await agent.onStart();

    // #7893: nothing deterministic runs on wake — migration + IV
    // adoption run on the authenticated maintenance path, not onStart.
    expect(migrate).not.toHaveBeenCalled();
    expect(adoptIv).not.toHaveBeenCalled();
    // Moved legs are gone from this host's onStart.
    expect(arm).not.toHaveBeenCalled();
    expect(clean).not.toHaveBeenCalled();
    expect(sweepLedger).not.toHaveBeenCalled();
    expect(sweepAsync).not.toHaveBeenCalled(); // #7893: stored-schedule sweep is the trigger
  });

  it("migrateLegacyScreenSchedules stays on the orchestrator (source pin)", () => {
    const scheduler = readFileSync(
      new URL("../src/agents/scheduled-agent.ts", import.meta.url),
      "utf-8",
    );
    // No call on ScheduledAgent — its onRequest comment names the
    // decision, but no `this.` call exists anywhere in the file.
    expect(scheduler).not.toContain("this.migrateLegacyScreenSchedules(");
    const orchestrator = readFileSync(
      new URL("../src/supra/supravia/adapters/orchestratorWorkerHost.ts", import.meta.url),
      "utf-8",
    );
    const start = orchestrator.indexOf("async onStart(");
    expect(start).toBeGreaterThan(-1);
    const onStart = orchestrator.slice(start, orchestrator.indexOf("}", start) + 1); // #7893 empty body
    expect(onStart).not.toContain("migrateLegacyScreenSchedules"); // #7893: maintenance path, not wake
    expect(orchestrator).toContain("await this.migrateLegacyScreenSchedules(context);");
  });

  it("the orchestrator's ensureStrategyScanSchedule is a forwarding shim (source pin)", () => {
    const src = readFileSync(
      new URL("../src/supra/supravia/adapters/orchestratorWorkerHost.ts", import.meta.url),
      "utf-8",
    );
    const at = src.indexOf("async ensureStrategyScanSchedule(");
    expect(at).toBeGreaterThan(-1);
    const body = src.slice(at, at + 1200);
    expect(body).toContain("scheduledAgentMaintenance().ensureStrategyScanSchedule(context)");
    expect(body).not.toContain("ensureStrategyScanSchedule(this.scheduleMaintenanceContext())");
  });

  it("ensureIvHistoryCollectionRecord stays on the orchestrator (source pin)", () => {
    const scheduler = readFileSync(
      new URL("../src/agents/scheduled-agent.ts", import.meta.url),
      "utf-8",
    );
    expect(scheduler).not.toContain("this.ensureIvHistoryCollectionRecord(");
    const orchestrator = readFileSync(
      new URL("../src/supra/supravia/adapters/orchestratorWorkerHost.ts", import.meta.url),
      "utf-8",
    );
    const start = orchestrator.indexOf("async onStart(");
    expect(start).toBeGreaterThan(-1);
    const onStart = orchestrator.slice(start, orchestrator.indexOf("}", start) + 1); // #7893 empty body
    expect(onStart).not.toContain("ensureIvHistoryCollectionRecord"); // #7893: maintenance path, not wake
    expect(orchestrator).toContain("await this.ensureIvHistoryCollectionRecord(context);");
  });
});
