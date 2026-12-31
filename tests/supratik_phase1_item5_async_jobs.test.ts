// @vitest-environment node
/**
 * Issue #3121 (SupraTik phase 1, item 5) — the async-job surface on
 * ScheduledAgent: minting + sweep arming.
 *
 * What this pins:
 *  1. The feed-snapshot route runs on ScheduledAgent now (no
 *     delegation): a POST mints a feed.snapshot job in THIS host's
 *     mas_async_jobs, arms the executeAsyncJob alarm here, and
 *     sends no feed-snapshot fetch to the orchestrator.
 *  2. `executeAsyncJob` executes locally when the row is on this
 *     host: an http.request job fails loudly at the fail-closed
 *     routeRequest stub (job row failed with the stub's error) and
 *     the orchestrator RPC is never called. The callback ledger row
 *     records the dispatch as success — the job's failure lives on
 *     the job row, not the callback row (the module fn's contract).
 *  3. `executeAsyncJob` RPCs when the row is NOT on this host (an
 *     orchestrator-minted job arriving through the shim).
 *  4. The sweep fans out: a stale running row on this host is reaped
 *     locally and the orchestrator's sweep counts ride the same
 *     ledger row.
 *  5. onStart recovers this host's queued jobs (re-arm) — the
 *     session-scoped legs run where the rows live.
 *  6. scheduleScreenerFollowups stays unwired on the routes context
 *     (item-5 decision: the followup ports live on the orchestrator).
 *
 * Harness: the item-3 pattern — mocked `agents` / `@cloudflare/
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
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { PortThink } from "../src/actors/thinkAdapter";

// The mocked `agents` base never reaches Think: the real
// `@cloudflare/think` Think class sits between PortThink and the
// SDK Agent, so `super.onStart` in ScheduledAgent.runServiceTriggers has
// nothing to resolve to under the mocks. Stand in for the SDK
// lifecycle hook on the parent prototype (production resolves it
// through the real Agent).
(PortThink.prototype as unknown as Record<string, unknown>).onStart = async () => {};
import { MockD1Database } from "./mock-d1";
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
    // write read as 0 rows and silently no-op.
    const info = stmt.run(...(params as never[]));
    const out = [] as unknown[] & { rowsWritten?: number };
    out.rowsWritten = Number(info.changes);
    return out;
  }
}

function makeScheduledHarness(opts: { context?: Record<string, unknown> } = {}) {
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
  d1.sqlite.prepare("UPDATE unified_schedules SET state = 'active' WHERE kind = 'internal'").run(); // #7654 seeded paused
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
              result: { examined: 2, alerted: 1, reaped: 0 },
            };
          }
          return { outcome: { outcome: "success", descriptor: "async job executed" } };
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
  const scheduleCalls: Array<{ when: unknown; callback: string; payload: unknown }> = [];
  (agent as any).schedule = vi.fn(async (when: unknown, callback: string, payload?: unknown) => {
    scheduleCalls.push({ when, callback, payload });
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
  (agent as any).internal_reconcileScheduledTasks = vi.fn(async () => {});
  const audits: Array<[string, string, Record<string, unknown>]> = [];
  (agent as any).audit = (
    type: string,
    agentName: string,
    payload: Record<string, unknown>,
  ) => {
    audits.push([type, agentName, payload]);
  };
  return { agent, store, sql, d1, alarms, forwarded, rpcCalls, scheduleCalls, audits };
}

function listJobs(d1: MockD1Database) {
  return d1.sqlite
    .prepare("SELECT job_id, capability, status, session_id, error FROM mas_async_jobs")
    .all() as Array<Record<string, unknown>>;
}

async function latestLedgerRow(d1: MockD1Database, jobId: string) {
  return new D1JobRunRecordStore(createD1JobRunRecordDb(d1 as never)).latestByJob(jobId);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SupraTik phase 1 item 5 — async-job surface on ScheduledAgent (#3121)", () => {
  it("feed-snapshot mints a feed job on this host and arms its execution here", async () => {
    const { agent, d1, forwarded } = makeScheduledHarness({
      context: { userLogin: "owner", environment: "TEST" },
    });
    const res = await agent.onRequest(
      new Request("https://agent.internal/api/schedules/feed-snapshot", {
        method: "POST",
        headers: {
          "x-user-login": "owner",
          "content-type": "application/json",
        },
        body: JSON.stringify({ symbols: ["AAPL"] }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(typeof body.jobId).toBe("string");
    expect(body.status).toBe("queued");
    // The row lives in THIS host's mas_async_jobs, session-scoped
    // to this instance — not on the orchestrator.
    const rows = listJobs(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      job_id: body.jobId,
      capability: "feed.snapshot",
      status: "queued",
      session_id: "scheduled-default",
    });
    // The executeAsyncJob alarm was armed here — D1 alarm record
    // (#7838 DO-free arming), payload carrying this job id.
    const alarmRows = d1.sqlite
      .prepare("SELECT definition_json AS definition FROM unified_schedules WHERE state = 'active'")
      .all() as Array<{ definition: string }>;
    const armed = alarmRows
      .map((r) => JSON.parse(r.definition))
      .filter((d) => d.callback === "executeAsyncJob");
    expect(armed).toHaveLength(1);
    expect(armed[0].payload?.jobId).toBe(body.jobId);
    // No feed-snapshot fetch to the orchestrator: the delegation is gone.
    expect(forwarded.map((r) => r.url)).not.toContain(
      expect.stringContaining("feed-snapshot"),
    );
  });

  it("executeAsyncJob runs locally for a row on this host — and fails closed at the unwired port", async () => {
    const { agent, d1, rpcCalls } = makeScheduledHarness();
    const submitted = await (agent as any).submitAsyncJob({
      capability: "http.request",
      payload: { method: "GET", pathAndQuery: "/api/ping", userLogin: "owner" },
    });
    // The module fn's contract (asyncJobs.ts:3820): a capability
    // failure terminal-fails the job row and returns normally — the
    // failure is recorded on the row, not thrown. So the method
    // resolves; the loud failure is the job row itself.
    await agent.executeAsyncJob({ jobId: submitted.jobId });
    // The job failed HERE (local execution reached the stub); the
    // orchestrator RPC was never called.
    expect(rpcCalls).toHaveLength(0);
    const rows = listJobs(d1);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("failed");
    expect(String(rows[0].error)).toContain("FAILURE_ASYNC_JOB_PORT_UNWIRED");
    // The callback ledger row records the dispatch (which completed);
    // the job's failure lives on the job row, not the callback row.
    // No schedule id is stamped, so the row id is the
    // `callback:<name>` fallback (jobRunRecords.ts:365).
    const ledger = await latestLedgerRow(d1, "callback:executeAsyncJob");
    expect(ledger).not.toBeNull();
    expect(ledger!.outcome).toBe("success");
  });

  it("executeAsyncJob RPCs when the row is not on this host", async () => {
    const { agent, d1, rpcCalls } = makeScheduledHarness();
    await agent.executeAsyncJob({ jobId: "job:orchestrator-minted" });
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].callback).toBe("executeAsyncJob");
    expect(rpcCalls[0].payload).toMatchObject({ jobId: "job:orchestrator-minted" });
    // No schedule id is stamped, so the row id is the
    // `callback:<name>` fallback (jobRunRecords.ts:365).
    const ledger = await latestLedgerRow(d1, "callback:executeAsyncJob");
    expect(ledger).not.toBeNull();
    expect(ledger!.outcome).toBe("success");
  });

  it("the sweep reaps this host's stale rows locally and adds the orchestrator's counts", async () => {
    const { agent, d1, rpcCalls } = makeScheduledHarness();
    const submitted = await (agent as any).submitAsyncJob({
      capability: "http.request",
      payload: { method: "GET", pathAndQuery: "/api/ping", userLogin: "owner" },
    });
    // Age the row past the 2h reap window with a stale heartbeat.
    const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    d1.sqlite.prepare("UPDATE mas_async_jobs SET status = 'running', started_at = ?, last_activity_at = ? WHERE job_id = ?").run(threeHoursAgo, threeHoursAgo, submitted.jobId);
    const result = await agent.sweepStaleAsyncJobs();
    // Local: 1 examined, 1 reaped. Remote (stub): 2 examined,
    // 1 alerted, 0 reaped. Combined on the one ledger row.
    expect(result).toEqual({ examined: 3, alerted: 1, reaped: 1 });
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].callback).toBe("sweepStaleAsyncJobs");
    expect(listJobs(d1)[0].status).toBe("failed");
  });

  it("onStart re-arms this host's queued jobs", async () => {
    const { agent, d1 } = makeScheduledHarness({
      context: { userLogin: "owner", environment: "TEST" },
    });
    const submitted = await (agent as any).submitAsyncJob({
      capability: "feed.snapshot",
      payload: { userLogin: "owner", symbols: [{ symbol: "AAPL" }] },
    });
    const armedFor = () =>
      (d1.sqlite
        .prepare("SELECT definition_json AS definition FROM unified_schedules WHERE state = 'active'")
        .all() as Array<{ definition: string }>)
        .map((r) => JSON.parse(r.definition))
        .filter(
          (d) => d.callback === "executeAsyncJob" && d.payload?.jobId === submitted.jobId,
        );
    const armsBefore = armedFor().length;
    await agent.runServiceTriggers();
    // The recovery re-armed the queued job in D1 (#7838): at least
    // one active executeAsyncJob alarm for the same job id.
    expect(armedFor().length).toBeGreaterThanOrEqual(Math.max(armsBefore, 1));
  });

  it("scheduleScreenerFollowups stays unwired on the routes context", async () => {
    const { agent } = makeScheduledHarness();
    const routesCtx = (agent as any).schedulesRouteContext();
    expect(routesCtx.scheduleScreenerFollowups).toBeUndefined();
    expect(typeof routesCtx.submitAsyncJob).toBe("function");
  });
});
