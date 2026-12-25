/**
 * #8466 — localhost session_not_found in-process after pristine
 * reset: sign-in started on a loopback origin must callback to
 * that origin (not APP_BASE_URL/production), the dead session
 * cookie must be cleared on the session_unreadable redirect, and
 * a fresh login must log a named session-created event.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { MockD1Database } from "./mock-d1";
import { createOidcProvider } from "../src/supra/suprasec/core/identity/oidcProvider";
import { completeWiredLogin } from "@supra/sec/identity/iaaaLogin";
import { createMemoryIdentityBindingStore } from "@supra/sec/identity/identityBinding";
import { handleCoreLateRoutes } from "../src/server/routes/core";
import type { Env } from "../src/types";

const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";

function provider() {
  return createOidcProvider({
    providerId: "acme",
    issuer: "https://acme.example",
    displayName: "Acme",
    authorizationEndpoint: "https://acme.example/oauth/authorize",
    tokenEndpoint: "https://acme.example/oauth/token",
    userinfoEndpoint: "https://acme.example/userinfo",
    clientIdEnv: "ACME_CLIENT_ID",
    clientSecretEnv: "ACME_CLIENT_SECRET",
    scope: "openid email profile",
    subjectField: "sub",
    loginKeyField: "email",
  });
}

function env(extra: Record<string, unknown> = {}): Env {
  return {
    AGENT_DB: new MockD1Database(),
    APP_BASE_URL: "https://agent.openaimp.com",
    ACME_CLIENT_ID: "acme-client",
    ACME_CLIENT_SECRET: "acme-secret",
    SESSION_SECRET: "test-session-secret",
    ...extra,
  } as unknown as Env;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("#8466 OAuth callback base", () => {
  it("APP_BASE_URL localhost yields localhost redirect_uri", async () => {
    const res = await provider().startLogin(env({ APP_BASE_URL: "http://localhost:8787" }));
    const params = new URL(res.headers.get("Location") ?? "").searchParams;
    expect(params.get("redirect_uri")).toBe("http://localhost:8787/auth/callback/acme");
  });

  it("missing APP_BASE_URL fails named, never silently callbacks to production", async () => {
    const res = await provider().startLogin(env({ APP_BASE_URL: undefined }));
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/login?auth_outcome=signin_failed");
  });
});

describe("#8466 dead cookie cleared", () => {
  it("session_unreadable redirect clears session_id cookie", async () => {
    const req = new Request("http://localhost:8787/?auth_outcome=signed_in", {
      headers: { cookie: `session_id=${SESSION_ID}` },
    });
    const res = await handleCoreLateRoutes(req, env(), new URL(req.url), "/");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("auth_outcome=session_unreadable");
    expect(res.headers.get("Set-Cookie")).toContain("session_id=;");
    expect(res.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });
});

describe("#8466 login session-created log", () => {
  it("fresh login logs iaaaLogin.session_created without session id", async () => {
    const lines: string[] = [];
    for (const level of ["info", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    }
    const res = await completeWiredLogin(
      env(),
      "https://accounts.google.com",
      {
        subject: "google-sub-8466",
        loginKey: "user@example.com",
        displayName: "Example User",
        avatarUrl: "https://example.com/pic",
      },
      { bindingStore: createMemoryIdentityBindingStore(), nowMs: 6_000_000 },
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("auth_outcome=signed_in");
    const joined = lines.join("\n");
    expect(joined).toContain("iaaaLogin.session_created");
    const cookie = res.headers.get("Set-Cookie") ?? "";
    const sessionId = cookie.match(/session_id=([^;]+)/)?.[1] ?? "";
    expect(sessionId).toBeTruthy();
    expect(joined).not.toContain(sessionId);
  });
});
