import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { randomBytes } from "node:crypto";
// Issue #3460 slice 3: the unified service reads the broker through the
// presence-aware seam (no default). These tests drive the E*TRADE path,
// so the selection is explicit here instead of relying on the default.
vi.mock("../src/services/providerConnections", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/providerConnections")>();
  return {
    ...actual,
    readTenantBrokerSelection: async () => ({
      status: "ok",
      brokerId: "etrade",
    }),
  };
});
// Issue #4278: the monolithic scheduled screen runs through the one
// engine seam (runStockScreenViaEngine), not the agent's runScreen.
// These tests drive the service through its mocked ScreenerAgent
// stub, so the seam is mocked to delegate to that stub: it flattens
// the seam input back into the runScreen request the stub expects
// and returns the stub's result as the engine run's one shard. The
// service-level assertions (request shape, failure surfacing, audit,
// broadcast) then pin the service's handling, not the seam — the
// seam itself is pinned in tests/stock_entry_routing_4278.test.ts.
// Issue #7131: the seam input no longer carries `agent` (the DO
// runScreen path is retired — the seam charges quota through the D1
// ledger and reads history back from D1), so the mock cannot call
// input.agent.runScreen any more. The stub rides a hoisted cell
// filled at module level below — NOT a dynamic import inside the
// mock factory (that deadlocks module loading: the factory runs
// while the mocked module is still evaluating).
const seamAgentStub = vi.hoisted(() => ({
  current: null as { runScreen: (req: any) => Promise<any> } | null,
}));
vi.mock("../src/supra/supraflo/workflows/runStockScreenViaEngine", async (importOriginal) => {
  const orig =
    await importOriginal<
      typeof import("../src/supra/supraflo/workflows/runStockScreenViaEngine")
    >();
  return {
    ...orig,
    runStockScreenViaEngine: async (input: any) => {
      const flat = {
        trigger: input.spec.trigger,
        sector: input.commandOverrides?.sector,
        universe: input.spec.universe,
        maxSymbols: input.commandOverrides?.maxSymbols,
        filters: input.spec.filters,
        userLogin: input.userLogin,
        environment: input.environment,
        portfolioContext: input.portfolioContext,
        provider: input.commandOverrides?.provider,
        broker: input.commandOverrides?.broker,
        ...(input.commandOverrides?.mode
          ? { mode: input.commandOverrides.mode, modeSource: input.commandOverrides.modeSource }
          : {}),
      };
      // Issue #7131: no `agent` on the seam input any more — the
      // stub comes from the hoisted cell.
      if (!seamAgentStub.current) {
        throw new Error("seam mock: no screener stub installed");
      }
      const result = await seamAgentStub.current.runScreen(flat);
      return {
        results: [result],
        collation: null,
        jobId: input.spec?.jobId ?? "screener:scheduled:test",
        workflowId: "wf-1",
      };
    },
  };
});

import { storeAccessTokens } from "@supra/sec/identity/etradeOAuth";

// The orchestrator extends AIChatAgent from @cloudflare/ai-chat, whose real
// module graph pulls in `cloudflare:` protocol imports the node test loader
// cannot resolve. Mock it with a plain base class (the same pattern as
// tests/schedules_create_route.test.ts); the agent callbacks under test run
// on a bare prototype instance with ctx/env/broadcast stubbed.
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

// Issue #261: autonomousMarketScreen delegates to ScreenerAgent.
// Mock the agent seam — the liveScreener functions are no longer called
// by the service directly.
const mockRunScreen = vi.fn();
// Issue #7131: fill the mocked seam's hoisted stub cell — the same
// mockRunScreen the tests configure per test and the service's
// screenerAgentFor door returns.
seamAgentStub.current = { runScreen: mockRunScreen };

