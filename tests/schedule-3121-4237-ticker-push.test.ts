/**
 * Issue #3121 #4237 — ticker push in the single schedule.
 *
 * The TickerAgent pushTicks feed is a live data feed, not a scheduled
 * run: this slice records its cadence as ONE unified-store record
 * (kind ticker-push, record-only — no per-push ledger rows) and
 * surfaces it in the Schedules home list with interval, last push,
 * and health, so a stopped push is visible as a missed run.
 *
 * Decision recorded on Qunsultant/cfagent#4237 (comment 6826841267):
 * record-only; one record, updated in place; health derived from
 * lastPushAt vs interval x stale-after-intervals; the record lives
 * in the D1 unified store (#6503) and the list route reads it through
 * the agent's typed record RPC, best-effort.
 *
 * Issue #6935 slice 2 — the WS loop moved out of the agent into
 * `handleMarketQuotesWebSocket` (the single implementation). The
 * record tests below drive the handler; the agent keeps only the
 * record RPCs. Trigger Now is a D1 flag (`triggerRequestedAt`),
 * picked up by the next tick cycle — see the flag describe below.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import {
  UNIFIED_SCHEDULE_KINDS,
  type UnifiedScheduleRecord,
} from "../src/data/unifiedSchedulePorts";
import {
  TICKER_PUSH_RECORD_ID,
  tickerPushScheduleToRecord,
  tickerPushHealth,
  tickerPushRecordToListItem,
  unifiedRecordToListItem,
  pauseUnifiedSchedule,
  resumeUnifiedSchedule,
  deleteUnifiedSchedule,
  triggerUnifiedSchedule,
  updateUnifiedSchedule,
  requestTickerPushTrigger,
  saveTickerPushRecord,
} from "../src/services/unifiedScheduleManagement";
import {
  handleMarketQuotesWebSocket,
  liveMarketCache,
} from "../src/services/marketStream";
import { InMemoryUnifiedScheduleStore } from "../src/data/inMemoryUnifiedScheduleAdapter";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";
import { createD1UnifiedSchedulePorts } from "../src/data/createUnifiedSchedulePorts";
import {
  TickerAgent,
  resolveTickerPushStaleAfterIntervals,
} from "../src/agents/ticker-agent";
import { handleSchedulesRoutes } from "../src/server/routes/handlers/schedules";

function source(rel: string): string {
  return readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
}

/** Mock WebSocket implementation for unit testing (same shape as tests/market_stream.test.ts). */
class MockDuplexWebSocket {
  listeners: Record<string, ((event: any) => void)[]> = {};
  sent: string[] = [];
  closed = false;

  addEventListener(event: string, cb: (e: any) => void) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(cb);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close(code?: number, reason?: string) {
    this.closed = true;
    for (const cb of this.listeners["close"] || []) {
      cb({ code, reason });
    }
  }

  async emitClientMessage(data: any) {
    const payload = typeof data === "string" ? data : JSON.stringify(data);
    for (const cb of this.listeners["message"] || []) {
      await cb({ data: payload });
    }
  }

  parsed() {
    return this.sent.map((s) => JSON.parse(s));
  }
}

function mkTick(symbol: string, price: number): any {
  return {
    symbol,
    name: symbol,
    type: "stock",
    price,
    formattedPrice: `$${price}.00`,
    change: 1,
    formattedChange: "+0.50%",
    changePercent: 0.5,
    bid: price - 0.01,
    ask: price + 0.01,
    formattedBid: `$${price - 0.01}`,
    formattedAsk: `$${price + 0.01}`,
    volume: "10.0M",
    isPositive: true,
    timestamp: Date.now(),
    source: "Yahoo Finance",
  };
}

