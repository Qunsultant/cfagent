import { describe, expect, it } from "vitest";
import {
  handleTradingBrokerWorkerRoutes,
  isTradingBrokerWorkerApiPath,
} from "../src/server/routes/tradingBrokerApi";

describe("#6856 API Slice 3: Trading, Broker & Options Worker routes", () => {
  it("recognizes Trading, Broker & Options API prefixes", () => {
    const expected = [
      "/api/broker/gate",
      "/api/broker/options/chains",
      "/api/broker/accounts",
      "/api/broker/positions",
      "/api/broker/status",
      "/api/broker/quote",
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
    const res = await handleTradingBrokerWorkerRoutes(
      req,
      {} as any,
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
