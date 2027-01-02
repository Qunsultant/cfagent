/**
 * Issue #6734 — one run record + logging for the Opportunity Hunt.
 *
 * Pins (Red on main, Green with this change):
 * - the loader returns the bars metadata (universe/asOf/stale/
 *   ageSeconds) alongside the closes; a stale artifact returns
 *   empty closes WITH its metadata, a missing artifact returns
 *   nulls with stale false — never an invented asOf;
 * - the service emits structured logs (run_started / run_finished /
 *   run_failed with the coded error) through the caller's logger,
 *   and returns { result, bars }; a failure's thrown error carries
 *   the bars metadata so the callers' failure records name what
 *   was stale;
 * - the one record shape (buildHuntRunRecordInput): success carries
 *   descriptor/scanned/matched + rules null (values-preserving until
 *   the catalog lands, #6605 step 5) + barsAsOf/barsStale; failure
 *   carries error/codedError with scanned/matched 0;
 * - migration 0099 exists and the D1 round-trip carries the three
 *   new columns (rules JSON reads back defensively — malformed
 *   JSON reads as absent, never a guessed rule);
 * - the Hono route writes one ledger row per run (success and
 *   failure) and fails closed when the record write fails;
 * - the discrete-job executor records the full run (success and
 *   failure) and fails closed when the record write fails; the
 *   tick writes no goal row for the hunt — the executor's record
 *   IS the run's one ledger row.
 *
 * Fixtures reuse the 6273/6731/6733 dip bars (a 2% dip on the latest
 * bar enters the three mean-reversion-family strategies).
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
  YAHOO_TECHNICALS_JOB_ID: "yahoo-technicals",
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
import { executeOpportunityHuntJob } from "../src/supra/supraflo/core/discreteJobExecutors";
import { handleHuntApiRoutes } from "../src/api/huntHonoApp";
import {
  buildHuntRunRecordInput,
  executeOpportunityHunt,
  loadHuntCloses,
  OPPORTUNITY_HUNT_OPERATION,
  type HuntBarsMeta,
  type OpportunityHuntResult,
} from "../src/services/opportunityHunt";
import {
  createD1JobRunRecordDb,
  D1JobRunRecordStore  } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";
import { jobRunRecords } from "../src/data/drizzleSchema";
import { MockD1Database } from "./mock-d1";
import type { StructuredLogger } from "../src/observability/structuredLogger";
import type { YahooDailyBar } from "../src/trading/technicals";

const CALLER = { userLogin: "test-user", principalKind: "session" as const, session: null };
const NOW = new Date("2026-11-23T12:00:00.000Z");

function makeLogger() {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  } as unknown as StructuredLogger;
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

const asMap = (entries: Record<string, number[]>) =>
  new Map(Object.entries(entries));
const DIP = [...Array(20).fill(100), 97];

const RESULT: OpportunityHuntResult = {
  scanned: 2,
  skipped: 1,
  setups: [
    {
      symbol: "AAAA",
      strategy: "breakout",
      direction: "entry",
      lastClose: 98,
      detail: "(dip >1.5% below prior bar)",
      levels: { entryLow: 97.51, entryHigh: 98.49, stopLoss: 95.06, takeProfit: 100.94 },
    },
  ],
  summary: "Opportunity hunt: 1 setup(s) across 2 symbol(s)",
  asOf: "2026-11-23T12:00:00.000Z",
  holdingsStatus: { available: false, reason: "holdings_not_loaded" },
  seriesBySymbol: {},
};

const BARS: HuntBarsMeta = {
  universe: "NASDAQ-100",
  asOf: "2026-11-23T00:00:00.000Z",
  stale: false,
  ageSeconds: 60,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveApiCaller).mockResolvedValue(CALLER);
  vi.mocked(createFeedDatasetAdapter).mockReturnValue({} as never);
  vi.mocked(buildFeedJobRegistry).mockReturnValue(new Map() as never);
});

describe("loader metadata (#6734)", () => {
  it("returns the bars metadata alongside the closes", async () => {
    mockDipBars();
    const { closes, ...meta } = await loadHuntCloses({ AGENT_DB: {} }, NOW);
    expect([...closes.keys()].sort()).toEqual(["AAAA", "BBBB", "CCCC"]);
    expect(meta).toEqual({
      universe: "NASDAQ-100",
      asOf: "2026-11-23T00:00:00.000Z",
      stale: false,
      ageSeconds: 60,
    });
  });

  it("a stale artifact returns empty closes WITH its metadata", async () => {
    mockBars(new Map([["AAAA", bars(Array(15).fill(100))]]), true);
    const { closes, ...meta } = await loadHuntCloses({ AGENT_DB: {} }, NOW);
    expect(closes.size).toBe(0);
    expect(meta).toEqual({
      universe: "NASDAQ-100",
      asOf: "2026-11-23T00:00:00.000Z",
      stale: true,
      ageSeconds: 60,
    });
  });

  it("a missing artifact returns nulls with stale false, never an invented asOf", async () => {
    vi.mocked(readPersistedTechnicalsBars).mockResolvedValue(undefined as never);
    const { closes, ...meta } = await loadHuntCloses({ AGENT_DB: {} }, NOW);
    expect(closes.size).toBe(0);
    expect(meta).toEqual({
      universe: null,
      asOf: null,
      stale: false,
      ageSeconds: null,
    });
  });
});

describe("service logs (#6734)", () => {
  it("emits run_started + run_finished with counts and bars meta, and returns { result, bars }", async () => {
    const logger = makeLogger();
    const { result, bars } = await executeOpportunityHunt({
      trigger: "manual",
      loadCloses: async () => ({
        closes: asMap({ DDD: DIP }),
        ...BARS,
      }),
      logger,
    });
    expect(result.setups.length).toBe(3);
    expect(bars).toEqual(BARS);
    expect(logger.info).toHaveBeenCalledWith(
      "opportunity_hunt.run_started",
      expect.objectContaining({ trigger: "manual" }),
    );
    expect(logger.info).toHaveBeenCalledWith(
      "opportunity_hunt.run_finished",
      expect.objectContaining({
        trigger: "manual",
        scanned: 1,
        setups: 3,
        entries: 3,
        exits: 0,
        barsAsOf: BARS.asOf,
        barsStale: false,
        barsAgeSeconds: 60,
      }),
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("emits run_failed with the coded error, and the thrown error carries the bars", async () => {
    const logger = makeLogger();
    let caught: unknown;
    try {
      await executeOpportunityHunt({
        trigger: "manual",
        loadCloses: async () => ({
          closes: new Map(),
          universe: "NASDAQ-100",
          asOf: "2026-11-23T00:00:00.000Z",
          stale: true,
          ageSeconds: 60,
        }),
        logger,
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toMatch(/opportunity_hunt_no_bars/);
    expect((caught as { bars?: HuntBarsMeta }).bars).toEqual({
      universe: "NASDAQ-100",
      asOf: "2026-11-23T00:00:00.000Z",
      stale: true,
      ageSeconds: 60,
    });
    expect(logger.error).toHaveBeenCalledWith(
      "opportunity_hunt.run_failed",
      expect.objectContaining({ trigger: "manual" }),
      { errorCode: "opportunity_hunt_no_bars" },
    );
  });
});

describe("record shape (#6734)", () => {
  const started = "2026-11-23T12:00:00.000Z";
  const finished = "2026-11-23T12:00:01.000Z";

  it("success carries descriptor/scanned/matched + rules null + bars meta", () => {
    const record = buildHuntRunRecordInput({
      result: RESULT,
      bars: BARS,
      started,
      finished,
      triggeredBy: "manual",
      userId: "test-user",
    });
    expect(record).toMatchObject({
      jobId: "opportunity-hunt",
      operation: OPPORTUNITY_HUNT_OPERATION,
      outcome: "success",
      triggeredBy: "manual",
      descriptor: RESULT.summary,
      scanned: 2,
      matched: 1,
      rules: null,
      barsAsOf: "2026-11-23T00:00:00.000Z",
      barsStale: false,
      userId: "test-user",
    });
    expect(record.error).toBeUndefined();
    expect(record.codedError).toBeUndefined();
  });

  it("failure carries error/codedError with scanned/matched 0 and null bars", () => {
    const record = buildHuntRunRecordInput({
      result: null,
      bars: null,
      started,
      finished,
      triggeredBy: "scheduled",
      scheduleId: "opportunity-hunt",
      error: "opportunity_hunt_no_bars: no live persisted technicals bars are available for the universe",
    });
    expect(record).toMatchObject({
      jobId: "opportunity-hunt",
      outcome: "failure",
      triggeredBy: "scheduled",
      error:
        "opportunity_hunt_no_bars: no live persisted technicals bars are available for the universe",
      codedError: "opportunity_hunt_no_bars",
      scanned: 0,
      matched: 0,
      rules: null,
      barsAsOf: null,
      barsStale: null,
    });
    expect(record.descriptor).toBeUndefined();
  });
});

describe("migration 0099 + D1 round-trip (#6734)", () => {
  it("the drizzle schema carries the three new columns", () => {
    expect("rulesJson" in jobRunRecords).toBe(true);
    expect("barsAsOf" in jobRunRecords).toBe(true);
    expect("barsStale" in jobRunRecords).toBe(true);
  });

  it("the new columns survive record → read, and malformed rules JSON reads as absent", async () => {
    const mockDb = new MockD1Database();
    const store = new D1JobRunRecordStore(createD1JobRunRecordDb(mockDb as never));
    await store.record({
      system: "worker-api",
      jobId: "opportunity-hunt",
      operation: OPPORTUNITY_HUNT_OPERATION,
      started: "2026-11-23T12:00:00.000Z",
      finished: "2026-11-23T12:00:01.000Z",
      outcome: "success",
      triggeredBy: "manual",
      // S1 (#6115): tenant_id / platform_id are NOT NULL.
      tenantId: "primary",
      platformId: "cfagent",
      descriptor: RESULT.summary,
      scanned: 2,
      matched: 1,
      rules: [
        { ruleId: "mean_reversion", ruleVersion: null, parameters: null },
      ],
      barsAsOf: "2026-11-23T00:00:00.000Z",
      barsStale: true,
    });
    const read = await store.latestByJob("opportunity-hunt");
    expect(read).toMatchObject({
      rules: [{ ruleId: "mean_reversion", ruleVersion: null }],
      barsAsOf: "2026-11-23T00:00:00.000Z",
      barsStale: true,
    });
    // Malformed rules JSON reads as absent, never as a guessed rule.
    mockDb.sqlite.exec(
      "UPDATE job_run_records SET rules_json = 'not json'",
    );
    const reread = await store.latestByJob("opportunity-hunt");
    expect(reread?.rules).toBeUndefined();
    expect(reread?.barsStale).toBe(true);
  });
});

describe("Hono route record (#6734)", () => {
  const huntReq = (method: string, path: string) =>
    new Request(`https://agent.openaimp.com${path}`, { method });

  it("a successful run writes one ledger row with the full record", async () => {
    mockDipBars();
    const mockDb = new MockD1Database();
    const env = { AGENT_DB: mockDb } as never;
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run"),
      env,
      "/api/opportunity-hunt/run",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const store = new D1JobRunRecordStore(
      createD1JobRunRecordDb(mockDb as never),
    );
    const row = await store.latestByJob("opportunity-hunt");
    expect(row).toMatchObject({
      system: "worker-api",
      jobId: "opportunity-hunt",
      operation: OPPORTUNITY_HUNT_OPERATION,
      outcome: "success",
      triggeredBy: "manual",
      userId: "test-user",
      scanned: 2,
      matched: 3,
      barsAsOf: "2026-11-23T00:00:00.000Z",
      barsStale: false,
    });
    expect(row?.descriptor).toContain("Opportunity hunt:");
    // Null rules read back as absent (the adapter's convention —
    // a consumer treats absent via `?? null`); the value is null,
    // never an invented rule.
    expect(row?.rules ?? null).toBeNull();
  });

  it("a stale-bars failure writes one failure row naming what was stale", async () => {
    mockBars(new Map([["AAAA", bars(Array(15).fill(100))]]), true);
    const mockDb = new MockD1Database();
    const env = { AGENT_DB: mockDb } as never;
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run"),
      env,
      "/api/opportunity-hunt/run",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(500);
    const body = await res!.json();
    expect(body.code).toBe("opportunity_hunt_no_bars");
    const store = new D1JobRunRecordStore(
      createD1JobRunRecordDb(mockDb as never),
    );
    const row = await store.latestByJob("opportunity-hunt");
    expect(row).toMatchObject({
      system: "worker-api",
      outcome: "failure",
      codedError: "opportunity_hunt_no_bars",
      scanned: 0,
      matched: 0,
      barsAsOf: "2026-11-23T00:00:00.000Z",
      barsStale: true,
    });
    // Null rules read back as absent (the adapter's convention);
    // the value is null, never an invented rule.
    expect(row?.rules ?? null).toBeNull();
  });

  it("a record-write failure fails the request closed, never a silent success", async () => {
    mockDipBars();
    // A bare {} is a bound-but-useless D1: the recorder resolves,
    // the write throws, and the route fails with the named record
    // error rather than returning a success the ledger cannot
    // account for.
    const env = { AGENT_DB: {} } as never;
    const res = await handleHuntApiRoutes(
      huntReq("POST", "/api/opportunity-hunt/run"),
      env,
      "/api/opportunity-hunt/run",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(500);
    const body = await res!.json();
    expect(body.code).toBe("opportunity_hunt_record_failed");
  });
});

describe("discrete-job executor record (#6734)", () => {
  // Issue #6798 — the scheduled hunt executes in the discrete-job
  // executor now (ScheduledAgent.huntOpportunities is deleted); the
  // executor owns the hunt's ONE run record, the way the Worker
  // route owns its record. The tick writes no goal row for the
  // hunt — the executor's record IS the run's one ledger row.
  const NOW_MS = NOW.getTime();

  it("a successful run writes one ledger row with the full record", async () => {
    mockDipBars();
    const mockDb = new MockD1Database();
    const env = {
      AGENT_DB: mockDb,
      SERVICE_USER_LOGIN: "svc-background",
    } as never;
    const out = await executeOpportunityHuntJob(env, {
      nowMs: NOW_MS,
      trigger: "scheduled",
      scheduleId: "opportunity-hunt",
    });
    expect(out).toMatchObject({
      job: "opportunity-hunt",
      outcome: "success",
    });
    expect(out.descriptor).toContain("Opportunity hunt:");
    const store = new D1JobRunRecordStore(
      createD1JobRunRecordDb(mockDb as never),
    );
    const row = await store.latestByJob("opportunity-hunt");
    expect(row).toMatchObject({
      system: "job-pipeline",
      jobId: "opportunity-hunt",
      operation: OPPORTUNITY_HUNT_OPERATION,
      outcome: "success",
      triggeredBy: "scheduled",
      scheduleId: "opportunity-hunt",
      scanned: 2,
      matched: 3,
      barsAsOf: "2026-11-23T00:00:00.000Z",
      barsStale: false,
    });
    expect(row?.descriptor).toContain("Opportunity hunt:");
    // Null rules read back as absent (the adapter's convention);
    // the value is null, never an invented rule.
    expect(row?.rules ?? null).toBeNull();
  });

  it("a stale-bars failure returns a failure outcome and writes one failure row", async () => {
    mockBars(new Map([["AAAA", bars(Array(15).fill(100))]]), true);
    const mockDb = new MockD1Database();
    const env = {
      AGENT_DB: mockDb,
      SERVICE_USER_LOGIN: "svc-background",
    } as never;
    const out = await executeOpportunityHuntJob(env, {
      nowMs: NOW_MS,
      trigger: "scheduled",
      scheduleId: "opportunity-hunt",
    });
    expect(out).toMatchObject({
      job: "opportunity-hunt",
      outcome: "failure",
    });
    expect(out.error ?? out.descriptor).toContain("opportunity_hunt_no_bars");
    const store = new D1JobRunRecordStore(
      createD1JobRunRecordDb(mockDb as never),
    );
    const row = await store.latestByJob("opportunity-hunt");
    expect(row).toMatchObject({
      system: "job-pipeline",
      outcome: "failure",
      codedError: "opportunity_hunt_no_bars",
      scanned: 0,
      matched: 0,
      barsAsOf: "2026-11-23T00:00:00.000Z",
      barsStale: true,
    });
    // Null rules read back as absent (the adapter's convention);
    // the value is null, never an invented rule.
    expect(row?.rules ?? null).toBeNull();
  });

  it("a record-write failure fails the run closed, never a silent success", async () => {
    mockDipBars();
    // A bare {} is a bound-but-useless D1: the recorder resolves,
    // the write throws, and the executor throws the named record
    // error rather than returning a success the ledger cannot
    // account for.
    const env = { AGENT_DB: {} } as never;
    await expect(
      executeOpportunityHuntJob(env, {
        nowMs: NOW_MS,
        trigger: "scheduled",
        scheduleId: "opportunity-hunt",
      }),
    ).rejects.toThrow("opportunity_hunt_record_failed");
  });
});