/**
 * Instantiate the agent without a Durable Object runtime, the
 * ticker-test idiom (tests/ticker_idle_cancel_2443.test.ts): the
 * record RPCs under test touch only the D1 store through the shared
 * helpers — never ctx, never a schedule.
 *
 * Issue #6503 — the feed record lives in D1 now (the store is the D1
 * port over env.AGENT_DB), so the agent takes a MockD1Database.
 * Issue #6935 slice 2 — the agent keeps only the record RPCs; the
 * WS loop lives in `handleMarketQuotesWebSocket`, so the feed tests
 * below drive the handler, not the agent.
 */
function bareAgent(mockD1?: MockD1Database): any {
  const agent = Object.create(TickerAgent.prototype);
  agent.env = mockD1 ? { AGENT_DB: mockD1 } : {};
  return agent;
}

function tickerRecord(): UnifiedScheduleRecord {
  return tickerPushScheduleToRecord(
    { intervalSeconds: 3000, armed: true, lastPushAt: "2026-11-12T14:00:00.000Z" },
    "2026-11-12T14:00:00.000Z",
  );
}

/** Issue #6503 — read the ticker-push record from the D1 store. */
async function d1TickerRecord(mockD1: MockD1Database) {
  const store = createD1UnifiedSchedulePorts({ d1: mockD1 as never }).unifiedSchedules;
  return store.get("ticker-push");
}

describe("4237 kind + record shape", () => {
  it("declares the ticker-push kind in the unified-store union", () => {
    expect((UNIFIED_SCHEDULE_KINDS as readonly string[])).toContain("ticker-push");
  });

  it("builds the one stable ticker-push record (id = kind, alarm rides as alarmId)", () => {
    const rec = tickerPushScheduleToRecord(
      { intervalSeconds: 3000, alarmId: "sdk-alarm-9", armed: true, lastPushAt: "2026-11-12T14:00:00.000Z" },
      "2026-11-12T14:00:00.000Z",
    );
    expect(rec.id).toBe(TICKER_PUSH_RECORD_ID);
    expect(TICKER_PUSH_RECORD_ID).toBe("ticker-push");
    expect(rec.kind).toBe("ticker-push");
    expect(rec.state).toBe("active");
    expect(rec.callback).toBe("pushTicks");
    expect(rec.definition.type).toBe("interval");
    expect(rec.definition.intervalSeconds).toBe(3000);
    expect(rec.definition.armed).toBe(true);
    expect(rec.definition.lastPushAt).toBe("2026-11-12T14:00:00.000Z");
    expect(rec.alarmId).toBe("sdk-alarm-9");
    expect(rec.createdAt).toBe("2026-11-12T14:00:00.000Z");
    expect(rec.updatedAt).toBe("2026-11-12T14:00:00.000Z");
  });

  it("preserves createdAt across in-place updates (upsert, not recreate)", () => {
    const first = tickerPushScheduleToRecord(
      { intervalSeconds: 3000, alarmId: "sdk-alarm-9", armed: true },
      "2026-11-12T14:00:00.000Z",
    );
    const second = tickerPushScheduleToRecord(
      { intervalSeconds: 3000, alarmId: "sdk-alarm-10", armed: true, lastPushAt: "2026-11-12T14:50:00.000Z" },
      "2026-11-12T14:50:00.000Z",
      first,
    );
    expect(second.id).toBe("ticker-push");
    expect(second.createdAt).toBe("2026-11-12T14:00:00.000Z");
    expect(second.updatedAt).toBe("2026-11-12T14:50:00.000Z");
    expect(second.alarmId).toBe("sdk-alarm-10");
    expect(second.definition.lastPushAt).toBe("2026-11-12T14:50:00.000Z");
  });

  it("round-trips the ticker-push kind through the in-memory store", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save(tickerRecord());
    expect((await store.listByKind("ticker-push")).map((r) => r.id)).toEqual(["ticker-push"]);
    expect((await store.get("ticker-push"))?.kind).toBe("ticker-push");
  });
});

