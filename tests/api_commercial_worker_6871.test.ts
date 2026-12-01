import { describe, expect, it } from "vitest";
import {
  handleCommercialWorkerRoutes,
  isCommercialWorkerApiPath,
} from "../src/server/routes/commercialWorkerApi";
import { MockD1Database } from "./mock-d1";

describe("#6871 API Slice 4C: Commercial, Ads & Referrals Worker routes", () => {
  it("recognizes /api/categories, /api/revenue, /api/external-ads, /api/referrals, /api/ads paths", () => {
    expect(isCommercialWorkerApiPath("/api/categories")).toBe(true);
    expect(isCommercialWorkerApiPath("/api/revenue")).toBe(true);
    expect(isCommercialWorkerApiPath("/api/external-ads/impression")).toBe(true);
    expect(isCommercialWorkerApiPath("/api/referrals/click")).toBe(true);
    expect(isCommercialWorkerApiPath("/api/ads/banner-config")).toBe(true);
    expect(isCommercialWorkerApiPath("/api/other")).toBe(false);
  });

  it("returns 401 JSON without touching any Durable Object when unauthenticated", async () => {
    const req = new Request("https://example.com/api/categories", {
      method: "GET",
    });
    const res = await handleCommercialWorkerRoutes(
      req,
      // #7036: the auth path constructs the D1 membership store via
      // resolveApiCaller, which throws on an unbound AGENT_DB
      // (#6989) — bind a mock D1 (no DO is touched).
      { AGENT_DB: new MockD1Database() } as any,
      new URL(req.url),
      "/api/categories",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(401);
  });

  it("returns null for non-matching paths", async () => {
    const req = new Request("https://example.com/api/other", { method: "GET" });
    const res = await handleCommercialWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/other",
    );
    expect(res).toBeNull();
  });
});
