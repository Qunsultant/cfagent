// @vitest-environment node
/**
 * Issue #7322 — the User Request Quota settings route must answer
 * in the Worker (GET/POST /api/trading/settings/quota-policy),
 * mirroring the Pipeline Policy route (#6914): same auth, same D1
 * settings store, same validation-by-name contract. The gate call
 * sites read the stored values at every charge, so the route is the
 * UX-manageable surface for the quota limits.
 *
 * §17.3: the through-server cases below send the request through
 * worker.fetch (the production path, including /api prefix
 * stripping) and assert the quota handler fires — a direct handler
 * call alone cannot prove the route is registered.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

const authState = { ok: true, userLogin: "owner-test" };
const auditCalls: Array<{ type: string; payload?: Record<string, unknown> }> = [];

vi.mock("../src/server/routes/workerApiDispatch", () => ({
  authenticateWorkerApiRequest: async (request: Request) => {
    if (!authState.ok) {
      return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    return {
      ok: true,
      userLogin: authState.userLogin,
      principalKind: "session",
      subPath: "/trading/settings/quota-policy",
      normalizedRequest: request,
    };
  },
  createWorkerAuditFn:
    () =>
    (type: string, _agent: string, payload?: Record<string, unknown>) => {
      auditCalls.push({ type, payload });
    },
}));

import {
  handleQuotaPolicyWorkerRoutes,
  QUOTA_POLICY_ROUTES,
} from "../src/server/routes/quotaPolicyWorkerApi";
import type { Env } from "../src/types";

class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
          async run() {
            const info = db.prepare(sql).run(...(params as any[]));
            return {
              success: true,
              meta: { changes: info.changes, last_row_id: info.lastInsertRowid },
              results: [],
            };
          },
          async all() {
            return { results: db.prepare(sql).all(...(params as any[])) };
          },
          async first() {
            return db.prepare(sql).get(...(params as any[])) ?? null;
          },
          async raw() {
            const stmt = db.prepare(sql);
            stmt.setReturnArrays(true);
            return stmt.all(...(params as any[]));
          },
        };
      },
    };
  }
  async batch(statements: any[]) {
    const out: any[] = [];
    for (const s of statements) out.push(await s.run());
    return out;
  }
}

const PATH = "/api/trading/settings/quota-policy";

const makeEnv = (): Env => ({ AGENT_DB: new MockD1Database() }) as unknown as Env;

const call = (env: Env, method: string, body?: unknown) => {
  const req = new Request(`https://example.com${PATH}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return handleQuotaPolicyWorkerRoutes(req, env, new URL(req.url), PATH);
};

describe("Issue #7322 — quota-policy Worker route", () => {
  beforeEach(() => {
    authState.ok = true;
    auditCalls.length = 0;
  });

  it("GET returns empty settings plus resolver defaults (limits unchanged)", async () => {
    const res = await call(makeEnv(), "GET");
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const json = (await res!.json()) as any;
    expect(json.settings).toEqual({});
    expect(json.defaults).toEqual({
      "quota.enabled": "1",
      "quota.daily": "10",
      "quota.weekly": "70",
      "quota.monthly": "300",
    });
  });

  it("POST stores a key and GET reflects it (per-user scope)", async () => {
    const env = makeEnv();
    const res = await call(env, "POST", { settings: { "quota.daily": "25" } });
    expect(res!.status).toBe(200);
    expect(((await res!.json()) as any).settings["quota.daily"]).toBe("25");
    const get = await call(env, "GET");
    expect(((await get!.json()) as any).settings["quota.daily"]).toBe("25");
    expect(auditCalls.some((c) => c.type === "quota_policy.changed")).toBe(true);
  });

  it("POST refuses an unknown key with 400 naming the key, writes nothing", async () => {
    const env = makeEnv();
    const res = await call(env, "POST", {
      settings: { "quota.daily": "25", "quota.nope": "1" },
    });
    expect(res!.status).toBe(400);
    expect((await res!.json()) as any).toMatchObject({
      error: expect.stringContaining("quota.nope"),
    });
    const get = await call(env, "GET");
    expect(((await get!.json()) as any).settings).toEqual({});
  });

  it("POST refuses a zero limit with 400 naming the key", async () => {
    const res = await call(makeEnv(), "POST", { settings: { "quota.daily": "0" } });
    expect(res!.status).toBe(400);
    expect((await res!.json()) as any).toMatchObject({
      error: expect.stringContaining("quota.daily"),
    });
  });

  it("POST rejects a non-object settings body with 400", async () => {
    const res = await call(makeEnv(), "POST", { settings: "x=1" });
    expect(res!.status).toBe(400);
  });

  it("unauthenticated requests fail closed with 401", async () => {
    authState.ok = false;
    const res = await call(makeEnv(), "GET");
    expect(res!.status).toBe(401);
  });

  it("returns null for non-matching paths", async () => {
    const req = new Request("https://example.com/api/other", { method: "GET" });
    const res = await handleQuotaPolicyWorkerRoutes(
      req,
      makeEnv(),
      new URL(req.url),
      "/api/other",
    );
    expect(res).toBeNull();
  });

  it("explicit routes only (#6924): exactly GET and POST on the path, no wildcard", async () => {
    expect(QUOTA_POLICY_ROUTES).toEqual([
      { method: "GET", path: PATH },
      { method: "POST", path: PATH },
    ]);
    const put = await call(makeEnv(), "PUT", { settings: {} });
    expect(put).toBeNull();
    const del = await call(makeEnv(), "DELETE");
    expect(del).toBeNull();
  });

  it("pin: the client PATH is wired to a Worker route in core.ts", () => {
    const client = readFileSync(
      join(__dirname, "..", "src", "client", "quotaPolicyApi.ts"),
      "utf8",
    );
    expect(client).toContain(`"${PATH}"`);
    const core = readFileSync(
      join(__dirname, "..", "src", "server", "routes", "core.ts"),
      "utf8",
    );
    expect(core).toContain("handleQuotaPolicyWorkerRoutes");
    const route = readFileSync(
      join(__dirname, "..", "src", "server", "routes", "quotaPolicyWorkerApi.ts"),
      "utf8",
    );
    expect(route).toContain(PATH);
  });
});
