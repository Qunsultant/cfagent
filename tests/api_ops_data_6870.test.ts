import { describe, expect, it } from "vitest";
import {
  handleOpsDataWorkerRoutes,
  isOpsDataWorkerApiPath,
} from "../src/server/routes/opsDataApi";
import { MockD1Database } from "./mock-d1";

describe("#6870 API Slice 4B: Broker Limits & Data Providers Worker routes", () => {
  it("recognizes /api/broker/limits and /api/data-providers* paths (catalog moved to v2 routes in #7558)", () => {
    expect(isOpsDataWorkerApiPath("/api/catalog/entries")).toBe(false);
    expect(isOpsDataWorkerApiPath("/api/broker/limits")).toBe(true);
    expect(isOpsDataWorkerApiPath("/api/data-providers")).toBe(true);
    expect(isOpsDataWorkerApiPath("/api/data-providers/etrade/feed")).toBe(true);
    expect(isOpsDataWorkerApiPath("/api/other")).toBe(false);
  });

  it("returns 401 JSON without touching any Durable Object when unauthenticated", async () => {
    const req = new Request("https://example.com/api/data-providers", {
      method: "GET",
    });
    const res = await handleOpsDataWorkerRoutes(
      req,
      // #7036: the auth path constructs the D1 membership store via
      // resolveApiCaller, which throws on an unbound AGENT_DB
      // (#6989) — bind a mock D1 (no DO is touched).
      { AGENT_DB: new MockD1Database() } as any,
      new URL(req.url),
      "/api/data-providers",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(401);
  });

  it("returns null for non-matching paths", async () => {
    const req = new Request("https://example.com/api/other", { method: "GET" });
    const res = await handleOpsDataWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/other",
    );
    expect(res).toBeNull();
  });
});