describe("4237 stale threshold config", () => {
  it("resolves the stale threshold from TICKER_PUSH_STALE_AFTER_INTERVALS, defaulting to 2", () => {
    expect(resolveTickerPushStaleAfterIntervals(undefined)).toBe(2);
    expect(resolveTickerPushStaleAfterIntervals({} as any)).toBe(2);
    expect(resolveTickerPushStaleAfterIntervals({ TICKER_PUSH_STALE_AFTER_INTERVALS: "3" } as any)).toBe(3);
    expect(resolveTickerPushStaleAfterIntervals({ TICKER_PUSH_STALE_AFTER_INTERVALS: "0" } as any)).toBe(2);
    expect(resolveTickerPushStaleAfterIntervals({ TICKER_PUSH_STALE_AFTER_INTERVALS: "-1" } as any)).toBe(2);
    expect(resolveTickerPushStaleAfterIntervals({ TICKER_PUSH_STALE_AFTER_INTERVALS: "abc" } as any)).toBe(2);
  });
});

describe("4237 ticker push health (stopped push is visible, idle is not missed)", () => {
  const nowMs = Date.parse("2026-11-12T15:00:00.000Z");
  const intervalSeconds = 3000;

  function healthRecord(lastPushAt: string | undefined, armed: boolean, createdAt = "2026-11-12T14:00:00.000Z"): UnifiedScheduleRecord {
    return tickerPushScheduleToRecord(
      { intervalSeconds, armed, ...(lastPushAt ? { lastPushAt } : {}) },
      createdAt,
    );
  }

  it("is healthy while the last push is within the threshold", () => {
    // Last push 50 min ago = exactly one 3000s interval: within 2 intervals.
    expect(tickerPushHealth(healthRecord("2026-11-12T14:10:00.000Z", true), nowMs, 2)).toBe("healthy");
  });

  it("is stale once the last push is older than the threshold", () => {
    // Last push 100 min + 1s ago: past 2 x 3000s.
    expect(tickerPushHealth(healthRecord("2026-11-12T13:19:59.000Z", true), nowMs, 2)).toBe("stale");
  });

  it("is healthy exactly at the threshold boundary (stale only past it)", () => {
    // Exactly 2 x 3000s = 100 min ago: not yet stale.
    expect(tickerPushHealth(healthRecord("2026-11-12T13:20:00.000Z", true), nowMs, 2)).toBe("healthy");
  });

  it("is idle, not stale, when the feed is disarmed (no listeners)", () => {
    expect(tickerPushHealth(healthRecord("2026-11-12T10:00:00.000Z", false), nowMs, 2)).toBe("idle");
  });

  it("is idle, not stale, when the feed is paused even if armed (cadence set while paused, #6935 slice 2)", () => {
    // setTickerPushInterval is one write ({armed: true,
    // intervalSeconds}), so a cadence set on a paused feed leaves
    // armed:true on the record. The pause is what stops the push,
    // so health reads the pause, not the armed bit.
    const pausedArmed = tickerPushScheduleToRecord(
      { intervalSeconds: 900, armed: true, paused: true, lastPushAt: "2026-11-12T10:00:00.000Z" },
      "2026-11-12T10:00:00.000Z",
    );
    expect(tickerPushHealth(pausedArmed, nowMs, 2)).toBe("idle");
  });

  it("falls back to createdAt when armed but never pushed", () => {
    // Armed 10 min ago, no push yet: within the threshold.
    expect(tickerPushHealth(healthRecord(undefined, true, "2026-11-12T14:50:00.000Z"), nowMs, 2)).toBe("healthy");
    // Armed 3 hours ago, no push yet: stale.
    expect(tickerPushHealth(healthRecord(undefined, true, "2026-11-12T12:00:00.000Z"), nowMs, 2)).toBe("stale");
  });

  it("is stale when armed but the cadence is unknown (fail toward visible)", () => {
    const rec = healthRecord("2026-11-12T14:59:00.000Z", true);
    (rec.definition as Record<string, unknown>).intervalSeconds = undefined;
    expect(tickerPushHealth(rec, nowMs, 2)).toBe("stale");
  });
});

