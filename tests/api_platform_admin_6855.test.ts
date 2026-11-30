import { describe, expect, it } from "vitest";
import {
  handlePlatformAdminWorkerRoutes,
  isPlatformAdminWorkerApiPath,
} from "../src/server/routes/platformAdminApi";

describe("#6855 API Slice 2: Platform, Admin & Ops Worker routes", () => {
  it("recognizes all 12 Platform/Admin/Ops API prefixes", () => {
    const expected = [
      "/api/platform/users",
      "/api/platform/tenants",
      "/api/platform/accounts",
      "/api/platform/channels",
      "/api/admin/service-user/tokens",
      "/api/admin/tenants",
      "/api/queues/resolve",
      "/api/iaaa/delegations",
      "/api/maintenance/kv-wipe",
      "/api/data-lifecycle/clean-state",
      "/api/ops/dlq/records",
      "/api/broker/account-binding",
    ];
    for (const p of expected) {
      expect(isPlatformAdminWorkerApiPath(p), p).toBe(true);
    }
    expect(isPlatformAdminWorkerApiPath("/api/opportunity-hunt/run")).toBe(false);
    expect(isPlatformAdminWorkerApiPath("/api/unknown")).toBe(false);
  });

  it("returns 401 JSON without touching any Durable Object when unauthenticated", async () => {
    const req = new Request("https://example.com/api/platform/users", {
      method: "GET",
    });
    const res = await handlePlatformAdminWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/platform/users",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(401);
  });

  it("returns null for non-matching paths so other routers can handle them", async () => {
    const req = new Request("https://example.com/api/other", { method: "GET" });
    const res = await handlePlatformAdminWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/other",
    );
    expect(res).toBeNull();
  });
});
