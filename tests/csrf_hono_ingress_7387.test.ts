// @vitest-environment node
/**
 * Issue #7387 — ONE CSRF mechanism: Hono's built-in `csrf` middleware,
 * applied once at the Worker ingress (the front door) to every
 * cookie-authenticated mutation.
 *
 * TDD Red-first: the custom #3113 double-submit gate is still in place
 * at the time this file is written, so the new-contract cases below
 * fail until the gate is retired onto the framework middleware.
 *
 * The framework contract (hono/csrf 4.13.19, read from the installed
 * source) differs from the retired token contract in one honest way:
 * the middleware checks ONLY CORS-simple content types
 * (application/x-www-form-urlencoded, multipart/form-data, text/plain,
 * text/ping; a missing content-type counts as text/plain).
 * `application/json` mutations are NOT checked by the middleware —
 * browser protection for those rides on the CORS preflight. The
 * negative case below therefore uses a FORM post (the shape a
 * cross-site browser request can actually send without a preflight),
 * and the same-origin JSON case proves a token-less JSON mutation
 * passes.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeFakeSessionStore } from "./fake-session-store";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";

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
  return { withX402: (cls: any) => cls } as any;
});

import worker from "../src/server";
import type { Env } from "../src/types";

const NOW = () => Date.now();
const HOUR = 60 * 60 * 1000;

const APP_ORIGIN = "https://agent.openaimp.com";
const EVIL_ORIGIN = "https://evil.example";

async function makeEnv() {
  const { namespace, seed } = makeFakeSessionStore();
  const d1 = new MockD1Database();
  const env: any = {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: namespace,
    IAAA_WIRING_ENABLED: "1",
    SERVICE_API_TOKEN: "test-service-token",
    SERVICE_API_TOKEN_USER: "alice",
  };
  return { env: env as Env, seed, d1 };
}

async function seedWired(
  d1: MockD1Database,
  id: string,
  login: string,
  internalUserId: string,
) {
  const now = NOW();
  await seedD1Session(d1 as unknown as D1Database, id, {
    githubLogin: login,
    githubAvatar: "",
    githubName: login,
    userLogin: login,
    createdAt: now - HOUR,
    firstCreatedAt: now - HOUR,
    internalUserId,
    providerIssuer: "https://github.com",
    providerSubject: "42",
    authTimeMs: now - 60_000,
    lastActivityMs: now - 60_000,
    sessionVersion: 1,
  });
}

const req = (
  path: string,
  opts: {
    method?: string;
    cookie?: string;
    origin?: string;
    secFetchSite?: string;
    contentType?: string;
    bearer?: string;
    body?: unknown;
  } = {},
) => {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers["Cookie"] = `session_id=${opts.cookie}`;
  if (opts.origin) headers["Origin"] = opts.origin;
  if (opts.secFetchSite) headers["Sec-Fetch-Site"] = opts.secFetchSite;
  if (opts.contentType) headers["Content-Type"] = opts.contentType;
  if (opts.bearer) headers["Authorization"] = `Bearer ${opts.bearer}`;
  const body =
    opts.body === undefined
      ? undefined
      : typeof opts.body === "string"
        ? opts.body
        : JSON.stringify(opts.body);
  return new Request(`${APP_ORIGIN}${path}`, {
    method: opts.method || "GET",
    headers,
    body,
  });
};

describe("one CSRF mechanism — Hono csrf at the ingress (#7387)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("quota panel save succeeds with no token header (was 403 csrf_invalid)", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a7387-1c2b-4e3f-8a5b-738700000001", "alice", "user-alice");
    const res = await worker.fetch(
      req("/api/trading/settings/quota-policy", {
        method: "POST",
        cookie: "0d9a7387-1c2b-4e3f-8a5b-738700000001",
        origin: APP_ORIGIN,
        secFetchSite: "same-origin",
        contentType: "application/json",
        body: { settings: { "quota.daily": "25" } },
      }),
      env,
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.settings["quota.daily"]).toBe("25");
  });

  it("cross-origin FORM POST with session cookie → 403 Forbidden (negative case)", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a7387-1c2b-4e3f-8a5b-738700000002", "octocat-csrf", "user-csrf");
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        cookie: "0d9a7387-1c2b-4e3f-8a5b-738700000002",
        origin: EVIL_ORIGIN,
        contentType: "application/x-www-form-urlencoded",
        body: "internalUserId=target-1&role=platform-admin",
      }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.text()).toBe("Forbidden");
  });

  it("cross-origin FORM POST to a v2 path → 403 Forbidden (ingress covers v2)", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a7387-1c2b-4e3f-8a5b-738700000003", "octocat-v2", "user-v2");
    const res = await worker.fetch(
      req("/api/v2/mcp/catalog", {
        method: "POST",
        cookie: "0d9a7387-1c2b-4e3f-8a5b-738700000003",
        origin: EVIL_ORIGIN,
        contentType: "application/x-www-form-urlencoded",
        body: "x=1",
      }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.text()).toBe("Forbidden");
  });

  it("same-origin JSON POST with session cookie and no token passes the gate (then fails the PDP deny)", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a7387-1c2b-4e3f-8a5b-738700000004", "octocat-fresh", "user-fresh");
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        cookie: "0d9a7387-1c2b-4e3f-8a5b-738700000004",
        origin: APP_ORIGIN,
        secFetchSite: "same-origin",
        contentType: "application/json",
        body: { internalUserId: "target-1", role: "platform-admin" },
      }),
      env,
    );
    const text = await res.text();
    expect(res.status).toBe(403);
    expect(text).toMatch(/grant denied/);
    expect(text).not.toBe("Forbidden");
    expect(text).not.toMatch(/csrf_invalid/);
  });

  it("same-origin FORM POST with session cookie is not Forbidden (passes the gate)", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a7387-1c2b-4e3f-8a5b-738700000005", "octocat-form", "user-form");
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        cookie: "0d9a7387-1c2b-4e3f-8a5b-738700000005",
        origin: APP_ORIGIN,
        secFetchSite: "same-origin",
        contentType: "application/x-www-form-urlencoded",
        body: "internalUserId=target-1&role=platform-admin",
      }),
      env,
    );
    expect(await res.text()).not.toBe("Forbidden");
  });

  it("GET with session cookie and no Origin is not Forbidden", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a7387-1c2b-4e3f-8a5b-738700000006", "octocat-get", "user-get");
    const res = await worker.fetch(
      req("/api/iaaa/logged-in-users", {
        cookie: "0d9a7387-1c2b-4e3f-8a5b-738700000006",
      }),
      env,
    );
    expect(await res.text()).not.toBe("Forbidden");
  });

  it("POST with Bearer token and no session cookie is not Forbidden", async () => {
    const { env } = await makeEnv();
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        bearer: "some-api-key",
        contentType: "application/json",
        body: { internalUserId: "target-1", role: "platform-admin" },
      }),
      env,
    );
    expect(await res.text()).not.toBe("Forbidden");
  });

  it("exempt paths pass with a session cookie and a cross-origin Origin", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a7387-1c2b-4e3f-8a5b-738700000007", "octocat-exempt", "user-exempt");
    for (const path of [
      "/auth/login",
      "/nlq/webhook",
      "/api/nlq/webhook",
      "/api/trading/nlq/webhook",
      "/mcp",
      "/a2a/chat",
      "/slack/events",
    ]) {
      const res = await worker.fetch(
        req(path, {
          method: "POST",
          cookie: "0d9a7387-1c2b-4e3f-8a5b-738700000007",
          origin: EVIL_ORIGIN,
          contentType: "application/x-www-form-urlencoded",
          body: "x=1",
        }),
        env,
      );
      expect(await res.text()).not.toBe("Forbidden");
    }
  });

  it("PUT and PATCH cross-origin FORM posts are gated too", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a7387-1c2b-4e3f-8a5b-738700000008", "octocat-put", "user-put");
    for (const method of ["PUT", "PATCH"]) {
      const res = await worker.fetch(
        req("/api/iaaa/membership/grant", {
          method,
          cookie: "0d9a7387-1c2b-4e3f-8a5b-738700000008",
          origin: EVIL_ORIGIN,
          contentType: "application/x-www-form-urlencoded",
          body: "x=1",
        }),
        env,
      );
      expect(res.status).toBe(403);
      expect(await res.text()).toBe("Forbidden");
    }
  });

  it("GET /api/me with a session cookie mints no csrf_token cookie", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a7387-1c2b-4e3f-8a5b-738700000009", "alice", "user-alice");
    const res = await worker.fetch(
      req("/api/me", {
        cookie: "0d9a7387-1c2b-4e3f-8a5b-738700000009",
      }),
      env,
    );
    const setCookies =
      typeof (res.headers as any).getSetCookie === "function"
        ? (res.headers as any).getSetCookie()
        : [res.headers.get("Set-Cookie") ?? ""];
    expect(setCookies.join(";")).not.toContain("csrf_token");
  });
});
