/**
 * #8463 — sign-in session_unreadable: standalone root auth must
 * resolve through the existing sessionRemoteVerdict door (login
 * proxies to SecHub, so the session lives in sechubdb, not the
 * local agentdb), unreadable redirects must log a named event
 * with candidate count + reason class, and login must verify
 * read-back before redirecting signed_in.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { MockD1Database } from "./mock-d1";
import {
  authenticateRequest,
  authenticateRequestWithDiagnostic,
} from "../src/supra/suprasec/doors/auth";
import { createSession } from "../src/supra/suprasec/core/sessions/session";
import { completeWiredLogin } from "@supra/sec/identity/iaaaLogin";
import { createMemoryIdentityBindingStore } from "@supra/sec/identity/identityBinding";
import { handleCoreLateRoutes } from "../src/server/routes/core";
import type { Env } from "../src/types";

const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";

function standaloneEnv(extra: Record<string, unknown> = {}): Env {
  return {
    AGENT_DB: new MockD1Database(),
    SECHUB_MODE: "standalone",
    SECHUB_BASE_URL: "http://sechub:8788",
    SECHUB_INTERNAL_TOKEN: "internal-test-token",
    ...extra,
  } as unknown as Env;
}

function rootRequest(cookie?: string): Request {
  return new Request("http://localhost:8787/?auth_outcome=signed_in", {
    headers: cookie ? { cookie } : {},
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("#8463 standalone root auth via sessionRemoteVerdict", () => {
  it("maps the remote verdict to SessionData without inventing fields", async () => {
    const fetchFn = vi.fn(async () =>
      Response.json({
        ok: true,
        authenticated: true,
        userLogin: "octo",
        principalKind: "session",
        sessionId: SESSION_ID,
        session: {
          githubLogin: "octo",
          githubName: "Octo Cat",
          githubAvatar: "https://example.com/a.png",
          createdAt: 1_700_000_000_000,
          internalUserId: "user-1",
          providerIssuer: "https://github.com",
          authTimeMs: 1_700_000_000_000,
        },
      }),
    ) as unknown as typeof fetch;
    const { auth, diagnostic } = await authenticateRequestWithDiagnostic(
      rootRequest(`session_id=${SESSION_ID}`),
      standaloneEnv(),
      { fetchFn },
    );
    expect(auth?.sessionId).toBe(SESSION_ID);
    expect(auth?.session).toEqual({
      githubLogin: "octo",
      githubName: "Octo Cat",
      githubAvatar: "https://example.com/a.png",
      createdAt: 1_700_000_000_000,
      internalUserId: "user-1",
      providerIssuer: "https://github.com",
      authTimeMs: 1_700_000_000_000,
    });
    expect(diagnostic).toMatchObject({ candidateCount: 1, reason: null });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("transport failure fails closed with a named code, never unauthenticated", async () => {
    const fetchFn = (async () => {
      throw new Error("connection refused");
    }) as unknown as typeof fetch;
    await expect(
      authenticateRequestWithDiagnostic(
        rootRequest(`session_id=${SESSION_ID}`),
        standaloneEnv(),
        { fetchFn },
      ),
    ).rejects.toMatchObject({ code: "SECHUB_UNAVAILABLE" });
  });

  it("unconfigured standalone fails closed named", async () => {
    await expect(
      authenticateRequest(
        rootRequest(`session_id=${SESSION_ID}`),
        standaloneEnv({ SECHUB_INTERNAL_TOKEN: undefined, SECHUB_BASE_URL: undefined }),
      ),
    ).rejects.toMatchObject({ code: "SECHUB_UNCONFIGURED" });
  });

  it("authority side (valid internal token) resolves locally, never recurses", async () => {
    const env = standaloneEnv();
    const id = await createSession(env, {
      githubLogin: "octo",
      githubName: "Octo Cat",
      githubAvatar: "",
      createdAt: Date.now(),
    });
    const fetchFn = vi.fn(async () => {
      throw new Error("must not recurse");
    }) as unknown as typeof fetch;
    const req = new Request("http://sechub/api/v2/me", {
      headers: {
        cookie: `session_id=${id}`,
        "x-sechub-internal-token": "internal-test-token",
      },
    });
    const { auth } = await authenticateRequestWithDiagnostic(req, env, { fetchFn });
    expect(auth?.session.githubLogin).toBe("octo");
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("#8463 unreadable diagnostic reason classes", () => {
  it("no cookie candidate", async () => {
    const { auth, diagnostic } = await authenticateRequestWithDiagnostic(
      rootRequest(),
      standaloneEnv(),
    );
    expect(auth).toBeNull();
    expect(diagnostic).toMatchObject({ candidateCount: 0, reason: "no_cookie_candidate" });
  });

  it("local session not found", async () => {
    const env = { AGENT_DB: new MockD1Database() } as unknown as Env;
    const { auth, diagnostic } = await authenticateRequestWithDiagnostic(
      rootRequest(`session_id=${SESSION_ID}`),
      env,
    );
    expect(auth).toBeNull();
    expect(diagnostic).toMatchObject({ candidateCount: 1, reason: "session_not_found" });
  });

  it("remote unauthenticated verdict", async () => {
    const fetchFn = (async () =>
      Response.json({
        ok: true,
        authenticated: false,
        userLogin: null,
        principalKind: null,
        sessionId: null,
        session: null,
      })) as unknown as typeof fetch;
    const { auth, diagnostic } = await authenticateRequestWithDiagnostic(
      rootRequest(`session_id=${SESSION_ID}`),
      standaloneEnv(),
      { fetchFn },
    );
    expect(auth).toBeNull();
    expect(diagnostic).toMatchObject({ candidateCount: 1, reason: "remote_unauthenticated" });
  });

  it("remote session missing createdAt is incomplete, not invented", async () => {
    const fetchFn = (async () =>
      Response.json({
        ok: true,
        authenticated: true,
        userLogin: "octo",
        principalKind: "session",
        sessionId: SESSION_ID,
        session: { githubLogin: "octo", githubName: "Octo", githubAvatar: "" },
      })) as unknown as typeof fetch;
    const { auth, diagnostic } = await authenticateRequestWithDiagnostic(
      rootRequest(`session_id=${SESSION_ID}`),
      standaloneEnv(),
      { fetchFn },
    );
    expect(auth).toBeNull();
    expect(diagnostic).toMatchObject({ candidateCount: 1, reason: "remote_session_incomplete" });
  });

  it("root session_unreadable redirect logs named event with count + reason, no cookie value", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "info").mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    });
    vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    });
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    });
    const env = { AGENT_DB: new MockD1Database() } as unknown as Env;
    const req = rootRequest(`session_id=${SESSION_ID}`);
    const res = await handleCoreLateRoutes(req, env, new URL(req.url), "/");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("auth_outcome=session_unreadable");
    expect(res.headers.get("Location")).not.toContain(SESSION_ID);
    const joined = lines.join("\n");
    expect(joined).toContain("core.session_unreadable");
    expect(joined).toContain("session_not_found");
    expect(joined).toContain('"candidateCount":1');
    expect(joined).not.toContain(SESSION_ID);
  });
});

describe("#8463 login read-back verification", () => {
  it("created-but-unreadable session fails named at login, never signed_in, no cookie", async () => {
    const env = {
      AGENT_DB: new MockD1Database(),
      APP_BASE_URL: "https://agent.test",
    } as unknown as Env;
    const res = await completeWiredLogin(
      env,
      "https://accounts.google.com",
      {
        subject: "google-sub-8463",
        loginKey: "user@example.com",
        displayName: "Example User",
        avatarUrl: "https://example.com/pic",
      },
      {
        bindingStore: createMemoryIdentityBindingStore(),
        nowMs: 5_000_000,
        readBackSession: async () => null,
      },
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/login?auth_outcome=session_unreadable");
    expect(res.headers.get("Location")).not.toContain("signed_in");
    expect(res.headers.get("Set-Cookie")).toBeNull();
  });
});
