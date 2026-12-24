/**
 * Issue #4352 (parent #4348, epic #4329) — the ticker push is schedulable.
 *
 * Owner ask: "Ticker push must be schedulable just like any other job." The
 * feed is a live record in the D1 unified store (#6503), so the slice makes
 * its THREE facts — paused, cadence, armed — real: the agent writes the
 * record, the Worker's handler reads it every cycle, the route reaches the
 * agent by id, and the row offers the controls.
 *
 * Pins:
 *  - 4352-P01 pause is recorded; a paused feed is never re-armed by a start,
 *    a connection, or a push.
 *  - 4352-P02 resume clears the pause and the feed pushes again.
 *  - 4352-P03 the cadence is an operator fact: a set interval is recorded,
 *    and a value below the floor is refused by name.
 *  - 4352-P04 the record carries the pause (state paused) and its definition
 *    keeps the cadence and the pause across later writes.
 *  - 4352-P05 the route reaches the feed by its record id; deleting a live
 *    feed stops it (#4389 made Delete one of the five controls).
 *  - 4352-P06 the row offers the same button set as every other row (issue
 *    #4389 finished the parity: Edit · Details · Trigger Now · Pause/Resume ·
 *    Delete) and keeps its health badge.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import {
  TICKER_PUSH_MIN_INTERVAL_SECONDS,
  pauseTickerPush,
  readTickerPushRecord,
  resumeTickerPush,
  setTickerPushInterval,
  tickerPushRecordStore,
} from "../src/services/unifiedScheduleManagement";
import { resolveTickerPushIntervalSeconds } from "../src/agents/tickerAgentName";
import {
  TICKER_PUSH_RECORD_ID,
  tickerPushScheduleToRecord,
} from "../src/services/unifiedScheduleManagement";
import {
  handleMarketQuotesWebSocket,
  liveMarketCache,
} from "../src/services/marketStream";
import { MockD1Database } from "./mock-d1";

function source(rel: string): string {
  return readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
}

/** Mock WebSocket implementation for unit testing (same shape as tests/market_stream.test.ts). */
class MockDuplexWebSocket {
  listeners: Record<string, ((event: any) => void)[]> = {};
  sent: string[] = [];

