/** @vitest-environment node */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  TICKER_PUSH_INTERVAL_SECONDS,
  resolveTickerPushIntervalSeconds,
} from "../src/agents/tickerAgentName";
import {
  handleMarketQuotesWebSocket,
  liveMarketCache,
} from "../src/services/marketStream";
import { MockD1Database } from "./mock-d1";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";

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
 * Issue #6935 slice 2 — the idle discipline moved out of the agent
 * into `handleMarketQuotesWebSocket` (the single implementation): the
 * timer starts on connect, a cycle with zero subscriptions is a
 * no-op before any D1 read, and close clears the timer and stamps
 * the record disarmed. The SDK schedule (`scheduleEvery` /
 * `cancelSchedule` / `listSchedules`) is gone, so the arm / cancel
 * assertions below are record + frame assertions, not scheduler
 * assertions. The interval still resolves from
 * TICKER_PUSH_INTERVAL_S (file default 3000, explicit env var wins);
 * these tests set it to 5s explicitly, as the agent tests did.
 */
function handlerEnv(mockD1: MockD1Database, intervalS = "5"): any {
  return { AGENT_DB: mockD1, TICKER_PUSH_INTERVAL_S: intervalS };
}

async function d1TickerRecord(mockD1: MockD1Database) {
  const store = createD1UnifiedSchedulePorts({ d1: mockD1 as never }).unifiedSchedules;
  return store.get("ticker-push");
}

describe("Market quotes idle discipline (Issue #2443, #6935 slice 2)", () => {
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

  it("connect arms the timer and stamps the record; close clears it and stamps disarmed", async () => {
    const mockD1 = new MockD1Database();
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, handlerEnv(mockD1));
    const armed = await d1TickerRecord(mockD1);
    expect(armed?.kind).toBe("ticker-push");
    expect((armed?.definition as any).armed).toBe(true);
    expect((armed?.definition as any).intervalSeconds).toBe(5);
    ws.close();
    // The disarm stamp is fire-and-forget from cleanup: flush it.
    await vi.advanceTimersByTimeAsync(0);
    const disarmed = await d1TickerRecord(mockD1);
    expect((disarmed?.definition as any).armed).toBe(false);
  });

  it("a cycle with zero subscriptions sends nothing and stamps nothing", async () => {
    const mockD1 = new MockD1Database();
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, handlerEnv(mockD1));
    await vi.advanceTimersByTimeAsync(5050);
    expect(ws.parsed().filter((f: any) => f.type === "ticks")).toHaveLength(0);
    const record = await d1TickerRecord(mockD1);
    expect((record?.definition as any).armed).toBe(true);
    expect((record?.definition as any).lastPushAt).toBeUndefined();
    ws.close();
  });

  it("re-arm on reconnect after idle-cancel", async () => {
    const mockD1 = new MockD1Database();
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, handlerEnv(mockD1));
    ws.close();
    await vi.advanceTimersByTimeAsync(0);
    expect((await d1TickerRecord(mockD1))?.definition.armed).toBe(false);
    const ws2 = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws2 as any, handlerEnv(mockD1));
    expect((await d1TickerRecord(mockD1))?.definition.armed).toBe(true);
    ws2.close();
  });

  it("a cycle with subscriptions pushes and stamps lastPushAt", async () => {
    const mockD1 = new MockD1Database();
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, handlerEnv(mockD1));
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    await vi.advanceTimersByTimeAsync(5050);
    const ticks = ws.parsed().filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    expect(ticks[0].ticks.map((q: any) => q.symbol)).toEqual(["NVDA"]);
    const record = await d1TickerRecord(mockD1);
    expect(typeof (record?.definition as any).lastPushAt).toBe("string");
    expect((record?.definition as any).armed).toBe(true);
    ws.close();
  });

  it("subscribe does not itself arm (the timer starts on connect, per #2443)", async () => {
    const mockD1 = new MockD1Database();
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, handlerEnv(mockD1));
    // One full interval with no subscriptions: no frames at all.
    await vi.advanceTimersByTimeAsync(5050);
    expect(ws.parsed().filter((f: any) => f.type === "ticks")).toHaveLength(0);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    await vi.advanceTimersByTimeAsync(5050);
    const ticks = ws.parsed().filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    ws.close();
  });

  it("resolves the interval from TICKER_PUSH_INTERVAL_S, defaulting to the file value", () => {
    // Phase 3 (#6550): TICKER_PUSH_INTERVAL_S lives in
    // environment.config.json (3000 in production — the moved
    // wrangler value, verbatim), so an absent or unparseable value
    // now resolves the file value, not the 5s code default. An
    // explicit valid env var still wins.
    expect(resolveTickerPushIntervalSeconds({})).toBe(3000);
    expect(resolveTickerPushIntervalSeconds(undefined)).toBe(3000);
    expect(resolveTickerPushIntervalSeconds({ TICKER_PUSH_INTERVAL_S: "12" })).toBe(12);
    expect(resolveTickerPushIntervalSeconds({ TICKER_PUSH_INTERVAL_S: "abc" })).toBe(3000);
    expect(resolveTickerPushIntervalSeconds({ TICKER_PUSH_INTERVAL_S: "0" })).toBe(3000);
    expect(resolveTickerPushIntervalSeconds({ TICKER_PUSH_INTERVAL_S: "-3" })).toBe(3000);
  });

  it("connect arms with the externalized interval", async () => {
    const mockD1 = new MockD1Database();
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, handlerEnv(mockD1, "12"));
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    // 5s in, the 12s chain has not fired yet.
    await vi.advanceTimersByTimeAsync(5000);
    expect(ws.parsed().filter((f: any) => f.type === "ticks")).toHaveLength(0);
    // At 12s it fires.
    await vi.advanceTimersByTimeAsync(7000);
    const ticks = ws.parsed().filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    expect(ticks[0].ticks.map((q: any) => q.symbol)).toEqual(["NVDA"]);
    ws.close();
  });

  it("the 5s code default is the no-env fallback, not the resolved interval", () => {
    // The handler's pin-test path (no env at all) keeps the
    // pre-existing 5s cadence; resolveTickerPushIntervalSeconds
    // returns the file default (3000) for an empty env.
    expect(TICKER_PUSH_INTERVAL_SECONDS).toBe(5);
    expect(resolveTickerPushIntervalSeconds({})).toBe(3000);
  });
});
