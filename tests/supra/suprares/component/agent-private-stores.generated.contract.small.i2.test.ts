/**
 * Mirrored suite (#8721/#8643): retired flat manual
 * tests/agent_private_stores_step4e_characterization_2361.test.ts
 * rides this generated mirrored suite with titles preserved verbatim;
 * manual census decreases by one. Screener operation cases derive
 * from the one SCREENER_A2A_OPERATIONS definition in SupraRes doors.
 */
// @vitest-environment node
/**
 * Issue #2361 (#1976 step 4e) — CHARACTERIZATION for the agent-private
 * stores, written BEFORE the port cutover and required to stay green
 * after it. Everything here drives the REAL agent classes (or the real
 * lock module) over a node:sqlite storage double — no behaviour is
 * reimplemented in the test.
 *
 * Pins, by area:
 *
 *  ResearchExecutor tables (research_settings / research_runs /
 *  research_evaluations in D1 — #7530 DO-exit, schema pre-deploy
 *  in the 0000 baseline; research_task_store retired by #7895 —
 *  the task ledger is D1 research_tasks):
 *   - ensureTables is idempotent and creates NOTHING at runtime
 *     (zero DDL; the three tables ship pre-deploy) and never any
 *     shared-schema (mas_*) table — the R-7 property in its
 *     post-DO-exit observable form.
 *   - The settings/task KV stores are FAIL-SOFT on a fresh store
 *     (get → null, list → []) — runDiscoveryIfDue reads its marker
 *     before any ensure runs, so the property is load-bearing.
 *   - Settings writes are single-row DELETE+INSERT overwrites.
 *   - The config service round-trips through the public RPC-shaped
 *     methods, and an invalid patch is rejected atomically.
 *   - The task ledger lifecycle (create idempotency, begin, heartbeat,
 *     complete, fail → escalate, stale sweep) over the agent's store.
 *   - persistRun upserts by run_id (one row, latest JSON wins) and
 *     stamps status published / no_qualifying from the idea count;
 *     history is derived from D1 research_runs on read (#8389:
 *     latest write wins, one summary per run).
 *   - getTrackRecord orders runs newest-first and joins the LATEST
 *     evaluation per run.
 *   - evaluateDueRuns selects exactly the old, not-yet-evaluated runs;
 *     a due run whose report carries no research identity is attempted
 *     and reported as failed without any provider contact.
 *   - runDiscoveryIfDue's no-fire paths (weekend / too-early /
 *     already-fired) read the durable marker from this agent's own
 *     settings store.
 *
 *  Screen-run lock module (services/screenRunLock.ts) over D1
 *  (MockD1Database, real sqlite statement semantics; #7530):
 *   - acquire → contention → release-by-token cycle, wrong/null token
 *     releases are no-ops, per (user, universe) scoping.
 *   - isScreenRunning boundary: exactly STALE_MS old still counts as
 *     running; one ms older does not (but startedAt is still reported).
 *   - stale takeover transfers ownership and reports tookOverStale.
 *   - release does NOT ensure/create the table (it rejects on an
 *     unmigrated D1 where screen_run_locks was never created).
 *
 *  Screener lock wiring — RETIRED with the ScreenerAgent DO (#5828;
 *  the DO-private probe/runScreen this section originally pinned are
 *  deleted, not moved):
 *   - the live homes (SupraRes doors, stage services, thin A2A
 *     dispatch) carry no isScreenRunning probe and no runScreen,
 *     and constructing them creates no lock table anywhere.
 *   - admission is the D1 scheduled-slot claim + engine idempotent
 *     start: a scheduled feed stage with AGENT_DB unbound refuses
 *     by name (SCREENER_SCHEDULED_CLAIM_D1_UNBOUND) — a held DO-era
 *     lock row neither gates it nor produces the old "Screen
 *     already running" rejection.
 *   - a stale held lock row is likewise inert (the module-level
 *     staleness semantics above remain the lock's characterization).
 */
import { describe, it, expect, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

vi.mock("agents", () => {
  class MockAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  }
  return { Agent: MockAgent, getCurrentAgent: () => undefined };
});

