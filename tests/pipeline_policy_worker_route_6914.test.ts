// @vitest-environment node
/**
 * Issue #6914 — the Pipeline Policy settings route must answer in
 * the Worker (GET/POST /api/trading/settings/pipeline-policy).
 *
 * The #4782 S3 handler lived in the Orchestrator DO, but
 * zero-API-in-DO Worker routing (#6858) 404s unmatched /api/* in
 * the Worker, so the panel could not load in production. The route
 * now executes statelessly in the Worker + D1, reusing the S3
 * validation/defaults and the D1 settings store Worker routes
 * already use. Contract unchanged: writes validated by name,
 * 400 naming the key, batch atomicity.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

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
      subPath: "/trading/settings/pipeline-policy",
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
  handlePipelinePolicyWorkerRoutes,
  PIPELINE_POLICY_ROUTES,
} from "../src/server/routes/pipelinePolicyWorkerApi";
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

const PATH = "/api/trading/settings/pipeline-policy";

const makeEnv = (): Env => ({ AGENT_DB: new MockD1Database() }) as unknown as Env;

const call = (env: Env, method: string, body?: unknown) => {
  const req = new Request(`https://example.com${PATH}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return handlePipelinePolicyWorkerRoutes(req, env, new URL(req.url), PATH);
};

describe("Issue #6914 — pipeline-policy Worker route", () => {
  beforeEach(() => {
    authState.ok = true;
    auditCalls.length = 0;
  });

  it("GET returns empty settings plus resolver defaults", async () => {
    const res = await call(makeEnv(), "GET");
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const json = (await res!.json()) as any;
    expect(json.settings).toEqual({});
    expect(json.defaults["pipeline.retry.report.attempts"]).toBe("2");
    expect(json.defaults["pipeline.delivery.slack"]).toBeDefined();
  });

  it("POST stores a key and GET reflects it (per-user scope)", async () => {
    const env = makeEnv();
    const res = await call(env, "POST", {
      settings: { "pipeline.retry.report.attempts": "1" },
    });
    expect(res!.status).toBe(200);
    expect(((await res!.json()) as any).settings["pipeline.retry.report.attempts"]).toBe("1");
    const get = await call(env, "GET");
    expect(((await get!.json()) as any).settings["pipeline.retry.report.attempts"]).toBe("1");
    expect(auditCalls.some((c) => c.type === "pipeline_policy.changed")).toBe(true);
  });

  it("POST refuses an unknown key with 400 naming the key, writes nothing", async () => {
    const env = makeEnv();
    const res = await call(env, "POST", {
      settings: { "pipeline.retry.report.attempts": "1", "pipeline.retry.nope": "1" },
    });
    expect(res!.status).toBe(400);
    expect((await res!.json()) as any).toMatchObject({
      error: expect.stringContaining("pipeline.retry.nope"),
    });
    const get = await call(env, "GET");
    expect(((await get!.json()) as any).settings).toEqual({});
  });

  it("POST refuses an out-of-range value with 400 naming the key", async () => {
    const res = await call(makeEnv(), "POST", {
      settings: { "pipeline.retry.report.attempts": "11" },
    });
    expect(res!.status).toBe(400);
    expect((await res!.json()) as any).toMatchObject({
      error: expect.stringContaining("pipeline.retry.report.attempts"),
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
    const res = await handlePipelinePolicyWorkerRoutes(
      req,
      makeEnv(),
      new URL(req.url),
      "/api/other",
    );
    expect(res).toBeNull();
  });

  it("explicit routes only (#6924): exactly GET and POST on the path, no wildcard", async () => {
    expect(PIPELINE_POLICY_ROUTES).toEqual([
      { method: "GET", path: PATH },
      { method: "POST", path: PATH },
    ]);
    // A non-enumerated method on the same path is not dispatched:
    // it falls through to the core router's named fail-closed 404.
    const put = await call(makeEnv(), "PUT", { settings: {} });
    expect(put).toBeNull();
    const del = await call(makeEnv(), "DELETE");
    expect(del).toBeNull();
  });

  it("pin: the client PATH is wired to a Worker route in core.ts", () => {
    const client = readFileSync(
      join(__dirname, "..", "src", "client", "pipelinePolicyApi.ts"),
      "utf8",
    );
    expect(client).toContain(`"${PATH}"`);
    const core = readFileSync(
      join(__dirname, "..", "src", "server", "routes", "core.ts"),
      "utf8",
    );
    expect(core).toContain("handlePipelinePolicyWorkerRoutes");
    const route = readFileSync(
      join(__dirname, "..", "src", "server", "routes", "pipelinePolicyWorkerApi.ts"),
      "utf8",
    );
    expect(route).toContain(PATH);
  });

  it("pin: the unreachable DO handler is gone (one handler)", () => {
    const reports = readFileSync(
      join(__dirname, "..", "src", "server", "routes", "handlers", "reports.ts"),
      "utf8",
    );
    expect(reports).not.toContain("/trading/settings/pipeline-policy");
  });
});
