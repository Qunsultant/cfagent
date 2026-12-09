/**
 * Issue #7387 — ONE CSRF mechanism: Hono's built-in `csrf` middleware,
 * applied once at the Worker ingress. This file is the #3113 route
 * suite rewritten to the framework contract (origin-based); the
 * double-submit token assertions it used to carry are retired with
 * the custom gate.
 *
 * A cross-origin cookie-authenticated FORM mutation must be rejected
 * with 403 + plain `Forbidden` before any route work happens. The
 * positive control proves a same-origin JSON mutation with no token
 * passes the gate (the request then fails the PDP deny, a different
 * message — the gate is not what stopped it). Each case uses a
 * distinct session id: the worker caches sessions in-isolate.
 *
 * Why FORM for the negative case: Hono `csrf` checks only
 * CORS-simple content types (form-urlencoded, multipart, text/plain,
 * text/ping); `application/json` mutations are not checked by it —
 * browser protection for those rides on the CORS preflight.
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
  return { withX402: (cls: any) => cls };
});

import worker from "../src/server";
import type { Env } from "../src/types";

const NOW = () => Date.now();
const HOUR = 60 * 60 * 1000;

const APP_ORIGIN = "https://agent.openaimp.com";
const EVIL_ORIGIN = "https://evil.example";

async function makeEnv() {
  const { namespace, seed } = makeFakeSessionStore();
  // #6989: sessions live on D1 now — bind AGENT_DB (the DO fake's
  // session rows are never read).
  const d1 = new MockD1Database();
  const env: any = {
    AGENT_DB: d1 as unknown as D1Database,
    SESSION_STORE: namespace,
    IAAA_WIRING_ENABLED: "1",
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

describe("csrf gate at routes (#7387, Hono csrf at the ingress)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("POST role-grants/grant cross-origin FORM with session cookie → 403 Forbidden", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3113-1c2b-4e3f-8a5b-311300000001", "octocat-csrf", "user-csrf");
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        cookie: "0d9a3113-1c2b-4e3f-8a5b-311300000001",
        origin: EVIL_ORIGIN,
        contentType: "application/x-www-form-urlencoded",
        body: "internalUserId=target-1&role=platform-admin",
      }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.text()).toBe("Forbidden");
  });

  it("POST role-grants/grant with Sec-Fetch-Site cross-site → 403 Forbidden", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3113-1c2b-4e3f-8a5b-311300000002", "octocat-csrf2", "user-csrf2");
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        cookie: "0d9a3113-1c2b-4e3f-8a5b-311300000002",
        origin: EVIL_ORIGIN,
        secFetchSite: "cross-site",
        contentType: "application/x-www-form-urlencoded",
        body: "internalUserId=target-1&role=platform-admin",
      }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.text()).toBe("Forbidden");
  });

  it("positive control: same-origin JSON POST with no token passes the gate (then fails the PDP deny, a different message)", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3113-1c2b-4e3f-8a5b-311300000003", "octocat-fresh", "user-fresh");
    const res = await worker.fetch(
      req("/api/iaaa/role-grants/grant", {
        method: "POST",
        cookie: "0d9a3113-1c2b-4e3f-8a5b-311300000003",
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
  });

  it("GET with session cookie and no Origin is not Forbidden", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3113-1c2b-4e3f-8a5b-311300000004", "octocat-get", "user-get");
    const res = await worker.fetch(
      req("/api/iaaa/logged-in-users", {
        cookie: "0d9a3113-1c2b-4e3f-8a5b-311300000004",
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

  it("POST /auth/login with session cookie and a cross-origin Origin passes the gate (exempt path)", async () => {
    const { env, d1 } = await makeEnv();
    await seedWired(d1, "0d9a3113-1c2b-4e3f-8a5b-311300000005", "octocat-login", "user-login");
    const res = await worker.fetch(
      req("/auth/login", {
        method: "POST",
        cookie: "0d9a3113-1c2b-4e3f-8a5b-311300000005",
        origin: EVIL_ORIGIN,
        contentType: "application/x-www-form-urlencoded",
        body: "x=1",
      }),
      env,
    );
    // The gate passes this request (no 403 Forbidden); routing then
    // falls through to static-asset serving, which 500s in this harness
    // because the fake env carries no ASSETS binding. The 500 is the
    // harness artifact — the gate-pass, not the 500, is the assertion.
    expect(res.status).not.toBe(403);
    expect(await res.text()).not.toBe("Forbidden");
  });
});