vi.mock("../../../../src/actors/thinkAdapter", () => {
  class MockPortThink {
    name: string | undefined;
    initialState: unknown;
    ctx: any;
    env: any;
    constructor(ctx: any, env: any, _opts?: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
    async schedule(): Promise<void> {}
    async scheduleEvery(): Promise<string> {
      return "mock";
    }
    async cancelSchedule(): Promise<boolean> {
      return true;
    }
    async getSchedule(): Promise<undefined> {
      return undefined;
    }
    async getSchedules(): Promise<[]> {
      return [];
    }
  }
  return { PortThink: MockPortThink };
});

import {
  ResearchExecutor,
  RESEARCH_DISCOVERY_LAST_RUN_KEY,
} from "../../../../src/supra/suprares/core/researchExecutor";
import { createScreenerDoors } from "../../../../src/supra/suprares/doors/screenerDoors";
import { createScreenerStageServices } from "../../../../src/services/screenerStageServices";
import { SCREENER_A2A_OPERATIONS } from "../../../../src/supra/suprares/doors/screenerA2aDoors";
import { MockD1Database } from "../../../mock-d1";
import { evaluateResearchOutcome } from "../../../../src/services/researchTaskLedger";
import {
  SCREEN_RUN_LOCK_STALE_MS,
  acquireScreenRunLock,
  isScreenRunning,
  releaseScreenRunLock,
} from "../../../../src/services/screenRunLock";

/** node:sqlite-backed SqlStorage double (same shape as the step-4d harness). */
class SqliteTestStorage {
  private db = new DatabaseSync(":memory:");
  exec(query: string, ...args: unknown[]): unknown[] {
    const stmt = this.db.prepare(query);
    const verb = query.trimStart().slice(0, 6).toUpperCase();
    if (verb === "SELECT" || query.trimStart().toUpperCase().startsWith("PRAGMA")) {
      return stmt.all(...(args as any[])) as unknown[];
    }
    const info = stmt.run(...(args as any[]));
    return [{ rowsWritten: Number(info.changes) }];
  }
  tableNames(): string[] {
    const rows = this.exec(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    ) as Array<{ name: string }>;
    return rows.map((r) => r.name);
  }
}

function makeCtx(sql: SqliteTestStorage): any {
  const kv = new Map<string, unknown>();
  return {
    storage: {
      sql,
      get: async (key: string) => kv.get(key),
      put: async (key: string, value: unknown) => {
        kv.set(key, value);
      },
      delete: async (key: string) => {
        kv.delete(key);
      },
      list: async () => new Map(),
    },
  };
}

function makeResearchExecutor(
  _sql = new SqliteTestStorage(),
  env: Record<string, unknown> = {},
): ResearchExecutor {
  // #7895/#7530: ledger + research stores are D1-owned; the agent
  // delegates to AGENT_DB. Tests that assert/seed raw rows pass
  // their own MockD1Database via env.AGENT_DB and share it.
  return new ResearchExecutor({ AGENT_DB: new MockD1Database(), ...env } as any, "alice");
}

/** Raw rows from a MockD1Database's sqlite (assertions/seeds). */
function d1Rows(db: MockD1Database, query: string, ...args: unknown[]): any[] {
  return db.sqlite.prepare(query).all(...(args as any[])) as any[];
}
function d1Run(db: MockD1Database, query: string, ...args: unknown[]): void {
  db.sqlite.prepare(query).run(...(args as any[]));
}
function d1TableNames(db: MockD1Database): string[] {
  return d1Rows(db, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").map(
    (r) => r.name,
  );
}

function reportFixture(over: Record<string, unknown> = {}): any {
  return {
    runId: "run-1",
    trigger: "manual",
    userLogin: "alice",
    createdAt: "2026-10-20T21:05:00.000Z",
    rulesVersion: "1.0.0",
    summary: "2 ideas published",
    ideas: [
      {
        symbol: "AVGO",
        structure: "bull_put_spread",
        outlook: "bullish",
        thesis: "t",
        invalidation: "i",
        entrySpot: 100,
        legs: [{ quantity: 1 }, { quantity: -1 }],
        economics: { maxLoss: 200 },
      },
      {
        symbol: "MSFT",
        structure: "iron_condor",
        outlook: "neutral",
        thesis: "t",
        invalidation: "i",
        entrySpot: 400,
        legs: [{ quantity: 1 }],
        economics: { maxLoss: 100 },
      },
    ],
    watchlist: [],
    rejected: [],
    candidates: [],
    ...over,
  };
}

describe("characterization 4e: ResearchExecutor's private tables", () => {
  it("ensureTables creates nothing at runtime, idempotently; the three tables ship pre-deploy in D1 (#7895/#7530)", async () => {
    const sql = new SqliteTestStorage();
    const db = new MockD1Database();
    const agent = makeResearchExecutor(sql, { AGENT_DB: db });
    const before = d1TableNames(db);
    await (agent as any).ensureTables();
    await (agent as any).ensureTables();
    // Zero runtime DDL: table set unchanged, DO storage untouched.
    expect(d1TableNames(db)).toEqual(before);
    expect(sql.tableNames()).toEqual([]);
    for (const t of ["research_settings", "research_runs", "research_evaluations"]) {
      expect(before).toContain(t);
    }
    // #7895: the task ledger is D1 research_tasks (pre-deploy too).
    expect(before).toContain("research_tasks");
  });

  it("discovery-marker store is fail-soft before any ensure; the D1 ledger reads empty (#7895)", async () => {
    // Unmigrated D1 (no research_settings yet): marker read is
    // fail-soft null, never a throw.
    const unmigrated = makeResearchExecutor(new SqliteTestStorage(), {
      AGENT_DB: new MockD1Database({ empty: true }),
    });
    expect(await (unmigrated as any).discoveryMarkerStore().get("anything")).toBeNull();
    const agent = makeResearchExecutor();
    expect(await (agent as any).discoveryMarkerStore().get("anything")).toBeNull();
    expect(await agent.getResearchTask("anything")).toBeNull();
    expect(await agent.listResearchTasks()).toEqual([]);
  });

  it("discovery-marker writes are single-row overwrites carrying an updated_at stamp", async () => {
    const db = new MockD1Database();
    const agent = makeResearchExecutor(new SqliteTestStorage(), { AGENT_DB: db });
    await (agent as any).ensureTables();
    const store = (agent as any).discoveryMarkerStore();
    await store.set("k1", "v1");
    await store.set("k1", "v2");
    expect(await store.get("k1")).toBe("v2");
    const rows = d1Rows(db, "SELECT value, updated_at FROM research_settings WHERE key = 'k1'");
    expect(rows).toHaveLength(1);
    expect(rows[0].value).toBe("v2");
    expect(rows[0].updated_at).toBeTruthy();
    await store.set("k2", "other");
    expect(d1Rows(db, "SELECT key FROM research_settings")).toHaveLength(2);
  });

  it("config service round-trips through the public methods; an invalid patch is rejected atomically", async () => {
    // #7577: research config is D1-owned (SupraSet); the agent delegates.
    const agent = makeResearchExecutor(new SqliteTestStorage(), {
      AGENT_DB: new MockD1Database(),
    });
    await (agent as any).ensureTables();
    expect((await agent.getResearchConfig()).maxIdeas).toBe(5);
    const saved = await agent.saveConfig({ maxIdeas: 7 });
    expect(saved.errors).toEqual([]);
    expect((await agent.getResearchConfig()).maxIdeas).toBe(7);
    const rejected = await agent.saveConfig({ maxIdeas: 99 });
    expect(rejected.errors).toEqual(["maxIdeas must be 1..20"]);
    // Atomic rejection: the stored value is untouched.
    expect((await agent.getResearchConfig()).maxIdeas).toBe(7);
  });

  it("task lifecycle over the agent's own store: create (idempotent), begin, heartbeat, complete", async () => {
    const agent = makeResearchExecutor();
    await (agent as any).ensureTables();
    const first = await agent.createResearchTask({
      trigger: "manual",
      kind: "goal_discovery",
      userLogin: "alice",
      idempotencyKey: "char-1",
      payload: { goals: [] },
    });
    expect(first.created).toBe(true);
    expect(first.task.status).toBe("queued");
    const dupe = await agent.createResearchTask({
      kind: "goal_discovery",
      userLogin: "alice",
      idempotencyKey: "char-1",
      payload: { goals: [] },
    });
    expect(dupe.created).toBe(false);
    expect(dupe.task.id).toBe(first.task.id);

    const begun = await agent.beginResearchTask(first.task.id);
    expect(begun?.status).toBe("running");
    const beaten = await agent.heartbeatResearchTask(first.task.id);
    expect(beaten?.status).toBe("running");
    const evaluation = evaluateResearchOutcome(
      {
        reportRunId: "run-1",
        previousRunId: "run-0",
        expectedTrigger: "manual",
        expectedUserLogin: "alice",
        reportTrigger: "manual",
        reportUserLogin: "alice",
        summary: "2 ideas",
        ideas: 2,
        watchlist: 0,
        rejected: 0,
      },
      "2026-10-20T21:06:00.000Z",
    );
    const done = await agent.completeResearchTask(first.task.id, {
      path: "executor",
      reportRunId: "run-1",
      evaluation,
    });
    expect(done?.status).toBe("completed");
    expect(done?.reportRunId).toBe("run-1");
    const listed = await agent.listResearchTasks(10);
    expect(listed.map((t) => t.id)).toEqual([first.task.id]);
  });

  it("fail escalates, and the stale sweep closes an abandoned active task as escalated", async () => {
    const agent = makeResearchExecutor();
    await (agent as any).ensureTables();
    const a = await agent.createResearchTask({
      trigger: "manual",
      kind: "goal_discovery",
      userLogin: "alice",
      idempotencyKey: "char-fail",
      payload: {},
    });
    await agent.beginResearchTask(a.task.id);
    const failed = await agent.failResearchTask(a.task.id, "provider down", true);
    expect(failed?.status).toBe("escalated");

    const b = await agent.createResearchTask({
      trigger: "manual",
      kind: "goal_discovery",
      userLogin: "alice",
      idempotencyKey: "char-stale",
      payload: {},
    });
    await agent.beginResearchTask(b.task.id);
    // A negative threshold makes "staleness" a pure function of stored
    // state (any recorded heartbeat is older than now + 1ms) — no
    // wall-clock waiting, no flakiness.
    // #7895: staleness + recovery run in the sweep service over
    // the D1 ledger, not on the agent.
    const ledger = (agent as any).taskLedger();
    const stale = await ledger.findStale(-1);
    expect(stale.map((t: any) => t.id)).toEqual([b.task.id]);
    const { recovered: swept } = await ledger.sweepStale(-1);
    expect(swept.map((t: any) => t.id)).toEqual([b.task.id]);
    expect((await agent.getResearchTask(b.task.id))?.status).toBe("escalated");
  });

  it("persistRun upserts by run_id with status from the idea count; history derives from D1 on read (#8389)", async () => {
    const db = new MockD1Database();
    const agent = makeResearchExecutor(new SqliteTestStorage(), { AGENT_DB: db });
    await (agent as any).ensureTables();
    await (agent as any).persistRun(reportFixture());
    let rows = d1Rows(db, "SELECT status FROM research_runs WHERE run_id = 'run-1'");
    expect(rows).toEqual([{ status: "published" }]);

    await (agent as any).persistRun(reportFixture({ summary: "revised", ideas: [] }));
    rows = d1Rows(db, "SELECT status FROM research_runs WHERE run_id = 'run-1'");
    // Still exactly one row; the second write replaced it wholesale.
    expect(rows).toEqual([{ status: "no_qualifying" }]);
    // #8389: no DO KV history copy — history derives from the D1
    // run rows, so the upserted run appears once, latest wins.
    const history = await agent.getHistory("alice");
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ runId: "run-1", ideas: 0 });
  });

  it("getTrackRecord: newest run first, and the LATEST evaluation per run wins the join", async () => {
    const db = new MockD1Database();
    const agent = makeResearchExecutor(new SqliteTestStorage(), { AGENT_DB: db });
    await (agent as any).ensureTables();
    await (agent as any).persistRun(
      reportFixture({ runId: "run-old", createdAt: "2026-10-19T21:05:00.000Z" }),
    );
    await (agent as any).persistRun(
      reportFixture({
        runId: "run-new",
        createdAt: "2026-10-21T21:05:00.000Z",
        ideas: [reportFixture().ideas[0]],
      }),
    );
    // Two evaluations of run-old, inserted oldest-first (the agent's
    // read order); the later evaluatedAt must win.
    const seedEval = (id: string, evaluatedAt: string, pnl: number) =>
      d1Run(
        db,
        "INSERT INTO research_evaluations (id, run_id, evaluated_at, evaluation_json) VALUES (?, ?, ?, ?)",
        id,
        "run-old",
        evaluatedAt,
        JSON.stringify({
          runId: "run-old",
          evaluatedAt,
          ideas: [
            {
              symbol: "AVGO",
              structure: "bull_put_spread",
              pnlEstimatePerUnit: pnl,
              evalSpot: 101,
              directionCorrect: true,
              invalidated: false,
              notes: [],
            },
          ],
        }),
      );
    seedEval("ev-1", "2026-10-22T21:00:00.000Z", -50);
    seedEval("ev-2", "2026-10-23T21:00:00.000Z", 75);

    const record = await agent.getTrackRecord();
    expect(record.published).toBe(3);
    expect(record.evaluated).toBe(1);
    expect(record.ideas[0].runId).toBe("run-new");
    const avgo = record.ideas.find((i) => i.runId === "run-old" && i.symbol === "AVGO");
    expect(avgo?.evaluation?.pnlEstimatePerUnit).toBe(75);
  });

  it("evaluateDueRuns selects exactly the old un-evaluated runs; an identity-less report fails without provider contact", async () => {
    const db = new MockD1Database();
    const agent = makeResearchExecutor(new SqliteTestStorage(), { AGENT_DB: db });
    await (agent as any).ensureTables();
    const now = Date.parse("2026-10-25T12:00:00.000Z");
    const seedRun = (runId: string, createdAt: string, report: unknown) =>
      d1Run(
        db,
        "INSERT INTO research_runs (run_id, trigger, user_login, created_at, rules_version, status, report_json) VALUES (?, ?, ?, ?, ?, ?, ?)",
        runId,
        "scheduled",
        "alice",
        createdAt,
        "1.0.0",
        "published",
        JSON.stringify(report),
      );
    // Due: 4 days old, never evaluated, report carries NO userLogin —
    // evaluateRun declines on identity before any provider is built.
    seedRun("due-1", "2026-10-21T21:05:00.000Z", {
      runId: "due-1",
      createdAt: "2026-10-21T21:05:00.000Z",
      ideas: [],
    });
    // Not due: old but already evaluated.
    seedRun("done-1", "2026-10-21T21:05:00.000Z", {
      runId: "done-1",
      userLogin: "alice",
      createdAt: "2026-10-21T21:05:00.000Z",
      ideas: [],
    });
    d1Run(
      db,
      "INSERT INTO research_evaluations (id, run_id, evaluated_at, evaluation_json) VALUES (?, ?, ?, ?)",
      "ev-done",
      "done-1",
      "2026-10-22T21:00:00.000Z",
      "{}",
    );
    // Not due: only one hour old.
    seedRun("young-1", "2026-10-25T11:00:00.000Z", {
      runId: "young-1",
      userLogin: "alice",
      createdAt: "2026-10-25T11:00:00.000Z",
      ideas: [],
    });
    const result = await agent.evaluateDueRuns(undefined, 24 * 3600_000, now);
    expect(result).toEqual({ evaluated: [], failed: ["due-1"] });
  });

  it("runDiscoveryIfDue no-fire paths read the marker from the discovery-marker store", async () => {
    const sql = new SqliteTestStorage();
    const agent = makeResearchExecutor(sql);
    // Fresh store, no tables yet: the marker read must not throw.
    const weekend = await agent.runDiscoveryIfDue(new Date("2026-10-31T22:00:00.000Z"), {
      userLogin: "alice",
    });
    expect(weekend).toEqual({ fired: false, dateKey: "2026-10-31" });
    const tooEarly = await agent.runDiscoveryIfDue(new Date("2026-11-02T10:00:00.000Z"), {
      userLogin: "alice",
    });
    expect(tooEarly).toEqual({ fired: false, dateKey: "2026-11-02" });
    // Marker already written for the day → already-fired, at fire hour.
    await (agent as any).ensureTables();
    await (agent as any).discoveryMarkerStore().set(RESEARCH_DISCOVERY_LAST_RUN_KEY, "2026-11-02");
    const already = await agent.runDiscoveryIfDue(new Date("2026-11-02T22:30:00.000Z"), {
      userLogin: "alice",
    });
    expect(already).toEqual({ fired: false, dateKey: "2026-11-02" });
  });
});

