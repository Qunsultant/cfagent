/**
 * Issue #3113 (#945 Q5) — CSRF rule for cookie-authenticated mutations,
 * as carried by the successor gate (issue #7387): Hono's built-in
 * `csrf` middleware applied once at the Worker ingress
 * (`createIngressApp` in src/api/v2/app.ts). The custom #3113
 * double-submit gate is archived path-mirrored
 * (`archive/src/supra/suprasec/core/throttle/csrf.deprecated.ts`,
 * deprecated-archive-all domain C); these assertions run against the
 * live ingress gate at the same strength:
 * - a cookie-authenticated mutation from a foreign origin is
 *   rejected before the dispatcher runs;
 * - the same mutation from an allowed origin passes;
 * - safe methods pass; requests without a session cookie
 *   (token-authenticated callers) pass; exempt paths (login/callback,
 *   HMAC webhooks, token-authenticated /mcp and /a2a,
 *   signature-verified Slack events) pass;
 * - PUT/PATCH/DELETE are gated as well as POST.
 */
import { describe, it, expect, vi } from "vitest";
import { createIngressApp } from "../src/api/v2/app";

const SESSION_COOKIE = "session_id=11111111-1111-4111-8111-111111111111";

function harness() {
  const dispatch = vi.fn(async () => new Response("dispatched", { status: 200 }));
  const app = createIngressApp(dispatch as never);
  return { app, dispatch };
}

function req(
  method: string,
  path: string,
  headers: Record<string, string> = {},
): Request {
  return new Request(`https://agent.openaimp.com${path}`, {
    method,
    headers: {
      // Hono's csrf middleware checks form-shaped mutations by
      // origin; JSON mutations ride the CORS preflight instead
      // (src/api/v2/app.ts, #7387 application-scope note).
      "content-type": "application/x-www-form-urlencoded",
      ...headers,
    },
    ...(method === "GET" || method === "HEAD" || method === "OPTIONS"
      ? {}
      : { body: "a=b" }),
  });
}

const foreign = { Cookie: SESSION_COOKIE, Origin: "https://evil.example" };
const sameOrigin = {
  Cookie: SESSION_COOKIE,
  Origin: "https://agent.openaimp.com",
};

describe("csrf ingress gate (#7387 successor of #3113)", () => {
  it("rejects a cookie-authenticated POST from a foreign origin", async () => {
    const { app, dispatch } = harness();
    const res = await app.request(
      req("POST", "/api/v2/sec/iaaa/role-grants/grant", foreign),
    );
    expect(res.status).toBe(403);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("rejects a cookie-authenticated POST with no Origin header", async () => {
    const { app, dispatch } = harness();
    const res = await app.request(
      req("POST", "/api/v2/sec/iaaa/role-grants/grant", {
        Cookie: SESSION_COOKIE,
      }),
    );
    expect(res.status).toBe(403);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("passes a cookie-authenticated POST from an allowed origin", async () => {
    const { app, dispatch } = harness();
    const res = await app.request(
      req("POST", "/api/v2/sec/iaaa/role-grants/grant", sameOrigin),
    );
    expect(res.status).toBe(200);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("passes safe methods even with a session cookie and a foreign origin", async () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const { app, dispatch } = harness();
      const res = await app.request(
        req(method, "/api/v2/sec/iaaa/logged-in-users", foreign),
      );
      expect(res.status).toBe(200);
      expect(dispatch).toHaveBeenCalledTimes(1);
    }
  });

  it("passes requests without a session cookie (token-authenticated callers)", async () => {
    const { app, dispatch } = harness();
    const res = await app.request(
      req("POST", "/api/v2/sec/iaaa/role-grants/grant", {
        Authorization: "Bearer token",
        Origin: "https://evil.example",
      }),
    );
    expect(res.status).toBe(200);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("passes exempt paths even with a session cookie and a foreign origin", async () => {
    for (const path of [
      "/auth/login",
      "/auth/callback",
      "/auth/github/callback",
      "/nlq/webhook",
      "/api/nlq/webhook",
      "/api/trading/nlq/webhook",
      "/mcp",
      "/a2a/chat",
      "/slack/events",
    ]) {
      const { app, dispatch } = harness();
      const res = await app.request(req("POST", path, foreign));
      expect(res.status).toBe(200);
      expect(dispatch).toHaveBeenCalledTimes(1);
    }
  });

  it("gates PUT, PATCH and DELETE as well as POST", async () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const { app, dispatch } = harness();
      const res = await app.request(
        req(method, "/api/v2/sec/iaaa/membership/grant", foreign),
      );
      expect(res.status).toBe(403);
      expect(dispatch).not.toHaveBeenCalled();
    }
  });
});