describe("4237 list item (Schedules home row)", () => {
  it("carries interval, last push, and armed state for a ticker-push record", () => {
    const item = unifiedRecordToListItem(tickerRecord());
    expect(item.kind).toBe("ticker-push");
    expect(item.callback).toBe("pushTicks");
    expect(item.type).toBe("interval");
    expect(item.intervalSeconds).toBe(3000);
    expect((item as any).lastPushAt).toBe("2026-11-12T14:00:00.000Z");
    expect((item as any).armed).toBe(true);
  });

  it("attaches the derived health on the ticker list item", () => {
    const nowMs = Date.parse("2026-11-12T15:00:00.000Z");
    const fresh = tickerPushRecordToListItem(
      tickerPushScheduleToRecord(
        { intervalSeconds: 3000, armed: true, lastPushAt: "2026-11-12T14:50:00.000Z" },
        "2026-11-12T14:00:00.000Z",
      ),
      nowMs,
      2,
    );
    expect(fresh.health).toBe("healthy");
    const stale = tickerPushRecordToListItem(
      tickerPushScheduleToRecord(
        { intervalSeconds: 3000, armed: true, lastPushAt: "2026-11-12T13:00:00.000Z" },
        "2026-11-12T13:00:00.000Z",
      ),
      nowMs,
      2,
    );
    expect(stale.health).toBe("stale");
  });
});

describe("4237 the Worker handler records the feed (best-effort, never breaks the feed)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    liveMarketCache.clear();
    liveMarketCache.set("NVDA", { tick: mkTick("NVDA", 200), expiresAt: Date.now() + 60000 });
    // The background refresh must not reach the network in this test:
    // its failure is the contract path (last known quote stays visible).
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    liveMarketCache.clear();
    vi.useRealTimers();
  });

  it("connect arms and records the push (armed, interval; no alarm id anymore)", async () => {
    const mockD1 = new MockD1Database();
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, { AGENT_DB: mockD1 } as any);
    const stored = await d1TickerRecord(mockD1);
    expect(stored?.kind).toBe("ticker-push");
    expect(stored?.state).toBe("active");
    expect((stored?.definition as any).armed).toBe(true);
    // Phase 3 (#6550): TICKER_PUSH_INTERVAL_S moved to
    // environment.config.json (defaults.polling.tickerPushIntervalS,
    // 3000), so the bare env now resolves to the FILE interval, not
    // the code constant (5).
    expect((stored?.definition as any).intervalSeconds).toBe(3000);
    // Issue #6935 slice 2 (E5): no alarm is ever minted anymore, so
    // no alarmId is written — the field persists inert, never set.
    expect(stored?.alarmId).toBeUndefined();
    ws.close();
  });

  it("a tick cycle stamps lastPushAt on the record", async () => {
    const mockD1 = new MockD1Database();
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, {
      AGENT_DB: mockD1,
      TICKER_PUSH_INTERVAL_S: "5",
    } as any);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    await vi.advanceTimersByTimeAsync(5050);
    const ticks = ws.parsed().filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    expect(ticks[0].ticks.map((q: any) => q.symbol)).toEqual(["NVDA"]);
    const stored = await d1TickerRecord(mockD1);
    expect(stored?.kind).toBe("ticker-push");
    expect(typeof (stored?.definition as any).lastPushAt).toBe("string");
    expect((stored?.definition as any).armed).toBe(true);
    ws.close();
  });

  it("close records the feed as disarmed (idle, not missed)", async () => {
    const mockD1 = new MockD1Database();
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, {
      AGENT_DB: mockD1,
      TICKER_PUSH_INTERVAL_S: "5",
    } as any);
    expect((await d1TickerRecord(mockD1))?.definition.armed).toBe(true);
    ws.close();
    // The disarm stamp is fire-and-forget from cleanup: flush it.
    await vi.advanceTimersByTimeAsync(0);
    const stored = await d1TickerRecord(mockD1);
    expect(stored?.kind).toBe("ticker-push");
    expect((stored?.definition as any).armed).toBe(false);
  });

  it("a store failure never breaks the push (record write is best-effort)", async () => {
    // No env at all: the store is null, the socket still serves
    // quotes, unstamped (the kill-switch precedent).
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    await vi.advanceTimersByTimeAsync(5050);
    const ticks = ws.parsed().filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    ws.close();
  });

  it("exposes the record for the list route's RPC read", async () => {
    const mockD1 = new MockD1Database();
    const agent = bareAgent(mockD1);
    expect(await agent.getTickerPushRecord()).toBeNull();
    await agent.resumeTickerPush();
    const record = await agent.getTickerPushRecord();
    expect(record?.id).toBe("ticker-push");
    expect(record?.kind).toBe("ticker-push");
  });

  it("with no store the agent runs without recording (test doubles)", async () => {
    const agent = bareAgent();
    await agent.resumeTickerPush();
    await expect(agent.getTickerPushRecord()).resolves.toBeNull();
  });
});