describe("characterization 4e: screen-run lock module over D1 (#7530)", () => {
  it("acquire / contention / token-release cycle with per-scope isolation", async () => {
    const db = new MockD1Database() as any;
    const t0 = 1_700_000_000_000;
    const first = await acquireScreenRunLock(db, "alice", "nasdaq100", t0);
    expect(first.acquired).toBe(true);
    expect(first.tookOverStale).toBe(false);
    expect(first.startedAt).toBe(t0);
    expect(first.token).toBeTruthy();

    const blocked = await acquireScreenRunLock(db, "alice", "nasdaq100", t0 + 1000);
    expect(blocked.acquired).toBe(false);
    expect(blocked.startedAt).toBe(t0);

    // Different universe and different user are independent scopes.
    expect((await acquireScreenRunLock(db, "alice", "sp500", t0)).acquired).toBe(true);
    expect((await acquireScreenRunLock(db, "bob", "nasdaq100", t0)).acquired).toBe(true);

    // Wrong token and null token releases change nothing.
    await releaseScreenRunLock(db, "alice", "nasdaq100", "not-the-token");
    expect((await isScreenRunning(db, "alice", "nasdaq100", t0 + 2000)).running).toBe(true);
    await releaseScreenRunLock(db, "alice", "nasdaq100", null);
    expect((await isScreenRunning(db, "alice", "nasdaq100", t0 + 2000)).running).toBe(true);

    await releaseScreenRunLock(db, "alice", "nasdaq100", first.token);
    expect(await isScreenRunning(db, "alice", "nasdaq100", t0 + 2000)).toEqual({
      running: false,
      startedAt: null,
    });
    expect((await acquireScreenRunLock(db, "alice", "nasdaq100", t0 + 3000)).acquired).toBe(true);
  });

  it("staleness boundary: exactly STALE_MS still runs; +1ms does not, and takeover transfers ownership", async () => {
    const db = new MockD1Database() as any;
    const t0 = 1_700_000_000_000;
    const holder = await acquireScreenRunLock(db, "alice", "nasdaq100", t0);
    expect(holder.acquired).toBe(true);
    expect(await isScreenRunning(db, "alice", "nasdaq100", t0 + SCREEN_RUN_LOCK_STALE_MS)).toEqual({
      running: true,
      startedAt: t0,
    });
    expect(
      await isScreenRunning(db, "alice", "nasdaq100", t0 + SCREEN_RUN_LOCK_STALE_MS + 1),
    ).toEqual({ running: false, startedAt: t0 });

    const takeover = await acquireScreenRunLock(
      db,
      "alice",
      "nasdaq100",
      t0 + SCREEN_RUN_LOCK_STALE_MS + 1,
    );
    expect(takeover.acquired).toBe(true);
    expect(takeover.tookOverStale).toBe(true);
    expect(takeover.startedAt).toBe(t0 + SCREEN_RUN_LOCK_STALE_MS + 1);
    // The old holder's token no longer releases the lock.
    await releaseScreenRunLock(db, "alice", "nasdaq100", holder.token);
    expect(
      (await isScreenRunning(db, "alice", "nasdaq100", t0 + SCREEN_RUN_LOCK_STALE_MS + 2)).running,
    ).toBe(true);
    await releaseScreenRunLock(db, "alice", "nasdaq100", takeover.token);
    expect(
      (await isScreenRunning(db, "alice", "nasdaq100", t0 + SCREEN_RUN_LOCK_STALE_MS + 2)).running,
    ).toBe(false);
  });

  it("release does not ensure/create the table (rejects on unmigrated D1, #7530)", async () => {
    const empty = new MockD1Database({ empty: true });
    await expect(releaseScreenRunLock(empty as any, "alice", "nasdaq100", "tok")).rejects.toThrow(
      /no such table/,
    );
    expect(d1TableNames(empty)).not.toContain("screen_run_locks");
    // Unbound AGENT_DB fails closed by name, never a DO fallback.
    await expect(acquireScreenRunLock(undefined, "alice", "nasdaq100", Date.now())).rejects.toThrow(
      /FAILURE_SETTINGS_STORE_UNAVAILABLE|settings store is unavailable/i,
    );
  });
});

