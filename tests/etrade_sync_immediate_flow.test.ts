import { describe, it, expect, vi } from "vitest";
import { makeFakeSessionStore } from "./fake-session-store";

vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
    },
  };
});
vi.mock("agents", () => {
  return { routeAgentRequest: async () => null, Agent: class MockAgent {} };
});
vi.mock("agents/mcp", () => {
  return { McpAgent: class MockMcpAgent {} };
});
vi.mock("agents/x402", () => {
  return { withX402: (cls: any) => cls };
});

import worker from "../src/server";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
import { createCommercialAdapter, ensureCommercialSchema } from "../src/data/createCommercialPorts";
import { createProfileAdapter } from "../src/data/createProfilePorts";
import { ensureUserProfileSchema } from "../src/data/d1ProfileAdapter";

/**
 * Issue #1149: RCA and fix "Connect E*Trade" and "Test & Sync API" flows.
 *
 * Verifies:
 * 1. Worker edge routing (/src/server.ts):
 *    Interactive broker, trading, options, and screener endpoints are NOT marked
 *    as x-async-eligible: 1 so they execute synchronously inline.
 * 2. Non-immediate generic background endpoints retain x-async-eligible: 1.
 * 3. Immediate regex pattern contract matches required paths.
 */
const LOGIN = "test-trader-1149";
const SESSION_ID = "11490000-1c2b-4e3f-8a5b-114900000001";

interface ForwardedCall {
  id: string;
  pathname: string;
  userLogin: string | null;
  asyncEligible: string | null;
}

async function makeEnv() {
  const forwarded: ForwardedCall[] = [];
  const { namespace: sessionStoreNs } = makeFakeSessionStore();
  // #6989: sessions live on D1 now — seed the fixed session id there
  // (the DO fake's session rows are never read) and bind AGENT_DB.
  const d1 = new MockD1Database();
  await seedD1Session(d1 as unknown as D1Database, SESSION_ID, { githubLogin: LOGIN, userLogin: LOGIN });
  // #6989: binding AGENT_DB also binds the commercial/profile D1
  // adapters the setup/profile routes read (pre-#6989 they were
  // null → 503). The fresh MockD1 has no tables, so ensure the
  // production migrations here, as a migrated D1 would have them.
  const commercial = createCommercialAdapter({ AGENT_DB: d1 as unknown as D1Database });
  if (commercial) await ensureCommercialSchema(commercial.db);
  const profile = createProfileAdapter({ AGENT_DB: d1 as unknown as D1Database });
  if (profile) await ensureUserProfileSchema(profile.db);
  const env: any = {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: sessionStoreNs,
    FEATURE_SCREENER: "1",
    FEATURE_OPTIONS_RESEARCH: "1",
    ORCHESTRATOR_AGENT: {
      idFromName: (name: string) => name,
      get: (id: string) => ({
        fetch: async (req: Request) => {
          forwarded.push({
            id,
            pathname: new URL(req.url).pathname,
            userLogin: req.headers.get("x-user-login"),
            asyncEligible: req.headers.get("x-async-eligible"),
          });
          return Response.json({ ok: true, forwardedTo: new URL(req.url).pathname });
        },
      }),
    },
  };
  return { env: env as Env, forwarded };
}

