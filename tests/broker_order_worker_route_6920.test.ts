// @vitest-environment node
/**
 * Issue #6920 — broker order routes must answer through explicit
 * Worker routes (POST /api/broker/order/preview|execute|cancel).
 *
 * The handler lives in the Orchestrator DO route chain
 * (src/server/routes/handlers/brokerOrders.ts) because order drafts are
 * DO-resident execution state (mas_trades, ADR D-0); zero-API-in-DO
 * Worker routing (#6858) 404s unmatched /api/* in the Worker, so the
 * singular paths 404'd in production. The Worker now declares the
 * three routes explicitly (#6924 — no catch-all) and dispatches the
 * authenticated request to the existing handler unchanged: routing
 * only, no money-path behaviour change.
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
vi.mock("../src/server/routes/handlers/brokerOrders", () => ({
  handleBrokerOrderRoutes: async (req: Request, _url: URL, path: string, sessionId: string) => {
      dispatched.push({
      name: sessionId,
      path,
        method: req.method,
        login: req.headers.get("x-user-login"),
      });
      return Response.json({ ok: true, via: "broker-orders-handler" });
    },
}));

import {
  handleBrokerOrderWorkerRoutes,
  BROKER_ORDER_ROUTES,
} from "../src/server/routes/brokerOrdersWorkerApi";
import type { Env } from "../src/types";

const env = {} as unknown as Env;

const call = (path: string, method = "POST", body?: unknown) => {
  const req = new Request(`https://example.com${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return handleBrokerOrderWorkerRoutes(req, env, new URL(req.url), path);
};

describe("Issue #6920 — broker order explicit Worker routes", () => {
  beforeEach(() => {
    authState.ok = true;
    dispatched.length = 0;
  });

  it("enumerates exactly the three explicit routes", () => {
    expect(BROKER_ORDER_ROUTES).toEqual([
      { method: "POST", path: "/api/broker/order/preview" },
      { method: "POST", path: "/api/broker/order/execute" },
      { method: "POST", path: "/api/broker/order/cancel" },
    ]);
  });

  it.each(["preview", "execute", "cancel"])(
    "dispatches POST /api/broker/order/%s to the handler with session identity",
    async (verb) => {
      const res = await call(`/api/broker/order/${verb}`, "POST", { symbol: "AAPL" });
      expect(res?.status).toBe(200);
      expect(dispatched).toEqual([
        {
          name: "owner-test",
          path: `/broker/order/${verb}`,
          method: "POST",
          login: "owner-test",
        },
      ]);
    },
  );

  it("refuses unauthenticated calls before dispatch", async () => {
    authState.ok = false;
    const res = await call("/api/broker/order/preview", "POST", {});
    expect(res?.status).toBe(401);
    expect(dispatched).toHaveLength(0);
  });

  it("does not claim unlisted paths or methods", async () => {
    expect(await call("/api/broker/order/replace", "POST", {})).toBeNull();
    expect(await call("/api/broker/order/preview", "GET")).toBeNull();
    expect(await call("/api/broker/orders", "GET")).toBeNull();
    expect(dispatched).toHaveLength(0);
  });
});
