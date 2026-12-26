import { describe, it, expect, vi, beforeEach } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { storeAccessTokens } from "@supra/sec/identity/etradeOAuth";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { createD1CommercialDb, ensureCommercialSchema } from "../src/data/d1CommercialAdapter";

// The orchestrator extends AIChatAgent from @cloudflare/ai-chat, whose real
// module graph pulls in `cloudflare:` protocol imports the node test loader
// cannot resolve. Mock it with a plain base class (the same pattern as
// tests/browser_and_slack_agents.test.ts); the scheduling methods the route
// uses are stubbed per-test on the instance, which is exactly the surface
// issue #111 governs. Issue #3121 (SupraTik phase 1, completion sweep):
// the create route moved home to ScheduledAgent in item 1, and the
// orchestrator's narrowed routeRequest branch no longer serves it —
// these tests drive ScheduledAgent.onRequest now.
vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
    },
  };
});

// Issue #1738: OrchestratorAgent/ResearchExecutor/TradingAgent are
// Agents SDK actors now — mock the SDK with a plain base class
// (the api_chat_route.test.ts idiom) so the real module graph's
// `cloudflare:` imports never reach the node loader.
vi.mock("agents", () => {
  return {
    Agent: class MockAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
      // Schedule methods are inert under Node (the old Think stub's
      // contract): production schedule calls resolve without firing.
      async schedule(_when: unknown, _callback: string, _payload?: unknown, _options?: unknown) {
        return { id: "mock-schedule" };
      }
      async scheduleEvery(_intervalSeconds: number, _callback: string, _payload?: unknown) {
        return { id: "mock-schedule" };
      }
    },
  };
});
import { CREATABLE_SCHEDULE_CALLBACKS } from "../src/supra/supravia/adapters/orchestratorWorkerHost";
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { upsertAccountBinding } from "../src/services/accountBindings";
import { MockSqlStorage } from "./mock-sql";

/** Minimal D1Database stand-in over node:sqlite (same as the #6503 repro). */
class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return {
              success: true,
              meta: {
                changes: info.changes,
                last_row_id: info.lastInsertRowid,
              },
              results: [],
            };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as any[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as any[])) ?? null;
          },
          async raw() {
            return db
              .prepare(sql)
              .all(...(params as any[]))
              .map((row: any) => Object.values(row));
          },
        };
      },
    };
  }
  async batch(statements: any[]) {
    const results: any[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }
}

/**
 * A D1 that fails writes only: upserts into unified_schedules
 * throw, while reads and schema work delegate to the real store.
 * The create route's honest 503 comes from the schedule-store
 * write itself, not from a broken schema.
 */
class ThrowingWritesD1 {
  constructor(private readonly inner: MockD1Database) {}
  prepare(sql: string) {
    // Drizzle quotes the table name: insert into "unified_schedules" ...
    if (/INSERT\s+INTO\s+"?unified_schedules"?/i.test(sql) && /ON CONFLICT/i.test(sql)) {
      throw new Error("store down (test stub)");
    }
    return this.inner.prepare(sql);
  }
  async batch(statements: any[]) {
    return this.inner.batch(statements);
  }
}

/**
 * Issue #111 — POST /api/schedules/create must never fabricate success.
 *
 * Before #111 every mode branch fell back to a fabricated
 * `sched_mock_<ts>` id and returned success when the Agents SDK scheduling
 * method was missing, and any callback string was accepted, so the public
 * route could arm internal-only callbacks. These tests pin the honest
 * behaviour: an allow-list of user-creatable callbacks (HTTP 400 for
 * anything else), HTTP 503 {success:false, error} when scheduling is
 * unavailable or throws, and real SDK ids on success.
 *
 * Issue #108 converted the route to the typed Agents SDK API: the
 * scheduling methods are typed members of the Agent base class and
 * always exist, so the honest-failure path is exercised with stubs
 * that throw — the only way scheduling can fail at runtime.
 */