describe("characterization 4e: screener lock wiring — retired with the DO (#5828)", () => {
  it("the live homes carry no isScreenRunning probe / runScreen and create no lock table", () => {
    const sql = new SqliteTestStorage();
    const doors = createScreenerDoors({}, { userLogin: "owner" });
    const stages = createScreenerStageServices({} as any)("owner");
    // The DO-private surface is deleted, not re-homed: neither the
    // doors nor the stage port answers the probe or runs a screen,
    // and the thin A2A shell serves no probe operation.
    expect((doors as any).isScreenRunning).toBeUndefined();
    expect((doors as any).runScreen).toBeUndefined();
    expect((stages as any).isScreenRunning).toBeUndefined();
    expect((stages as any).runScreen).toBeUndefined();
    expect([...SCREENER_A2A_OPERATIONS]).toEqual([
      "screener.run_screen",
      "screener.run_goal_screen",
      "screener.latest",
      "screener.history",
      "screener.list_tasks",
    ]);
    // No agent storage is touched: no lock table appears (the old
    // fresh-agent probe created screen_run_locks in DO storage).
    expect(sql.tableNames()).not.toContain("screen_run_locks");
  });

  it("a held DO-era lock row does not gate admission — the D1 slot claim refuses by name when unbound", async () => {
    const db = new MockD1Database() as any;
    const held = await acquireScreenRunLock(db, "owner", "nasdaq100", Date.now());
    expect(held.acquired).toBe(true);
    const stages = createScreenerStageServices({} as any)("owner");
    // Admission is the D1 scheduled-slot claim (#5828): with
    // AGENT_DB unbound it fails closed by name — never the old
    // DO-lock "Screen already running for nasdaq100" rejection,
    // and the held row is not consulted.
    await expect(
      stages.screenFeedStage("run-2361", {
        request: {
          trigger: "scheduled",
          userLogin: "owner",
          universe: "nasdaq100",
          provider: "yahoo",
        } as any,
        symbols: [],
        timestamp: new Date().toISOString(),
      }),
    ).rejects.toThrow(/SCREENER_SCHEDULED_CLAIM_D1_UNBOUND/);
  });

  it("a stale held lock row is inert; module staleness semantics are unchanged", async () => {
    const db = new MockD1Database() as any;
    const staleAt = Date.now() - SCREEN_RUN_LOCK_STALE_MS - 1000;
    const held = await acquireScreenRunLock(db, "owner", "nasdaq100", staleAt);
    expect(held.acquired).toBe(true);
    // The module still characterizes the row as stale/not-running…
    expect(await isScreenRunning(db, "owner", "nasdaq100", Date.now())).toEqual({
      running: false,
      startedAt: staleAt,
    });
    // …and admission still answers from the D1 claim alone.
    const stages = createScreenerStageServices({} as any)("owner");
    await expect(
      stages.screenFeedStage("run-2361-stale", {
        request: {
          trigger: "scheduled",
          userLogin: "owner",
          universe: "nasdaq100",
          provider: "yahoo",
        } as any,
        symbols: [],
        timestamp: new Date().toISOString(),
      }),
    ).rejects.toThrow(/SCREENER_SCHEDULED_CLAIM_D1_UNBOUND/);
  });
});