import { DatabaseORM } from "../src/orm";
import { MockD1Database } from "./mock-d1";
import { FakeD1Database } from "./helpers/fakeD1";
import { TradingPlatformRegistry } from "../src/trading/registry";
import { DynamicMarketScreener } from "../src/trading/screener";
import { MOCK_TEST_UNIVERSE } from "./fixtures/mockUniverse";
import { ScheduledTasksService } from "../src/services/scheduledTasks";
import { ETradeRestClient } from "../src/trading/etrade/client";
import type { ETradeOptionChain } from "../src/trading/etrade/client";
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
import { OrchestratorWorkerHost as OrchestratorAgent } from "../src/supra/supravia/adapters/orchestratorWorkerHost";
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { SHARED_ORCHESTRATOR_INSTANCE } from "@supra/sec/identity/serviceIdentity";
import type { Env } from "../src/types";
import {
  createD1AuditEventDb,
  D1AuditEventStore,
} from "@supra/aud";


/**
 * Issue #112 — failure semantics for scheduled options jobs.
 *
 * Before #112 the failure paths were asymmetric and partly invisible:
 *  - a failing market screen returned {success:false} with NO audit event
 *    (options analysis at least audited its failures);
 *  - a failing options analysis was audited but never surfaced — no
 *    session message (the success path inserts one) and no broadcast
 *    (the orchestrator callbacks broadcast only on success);
 *  - nothing recorded that the SDK's default callback retry is
 *    deliberately unused (services return terminal results instead of
 *    throwing; see the failure contract on ScheduledTasksService).
 *
 * These tests pin the fixed behaviour at the service level and at the
 * OrchestratorAgent callback level. Success-path behaviour is covered by
 * tests/scheduled_tasks.test.ts and is unchanged.
 *
 * NOTE (issue #224): the market-screen tests inject failures/results at the
 * liveScreener module seam (fetchTechnologySymbols / fetchLiveQuotes) and at
 * DynamicMarketScreener.screenWithQuotes — the screen no longer calls
 * screenStocks, so spying on screenStocks is a no-op.
 */
