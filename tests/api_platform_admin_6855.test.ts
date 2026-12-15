import { describe, expect, it } from "vitest";
import {
  handlePlatformAdminWorkerRoutes,
  isPlatformAdminWorkerApiPath,
} from "../src/server/routes/platformAdminApi";
import {
  platformPath,
  platformPathParams,
} from "../src/data/platformUrlCatalog";

describe("#6855 API Slice 2: Platform, Admin & Ops Worker routes", () => {
  it("recognizes all Platform/Admin/Ops API paths, derived from the catalog", () => {
    // Every route in the platform URL catalog must be routed by the Worker
    // platform-admin router. The paths are derived from platformPath /
    // platformPathParams so this list cannot drift from the client again
    // (#6978: this test used to pin "/api/platform/users", "/api/platform/tenants"
    // and "/api/platform/channels" — slash spellings no client calls — which
    // matched the "/api/platform/" prefix by accident while the real dash
    // paths (/api/admin/platform-users/*, /api/platform-tenants*,
    // /api/platform-channels/*) 404'd in core.ts).
    const catalogPaths = [
      // Accounts / onboarding / profile (Group E) — under /api/platform/.
      platformPath("accountSelf"),
      platformPath("accountSetup"),
      platformPath("accountLookup"),
      platformPath("onboardingState"),
      platformPath("accountProfile"),
      // Tenants (Group F) — /platform-tenants*.
      platformPath("tenants"),
      platformPathParams("tenantDetail", { tenantId: "tenant-1" }),
      platformPathParams("tenantSettings", { tenantId: "tenant-1" }),
      // Channels (Group G) — /platform-channels/*.
      platformPathParams("channelRead", { tenantId: "tenant-1" }),
      platformPathParams("channelPatch", { tenantId: "tenant-1" }),
      platformPathParams("channelSlackChannel", { tenantId: "tenant-1" }),
      platformPathParams("channelWebhookUrl", { tenantId: "tenant-1" }),
      // Users (Group H) — /admin/platform-users/*.
      platformPath("userMe"),
      platformPath("userLookup"),
    ];
    // Non-catalog Worker routes, still matched by their prefixes.
    const otherPaths = [
      "/api/v2/sec/admin/service-user/tokens",
      "/api/admin/tenants",
      "/api/queues/resolve",
      "/api/v2/sec/iaaa/delegations",
      "/api/maintenance/kv-wipe",
      "/api/data-lifecycle/clean-state",
      "/api/ops/dlq/records",
      "/api/broker/account-binding",
    ];
    for (const p of [...catalogPaths, ...otherPaths]) {
      expect(isPlatformAdminWorkerApiPath(p), p).toBe(true);
    }
    expect(isPlatformAdminWorkerApiPath("/api/opportunity-hunt/run")).toBe(false);
    expect(isPlatformAdminWorkerApiPath("/api/unknown")).toBe(false);
  });

  it("#6978 regression: the Users page path is routed, not a 404", () => {
    // The IAAA Admin Users page calls platformPath("userMe"); before #6978
    // that path fell through to core.ts's 404 because no prefix matched it.
    const userMe = platformPath("userMe");
    expect(userMe).toBe("/api/admin/platform-users/me");
    expect(isPlatformAdminWorkerApiPath(userMe)).toBe(true);
    expect(isPlatformAdminWorkerApiPath(platformPath("userLookup"))).toBe(true);
    expect(isPlatformAdminWorkerApiPath(platformPath("tenants"))).toBe(true);
    expect(
      isPlatformAdminWorkerApiPath(
        platformPathParams("channelRead", { tenantId: "tenant-1" }),
      ),
    ).toBe(true);
  });

  it("returns 401 JSON without touching any Durable Object when unauthenticated", async () => {
    const req = new Request("https://example.com/api/admin/platform-users/me", {
      method: "GET",
    });
    const res = await handlePlatformAdminWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/admin/platform-users/me",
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