describe("4237 Trigger Now flag (B1, #6935 slice 2)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    liveMarketCache.clear();
    liveMarketCache.set("NVDA", { tick: mkTick("NVDA", 200), expiresAt: Date.now() + 60000 });
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    liveMarketCache.clear();
    vi.useRealTimers();
  });

  function d1Store(mockD1: MockD1Database) {
    return createD1UnifiedSchedulePorts({ d1: mockD1 as never }).unifiedSchedules;
  }

  it("the builder sets the flag from a string", () => {
    const rec = tickerPushScheduleToRecord(
      { intervalSeconds: 5, armed: true, triggerRequestedAt: "2026-12-03T00:00:00.000Z" },
      "2026-12-03T00:00:00.000Z",
    );
    expect((rec.definition as any).triggerRequestedAt).toBe("2026-12-03T00:00:00.000Z");
  });

  it("the builder clears the flag on null", () => {
    const flagged = tickerPushScheduleToRecord(
      { intervalSeconds: 5, armed: true, triggerRequestedAt: "2026-12-03T00:00:00.000Z" },
      "2026-12-03T00:00:00.000Z",
    );
    const cleared = tickerPushScheduleToRecord(
      { intervalSeconds: 5, armed: true, triggerRequestedAt: null },
      "2026-12-03T00:01:00.000Z",
      flagged,
    );
    expect((cleared.definition as any).triggerRequestedAt).toBeUndefined();
    expect(cleared.createdAt).toBe(flagged.createdAt);
  });

  it("the builder preserves the flag when the field is absent (arm / disarm / pause / resume / cadence)", () => {
    const flagged = tickerPushScheduleToRecord(
      { intervalSeconds: 5, armed: true, triggerRequestedAt: "2026-12-03T00:00:00.000Z" },
      "2026-12-03T00:00:00.000Z",
    );
    const disarmed = tickerPushScheduleToRecord(
      { intervalSeconds: 5, armed: false },
      "2026-12-03T00:01:00.000Z",
      flagged,
    );
    expect((disarmed.definition as any).triggerRequestedAt).toBe("2026-12-03T00:00:00.000Z");
    const paused = tickerPushScheduleToRecord(
      { intervalSeconds: 5, armed: false, paused: true },
      "2026-12-03T00:02:00.000Z",
      disarmed,
    );
    expect((paused.definition as any).triggerRequestedAt).toBe("2026-12-03T00:00:00.000Z");
  });

  it("requestTickerPushTrigger creates the record when missing", async () => {
    const mockD1 = new MockD1Database();
    const store = d1Store(mockD1);
    const result = await requestTickerPushTrigger(store, "2026-12-03T00:00:00.000Z", 5);
    expect(result).toEqual({ ok: true });
    const stored = await store.get("ticker-push");
    expect((stored?.definition as any).armed).toBe(true);
    expect((stored?.definition as any).intervalSeconds).toBe(5);
    expect((stored?.definition as any).triggerRequestedAt).toBe("2026-12-03T00:00:00.000Z");
  });

  it("requestTickerPushTrigger refuses a paused feed and writes no flag", async () => {
    const mockD1 = new MockD1Database();
    const store = d1Store(mockD1);
    await saveTickerPushRecord(
      store,
      { armed: false, paused: true },
      "2026-12-03T00:00:00.000Z",
      5,
    );
    const result = await requestTickerPushTrigger(store, "2026-12-03T00:01:00.000Z", 5);
    expect(result).toEqual({ ok: false, reason: "paused" });
    const stored = await store.get("ticker-push");
    expect((stored?.definition as any).triggerRequestedAt).toBeUndefined();
  });

  it("requestTickerPushTrigger sets the flag on an existing record, preserving the rest", async () => {
    const mockD1 = new MockD1Database();
    const store = d1Store(mockD1);
    await saveTickerPushRecord(
      store,
      { armed: true, intervalSeconds: 900, lastPushAt: "2026-12-03T00:00:00.000Z" },
      "2026-12-03T00:00:00.000Z",
      5,
    );
    const result = await requestTickerPushTrigger(store, "2026-12-03T00:01:00.000Z", 5);
    expect(result).toEqual({ ok: true });
    const stored = await store.get("ticker-push");
    expect((stored?.definition as any).triggerRequestedAt).toBe("2026-12-03T00:01:00.000Z");
    expect((stored?.definition as any).intervalSeconds).toBe(900);
    expect((stored?.definition as any).lastPushAt).toBe("2026-12-03T00:00:00.000Z");
  });

  it("a pending flag is consumed by the next subscribed cycle", async () => {
    const mockD1 = new MockD1Database();
    const store = d1Store(mockD1);
    await requestTickerPushTrigger(store, "2026-12-03T00:00:00.000Z", 5);
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, {
      AGENT_DB: mockD1,
      TICKER_PUSH_INTERVAL_S: "5",
    } as any);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    await vi.advanceTimersByTimeAsync(5050);
    const ticks = ws.parsed().filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    const stored = await store.get("ticker-push");
    expect((stored?.definition as any).triggerRequestedAt).toBeUndefined();
    expect(typeof (stored?.definition as any).lastPushAt).toBe("string");
    ws.close();
  });

  it("a pending flag is NOT consumed by an unsubscribed cycle", async () => {
    const mockD1 = new MockD1Database();
    const store = d1Store(mockD1);
    await requestTickerPushTrigger(store, "2026-12-03T00:00:00.000Z", 5);
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, {
      AGENT_DB: mockD1,
      TICKER_PUSH_INTERVAL_S: "5",
    } as any);
    await vi.advanceTimersByTimeAsync(5050);
    expect(ws.parsed().filter((f: any) => f.type === "ticks")).toHaveLength(0);
    const stored = await store.get("ticker-push");
    expect((stored?.definition as any).triggerRequestedAt).toBe("2026-12-03T00:00:00.000Z");
    expect((stored?.definition as any).lastPushAt).toBeUndefined();
    ws.close();
  });

  it("a pending flag survives a paused cycle and is honored after resume", async () => {
    const mockD1 = new MockD1Database();
    const store = d1Store(mockD1);
    await requestTickerPushTrigger(store, "2026-12-03T00:00:00.000Z", 5);
    await saveTickerPushRecord(
      store,
      { armed: false, paused: true },
      "2026-12-03T00:01:00.000Z",
      5,
    );
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, {
      AGENT_DB: mockD1,
      TICKER_PUSH_INTERVAL_S: "5",
    } as any);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    await vi.advanceTimersByTimeAsync(5050);
    expect(ws.parsed().filter((f: any) => f.type === "ticks")).toHaveLength(0);
    let stored = await store.get("ticker-push");
    expect((stored?.definition as any).triggerRequestedAt).toBe("2026-12-03T00:00:00.000Z");
    await saveTickerPushRecord(
      store,
      { armed: true, paused: false },
      "2026-12-03T00:02:00.000Z",
      5,
    );
    await vi.advanceTimersByTimeAsync(5050);
    const ticks = ws.parsed().filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    stored = await store.get("ticker-push");
    expect((stored?.definition as any).triggerRequestedAt).toBeUndefined();
    expect(typeof (stored?.definition as any).lastPushAt).toBe("string");
    ws.close();
  });

  it("arm and disarm stamps preserve a pending flag", async () => {
    const mockD1 = new MockD1Database();
    const store = d1Store(mockD1);
    await requestTickerPushTrigger(store, "2026-12-03T00:00:00.000Z", 5);
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, {
      AGENT_DB: mockD1,
      TICKER_PUSH_INTERVAL_S: "5",
    } as any);
    expect(((await store.get("ticker-push"))?.definition as any).triggerRequestedAt).toBe(
      "2026-12-03T00:00:00.000Z",
    );
    ws.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(((await store.get("ticker-push"))?.definition as any).triggerRequestedAt).toBe(
      "2026-12-03T00:00:00.000Z",
    );
  });
});