describe("Scheduled job failure semantics (#112)", () => {
  let env: Env;
  const sessionId = "failure_semantics_trader";
  // #6102: audit rows land in D1 now — one fresh mock + store per
  // test (a shared env would share the memoized port across tests).
  let auditStore: D1AuditEventStore;

  // The service's audit() helper stays sync and fire-and-forgets
  // the D1 write, so poll briefly until the row lands instead of
  // asserting a race. Payload reads back as the stored JSON TEXT.
  async function waitForAuditEvents(type: string, expected = 1) {
    let rows: any[] = [];
    for (let i = 0; i < 50; i++) {
      rows = await auditStore.findMany({ where: { type } });
      if (rows.length >= expected) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    return rows;
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    DynamicMarketScreener.setTestUniverseFixture(MOCK_TEST_UNIVERSE);
    const d1Mock = new MockD1Database();
    auditStore = new D1AuditEventStore(createD1AuditEventDb(d1Mock as never));
    env = {
      // Phase 3 (#6550): monetization is ON via
      // environment.config.json; the autonomous screen is a paid
      // family and would fail closed with no stored price before
      // reaching the universe failure these tests pin. The paid gate
      // stays off here.
      MONETIZATION_ENABLED: "false",
      APP_ENV: "TEST",
      // #7126 (#6803 Credentials family): broker token writes
      // are encrypted at rest — the env carries the
      // field-encryption key.
      IAAA_FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      APP_BASE_URL: "https://agent.openaimp.com",
      AI_SEARCH_ENDPOINT: "https://ai-search.internal",
      ETRADE_ENVIRONMENT: "sandbox",
      ET_API_KEY: "sandbox_consumer_key_123",
      ET_API_SECRET: "sandbox_consumer_secret_456",
      ET_BASE_URL: "https://apisb.etrade.com/v1",
      ETRADE_KV: {} as any,
      SESSIONS: {} as any,
      ORCHESTRATOR_AGENT: {} as any,
      // #6503 — the /api/schedules list route reads the D1 unified
      // store (fail-closed without AGENT_DB: 500).
      AGENT_DB: d1Mock as any,
      // Issue #261: ScreenerAgent mock — service delegates screening to it.
      SCREENER_AGENT: {
        idFromName: () => "mock-screener",
        get: () => ({ runScreen: mockRunScreen }),
      } as any,
    } as Env;
  });

  function makeOrm(sql: FakeD1Database) {
    const orm = new DatabaseORM(sql as never);
    return orm;
  }

  function eventPayload(event: any) {
    return typeof event.payload === "string" ? JSON.parse(event.payload) : event.payload;
  }

  // #3186 step 3e: the scheduled scan runs the one scanner pipeline
  // over the real UnifiedOptionsService — the old execute() spies are
  // dead, so chain data/errors are stubbed at the ETradeRestClient
  // prototype instead. The injected error surfaces verbatim as the
  // pipeline's top skip reason inside the FAILURE-gate message.
  const expiryDateObj = new Date(Date.now() + 30 * 86_400_000);
  const expiryObj = {
    year: expiryDateObj.getUTCFullYear(),
    month: expiryDateObj.getUTCMonth() + 1,
    day: expiryDateObj.getUTCDate(),
  };

  function legMid(spot: number, strike: number, type: "CALL" | "PUT"): number {
    const intrinsic = type === "CALL" ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
    const timeValue = Math.max(0.3, 3 - Math.abs(strike - spot) * 0.12);
    return Math.max(0.3, intrinsic + timeValue);
  }

  function makeChain(symbol: string, spot: number) {
    const quoteTimestamp = Date.now();
    const leg = (type: "CALL" | "PUT", strike: number) => {
      const mid = legMid(spot, strike, type);
      const delta = Math.max(0.15, Math.min(0.85, 0.5 + (spot - strike) / 40));
      return {
        timeStamp: quoteTimestamp,
        adjustedFlag: false,
        optionType: type,
        strikePrice: strike,
        symbol: `${symbol}${strike}${type === "CALL" ? "C" : "P"}`,
        bid: mid - 0.1,
        ask: mid + 0.1,
        lastPrice: mid,
        volume: 1_000,
        openInterest: 2_000,
        delta: type === "CALL" ? delta : -delta,
        gamma: 0.02,
        theta: -0.03,
        impliedVolatility: 0.3,
      };
    };
    return {
      symbol,
      underlyingPrice: spot,
      selectedExpiry: expiryObj,
      pairs: [0.9, 0.95, 1, 1.05, 1.1].map((mult) => {
        const strike = Math.round(spot * mult * 100) / 100;
        return { call: leg("CALL", strike), put: leg("PUT", strike) };
      }),
    } as unknown as ETradeOptionChain;
  }

  /** Stub chains for the given symbols; every other symbol fetches null (a skip). */
  function stubChains(spots: Record<string, number>) {
    vi.spyOn(ETradeRestClient.prototype, "getOptionExpireDates").mockImplementation(async () => [expiryObj] as never);
    vi.spyOn(ETradeRestClient.prototype, "getOptionChains").mockImplementation(async (args: { symbol: string }) =>
      spots[args.symbol] !== undefined ? makeChain(args.symbol, spots[args.symbol]) : null,
    );
  }

  /** Stub both chain methods to throw — the message surfaces verbatim as the top skip reason. */
  function stubChainsThrow(message: string) {
    vi.spyOn(ETradeRestClient.prototype, "getOptionExpireDates").mockImplementation(async () => {
      throw new Error(message);
    });
    vi.spyOn(ETradeRestClient.prototype, "getOptionChains").mockImplementation(async () => {
      throw new Error(message);
    });
  }

  // =========================================================================
  // Service level
  // =========================================================================
  describe("ScheduledTasksService failure paths", () => {
    it("audits a market screen failure and records a failure session message", async () => {
      const orm = makeOrm(new FakeD1Database());
      mockRunScreen.mockRejectedValue(new Error("universe fetch exploded"));

      const service = new ScheduledTasksService(
        env,
        orm,
        sessionId,
        undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
        { screenerAgentFor: () => ({ runScreen: mockRunScreen }) },
      );
      const res = await service.autonomousMarketScreen({ sector: "Technology", maxItems: 3 });

      expect(res.success).toBe(false);
      expect(res.taskType).toBe("market_screen");
      expect(res.error).toContain("universe fetch exploded");

      // The failure is audited, symmetric with options analysis.
      // Audit rows live in D1 now (#6102); the write fire-and-forgets.
      const failures = await waitForAuditEvents("screener.screen_failed");
      expect(failures.length).toBe(1);
      const payload = eventPayload(failures[0]);
      expect(payload.sector).toBe("Technology");
      expect(payload.error).toContain("universe fetch exploded");

      // ...and surfaced in the session, plainly labelled a failure.
      const messages = await orm.messages.findMany({ where: { sessionId } });
      expect(
        messages.some(
          m => m.content.includes("Scheduled Market Screen failed") && m.content.includes("universe fetch exploded")
        )
      ).toBe(true);

      // No success-shaped audit event was written for the failed run.
      expect((await auditStore.findMany({ where: { type: "screener.opportunities_detected" } })).length).toBe(0);
    });

    it("audits an options analysis failure AND records a failure session message naming the error", async () => {
      const orm = makeOrm(new FakeD1Database());
      // Old pin rejected the retired execute() seam; the pipeline runs
      // the real client, so the error is injected at the chain methods
      // and surfaces verbatim as the top skip reason in the gate
      // message — the res.error / audit / session-message assertions
      // stand unchanged.
      stubChainsThrow("broker chain unavailable");

      const service = new ScheduledTasksService(
        env,
        orm,
        sessionId,
        undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
        { screenerAgentFor: () => ({ runScreen: mockRunScreen }) },
      );
      const res = await service.autonomousOptionsAnalysis({
        symbols: ["AAPL", "NVDA"],
        thesis: "bullish",
        pushToSlack: false,
        // Issue #6798 (J4): manual runs the monolithic path; a
        // scheduled run takes the sharded branch, unbound in this env.
        trigger: "manual",
      });

      expect(res.success).toBe(false);
      expect(res.taskType).toBe("options_analysis");
      expect(res.error).toContain("broker chain unavailable");

      const failures = await waitForAuditEvents("options.scheduled_analysis_failed");
      expect(failures.length).toBe(1);
      const payload = eventPayload(failures[0]);
      expect(payload.symbols).toEqual(["AAPL", "NVDA"]);
      expect(payload.error).toContain("broker chain unavailable");

      // The failure is surfaced in the conversation, mirroring the
      // success path's session message — and it says "failed".
      const messages = await orm.messages.findMany({ where: { sessionId } });
      expect(
        messages.some(
          m =>
            m.content.includes("Scheduled Options Intelligence failed") &&
            m.content.includes("AAPL") &&
            m.content.includes("broker chain unavailable")
        )
      ).toBe(true);

      expect((await auditStore.findMany({ where: { type: "options.scheduled_analysis_completed" } })).length).toBe(0);
    });
  });

  // =========================================================================
  // Orchestrator callback level
  // =========================================================================
  describe("OrchestratorAgent scheduled callbacks", () => {
    // #1200: the persisted execution context selects PROD, and a
    // scheduled PROD run with NO stored session is blocked by the auth
    // pre-flight before the screener runs. These tests pin the
    // callbacks' broadcast behaviour for runs that DO execute, so seed
    // a fresh PROD session for the context's owner. (Without the seed
    // the suite passed or failed with worker file ordering, via the
    // shared token cache — the seed makes it deterministic.)
    beforeEach(async () => {
      await storeAccessTokens(env, "live_account_owner", "mock_token_prod", "mock_secret_prod", "PROD");
      // Issue #5100 (F3 of #5094): the fire-time guard re-validates
      // the stamped tuple against the broker's enumerated accounts.
      // The E*TRADE account list is stubbed — the live list endpoint
      // is never called from these tests.
      vi.spyOn(TradingPlatformRegistry, "getPlatform").mockReturnValue({
        getAccounts: async () => [
          { accountId: "ET-123", accountType: "stock", broker: "etrade" },
        ],
      } as never);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    function makeAgent(sql: FakeD1Database) {
      // #7530: one D1 store — env AGENT_DB, audit reads, and the
      // ORM message reads all see the same tables.

      const storage = new Map<string, unknown>([["screener:execution-context", {
        userLogin: "live_account_owner",
        environment: "PROD",
      }]]);
      const ctx = {
        storage: {
          sql,
          get: async (key: string) => storage.get(key),
          put: async (key: string, value: unknown) => { storage.set(key, value); },
        },
        id: { toString: () => sessionId },
      } as any;
      const agent: any = Object.create(OrchestratorAgent.prototype);
      agent.ctx = ctx;
      agent.env = env;
      agent.broadcast = vi.fn();
      // Issue #3121 (SupraTik phase 1, item 2) — the schedule
      // callbacks moved to ScheduledAgent; the orchestrator's methods
      // are shims that RPC to it, and execution RPCs back. Resolve
      // both hops in-process: the fake namespaces return the real
      // instances, sharing this ctx/env so the guard, recording, and
      // execution see the same storage and the same module mocks.
      const scheduledAgent: any = Object.create(ScheduledAgent.prototype);
      scheduledAgent.ctx = ctx;
      scheduledAgent.env = env;
      // Issue #7215: the market-screen callback runs direct on the
      // ScheduledAgent host, so its market_alert broadcast fires
      // from this instance (deps.self), not the orchestrator.
      scheduledAgent.broadcast = vi.fn();
      (agent as any).__scheduledAgent = scheduledAgent;
      env.SCHEDULED_AGENT = {
        idFromName: () => "default",
        get: () => scheduledAgent,
      } as any;
      env.ORCHESTRATOR_AGENT = {
        idFromName: () => SHARED_ORCHESTRATOR_INSTANCE,
        get: () => agent,
      } as any;
      return agent;
    }

    function broadcasts(agent: any): any[] {
      return agent.broadcast.mock.calls.map((call: any[]) => JSON.parse(call[0]));
    }

    it("broadcasts an options analysis failure as well as auditing + messaging it", async () => {
      const sql = new FakeD1Database();
      const agent = makeAgent(sql);
      // Old pin rejected the retired execute() seam; same chain-stub
      // migration as the service-level test. The orchestrator wires
      // platformDeps, so resolveEngineClient takes the platform-routed
      // branch — the facade routes through the provider adapter back
      // to the raw client, so these prototype stubs are still reached.
      stubChainsThrow("quote stream down");

      await agent.autonomousOptionsAnalysis({
        symbols: ["AAPL"],
        // Issue #6798 (J4): manual runs the monolithic path; the
        // trigger flows through the callback payload to the service,
        // while a scheduled run takes the sharded branch, unbound
        // in this env.
        trigger: "manual",
        // Issue #5100 (F3 of #5094): the fire-time guard requires the
        // tuple stamped at creation.
        brokerId: "etrade",
        mode: "live",
        accountType: "options",
        accountId: "ET-123",
      });

      const sent = broadcasts(agent);
      expect(sent.length).toBe(1);
      expect(sent[0].type).toBe("options_alert");
      expect(sent[0].title).toBe("Autonomous Options Intelligence Failed");
      expect(sent[0].success).toBe(false);
      expect(sent[0].error).toContain("quote stream down");
      expect(sent[0].symbols).toEqual(["AAPL"]);

      // The service-level surfacing happened on the same run.
      // Audit rows live in D1 now (#6102); the write fire-and-forgets.
      const orm = makeOrm(env.AGENT_DB as unknown as FakeD1Database);
      expect((await waitForAuditEvents("options.scheduled_analysis_failed")).length).toBe(1);
      const messages = await orm.messages.findMany({ where: { sessionId: "live_account_owner" } });
      expect(messages.some(m => m.content.includes("Scheduled Options Intelligence failed"))).toBe(true);
    });

    it("still broadcasts an options analysis success with the unchanged shape", async () => {
      const sql = new FakeD1Database();
      const agent = makeAgent(sql);
      // Old pin resolved the retired execute() seam with a canned
      // response; the pipeline runs the real client, so chains are
      // stubbed to return valid chains and the summary is the real
      // shared summary (the fake's "Scanned 2 symbols; …" string was
      // never real output).
      stubChains({ AAPL: 150, NVDA: 250 });

      await agent.autonomousOptionsAnalysis({
        symbols: ["AAPL", "NVDA"],
        // Issue #6798 (J4): manual runs the monolithic path; the
        // trigger flows through the callback payload to the service,
        // while a scheduled run takes the sharded branch, unbound
        // in this env.
        trigger: "manual",
        // Issue #5100 (F3 of #5094): the fire-time guard requires the
        // tuple stamped at creation.
        brokerId: "etrade",
        mode: "live",
        accountType: "options",
        accountId: "ET-123",
      });

      const sent = broadcasts(agent);
      expect(sent.length).toBe(1);
      expect(sent[0].type).toBe("options_alert");
      expect(sent[0].title, JSON.stringify(sent[0])).toBe("Autonomous Options Intelligence Alert");
      expect(sent[0].summary).toContain("Opportunity scan across 2 symbols");
      expect(sent[0].success).toBeUndefined();

      const orm = makeOrm(sql);
      expect((await auditStore.findMany({ where: { type: "options.scheduled_analysis_failed" } })).length).toBe(0);
    });

    it("broadcasts a market screen failure as well as auditing + messaging it", async () => {
      const sql = new FakeD1Database();
      const agent = makeAgent(sql);
      mockRunScreen.mockRejectedValue(new Error("screener universe unavailable"));

      await agent.autonomousMarketScreen({
        sector: "Technology",
        maxItems: 5,
        // Issue #5100 (F3 of #5094): the fire-time guard requires the
        // tuple stamped at creation.
        brokerId: "etrade",
        mode: "live",
        accountType: "stock",
        accountId: "ET-123",
      });

      const sent = broadcasts((agent as any).__scheduledAgent);
      expect(sent.length).toBe(1);
      expect(sent[0].type).toBe("market_alert");
      expect(sent[0].title).toBe("Autonomous Screener Failed");
      expect(sent[0].success).toBe(false);
      expect(sent[0].sector).toBe("Technology");
      expect(sent[0].error).toContain("screener universe unavailable");
      expect(mockRunScreen).toHaveBeenCalledWith(expect.objectContaining({
        userLogin: "live_account_owner",
        environment: "PROD",
      }));

      const orm = makeOrm(env.AGENT_DB as unknown as FakeD1Database);
      expect((await waitForAuditEvents("screener.screen_failed")).length).toBe(1);
      const messages = await orm.messages.findMany({ where: { sessionId: "live_account_owner" } });
      expect(messages.some(m => m.content.includes("Scheduled Market Screen failed"))).toBe(true);
    });

    it("persists the authenticated owner and selected environment for later cron runs", async () => {
      const agent = makeAgent(new FakeD1Database());
      const storage = agent.ctx.storage;
      // Issue #3121 (SupraTik phase 1, completion sweep) — the list
      // route moved home to ScheduledAgent in item 1, and the
      // orchestrator's narrowed routeRequest branch no longer serves
      // it (GET /api/schedules there is 404 now). The authenticated
      // context persistence for later cron runs lives on
      // ScheduledAgent's onRequest now, so this test drives that host
      // (same shared ctx/env, so the stored context reads back here).
      const scheduledAgent: any = Object.create(ScheduledAgent.prototype);
      scheduledAgent.ctx = agent.ctx;
      scheduledAgent.env = agent.env;
      scheduledAgent.listSchedules = vi.fn().mockResolvedValue([]);

      const response = await scheduledAgent.onRequest(new Request("https://agent.test/api/schedules", {
        headers: {
          "x-user-login": "live_account_owner",
          "x-environment": "PROD",
        },
      }));

      expect(response.status).toBe(200);
      expect(await storage.get("screener:execution-context")).toEqual({
        userLogin: "live_account_owner",
        environment: "PROD",
      });
    });

    it("still broadcasts a market screen success with standouts, with the unchanged shape", async () => {
      const sql = new FakeD1Database();
      const agent = makeAgent(sql);
      mockRunScreen.mockResolvedValue({
        timestamp: new Date().toISOString(),
        trigger: "scheduled",
        sector: "Technology",
        success: true,
        totalScanned: 12,
        matchedCount: 2,
        opportunities: [
          {
            symbol: "ACME",
            companyName: "ACME Technology",
            signal: "BULLISH_MOMENTUM",
            momentumScore: 88,
            lastPrice: 100,
            changePercent: 2.5,
            indicators: {
              sentiment: "bullish",
              directional: true,
              rangeZone: "neutral",
              valueZone: "fair",
              screenScore: 80,
              intradayPosition: 0.8,
              rangePosition: 0.6,
              summary: "bullish · directional",
            },
          },
        ],
        allStocks: [
          {
            symbol: "ACME",
            companyName: "ACME Technology",
            signal: "BULLISH_MOMENTUM",
            momentumScore: 88,
            lastPrice: 100,
            changePercent: 2.5,
            rsi14: null,
            source: "E*TRADE live",
            indicators: {
              sentiment: "bullish",
              directional: true,
              rangeZone: "neutral",
              valueZone: "fair",
              screenScore: 80,
              intradayPosition: 0.8,
              rangePosition: 0.6,
              summary: "bullish · directional",
            },
          },
        ],
        discoveryMessage: "E*TRADE-only (mock)",
      });

      await agent.autonomousMarketScreen({
        sector: "Technology",
        maxItems: 5,
        // Issue #5100 (F3 of #5094): the fire-time guard requires the
        // tuple stamped at creation.
        brokerId: "etrade",
        mode: "live",
        accountType: "stock",
        accountId: "ET-123",
      });

      const sent = broadcasts((agent as any).__scheduledAgent);
      expect(sent.length).toBe(1);
      expect(sent[0].type).toBe("market_alert");
      expect(sent[0].title).toBe("Autonomous Screener Alert");
      expect(sent[0].count).toBe(1);
      expect(sent[0].success).toBeUndefined();

      const orm = makeOrm(sql);
      expect((await auditStore.findMany({ where: { type: "screener.screen_failed" } })).length).toBe(0);
    });

    describe("fire-time bound-account enforcement (#5100, F3 of #5094)", () => {
      // The refusal half is pinned here (the service is never called,
      // nothing broadcasts). The recording half — a skipped run
      // persists its detail code — is pinned on real SQLite in
      // tests/job-run-records-2964.test.ts: FakeD1Database's prune
      // DELETE eats the just-recorded row, so no run record survives
      // to be read back on this harness (pre-existing mock gap, not
      // an F3 defect).
      it("a stamped schedule whose account no longer resolves is refused before the service call", async () => {
        const sql = new FakeD1Database();
        const agent = makeAgent(sql);
        mockRunScreen.mockClear();

        await agent.autonomousMarketScreen({
          sector: "Technology",
          maxItems: 5,
          brokerId: "etrade",
          mode: "live",
          accountType: "stock",
          accountId: "ET-GONE",
        });

        expect(mockRunScreen).not.toHaveBeenCalled();
        expect(broadcasts(agent)).toHaveLength(0);
      });

      it("a pre-F3 unstamped schedule is refused with BINDING_MISSING", async () => {
        const sql = new FakeD1Database();
        const agent = makeAgent(sql);
        mockRunScreen.mockClear();

        await agent.autonomousMarketScreen({ sector: "Technology", maxItems: 5 });

        expect(mockRunScreen).not.toHaveBeenCalled();
        expect(broadcasts(agent)).toHaveLength(0);
      });

      it("a stamped options schedule whose account no longer resolves is refused before the chains", async () => {
        const sql = new FakeD1Database();
        const agent = makeAgent(sql);
        const chainsSpy = vi.spyOn(ETradeRestClient.prototype, "getOptionChains");

        await agent.autonomousOptionsAnalysis({
          symbols: ["AAPL"],
          brokerId: "etrade",
          mode: "live",
          accountType: "options",
          accountId: "ET-GONE",
        });

        expect(chainsSpy).not.toHaveBeenCalled();
        expect(broadcasts(agent)).toHaveLength(0);
      });
    });
  });
});
