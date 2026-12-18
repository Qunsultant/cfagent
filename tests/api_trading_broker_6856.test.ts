import { describe, expect, it } from "vitest";
import {
  handleTradingBrokerWorkerRoutes,
  isTradingBrokerWorkerApiPath,
} from "../src/server/routes/tradingBrokerApi";
import { MockD1Database } from "./mock-d1";

describe("#6856 API Slice 3: Trading, Broker & Options Worker routes", () => {
  it("recognizes Trading, Broker & Options API prefixes", () => {
    const expected = [
      "/api/broker/gate",
      "/api/broker/options/chains",
      "/api/broker/accounts",
      "/api/v2/broker/positions",
      "/api/broker/status",
      "/api/broker/quote",
      "/api/broker/alerts",
      "/api/broker/activities",
      "/api/broker/transactions",
      "/api/broker/watchlists",
      "/api/broker/portfolio-risk",
      "/api/broker/connect/alpaca",
      "/api/broker/disconnect/alpaca",
      "/api/trading/alpaca/account",
      "/api/market-data/alpaca/quote",
    ];
    for (const p of expected) {
      expect(isTradingBrokerWorkerApiPath(p), p).toBe(true);
    }
    expect(isTradingBrokerWorkerApiPath("/api/platform/users")).toBe(false);
  });

  it("returns 401 JSON without touching any Durable Object when unauthenticated", async () => {
    const req = new Request("https://example.com/api/broker/accounts", {
      method: "GET",
    });
    // #7036: the auth path constructs the D1 membership store via
    // resolveApiCaller, which throws on an unbound AGENT_DB
    // (#6989) — bind a mock D1 (no DO is touched).
    const res = await handleTradingBrokerWorkerRoutes(
      req,
      { AGENT_DB: new MockD1Database() } as any,
      new URL(req.url),
      "/api/broker/accounts",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(401);
  });

  it("returns null for non-matching paths", async () => {
    const req = new Request("https://example.com/api/other", { method: "GET" });
    const res = await handleTradingBrokerWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/other",
    );
    expect(res).toBeNull();
  });
});