describe("4237 management refuses the live feed with coded errors", () => {
  const alarms: any = {
    list: async () => [],
    get: async () => undefined,
    cancel: async () => true,
    arm: async () => ({ id: "new-1", callback: "pushTicks" }),
  };

  async function storeWithTicker() {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save(tickerRecord());
    return store;
  }

  it("pause / resume name the kind instead of arming a foreign alarm", async () => {
    const store = await storeWithTicker();
    const paused = await pauseUnifiedSchedule({ store, alarms }, "ticker-push", "2026-11-12T15:00:00.000Z");
    expect(paused.ok).toBe(false);
    if (!paused.ok) {
      expect(paused.status).toBe(400);
      expect(paused.error).toContain("ticker-push");
    }
    const resumed = await resumeUnifiedSchedule({ store, alarms }, "ticker-push", "2026-11-12T15:00:00.000Z");
    expect(resumed.ok).toBe(false);
    if (!resumed.ok) {
      expect(resumed.status).toBe(400);
      expect(resumed.error).toContain("ticker-push");
    }
  });

  it("trigger / update name the kind (not the goal surface)", async () => {
    const store = await storeWithTicker();
    const triggered = await triggerUnifiedSchedule({ store, alarms }, "ticker-push", async () => {});
    expect(triggered.ok).toBe(false);
    if (!triggered.ok) {
      expect(triggered.status).toBe(400);
      expect(triggered.error).toContain("ticker-push");
      expect(triggered.error).not.toContain("Goal schedules");
    }
    const updated = await updateUnifiedSchedule({ store, alarms }, "ticker-push", { intervalSeconds: 60 }, Date.now());
    expect(updated.ok).toBe(false);
    if (!updated.ok) {
      expect(updated.status).toBe(400);
      expect(updated.error).toContain("ticker-push");
      expect(updated.error).not.toContain("Goal schedules");
    }
  });

  it("delete refuses the live feed record at the service level (#5891: the route pauses it instead)", async () => {
    const store = await storeWithTicker();
    const deleted = await deleteUnifiedSchedule({ store, alarms }, "ticker-push");
    expect(deleted.ok).toBe(false);
    if (!deleted.ok) {
      expect(deleted.status).toBe(400);
      expect(deleted.error).toContain("ticker-push");
      expect(deleted.error).toContain("cannot be deleted");
    }
    expect(await store.get("ticker-push")).toBeDefined();
  });
});