describe("POST /api/schedules/create (#111)", () => {
  let scheduleCalls: any[];
  let scheduleEveryCalls: any[];
  const authenticatedLogin = "screen_test_user";
  async function makeAgent({ bound = true }: { bound?: boolean } = {}) {
    const sql = new MockSqlStorage();
    const ctx = {
      storage: { sql },
      id: { toString: () => "schedules-create-route-test" },
    } as any;
    const agent: any = Object.create(ScheduledAgent.prototype);
    agent.ctx = ctx;
    // #7126 (#6803 Credentials family): tokens live on D1 now —
    // the create route's credential check reads the D1 broker
    // store, so the test token is seeded through the E*TRADE
    // façade (TEST environment, the authenticated login), not
    // the old DO seed below. The SessionQuota namespace stays
    // as the env's binding (the renewal claim still uses it).
    agent.env = {
      APP_ENV: "TEST",
      // Issue #6503 — the unified store is D1 only (fail-closed).
      AGENT_DB: new MockD1Database(),
      // #7126: broker token writes are encrypted at rest.
      IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    } as any;
    await storeAccessTokens(
      agent.env,
      authenticatedLogin,
      "test-access-token",
      "test-access-token-secret",
      "TEST",
    );
    // Issue #6503 — binding AGENT_DB also makes the commercial
    // adapter real, so the create route reads the tenant broker
    // selection from D1 instead of falling back to the legacy
    // E*TRADE leg: with no selection stored the tenant resolves to
    // the vocabulary default (alpaca) and creation refuses 409 for
    // want of an Alpaca credential. These tests pin creation for
    // the bound E*TRADE paper account, so seed the tenant's
    // selection as etrade (tenant "primary", the IAAA default).
    const d1 = agent.env.AGENT_DB as MockD1Database;
    await ensureCommercialSchema(createD1CommercialDb(d1 as never));
    d1.sqlite
      .prepare(
        "INSERT OR REPLACE INTO agent_tenant_settings (tenant_id, ads_enabled, updated_at_ms, broker_id) VALUES ('primary', 0, ?, 'etrade')",
      )
      .run(Date.now());
    if (bound) {
      // #6874: bindings moved from the SessionQuota DO to D1 — the
      // create route reads D1 now, so seed the bound E*TRADE paper
      // account there (same stock + options pair as the old DO seed).
      for (const binding of [
        { broker: "etrade", mode: "paper", accountType: "stock", scope: "tenant", accountId: "ET-123" },
        { broker: "etrade", mode: "paper", accountType: "options", scope: "tenant", accountId: "ET-123" },
      ] as const) {
        await upsertAccountBinding(agent.env, authenticatedLogin, binding);
      }
    }
    agent.schedule = async (when: any, callback: string, payload: any, options: any) => {
      scheduleCalls.push([when, callback, payload, options]);
      return { id: `real-schedule-${scheduleCalls.length}`, callback, payload };
    };
    agent.scheduleEvery = async (intervalSeconds: number, callback: string, payload: any) => {
      scheduleEveryCalls.push([intervalSeconds, callback, payload]);
      return { id: `real-interval-${scheduleEveryCalls.length}`, callback, payload };
    };
    return agent;
  }

  async function postCreate(agent: any, body: Record<string, unknown>) {
    const res = await agent.onRequest(
      new Request("https://agent.test/api/schedules/create", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-login": authenticatedLogin },
        body: JSON.stringify(body),
      })
    );
    return { status: res.status, body: (await res.json()) as any };
  }

  beforeEach(() => {
    scheduleCalls = [];
    scheduleEveryCalls = [];
  });

  it("exposes only the stock screen, options screen, discovery, and goal-screen callbacks", () => {
    // Issue #126 (PR-E) deliberately grew this allow-list by one:
    // autonomousStrategyDiscovery (scheduled re-runs of saved strategy
    // requests) is user-creatable through the same route. The pin's
    // purpose — no internal-only callback is creatable — is unchanged.
    // Consolidation C1 (#1201, epic #1151) deliberately grew it by one
    // more: autonomousGoalScreen (scheduled Phase 1 goal/scenario
    // screens through the unified stack) is user-creatable through the
    // same route, with its payload validated by buildSchedulePayload.
    // Issue #4366 deliberately grew it by one more: runPipelineJobSchedule
    // (a job defined from the externalized spec is schedulable through the
    // same store; the callback runs the job by id). The pin's purpose —
    // no internal-only callback is creatable — is unchanged.
    // Issue #6298 (#6029 (a)) deliberately grew it by one more:
    // runResearchSchedule — the OODA run fires through runResearchAndPublish,
    // the one path whose six stage deps are wired. The pin's purpose — no
    // internal-only callback is creatable — is unchanged.
    expect([...CREATABLE_SCHEDULE_CALLBACKS].sort()).toEqual(
      ["autonomousGoalScreen", "autonomousMarketScreen", "autonomousOptionsAnalysis", "autonomousStrategyDiscovery", "runPipelineJobSchedule", "runResearchSchedule"].sort()
    );
    // Internal-only callbacks are armed by the agent itself, never via the route.
    expect(CREATABLE_SCHEDULE_CALLBACKS as readonly string[]).not.toContain("executeAsyncJob");
    expect(CREATABLE_SCHEDULE_CALLBACKS as readonly string[]).not.toContain("expireStaleOrderDraft");
  });

  it("rejects an unknown callback with 400 and creates no schedule", async () => {
    const agent = await makeAgent();
    const { status, body } = await postCreate(agent, {
      scheduleType: "cron",
      cron: "0 3 * * *",
      callback: "someMadeUpCallback",
      payload: {},
    });
    expect(status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toContain("someMadeUpCallback");
    expect(body.error).toContain("not allowed");
    expect(scheduleCalls).toHaveLength(0);
    expect(scheduleEveryCalls).toHaveLength(0);
  });

  it("lists account-owned stock/options screens on the schedules home", async () => {
    const agent = await makeAgent();
    // The D1 store auto-seeds built-in goal rows on first use;
    // clear them so the list shows only the legacy screens (#6503).
    // Issue #7353 — the v3 fixture also seeds a screen row
    // (36T9yF2WQ); clear migration-seeded screen rows too.
    const store = createD1UnifiedSchedulePorts({ d1: agent.env.AGENT_DB as never }).unifiedSchedules;
    await store.list();
    for (const goal of await store.listByKind("goal")) {
      await store.remove(goal.id);
    }
    for (const screen of await store.listByKind("screen")) {
      await store.remove(screen.id);
    }
    const stored = new Map<string, unknown>();
    agent.ctx.storage.get = async (key: string) => stored.get(key);
    agent.ctx.storage.put = async (key: string, value: unknown) => { stored.set(key, value); };
    // Issue #3121 (SupraTik phase 1, completion sweep) — the fixture
    // models THIS host's alarms: the account-owned screens. The legacy
    // token-renewal / IV alarms are the orchestrator's alarms (armed
    // there, retired by its per-request migration — pinned in the
    // sweep suite, not here); they never live on ScheduledAgent, so
    // they are not in this host's fixture.
    // #7838: account-owned screens are D1 records now, not SDK alarms.
    for (const [id, callback, cron, payload] of [
      ["legacy-stock-screen", "autonomousMarketScreen", "5 * * * *", { userLogin: authenticatedLogin, trigger: "scheduled", universe: "NASDAQ100", maxItems: 100 }],
      ["legacy-options-screen", "autonomousOptionsAnalysis", "35 * * * *", { userLogin: authenticatedLogin, trigger: "scheduled", pushToSlack: true }],
    ] as const) {
      await store.save({
        id, kind: "screen", state: "active", callback,
        definition: { type: "cron", cron, callback, payload },
        ownerLogin: authenticatedLogin, alarmId: null, pausedAt: null,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      } as never);
    }

    const response = await agent.onRequest(new Request("https://agent.test/api/schedules", {
      headers: { "x-user-login": authenticatedLogin, "x-environment": "TEST" },
    }));
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    // Issue #6503 — the six system duties are stored rows now, and
    // no stored row exists in this fixture's empty D1 store, so the
    // list shows only the two account-owned screens. (On the
    // orchestrator, the per-request migration retired the legacy
    // token-renewal / IV alarms before the list ran; on this host
    // those alarms never exist — see the sweep suite.)
    // #7654 seeding inserts the system schedule rows into the fixture store.
    expect(body.schedules.map((schedule: any) => schedule.id)).toEqual(["nightly-research", "retention", "schedule-watchdog", "sweep-stale-async-jobs", "token-renewal", "legacy-stock-screen", "legacy-options-screen"]); // #7838 active D1 records list
  });

  it.each([
    // Issue #6482 — creation never calls the SDK, so a throwing
    // scheduler cannot fail it: every mode lands as a paused
    // record. The interval case is monthly (the old 3600s value is
    // now refused by the floor); the cron case is yearly (the old
    // daily cron is now refused by the floor).
    ["interval", { scheduleType: "interval", intervalSeconds: 2_592_000 }],
    ["cron", { scheduleType: "cron", cron: "0 0 1 1 *" }],
    ["scheduled", { scheduleType: "scheduled", date: "2026-10-20T14:00:00.000Z" }],
    ["delayed", { delayInSeconds: 60 }],
  ])(
    "creation succeeds as a paused record when the SDK scheduling call throws (%s mode)",
    async (_mode, fields) => {
      const agent = await makeAgent();
      agent.schedule = async () => {
        throw new Error("schedule() unavailable in this runtime (test stub)");
      };
      agent.scheduleEvery = async () => {
        throw new Error("scheduleEvery() unavailable in this runtime (test stub)");
      };
      const { status, body } = await postCreate(agent, {
        ...fields,
        callback: "autonomousOptionsAnalysis",
        payload: { symbols: ["NVDA"] },
      });
      expect(status).toBe(200);
      expect(body.success).toBe(true);
      expect(body.paused).toBe(true);
      expect(body.schedule.state).toBe("paused");
      expect(scheduleCalls).toHaveLength(0);
      expect(scheduleEveryCalls).toHaveLength(0);
    }
  );

  it("returns an honest 503 with no fabricated id when the schedule store is unavailable", async () => {
    // Issue #6482 — the SDK no longer fails creation, so the honest
    // 503 now covers the store: a creation whose unified-store write
    // cannot happen reports {success:false} and creates nothing.
    // Issue #6503 — the store is D1 now, so the failure injection
    // swaps in a D1 that fails writes only: warm the store first
    // (ensureSchema + the goal seed), then arm the throwing D1 so
    // the create's save() throws and the route answers 503.
    const agent = await makeAgent();
    const d1 = agent.env.AGENT_DB as MockD1Database;
    const store = createD1UnifiedSchedulePorts({ d1: d1 as never }).unifiedSchedules;
    await store.list();
    agent.env.AGENT_DB = new ThrowingWritesD1(d1) as never;
    const { status, body } = await postCreate(agent, {
      scheduleType: "interval",
      intervalSeconds: 2_592_000,
      callback: "autonomousOptionsAnalysis",
      payload: { symbols: ["NVDA"] },
    });
    expect(status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error).toContain("Scheduling unavailable");
    expect(body.schedule).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("sched_mock_");
  });

  it("creation succeeds as a paused record when the SDK scheduling call throws", async () => {
    const agent = await makeAgent();
    agent.schedule = async () => {
      throw new Error("durable object storage exploded");
    };
    const { status, body } = await postCreate(agent, {
      scheduleType: "cron",
      cron: "0 0 1 1 *",
      callback: "autonomousOptionsAnalysis",
      payload: { symbols: ["NVDA"] },
    });
    // Issue #6482 — creation never calls the SDK: a throwing
    // scheduler is irrelevant to it, and the paused record lands.
    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.paused).toBe(true);
    expect(body.schedule.state).toBe("paused");
    expect(scheduleCalls).toHaveLength(0);
    expect(JSON.stringify(body)).not.toContain("sched_mock_");
  });

  it("pins the source: no fabricated sched_mock_ id remains anywhere in src/", () => {
    const source = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
    expect(source).not.toContain("sched_mock_");
  });

  it("pins the source: scheduling call sites use the typed SDK API (#108)", () => {
    const source = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
    // No (this as any) receiver casts on scheduling calls (the first
    // pattern also covers scheduleEvery) or on waitUntilStable.
    expect(source).not.toContain("(this as any).schedule");
    expect(source).not.toContain("(this as any).listSchedules");
    expect(source).not.toContain("(this as any).getScheduleById");
    expect(source).not.toContain("(this as any).cancelSchedule");
    expect(source).not.toContain("(this as any).waitUntilStable");
    // The dead list-route fallback chain (deprecated getSchedules call,
    // scheduler.list) and the #111 missing-method helper are gone.
    expect(source).not.toContain("getSchedules(");
    expect(source).not.toContain(".scheduler.list(");
    expect(source).not.toContain("schedulingUnavailable(");
  });

  it("returns the existing schedule for a duplicate submit instead of arming a second (#2071)", async () => {
    const first = await makeAgent();
    const body = {
      scheduleType: "interval",
      // Issue #6482 — monthly (the old 3600s value is now refused
      // by the floor); no opt-in is needed at a monthly cadence.
      intervalSeconds: 2_592_000,
      callback: "autonomousOptionsAnalysis",
      payload: { symbols: ["NVDA"], thesis: "bullish" },
    };
    const created = await postCreate(first, body);
    expect(created.status).toBe(200);
    expect(created.body.success).toBe(true);
    expect(created.body.paused).toBe(true);
    const stampedPayload = created.body.schedule.definition.payload;

    const second = await makeAgent();
    // #7838: the existing schedule is a D1 record, not an SDK alarm.
    const secondStore = createD1UnifiedSchedulePorts({ d1: second.env.AGENT_DB as never }).unifiedSchedules;
    await secondStore.save({
      id: "existing-1", kind: "screen", state: "active",
      callback: "autonomousOptionsAnalysis",
      definition: { type: "interval", intervalSeconds: 2_592_000, callback: "autonomousOptionsAnalysis", payload: stampedPayload },
      ownerLogin: authenticatedLogin, alarmId: null, pausedAt: null,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    } as never);
    const duplicate = await postCreate(second, body);

    expect(duplicate.status).toBe(200);
    expect(duplicate.body.success).toBe(true);
    expect(duplicate.body.duplicate).toBe(true);
    expect(duplicate.body.schedule.id).toBe("existing-1");
    expect(scheduleEveryCalls).toHaveLength(0);
    expect(scheduleCalls).toHaveLength(0);
  });

  describe("default daily cap, opt-in for finer cadence (#4235)", () => {
    const optionsBody = (extra: Record<string, unknown>) => ({
      callback: "autonomousOptionsAnalysis",
      payload: { symbols: ["NVDA"], thesis: "bullish" },
      ...extra,
    });

    it("rejects a sub-daily interval without the opt-in and arms nothing", async () => {
      const agent = await makeAgent();
      const { status, body } = await postCreate(agent, optionsBody({ scheduleType: "interval", intervalSeconds: 3600 }));
      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.error).toMatch(/opt-in/i);
      expect(scheduleEveryCalls).toHaveLength(0);
    });

    it("a sub-daily interval with the opt-in is refused by the monthly floor (#6482)", async () => {
      const agent = await makeAgent();
      const { status, body } = await postCreate(
        agent,
        optionsBody({ scheduleType: "interval", intervalSeconds: 3600, subDailyOptIn: true }),
      );
      // Issue #6482 — the opt-in passes the #4235 gate, then the
      // monthly floor refuses the arm: the opt-in never overrides
      // the floor.
      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.code).toBe("SCHEDULE_BELOW_FREQUENCY_FLOOR");
      expect(scheduleEveryCalls).toHaveLength(0);
    });

    it("rejects a sub-daily cron without the opt-in and arms nothing", async () => {
      const agent = await makeAgent();
      const { status, body } = await postCreate(agent, optionsBody({ scheduleType: "cron", cron: "0 * * * *" }));
      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.error).toMatch(/opt-in/i);
      expect(scheduleCalls).toHaveLength(0);
    });

    it("a yearly cron is created paused without any opt-in", async () => {
      const agent = await makeAgent();
      const { status, body } = await postCreate(agent, optionsBody({ scheduleType: "cron", cron: "0 0 1 1 *" }));
      expect(status).toBe(200);
      expect(body.success).toBe(true);
      expect(body.paused).toBe(true);
      expect(body.schedule.definition.cron).toBe("0 0 1 1 *");
      expect(scheduleCalls).toHaveLength(0);
    });

    it("a 1st-of-month cron is refused by the monthly floor (#6482)", async () => {
      const agent = await makeAgent();
      const { status, body } = await postCreate(agent, optionsBody({ scheduleType: "cron", cron: "0 9 1 * *" }));
      // Issue #6482 — strict by design: a 1st-of-month cron's
      // tightest gap is February's 28 days, below the 30-day floor.
      // Monthly cadence uses the 2,592,000s interval, not a cron.
      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.code).toBe("SCHEDULE_BELOW_FREQUENCY_FLOOR");
      expect(scheduleCalls).toHaveLength(0);
    });

    it("rejects an out-of-range cron with 400 instead of a 503 from the SDK", async () => {
      const agent = await makeAgent();
      const { status, body } = await postCreate(agent, optionsBody({ scheduleType: "cron", cron: "99 99 * * *" }));
      expect(status).toBe(400);
      expect(body.success).toBe(false);
      expect(scheduleCalls).toHaveLength(0);
    });
  });

  describe("bound-account enforcement (#5100, F3 of #5094)", () => {
    it("bound creation stamps the resolved tuple on the stored payload", async () => {
      const agent = await makeAgent();
      const { status, body } = await postCreate(agent, {
        scheduleType: "interval",
        // Issue #6482 — monthly (the old 3600s value is now refused
        // by the floor); no opt-in is needed at a monthly cadence.
        intervalSeconds: 2_592_000,
        callback: "autonomousMarketScreen",
        payload: { universe: "NASDAQ100", maxItems: 5 },
      });
      expect(status).toBe(200);
      expect(body.success).toBe(true);
      expect(body.paused).toBe(true);
      expect(body.schedule.definition.payload).toMatchObject({
        brokerId: "etrade",
        mode: "paper",
        accountType: "stock",
        accountId: "ET-123",
      });
      expect(scheduleEveryCalls).toHaveLength(0);
    });

    it("unbound creation is refused with the coded failure and arms nothing", async () => {
      const agent = await makeAgent({ bound: false });
      const { status, body } = await postCreate(agent, {
        scheduleType: "interval",
        // Issue #6482 — monthly, so the request reaches the binding
        // check (the old 3600s value would be floor-refused first).
        intervalSeconds: 2_592_000,
        callback: "autonomousMarketScreen",
        payload: { universe: "NASDAQ100", maxItems: 5 },
      });
      expect(status).toBe(404);
      expect(body.success).toBe(false);
      expect(body.code).toBe("FAILURE_ACCOUNT_BINDING_MISSING");
      expect(scheduleEveryCalls).toHaveLength(0);
      expect(scheduleCalls).toHaveLength(0);
    });

    // A caller-supplied accountId is an untrusted explicit hint,
    // validated against the broker's enumerated accounts — it is
    // never stamped verbatim. That path is pinned deterministically
    // at the wrapper level (explicit without enumeration fails
    // closed) and at the payload level (identity wins over
    // caller-supplied values, #3655); a route-level explicit test
    // would enumerate the live E*TRADE account list, so it is not
    // asserted here.
  });
});
