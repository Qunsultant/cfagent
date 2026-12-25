// @vitest-environment node
/**
 * Issue #6921 — enrichment routes must answer through explicit
 * Worker routes (GET /api/enrichment/status|runs|runs/:id|
 * calibration, POST /api/enrichment/run|killswitch).
 *
 * The handler lives in the Orchestrator DO route chain
 * (src/server/routes/handlers/enrichment.ts) because the enrichment store
 * is DO-resident (SqlEnrichmentStore on DO SQLite; no D1
 * enrichment adapter exists); zero-API-in-DO Worker routing
 * (#6858) 404s unmatched /api/* in the Worker, so the client
 * paths 404'd in production. The Worker now declares the six
 * routes explicitly (#6924 — no catch-all, no prefix wildcard)
 * and dispatches the authenticated request to the existing
 * handler unchanged: routing only, every handler gate (verified
 * login on every path, login as audit actor, killswitch state
 * "halted"|"clear") preserved exactly.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const authState = { ok: true, userLogin: "owner-test" };
const dispatched: Array<{ name: string; path: string; method: string; login: string | null }> = [];

vi.mock("../src/server/routes/workerApiDispatch", () => ({
  authenticateWorkerApiRequest: async (request: Request, _env: unknown, url: URL, path: string) => {
    if (!authState.ok) {
      return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const subPath = path.replace(/^\/api/, "") || "/";
    const normalizedRequest = new Request(
      new URL(subPath + url.search, "https://worker.internal"),
      request,
    );
    normalizedRequest.headers.set("x-user-login", authState.userLogin);
    return {
      ok: true,
      userLogin: authState.userLogin,
      principalKind: "session",
      subPath,
      normalizedRequest,
    };
  },
  createWorkerAuditFn: () => () => {},
}));

// #8559: the Worker runs the D1 handler in process; mock the
// handler to prove routing + session identity reach it.
vi.mock("../src/server/routes/handlers/enrichment", () => ({
  handleEnrichmentRoutes: async (
    _a: unknown,
    _b: unknown,
    deps: { userLogin: string },
    req: Request,
    _url: URL,
    path: string,
    sessionId: string,
  ) => {
      dispatched.push({
      name: sessionId,
      path,
        method: req.method,
      login: deps.userLogin,
      });
      return Response.json({ ok: true, via: "enrichment-handler" });
    },
}));

import {
  handleEnrichmentWorkerRoutes,
  ENRICHMENT_ROUTES,
} from "../src/server/routes/enrichmentWorkerApi";
import type { Env } from "../src/types";

const env = {} as unknown as Env;

const call = (path: string, method = "GET", body?: unknown) => {
  const req = new Request(`https://example.com${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return handleEnrichmentWorkerRoutes(req, env, new URL(req.url), path);
};

describe("Issue #6921 — enrichment explicit Worker routes", () => {
  beforeEach(() => {
    authState.ok = true;
    dispatched.length = 0;
  });

  it("enumerates exactly the six explicit routes", () => {
    expect(ENRICHMENT_ROUTES).toEqual([
      { method: "GET", path: "/api/enrichment/status" },
      { method: "GET", path: "/api/enrichment/runs" },
      { method: "GET", path: "/api/enrichment/runs/:id" },
      { method: "POST", path: "/api/enrichment/run" },
      { method: "POST", path: "/api/enrichment/killswitch" },
      { method: "GET", path: "/api/enrichment/calibration" },
    ]);
  });

  it.each([
    ["GET", "/api/enrichment/status", "/enrichment/status", undefined],
    ["GET", "/api/enrichment/runs", "/enrichment/runs", undefined],
    ["GET", "/api/enrichment/runs/run-42", "/enrichment/runs/run-42", undefined],
    ["POST", "/api/enrichment/run", "/enrichment/run", { jobId: "j", symbols: ["NVDA"] }],
    ["POST", "/api/enrichment/killswitch", "/enrichment/killswitch", { state: "halted" }],
    ["GET", "/api/enrichment/calibration", "/enrichment/calibration", undefined],
  ] as const)(
    "dispatches %s %s to the handler with session identity",
    async (method, path, expectedPath, body) => {
      const res = await call(path, method, body);
      expect(res?.status).toBe(200);
      expect(dispatched).toEqual([
        {
          name: "owner-test",
          path: expectedPath,
          method,
          login: "owner-test",
        },
      ]);
    },
  );

  it("refuses unauthenticated calls before dispatch", async () => {
    authState.ok = false;
    const res = await call("/api/enrichment/status", "GET");
    expect(res?.status).toBe(401);
    expect(dispatched).toHaveLength(0);
  });

  it("does not claim unlisted paths, extra segments, or methods", async () => {
    expect(await call("/api/enrichment/nope", "GET")).toBeNull();
    expect(await call("/api/enrichment/runs/a/b", "GET")).toBeNull();
    expect(await call("/api/enrichment/runs/", "GET")).toBeNull();
    expect(await call("/api/enrichment/status", "POST", {})).toBeNull();
    expect(await call("/api/enrichment/run", "GET")).toBeNull();
    expect(await call("/api/enrichment/killswitch", "GET")).toBeNull();
    expect(await call("/api/enrichment", "GET")).toBeNull();
    expect(dispatched).toHaveLength(0);
  });
});