describe("4237 list route appends the ticker row (best-effort)", () => {
  let sql: MockSqlStorage;
  let ctx: any;
  let mockD1: MockD1Database;

  function fakeTickerNamespace(record: UnifiedScheduleRecord | null, throwing = false) {
    return {
      idFromName: (_name: string) => "ticker-id",
      get: (_id: unknown) => ({
        getTickerPushRecord: async () => {
          if (throwing) throw new Error("ticker DO unreachable");
          return record;
        },
      }),
    };
  }

  beforeEach(() => {
    sql = new MockSqlStorage();
    // Issue #6503 — the list route reads the D1 store only: bind a
    // MockD1Database as AGENT_DB (the step-7 fixture pattern), or
    // the fail-closed factory throws 500 on every list call. The
    // ticker binding rides alongside it where the test provides one.
    mockD1 = new MockD1Database();
    ctx = {
      env: { AGENT_DB: mockD1 },
      agentCtx: { storage: { sql } },
      audit: vi.fn(),
      listSchedules: async () => [],
      cancelSchedule: async () => true,
      getScheduleById: async () => undefined,
      schedule: async () => ({ id: "new-1", callback: "pushTicks" }),
      scheduleEvery: async () => ({ id: "new-1", callback: "pushTicks" }),
      getScreenerExecutionContext: async () => ({ userLogin: "venus", environment: "PROD" }),
      getOrm: () => ({}),
      creatableScheduleCallbacks: [],
      accountScopedScheduleCallbacks: new Set(),
      runScheduleCallback: async () => {},
    };
  });

  async function list() {
    const req = new Request("https://example.test/api/schedules", { method: "GET" });
    const res = await handleSchedulesRoutes(undefined, undefined, ctx, req, new URL(req.url), "/api/schedules", "sess");
    expect(res?.status).toBe(200);
    return (await res!.json()) as { schedules: Array<Record<string, unknown>> };
  }

  it("appends the ticker-push row with health when the ticker answers", async () => {
    const lastPushAt = new Date().toISOString();
    ctx.env = {
      AGENT_DB: mockD1,
      TICKER_AGENT: fakeTickerNamespace(
        tickerPushScheduleToRecord(
          { intervalSeconds: 3000, armed: true, lastPushAt },
          new Date(Date.now() - 1000).toISOString(),
        ),
      ),
    };
    const body = await list();
    const row = body.schedules.find((s) => s.id === "ticker-push");
    expect(row).toBeDefined();
    expect(row?.kind).toBe("ticker-push");
    expect(row?.callback).toBe("pushTicks");
    expect(row?.intervalSeconds).toBe(3000);
    expect(row?.lastPushAt).toBe(lastPushAt);
    expect(row?.health).toBe("healthy");
  });

  it("omits the row (list still 200) when the ticker RPC throws", async () => {
    ctx.env = { AGENT_DB: mockD1, TICKER_AGENT: fakeTickerNamespace(null, true) };
    const body = await list();
    expect(body.schedules.find((s) => s.id === "ticker-push")).toBeUndefined();
  });

  it("omits the row (list still 200) when no ticker binding exists", async () => {
    const body = await list();
    expect(body.schedules.find((s) => s.id === "ticker-push")).toBeUndefined();
  });
});

describe("4237 Schedules home renders the ticker row (source pins)", () => {
  it("the panel names the ticker row and shows its health (#4237, #4389)", () => {
    const panel = source("src/client/SchedulesPanel.tsx");
    expect(panel).toContain("Ticker push");
    expect(panel).toContain("Missed push");
    expect(panel).toContain('s.kind === "ticker-push"');
    // Issue #4389 supersedes the #4237 exception: the live feed now carries the
    // same five controls as every row, so the badge that stood in for them is gone.
    expect(panel).not.toContain("Live feed");
  });

  it("the client list item carries the ticker fields", () => {
    const jobsApi = source("src/client/jobsApi.ts");
    expect(jobsApi).toContain("lastPushAt");
    expect(jobsApi).toContain("health");
  });

  it("no per-push ledger rows: the ticker never writes through recordLedgerRun", () => {
    const ticker = source("src/agents/ticker-agent.ts");
    expect(ticker).not.toContain("recordLedgerRun");
  });
});
