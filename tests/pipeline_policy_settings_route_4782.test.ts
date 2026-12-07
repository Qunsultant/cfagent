// @vitest-environment node
/**
 * Issue #4782 S3 — the pipeline-policy settings route
 * (GET/POST /api/trading/settings/pipeline-policy).
 *
 * The `pipeline.*` globals are per-tenant settings; the route is
 * the UX's write path and the panel reads it. Issue #6914 moved
 * the handler from the Orchestrator DO to the Worker + D1 (the DO
 * handler was unreachable under zero-API-in-DO routing); the
 * contract is unchanged: writes are validated by name — an
 * unknown key or an out-of-range value is refused with 400 naming
 * the key, never clamped, and a batch with one bad entry writes
 * nothing.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const auditCalls: Array<{ type: string; payload?: Record<string, unknown> }> = [];

vi.mock("../src/server/routes/workerApiDispatch", () => ({
  authenticateWorkerApiRequest: async (request: Request) => ({
    ok: true,
    userLogin: "owner-test",
    principalKind: "session",
    subPath: "/trading/settings/pipeline-policy",
    normalizedRequest: request,
  }),
  createWorkerAuditFn:
    () =>
    (type: string, _agent: string, payload?: Record<string, unknown>) => {
      auditCalls.push({ type, payload });
    },
}));

import { handlePipelinePolicyWorkerRoutes } from "../src/server/routes/pipelinePolicyWorkerApi";
import type { Env } from "../src/types";

const src = (rel: string) => readFileSync(`src/${rel}`, "utf8");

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

const ROUTE = "/api/trading/settings/pipeline-policy";

const makeEnv = (): Env => ({ AGENT_DB: new MockD1Database() }) as unknown as Env;

const call = (env: Env, method: string, body?: unknown) => {
  const req = new Request(`https://example.com${ROUTE}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return handlePipelinePolicyWorkerRoutes(req, env, new URL(req.url), ROUTE);
};

const getPolicy = async (env: Env) => {
  const res = await call(env, "GET");
  expect(res).not.toBeNull();
  expect(res!.status).toBe(200);
  return (await res!.json()) as any;
};

describe("Issue #4782 S3 — pipeline-policy settings route", () => {
  beforeEach(() => {
    auditCalls.length = 0;
  });

  it("GET defaults: nothing stored, defaults carry the resolver's values", async () => {
    const json = await getPolicy(makeEnv());
    expect(json.settings).toEqual({});
    expect(json.defaults["pipeline.retry.report.attempts"]).toBe("2");
    expect(json.defaults["pipeline.retry.acquisition.attempts"]).toBe("3");
    expect(json.defaults["pipeline.retry.report.jitterRatio"]).toBe("0.25");
    expect(json.defaults["pipeline.notifications.enabled"]).toBe("1");
    expect(json.defaults["pipeline.notify.events"]).toContain("started");
    expect(json.defaults["pipeline.fetchTimeoutMs"]).toBe("15000");
    // The shared keys carry no default of their own — they only
    // override per-bucket values when set, so they are absent here.
    expect(json.defaults["pipeline.retry.attempts"]).toBeUndefined();
    expect(json.defaults["pipeline.retry.jitterRatio"]).toBeUndefined();
  });

  it("POST stores one key and GET reflects it", async () => {
    const env = makeEnv();
    const res = await call(env, "POST", {
      settings: { "pipeline.retry.report.attempts": "1" },
    });
    expect(res!.status).toBe(200);
    expect(((await res!.json()) as any).settings["pipeline.retry.report.attempts"]).toBe("1");
    const json = await getPolicy(env);
    expect(json.settings["pipeline.retry.report.attempts"]).toBe("1");
  });

  it("POST round-trips several keys at once, including a jitterRatio", async () => {
    const env = makeEnv();
    const res = await call(env, "POST", {
      settings: {
        "pipeline.retry.report.jitterRatio": "0.5",
        "pipeline.notify.slack": "0",
        "pipeline.retry.jitterRatio": "0.1",
      },
    });
    expect(res!.status).toBe(200);
    const json = await getPolicy(env);
    expect(json.settings).toMatchObject({
      "pipeline.retry.report.jitterRatio": "0.5",
      "pipeline.notify.slack": "0",
      "pipeline.retry.jitterRatio": "0.1",
    });
  });

  it("POST refuses an unknown key with 400 naming the key, and writes nothing", async () => {
    const env = makeEnv();
    const res = await call(env, "POST", {
      settings: {
        "pipeline.retry.report.attempts": "1",
        "pipeline.retry.nope": "1",
      },
    });
    expect(res!.status).toBe(400);
    expect((await res!.json()) as any).toMatchObject({
      error: expect.stringContaining("pipeline.retry.nope"),
    });
    const json = await getPolicy(env);
    expect(json.settings).toEqual({});
  });

  it("POST refuses out-of-range attempts with 400 naming the key", async () => {
    const env = makeEnv();
    const res = await call(env, "POST", {
      settings: { "pipeline.retry.report.attempts": "11" },
    });
    expect(res!.status).toBe(400);
    expect((await res!.json()) as any).toMatchObject({
      error: expect.stringContaining("pipeline.retry.report.attempts"),
    });
    expect((await getPolicy(env)).settings).toEqual({});
  });

  it("POST refuses a non-numeric jitterRatio with 400 naming the key", async () => {
    const res = await call(makeEnv(), "POST", {
      settings: { "pipeline.retry.report.jitterRatio": "abc" },
    });
    expect(res!.status).toBe(400);
    expect((await res!.json()) as any).toMatchObject({
      error: expect.stringContaining("pipeline.retry.report.jitterRatio"),
    });
  });

  it("POST refuses an out-of-range jitterRatio (never clamped on write)", async () => {
    const env = makeEnv();
    const res = await call(env, "POST", {
      settings: { "pipeline.retry.report.jitterRatio": "1.5" },
    });
    expect(res!.status).toBe(400);
    expect((await res!.json()) as any).toMatchObject({
      error: expect.stringContaining("pipeline.retry.report.jitterRatio"),
    });
    expect((await getPolicy(env)).settings).toEqual({});
  });

  it("POST refuses an unknown notify event with 400 naming the key", async () => {
    const res = await call(makeEnv(), "POST", {
      settings: { "pipeline.notify.events": "started,bogus" },
    });
    expect(res!.status).toBe(400);
    expect((await res!.json()) as any).toMatchObject({
      error: expect.stringContaining("pipeline.notify.events"),
    });
  });

  it("POST rejects a non-object settings body with 400", async () => {
    const res = await call(makeEnv(), "POST", {
      settings: "pipeline.retry.report.attempts=1",
    });
    expect(res!.status).toBe(400);
  });

  it("POST writes an audit row naming the changed keys", async () => {
    const res = await call(makeEnv(), "POST", {
      settings: { "pipeline.retry.report.attempts": "1" },
    });
    expect(res!.status).toBe(200);
    const audits = auditCalls.filter((c) => c.type === "pipeline_policy.changed");
    expect(audits.length).toBe(1);
    expect(audits[0].payload?.settings).toEqual({
      "pipeline.retry.report.attempts": "1",
    });
  });
});

describe("Issue #4782 S3 — pipeline-policy route source pins", () => {
  it("the route lives in the Worker module, wired through core.ts (#6914)", () => {
    expect(src("server/routes/pipelinePolicyWorkerApi.ts")).toContain(
      "/api/trading/settings/pipeline-policy",
    );
    expect(src("server/routes/pipelinePolicyWorkerApi.ts")).toContain(
      "validatePipelinePolicySetting",
    );
    expect(src("server/routes/core.ts")).toContain("handlePipelinePolicyWorkerRoutes");
    expect(src("server/routes/handlers/reports.ts")).not.toContain(
      "/trading/settings/pipeline-policy",
    );
  });
});