// Source-level guard for this file's own premise: the characterization
// above is only meaningful while the legacy module keeps its public
// surface. (Cheap tripwire if the exports move.)
describe("characterization 4e: lock module public surface", () => {
  it("services/screenRunLock.ts exports the pinned API", () => {
    const text = readFileSync(
      fileURLToPath(new URL("../../../../src/services/screenRunLock.ts", import.meta.url)),
      "utf8",
    );
    for (const name of [
      "SCREEN_RUN_LOCK_STALE_MS",
      "acquireScreenRunLock",
      "releaseScreenRunLock",
      "isScreenRunning",
      "ScreenRunLockAcquisition",
    ]) {
      expect(text).toContain(name);
    }
    // #7530: the DO-era ensure export is deleted, not re-homed —
    // DDL ships pre-deploy; do not resurrect it.
    expect(text).not.toContain("ensureScreenRunLockTable");
  });
});

// Capability residency (#7665): suprares consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("suprares capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = [
      "src/supra/suprares/adapters/researchPublish.ts",
      "src/supra/suprares/adapters/researchScheduleRun.ts",
      "src/supra/suprares/core/researchExecutor.ts",
      "src/supra/suprares/doors/optionsCopilotMcpTools.ts",
      "src/supra/suprares/doors/stockCopilotMcpTools.ts",
    ];
    expectResidency7665(consumers.length).toBeGreaterThan(0);
    for (const file of consumers) {
      const text = readResidencyFile7665(file, "utf8");
      expectResidency7665(
        /supra(obs|pri|brk)\//.test(text) || /@supra\/(obs|pri|brk)/.test(text),
        file,
      ).toBe(true);
      expectResidency7665(text.includes("src/observability/"), file).toBe(false);
      expectResidency7665(text.includes("src/telemetry/"), file).toBe(false);
      expectResidency7665(text.includes("src/privacy/"), file).toBe(false);
      expectResidency7665(text.includes("src/breakers/"), file).toBe(false);
    }
  });
});
