/**
 * Issue #6733 — one hunt service + one bar loader.
 *
 * Pins (Red on main, Green with this change):
 * - the scheduled path runs the hunt through the ONE loader
 *   (`loadHuntCloses`, src/services/opportunityHunt.ts) — the inline
 *   copy in `huntOpportunities` is gone, so the scheduled run and the
 *   API run can no longer drift (different staleness handling,
 *   different failure modes);
 * - the Hono API path and the scheduled path return the same entries
 *   for the same mocked bars (replay parity across consumers);
 * - two scheduled runs over the same bars are identical (replay
 *   parity within the scheduled path);
 * - the scheduled path stays entries-only by design in this phase
 *   (parity — the plan, #6725 §10) and names it: holdingsStatus
 *   `{ available: false, reason: "holdings_not_loaded" }`;
 * - the scheduled path's loader failure contract: an unbound store
 *   and a missing/stale artifact fail named, never as an empty
 *   "success".
 *
 * Fixtures reuse the 6273/6731 dip bars (a 2% dip on the latest bar
 * enters the three mean-reversion-family strategies), so the setups
 * asserted here are the evaluator's own answers.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("agents", () => ({
  routeAgentRequest: async () => null,
  Agent: class MockAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

// #7412 — one sync mock of the @supra/tap barrel. Two mocks on main
// (one per feed module) collapsed onto the barrel by the rewrite, so the
// second replaced the first and the barrel mock lacked
// FEED_PIPELINE_CATALOG (read at module scope by analyzePipelineJobs)
// and createFeedDatasetAdapter. An async importOriginal mock does NOT
// work here: the barrel's graph pulls the source under test in while
// the factory awaits, so the source binds the real functions and the
// test's mocks never apply (proven by scratch). FEED_PIPELINE_CATALOG
// is [] because these tests stub the feed layer and never exercise the
// quotes path; analyzePipelineJobs only filters it at module scope.
vi.mock("@supra/tap", () => ({
  createFeedDatasetAdapter: vi.fn(),
  buildFeedJobRegistry: vi.fn(),
  readPersistedTechnicalsBars: vi.fn(),
  YAHOO_NASDAQ100_TECHNICALS_JOB_ID: "yahoo-nasdaq100-technicals",
  FEED_PIPELINE_CATALOG: [],
}));

vi.mock("@supra/sec/doors/resolveApiCaller", () => ({
  resolveApiCaller: vi.fn(),
}));

import { createFeedDatasetAdapter } from "@supra/tap";
import {
  buildFeedJobRegistry,
  readPersistedTechnicalsBars,
} from "@supra/tap";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import { handleHuntApiRoutes } from "../src/api/huntHonoApp";
import { loadHuntCloses, executeOpportunityHunt } from "../src/services/opportunityHunt";
import { MockD1Database } from "./mock-d1";
import { makeLedgerStub } from "./ledger-stub";
import type { YahooDailyBar } from "../src/trading/technicals";

const CALLER = { userLogin: "test-user", principalKind: "session" as const, session: null };
// Issue #6734 — the Hono route writes its run record to D1, so the
// test env carries a real mock D1 (a bare {} has no prepare and the
// record write would fail the request closed).
const HUNT_ENV = { AGENT_DB: new MockD1Database() } as never;
const NOW = new Date("2026-11-23T12:00:00.000Z");

function makeEnv() {
  return {
    AGENT_DB: new MockD1Database(),
    ORCHESTRATOR_AGENT: makeLedgerStub().namespace,
    PAYMENTS_AGENT: {
      idFromName: () => "payments-default",
      get: () => ({ budgetCheck: async () => ({ allowed: true }) }),
    },
  } as any;
}

// Issue #6798 (J5) — the scheduled entry point is the discrete-job
// executor now: ScheduledAgent.huntOpportunities was deleted, its body
// moved verbatim into executeOpportunityHuntJob. The pins below are on
// the loader + the hunt result, which are unchanged by the move — so
// the tests call the shared hunt function with the one loader, the
// same loader the executor builds (loadHuntCloses over the mocked
// persisted bars).
//
// Issue #6734 — the hunt function takes a required trigger and
// returns { result, bars }; the helper returns the result, the
// same value the executor's outcome descriptor is built from.
async function runScheduledHunt(env: any) {
  const { result } = await executeOpportunityHunt({
    now: () => NOW,
    trigger: "scheduled",
    loadCloses: () => loadHuntCloses(env, NOW),
  });
  return result;
}

function bars(closes: number[]): YahooDailyBar[] {
  return closes.map((close, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, "0")}`,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1000,
  }));
}

function mockBars(bySymbol: Map<string, YahooDailyBar[]>, stale = false) {
  vi.mocked(readPersistedTechnicalsBars).mockResolvedValue({
    barsBySymbol: bySymbol,
    label: "Persisted technicals bars",
    asOf: "2026-11-23T00:00:00.000Z",
    universeIndex: "NASDAQ-100",
    universeLabel: "Nasdaq-100",
    ageSeconds: 60,
    stale,
  } as never);
}

function mockDipBars() {
  mockBars(
    new Map([
      // 2% dip on the latest bar: enters the three family strategies.
      ["AAAA", bars([...Array(14).fill(100), 98])],
      // Flat series: scanned, no setups.
      ["BBBB", bars(Array(15).fill(100))],
      // Too few bars: skipped.
      ["CCCC", bars([100, 101, 102])],
    ]),
  );
}

const huntReq = (method: string, path: string) =>
  new Request(`https://agent.openaimp.com${path}`, { method });

const FAMILY_LEVELS = {
  entryLow: 97.51,
  entryHigh: 98.49,
  stopLoss: 95.06,
  takeProfit: 100.94,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveApiCaller).mockResolvedValue(CALLER);
  vi.mocked(createFeedDatasetAdapter).mockReturnValue({} as never);
  vi.mocked(buildFeedJobRegistry).mockReturnValue(new Map() as never);
});

describe("one loader: the scheduled path (#6733)", () => {
  it("runs the hunt through loadHuntCloses and stays entries-only", async () => {
    mockDipBars();
    const result = await runScheduledHunt(makeEnv());

    expect(result.scanned).toBe(2);
    expect(result.skipped).toBe(1);
    expect(result.setups).toEqual([
      {
        symbol: "AAAA",
        strategy: "breakout",
        direction: "entry",
        lastClose: 98,
        detail: "(dip >1.5% below prior bar)",
        levels: FAMILY_LEVELS,
      },
      {
        symbol: "AAAA",
        strategy: "mean_reversion",
        direction: "entry",
        lastClose: 98,
        detail: "(dip >1.5% below prior bar)",
        levels: FAMILY_LEVELS,
      },
      {
        symbol: "AAAA",
        strategy: "rsi_reversal",
        direction: "entry",
        lastClose: 98,
        detail: "(dip >1.5% below prior bar)",
        levels: FAMILY_LEVELS,
      },
    ]);
    expect(result.seriesBySymbol.AAAA).toEqual([
      ...Array(14).fill(100),
      98,
    ]);
    // Issue #6733 — entries-only is NAMED on the service, not hidden
    // in the call site: the scheduled path passes no holdings, so the
    // result carries the reason instead of silently showing entries.
    expect(result.holdingsStatus).toEqual({
      available: false,
      reason: "holdings_not_loaded",
    });
    // The loader the handler used is the one loader: it read the
    // mocked persisted bars through the shared feed blocks.
    expect(vi.mocked(readPersistedTechnicalsBars)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createFeedDatasetAdapter)).toHaveBeenCalled();
  });

  it("the Hono API path and the scheduled path return the same result for the same bars", async () => {
    mockDipBars();
    const scheduled = await runScheduledHunt(makeEnv());

    mockDipBars();
    const honoRes = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run"),
      HUNT_ENV,
      "/api/opportunity-hunt/run",
    );
    expect(honoRes).not.toBeNull();
    expect(honoRes!.status).toBe(200);
    const honoBody = await honoRes!.json();

    // asOf is each call's own timestamp, so it is compared separately
    // (a valid ISO string on both sides) and stripped for the rest.
    // The hunt output must be identical; the holdingsStatus REASON
    // differs by design and is compared separately below: the API
    // path attempts the holdings read and reports its failure, while
    // the scheduled path passes no holdings at all.
    expect(typeof scheduled.asOf).toBe("string");
    expect(Number.isNaN(Date.parse(scheduled.asOf))).toBe(false);
    expect(typeof honoBody.asOf).toBe("string");
    expect(Number.isNaN(Date.parse(honoBody.asOf))).toBe(false);
    const { asOf: _schedAsOf, holdingsStatus: _schedHoldings, ...schedRest } =
      scheduled;
    const {
      ok,
      asOf: _honoAsOf,
      holdingsStatus: honoHoldings,
      ...honoRest
    } = honoBody;
    expect(ok).toBe(true);
    expect(honoRest).toEqual(schedRest);
    // Both runs are entries-only (no holdings were available on
    // either path), each with its own named reason attached.
    expect(_schedHoldings).toEqual({
      available: false,
      reason: "holdings_not_loaded",
    });
    expect(honoHoldings.available).toBe(false);
    expect(typeof honoHoldings.reason).toBe("string");
  });

  it("replay parity: two scheduled runs over the same bars are identical", async () => {
    mockDipBars();
    const first = await runScheduledHunt(makeEnv());
    const second = await runScheduledHunt(makeEnv());
    const { asOf: _firstAsOf, ...firstRest } = first;
    const { asOf: _secondAsOf, ...secondRest } = second;
    expect(secondRest).toEqual(firstRest);
  });

  it("the one loader is the function both consumers import", async () => {
    // A direct call pins the loader's own contract (the scheduled
    // handler and the Hono route both delegate to this function).
    mockDipBars();
    const { closes } = await loadHuntCloses({ AGENT_DB: {} }, NOW);
    expect([...closes.keys()].sort()).toEqual(["AAAA", "BBBB", "CCCC"]);
    expect(closes.get("AAAA")).toEqual([...Array(14).fill(100), 98]);
  });

  it("names the unbound store instead of failing silently", async () => {
    vi.mocked(createFeedDatasetAdapter).mockReturnValue(null);
    let message = "";
    try {
      await runScheduledHunt(makeEnv());
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
    // executeOpportunityHunt wraps any loader failure as
    // bar_source_failed; the inner reason stays in the message.
    expect(message).toContain("opportunity_hunt_bar_source_failed");
    expect(message).toContain("opportunity_hunt_store_unbound");
  });

  it("fails named when no bars are available", async () => {
    vi.mocked(readPersistedTechnicalsBars).mockResolvedValue(
      undefined as never,
    );
    await expect(runScheduledHunt(makeEnv())).rejects.toThrow(
      /opportunity_hunt_no_bars/,
    );
  });

  it("fails named when the persisted copy is stale", async () => {
    mockBars(new Map([["AAAA", bars(Array(15).fill(100))]]), true);
    await expect(runScheduledHunt(makeEnv())).rejects.toThrow(
      /opportunity_hunt_no_bars/,
    );
  });
});