  addEventListener(event: string, cb: (e: any) => void) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(cb);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close(code?: number, reason?: string) {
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
 * #8143 — D1-direct control (retired TickerAgent RPC shape). Without
 * a bound MockD1Database the store is null and writes no-op.
 */
/** #8143 — D1-direct ticker-push control (retired TickerAgent RPC shape). */
function bareAgent(mockD1?: MockD1Database): { agent: any } {
  const store = tickerPushRecordStore(mockD1 ? ({ AGENT_DB: mockD1 } as never) : undefined);
  const now = () => new Date().toISOString();
  const fallback = () => resolveTickerPushIntervalSeconds(undefined);
  return { agent: {
    getTickerPushRecord: () => readTickerPushRecord(store),
    pauseTickerPush: () => pauseTickerPush(store, now(), fallback()),
    resumeTickerPush: () => resumeTickerPush(store, now(), fallback()),
    setTickerPushInterval: (s: number) => setTickerPushInterval(store, s, now(), fallback()),
  } };
}


/** Handler-level timer setup for the P01/P02 push assertions. */
function useHandlerTimers() {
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
}

describe("4352-P01 pause is recorded and survives a start", () => {
  useHandlerTimers();

  it("records the pause, and no start / connection / push re-arms it", async () => {
    const mockD1 = new MockD1Database();
    const { agent } = bareAgent(mockD1);
    await agent.pauseTickerPush();
    const record = await agent.getTickerPushRecord();
    expect(record?.state).toBe("paused");
    expect(record?.definition.paused).toBe(true);
    expect(record?.definition.armed).toBe(false);

    // #8143 — no agent start exists anymore; the pause simply wins.
    expect((await agent.getTickerPushRecord())?.state).toBe("paused");

    // A connection does not re-arm a paused feed either: the handler
    // skips the arm stamp while paused and its cycles push nothing.
    // The record carries the file-default 3000s cadence (pause /
    // resume preserve it), so the cycle fires at 3000s — advance
    // past it so the test proves a paused cycle ran and sent nothing,
    // not merely that no cycle ran yet.
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, {
      AGENT_DB: mockD1,
      TICKER_PUSH_INTERVAL_S: "5",
    } as any);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    await vi.advanceTimersByTimeAsync(3000 * 1000 + 50);
    expect(ws.parsed().filter((f: any) => f.type === "ticks")).toHaveLength(0);
    expect((await agent.getTickerPushRecord())?.state).toBe("paused");
    expect((await agent.getTickerPushRecord())?.definition.lastPushAt).toBeUndefined();
    ws.close();
  });
});

describe("4352-P02 resume arms again", () => {
  useHandlerTimers();

  it("clears the pause and the feed pushes again", async () => {
    const mockD1 = new MockD1Database();
    const { agent } = bareAgent(mockD1);
    await agent.pauseTickerPush();
    await agent.resumeTickerPush();
    const record = await agent.getTickerPushRecord();
    expect(record?.state).toBe("active");
    expect(record?.definition.paused).toBe(false);
    expect(record?.definition.armed).toBe(true);

    // The resumed feed pushes on the next cycle. The record carries
    // the file-default 3000s cadence (pause / resume preserve it),
    // so the cycle fires at 3000s.
    const ws = new MockDuplexWebSocket();
    await handleMarketQuotesWebSocket(ws as any, {
      AGENT_DB: mockD1,
      TICKER_PUSH_INTERVAL_S: "5",
    } as any);
    await ws.emitClientMessage({ type: "subscribe", symbols: ["NVDA"] });
    await vi.advanceTimersByTimeAsync(3000 * 1000 + 50);
    const ticks = ws.parsed().filter((f: any) => f.type === "ticks");
    expect(ticks.length).toBeGreaterThanOrEqual(1);
    expect(ticks[0].ticks.map((q: any) => q.symbol)).toEqual(["NVDA"]);
    ws.close();
  });
});

describe("4352-P03 the cadence is an operator fact", () => {
  it("records the interval the operator sets", async () => {
    const { agent } = bareAgent(new MockD1Database());
    const applied = await agent.setTickerPushInterval(900);
    expect(applied).toEqual({ ok: true, intervalSeconds: 900 });
    expect((await agent.getTickerPushRecord())?.definition.intervalSeconds).toBe(900);
  });

  it("refuses a cadence below the floor, by name", async () => {
    const { agent } = bareAgent();
    await expect(agent.setTickerPushInterval(TICKER_PUSH_MIN_INTERVAL_SECONDS - 1)).rejects.toThrow(
      /at least 5 seconds/,
    );
    await expect(agent.setTickerPushInterval(Number.NaN)).rejects.toThrow(/at least 5 seconds/);
  });
});

describe("4352-P04 the record carries both facts", () => {
  it("state and definition agree, and a later write keeps them", () => {
    const first = tickerPushScheduleToRecord(
      { intervalSeconds: 900, armed: false, paused: true },
      "2026-11-13T12:00:00.000Z",
    );
    expect(first.state).toBe("paused");
    expect(first.definition.paused).toBe(true);
    const later = tickerPushScheduleToRecord(
      { intervalSeconds: 900, armed: true, lastPushAt: "2026-11-13T12:05:00.000Z" },
      "2026-11-13T12:05:00.000Z",
      first,
    );
    // A push never clears a pause on its own; only a resume does.
    expect(later.state).toBe("paused");
    expect(later.definition.paused).toBe(true);
    expect(later.definition.intervalSeconds).toBe(900);
  });
});

describe("4352-P05 the route reaches the feed by id", () => {
  const route = source("src/supra/supratik/doors/schedulesHandler.ts");

  it("branches pause / resume / cadence on the feed's record id", () => {
    expect(route).toContain("scheduleId === TICKER_PUSH_RECORD_ID");
    expect(route).toContain("pauseTickerPush()");
    expect(route).toContain("resumeTickerPush()");
    expect(route).toContain("setTickerPushInterval(seconds)");
    expect(route).toContain("TICKER_PUSH_RECORD_ID");
  });

  it("deleting a live feed stops it (the row's dialog says so)", () => {
    // Issue #4389 — Delete is every row's control; on a feed it is the only
    // destructive thing there is: cancel the push.
    expect(route).toContain("await tickerPushControl.pauseTickerPush();");
    expect(route).toContain("return Response.json({ scheduleId, cancelled: true });");
  });
});

describe("4352-P06 the row offers the controls", () => {
  const panel = source("src/client/SchedulesPanel.tsx");

  it("offers the one button set, and keeps the health badge", () => {
    // Issue #4389 — one action cell for every schedule kind. Issue
    // #6503 step 14 — the feed is a card of its own, not a schedule
    // row: its controls live in the feed card, the schedule cell
    // keeps the one button set for schedule rows.
    const actions = panel.slice(panel.indexOf('key: "actions"'));
    for (const label of ["Edit", "Details", "Trigger Now", "Delete"]) {
      expect(actions).toMatch(new RegExp(`>\\s*${label}\\s*<`));
    }
    expect(actions).toContain('{s.paused ? "Resume" : "Pause"}');
    // Issue #6503 step 14 — the feed is a card of its own now, not a
    // schedule row: the health badge lives in the feed card.
    const feedCard = panel.slice(panel.indexOf("ticker-feed-card"));
    expect(feedCard).toContain("Missed push");
  });

  it("the feed's id is the record id the route branches on", () => {
    expect(TICKER_PUSH_RECORD_ID).toBe("ticker-push");
  });
});