const req = (path: string, method = "GET", body?: unknown) =>
  new Request(`https://agent.test${path}`, {
    method,
    headers: {
      // Issue #7387: model a real same-origin browser — Origin +
      // Sec-Fetch-Site on mutations, no token header (retired).
      Cookie: `session_id=${SESSION_ID}`,
      Origin: "https://agent.openaimp.com",
      "Sec-Fetch-Site": "same-origin",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

describe("E*TRADE & Broker Immediate Sync Routing (#1149)", () => {
  it("GET /api/etrade/status is handled in Worker with zero DO forwards (#6883)", async () => {
    const { env, forwarded } = await makeEnv();
    const res = await worker.fetch(req("/api/etrade/status"), env);
    expect(res.status).toBe(200);
    expect(forwarded).toHaveLength(0);
  });

  it("GET /api/etrade/positions is handled in Worker with zero DO forwards (#6883)", async () => {
    const { env, forwarded } = await makeEnv();
    const res = await worker.fetch(req("/api/etrade/positions"), env);
    expect(res.status).toBe(200);
    expect(forwarded).toHaveLength(0);
  });

  it("POST /api/broker/etrade/environment is handled in Worker with zero DO forwards (#6858)", async () => {
    const { env, forwarded } = await makeEnv();
    const res = await worker.fetch(req("/api/broker/etrade/environment", "POST"), env);
    expect([200, 400, 500, 503]).toContain(res.status);
    expect(forwarded).toHaveLength(0);
  });

  it("GET /api/trading/options/chain is forwarded with immediate sync (no x-async-eligible)", async () => {
    const { env, forwarded } = await makeEnv();
    const res = await worker.fetch(req("/api/trading/options/chain"), env);
    expect(res.status).toBe(200);
    expect(forwarded).toHaveLength(1);
    expect(forwarded[0].pathname).toBe("/trading/options/chain");
    expect(forwarded[0].asyncEligible).toBeNull();
  });

  it("GET /api/screener/stocks returns 404 in Worker with zero DO forwards (#6858)", async () => {
    const { env, forwarded } = await makeEnv();
    const res = await worker.fetch(req("/api/screener/stocks"), env);
    expect(res.status).toBe(404);
    expect(forwarded).toHaveLength(0);
  });

  it("unmatched /api/* paths return 404 in Worker with zero DO forwards (#6858)", async () => {
    const { env, forwarded } = await makeEnv();
    const res = await worker.fetch(req("/api/custom/long-computation"), env);
    expect(res.status).toBe(404);
    expect(forwarded).toHaveLength(0);
  });

  it("orchestrator immediate regex matches interactive broker/trading/options routes, the opportunity-hunt seam (issue 6293), and the catalog seams (issue 6604)", () => {
    const isImmediateEndpoint = /(?:^|\/)(?:api\/)?(?:clear|reset|memory|audit|chat|chat-activity|screener|etrade\/options\/strategy|etrade|broker|trading|options|opportunity-hunt|catalog|research|workflow-runs|external-ads|categories|referrals|revenue|ads|platform|environment)(?:\/|$)/i;

    expect(isImmediateEndpoint.test("/etrade/status")).toBe(true);
    expect(isImmediateEndpoint.test("/etrade/positions")).toBe(true);
    expect(isImmediateEndpoint.test("/etrade/quote")).toBe(true);
    expect(isImmediateEndpoint.test("/etrade/accounts")).toBe(true);
    expect(isImmediateEndpoint.test("/broker/etrade/environment")).toBe(true);
    expect(isImmediateEndpoint.test("/trading/options/chain")).toBe(true);
    expect(isImmediateEndpoint.test("/screener/stocks")).toBe(true);
    expect(isImmediateEndpoint.test("/api/etrade/status")).toBe(true);
    expect(isImmediateEndpoint.test("/api/etrade/positions")).toBe(true);
    // Issue #6293 — the hunt seam is a seconds-long pure computation
    // the route runs synchronously; without this prefix every panel
    // Run was queued as an async job behind a 10-minute poll.
    expect(isImmediateEndpoint.test("/api/opportunity-hunt/run")).toBe(true);
    expect(isImmediateEndpoint.test("/opportunity-hunt/run")).toBe(true);
    // Issue #6604 — the catalog seams are seconds-fast D1 writes the
    // routes run synchronously; without this prefix the DO entry
    // queued every panel Load / create / PUT as an async job behind
    // a 10-minute poll, and the load hung with no result at all.
    expect(isImmediateEndpoint.test("/api/catalog/entries")).toBe(true);
    expect(isImmediateEndpoint.test("/catalog/entries")).toBe(true);
    expect(isImmediateEndpoint.test("/api/catalog/definitions")).toBe(true);
    expect(isImmediateEndpoint.test("/catalog/definitions")).toBe(true);

    // Should NOT match arbitrary un-exempted endpoints
    expect(isImmediateEndpoint.test("/custom/long-computation")).toBe(false);
    expect(isImmediateEndpoint.test("/reports/analytics")).toBe(false);
  });

  it("POST /api/tenant/settings/auto-refresh is handled in Worker with zero DO forwards (#6858)", async () => {
    const { env, forwarded } = await makeEnv();
    const res = await worker.fetch(req("/api/tenant/settings/auto-refresh", "POST"), env);
    expect([200, 400, 503]).toContain(res.status);
    expect(forwarded).toHaveLength(0);
  });

  it("POST /api/platform/accounts/setup and /profile execute directly in Worker without DO forwarding (#6855, #3309)", async () => {
    const { env, forwarded } = await makeEnv();
    const resSetup = await worker.fetch(req("/api/platform/accounts/setup", "POST"), env);
    expect([200, 503]).toContain(resSetup.status);
    const resProfile = await worker.fetch(
      // #6989: the profile save requires an idempotency key (400
      // without one). Pre-#6989 the profile adapter was null with
      // AGENT_DB unbound, so the empty-body call 503'd before the
      // key check; with AGENT_DB bound the route is genuinely
      // reached, so the call carries a key (no profile fields → the
      // noop-read path, 200). Assertions unchanged.
      req("/api/platform/accounts/profile", "POST", { idempotencyKey: "etrade-1149-profile" }),
      env,
    );
    expect([200, 503]).toContain(resProfile.status);
    expect(forwarded).toHaveLength(0);
  });

  it("POST /api/environment/switch is handled in Worker with zero DO forwards (#6858)", async () => {
    const { env, forwarded } = await makeEnv();
    const res = await worker.fetch(req("/api/environment/switch", "POST"), env);
    expect([200, 400, 500, 503]).toContain(res.status);
    expect(forwarded).toHaveLength(0);
  });
});
