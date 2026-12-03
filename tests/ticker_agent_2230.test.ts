/** @vitest-environment node */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { TickerAgent } from "../src/agents/ticker-agent";
import {
  handleMarketQuotesWebSocket,
  liveMarketCache,
} from "../src/services/marketStream";
import { MockD1Database } from "./mock-d1";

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
 * Instantiate the agent without a Durable Object runtime: the record
 * RPCs under test touch only the D1 store through the shared helpers —
 * never ctx, never a schedule.
 *
 * Issue #6935 slice 2 — the WS loop moved out of the agent into
 * `handleMarketQuotesWebSocket` (the single implementation). The
 * subscribe / unsubscribe / ping / tick tests below drive the handler
 * directly; the agent keeps only the ticker-push record RPCs.
 */
function bareAgent(mockD1?: MockD1Database): any {
  const agent = Object.create(TickerAgent.prototype);
  agent.env = mockD1 ? { AGENT_DB: mockD1 } : {};
  return agent;
}

describe("Market quotes WebSocket, single implementation (Issue #2230, #6935 slice 2)", () => {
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

  it("answers subscribe with a snapshot and records the symbols", async () => {
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["nvda", "MSFT"] });
    const frames = ws.parsed();
    expect(frames.length).toBe(1);
    expect(frames[0].type).toBe("snapshot");
    expect(frames[0].quotes.map((q: any) => q.symbol)).toEqual(["NVDA"]);
    expect(frames[0].unavailable).toEqual(["MSFT"]);
    ws.close();
  });

  it("drops symbols on unsubscribe", async () => {
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA", "AAPL"] });
    await ws.emitClientMessage({ type: "unsubscribe", symbols: ["NVDA"] });
    await vi.advanceTimersByTimeAsync(5050);
    const ticks = ws.parsed().filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    expect(ticks[0].ticks.map((q: any) => q.symbol)).toEqual([]);
    ws.close();
  });

  it("answers ping with pong and malformed frames with error", async () => {
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any);
    await ws.emitClientMessage({ type: "ping" });
    await ws.emitClientMessage("{not json");
    const frames = ws.parsed();
    expect(frames[0].type).toBe("pong");
    expect(typeof frames[0].timestamp).toBe("number");
    expect(frames[1].type).toBe("error");
    ws.close();
  });

  it("pushes cached-first ticks per connection, filtered to its symbols", async () => {
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    const before = ws.sent.length;
    await vi.advanceTimersByTimeAsync(5050);
    const ticks = ws
      .parsed()
      .slice(before)
      .filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    expect(ticks[0].ticks.map((q: any) => q.symbol)).toEqual(["NVDA"]);
    ws.close();
  });
});

describe("TickerAgent record RPCs (Issue #2230, #6935 slice 2)", () => {
  it("onStart is an explicit no-op: no turns, no schedule to reconcile", async () => {
    const agent = bareAgent(new MockD1Database());
    await expect(agent.onStart()).resolves.toBeUndefined();
    // The no-op writes nothing: no record appears.
    expect(await agent.getTickerPushRecord()).toBeNull();
  });

  it("pause / resume / cadence write the one D1 record", async () => {
    const mockD1 = new MockD1Database();
    const agent = bareAgent(mockD1);
    expect(await agent.getTickerPushRecord()).toBeNull();
    await agent.pauseTickerPush();
    const paused = await agent.getTickerPushRecord();
    expect(paused?.state).toBe("paused");
    expect(paused?.definition.paused).toBe(true);
    expect(paused?.definition.armed).toBe(false);
    await agent.resumeTickerPush();
    const resumed = await agent.getTickerPushRecord();
    expect(resumed?.state).toBe("active");
    expect(resumed?.definition.paused).toBe(false);
    expect(resumed?.definition.armed).toBe(true);
    const applied = await agent.setTickerPushInterval(900);
    expect(applied).toEqual({ ok: true, intervalSeconds: 900 });
    expect((await agent.getTickerPushRecord())?.definition.intervalSeconds).toBe(900);
  });

  it("with no store the RPCs no-op best-effort (test doubles)", async () => {
    const agent = bareAgent();
    await expect(agent.pauseTickerPush()).resolves.toEqual({ ok: true });
    await expect(agent.resumeTickerPush()).resolves.toEqual({ ok: true });
    await expect(agent.getTickerPushRecord()).resolves.toBeNull();
  });
});
