// @vitest-environment node
/**
 * Issue #6715 — feed dispatch dies stillborn in the async-job
 * replay before the dispatch start.
 *
 * The selection stays externalized through the existing
 * HTTP_DELIVERY_MODE resolver: sync delivery runs the feed route
 * directly; queued delivery keeps the async job as the durable
 * outcome wrapper, but the feed dispatch must be created in
 * the request/door path before that wrapper is submitted or
 * claimed. These pins cover the DO entry decision, the feed
 * route start/await modes, the executor replay header, manual
 * retry, and recovery re-arm instance preservation.
 * TDD: written before the implementation.
 */
import { asyncJobTestDb, ensureAsyncJobTestSchema } from "./async-job-test-db";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";

vi.mock("agents", () => {
  return {
    Agent: class MockAgent {
      ctx: any;
      env: any;
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
      }
      async schedule(_when: unknown, _callback: string, _payload?: unknown, _options?: unknown) {
        return { id: "mock-schedule" };
      }
      async scheduleEvery(_intervalSeconds: number, _callback: string, _payload?: unknown) {
        return { id: "mock-schedule" };
      }
    },
  };
});
vi.mock("@cloudflare/ai-chat", () => {
  return {
    AIChatAgent: class MockAIChatAgent {
      ctx: any;
      env: any;
      messages: any[];
      constructor(ctx: any, env: any) {
        this.ctx = ctx;
        this.env = env;
        this.messages = [];
      }
    },
  };
});

import { OrchestratorWorkerHost as OrchestratorAgent } from "../src/supra/supravia/adapters/orchestratorWorkerHost";
import {
  executeAsyncJob,
  recoverStaleRunningAsyncJobs,
  retryAsyncJob,
  type AsyncJobsDeps,
} from "../src/supra/supraflo/index";
import {
  handleDataProviderRoutes,
  type DataProviderRoutesDeps,
  type FeedPipelineDoorLike,
} from "../src/server/routes/handlers/dataProviders";
import { createAsyncJobPorts   } from "@supra/flo/data/ports/createAsyncJobPorts";
import { InMemoryFeedDatasetStore } from "@supra/tap";
import { MockSqlStorage, MockD1Database } from "./mock-sql";

const SESSION_KEY = "feed-dispatch-stillborn-6715";
const MIN = 60 * 1000;
const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();

function makeAgent() {
  const sql = new MockSqlStorage();
  const kv = new Map<string, unknown>();
  const ctx = {
    storage: {
      sql,
      get: async (key: string) => kv.get(key),
      put: async (key: string, value: unknown) => {
        kv.set(key, value);
      },
      delete: async (key: string) => {
        kv.delete(key);
      },
    },
    id: { toString: () => SESSION_KEY },
  } as any;
  const agent: any = Object.create(OrchestratorAgent.prototype);
  agent.ctx = ctx;
  agent.env = { APP_ENV: "TEST" } as any;
  const routeRequestCalls: Request[] = [];
  agent.routeRequest = async (request: Request) => {
    routeRequestCalls.push(request);
    if (request.headers.get("x-feed-dispatch-start-only") === "1") {
      return Response.json(
        { jobId: "alpaca-quotes", dispatchId: "wf-feed-6715", residency: "workflow", status: "queued" },
        { status: 202 },
      );
    }
    return Response.json({ run: { runId: "run-sync", status: "completed" }, feed: {} });
  };
  const submitAsyncJobCalls: Array<Record<string, any>> = [];
  agent.submitAsyncJob = async (job: Record<string, any>) => {
    submitAsyncJobCalls.push(job);
    return {
      jobId: "job:test-queued",
      status: "queued" as const,
      statusUrl: "/api/jobs/job:test-queued",
    };
  };
  return { agent, routeRequestCalls, submitAsyncJobCalls };
}

function postFeed(agent: any, path: string, headers: Record<string, string> = {}) {
  return agent.onRequest(
    new Request(`https://agent.test${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-login": "alice",
        "x-async-eligible": "1",
        ...headers,
      },
      body: JSON.stringify({ symbols: ["AAPL"] }),
    }),
  );
}

describe("feed dispatch entry selection (#6715)", () => {
  it("queued delivery starts the workflow before enqueue and stamps the instance id", async () => {
    const { agent, routeRequestCalls, submitAsyncJobCalls } = makeAgent();
    const res = await postFeed(agent, "/data-providers/alpaca/feed-run", {
      "x-feed-dispatch-id": "client-spoofed", "x-feed-residency": "host",
    });
    expect(res.status).toBe(202);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.jobId).toBe("job:test-queued");
    expect(routeRequestCalls).toHaveLength(1);
    expect(routeRequestCalls[0].headers.get("x-feed-dispatch-start-only")).toBe("1");
    expect(routeRequestCalls[0].headers.get("x-feed-dispatch-id")).toBeNull();
    expect(routeRequestCalls[0].headers.get("x-feed-residency")).toBeNull();
    expect(submitAsyncJobCalls).toHaveLength(1);
    expect(submitAsyncJobCalls[0].capability).toBe("http.request");
    expect(submitAsyncJobCalls[0].payload.feedDispatchId).toBe("wf-feed-6715");
    expect(submitAsyncJobCalls[0].payload.pathAndQuery).toBe("/data-providers/alpaca/feed-run");
  });

  it("sync delivery returns the settled route response with no async job minted", async () => {
    const { agent, routeRequestCalls, submitAsyncJobCalls } = makeAgent();
    const res = await postFeed(agent, "/data-providers/alpaca/feed-run", {
      "x-delivery-mode": "sync",
      "x-feed-dispatch-id": "client-spoofed",
      "x-feed-residency": "host",
      "x-feed-dispatch-start-only": "1",
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(body.run.runId).toBe("run-sync");
    expect(routeRequestCalls).toHaveLength(1);
    expect(routeRequestCalls[0].headers.get("x-feed-dispatch-start-only")).toBeNull();
    expect(routeRequestCalls[0].headers.get("x-feed-dispatch-id")).toBeNull();
    expect(routeRequestCalls[0].headers.get("x-feed-residency")).toBeNull();
    expect(submitAsyncJobCalls).toHaveLength(0);
  });

  it("a start refusal returns by name and mints no async job", async () => {
    const { agent, routeRequestCalls, submitAsyncJobCalls } = makeAgent();
    agent.routeRequest = async (request: Request) => {
      routeRequestCalls.push(request);
      return Response.json(
        { error: "Job is running", code: "job_already_running" },
        { status: 409 },
      );
    };
    const res = await postFeed(agent, "/data-providers/alpaca/feed-run");
    expect(res.status).toBe(409);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe("job_already_running");
    expect(submitAsyncJobCalls).toHaveLength(0);
  });

  it("feed-jobs retry starts before enqueue; pause remains a plain queued control op", async () => {
    const retry = makeAgent();
    const retryRes = await postFeed(
      retry.agent,
      "/data-providers/yahoo/feed-jobs/yahoo-technicals/retry",
    );
    expect(retryRes.status).toBe(202);
    expect(retry.routeRequestCalls).toHaveLength(1);
    expect(retry.routeRequestCalls[0].headers.get("x-feed-dispatch-start-only")).toBe("1");
    expect(retry.submitAsyncJobCalls[0].payload.feedDispatchId).toBe("wf-feed-6715");
    expect(retry.submitAsyncJobCalls[0].payload.feedResidency).toBe("workflow");

    const pause = makeAgent();
    const pauseRes = await postFeed(
      pause.agent,
      "/data-providers/yahoo/feed-jobs/yahoo-technicals/pause",
    );
    expect(pauseRes.status).toBe(202);
    expect(pause.routeRequestCalls).toHaveLength(0);
    expect(pause.submitAsyncJobCalls).toHaveLength(1);
    expect(pause.submitAsyncJobCalls[0].payload.feedDispatchId).toBeUndefined();
  });
});

function makeRouteCtx(door: Record<string, unknown>): DataProviderRoutesDeps {
  return {
    env: {} as any,
    sql: new MockSqlStorage() as any,
    userLogin: "alice",
    recordAudit: async () => undefined,
    feedDatasetStore: new InMemoryFeedDatasetStore(),
    feedPipelineDoor: door as unknown as FeedPipelineDoorLike,
  };
}

async function callFeedRun(
  ctx: DataProviderRoutesDeps,
  headers: Record<string, string>,
): Promise<Response> {
  const url = new URL("https://agent.test/data-providers/alpaca/feed-run");
  const res = await handleDataProviderRoutes(undefined, undefined, ctx, new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ symbols: ["AAPL"] }),
    }), url, url.pathname, SESSION_KEY);
  if (!res) throw new Error("feed-run route did not match");
  return res;
}

describe("feed route start/await modes (#6715)", () => {
  it("start-only mode starts the workflow and returns the instance acceptance", async () => {
    const starts: unknown[] = [];
    const ctx = makeRouteCtx({
      startFeedPipelineJobDispatch: async (jobId: string, opts: unknown) => {
        starts.push({ jobId, opts });
        return { jobId, dispatchId: "wf-route-6715", residency: "host" };
      },
      runPipelineJob: async () => {
        throw new Error("runPipelineJob must not start a second workflow");
      },
    });
    const res = await callFeedRun(ctx, { "x-feed-dispatch-start-only": "1" });
    expect(res.status).toBe(202);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.dispatchId).toBe("wf-route-6715");
    expect(body.residency).toBe("host");
    expect(starts).toHaveLength(1);
    expect((starts[0] as any).jobId).toBe("alpaca-quotes");
    expect((starts[0] as any).opts.runInputs).toEqual({ symbols: ["AAPL"] });
  });

  it("outcome mode awaits the stamped instance instead of starting again", async () => {
    const awaits: unknown[] = [];
    const ctx = makeRouteCtx({
      awaitFeedPipelineJobDispatch: async (jobId: string, instanceId: string, residency?: string) => {
        awaits.push({ jobId, instanceId, residency });
        return {
          jobId,
          runId: "run-outcome-6715",
          state: "failed",
          error: "FEED_JOB_NOT_CONFIGURED: provider is not configured",
        };
      },
      runPipelineJob: async () => {
        throw new Error("runPipelineJob must not start a second workflow");
      },
    });
    const res = await callFeedRun(ctx, { "x-feed-dispatch-id": "wf-route-6715", "x-feed-residency": "host" });
    expect(res.status).toBe(500);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe("FEED_JOB_NOT_CONFIGURED");
    expect(awaits).toEqual([{ jobId: "alpaca-quotes", instanceId: "wf-route-6715", residency: "host" }]);
  });
});

function makeSql(db: DatabaseSync) {
  return {
    exec: (query: string, ...args: unknown[]) => {
      const stmt = db.prepare(query);
      if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
        return stmt.all(...(args as never[])) as unknown[];
      }
      const info = stmt.run(...(args as never[]));
      const out = [] as unknown[] & { rowsWritten?: number };
      out.rowsWritten = Number(info.changes);
      return out;
    },
  };
}

const BASE_DDL = `CREATE TABLE IF NOT EXISTS mas_async_jobs (
  job_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, capability TEXT NOT NULL,
  display_name TEXT NOT NULL, status TEXT NOT NULL, payload_json TEXT NOT NULL,
  result_json TEXT, response_status INTEGER, error TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, started_at TEXT, completed_at TEXT,
  tenant_id TEXT, parent_job_id TEXT, job_kind TEXT, channel TEXT, not_before TEXT,
  stage TEXT, chain_id TEXT, stuck_alerted_at TEXT, trigger TEXT, attempts_json TEXT,
  triggered_by TEXT, schedule_id TEXT, last_activity_at TEXT, error_code TEXT, host_version TEXT
)`;

interface AsyncHarness {
  db: DatabaseSync;
  ctx: AsyncJobsDeps;
  routeRequest: ReturnType<typeof vi.fn>;
}

function makeAsyncHarness(): AsyncHarness {
  const db = new DatabaseSync(":memory:");
  const sql = makeSql(db);
  const routeRequest = vi.fn(async () => new Response("ok", { status: 200 }));
  const ctx = {
    env: { AGENT_DB: asyncJobTestDb(sql as never) },
    agentCtx: { storage: { sql } },
    ensureTables: () => {
      sql.exec(BASE_DDL);
      return sql;
    },
    sessionKey: () => "owner-login-1",
    schedule: async () => ({}),
    audit: () => undefined,
    getOrm: () => {
      throw new Error("no orm in 6715 harness");
    },
    routeRequest,
  } as unknown as AsyncJobsDeps;
  return { db, ctx, routeRequest };
}

async function insertQueued(
  h: AsyncHarness,
  jobId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const sql = makeSql(h.db);
  h.ctx.ensureTables();
  await createAsyncJobPorts({ AGENT_DB: new MockD1Database(sql as never) }).queue.insertQueued({
    jobId,
    sessionId: "owner-login-1",
    capability: "http.request",
    displayName: "Seeded feed dispatch",
    payloadJson: JSON.stringify(payload),
    nowIso: new Date().toISOString(),
  });
}

async function seedRow(
  h: AsyncHarness,
  row: {
    jobId: string;
    status: string;
    payload: Record<string, unknown>;
    startedAt?: string;
    lastActivityAt?: string;
  },
): Promise<void> {
  h.ctx.ensureTables();
  ensureAsyncJobTestSchema(makeSql(h.db) as never);
  h.db
    .prepare(
      "INSERT INTO mas_async_jobs (job_id, session_id, capability, display_name, status, payload_json, created_at, updated_at, started_at, last_activity_at) VALUES (?, 'owner-login-1', 'http.request', 'Seeded feed dispatch', ?, ?, ?, ?, ?, ?)",
    )
    .run(
      row.jobId,
      row.status,
      JSON.stringify(row.payload),
      row.startedAt ?? isoAgo(30 * MIN),
      row.startedAt ?? isoAgo(30 * MIN),
      row.startedAt ?? null,
      row.lastActivityAt ?? null,
    );
}

function readRow(h: AsyncHarness, jobId: string): Record<string, unknown> {
  return h.db.prepare("SELECT * FROM mas_async_jobs WHERE job_id = ?").get(jobId) as Record<string, unknown>;
}

function allRows(h: AsyncHarness): Array<Record<string, unknown>> {
  return h.db.prepare("SELECT * FROM mas_async_jobs").all() as Array<Record<string, unknown>>;
}

const feedPayload = (extra: Record<string, unknown> = {}) => ({
  method: "POST",
  pathAndQuery: "/data-providers/alpaca/feed-run",
  headers: { "x-user-login": "alice", "content-type": "application/json" },
  body: JSON.stringify({ symbols: ["AAPL"] }),
  ...extra,
});

describe("async executor, retry, and recovery (#6715)", () => {
  it("executor replay carries the stamped feed dispatch id and does not start-only", async () => {
    const h = makeAsyncHarness();
    const seen: Request[] = [];
    h.routeRequest.mockImplementation(async (request: Request) => {
      seen.push(request);
      return Response.json({ run: { runId: "run-exec", status: "completed" }, feed: {} });
    });
    await insertQueued(h, "job-feed-exec", feedPayload({ feedDispatchId: "wf-exec-6715", feedResidency: "host" }));
    await executeAsyncJob(undefined, undefined, h.ctx, { jobId: "job-feed-exec" });
    expect(readRow(h, "job-feed-exec").status).toBe("completed");
    expect(seen).toHaveLength(1);
    expect(seen[0].headers.get("x-feed-dispatch-id")).toBe("wf-exec-6715");
    expect(seen[0].headers.get("x-feed-residency")).toBe("host");
    expect(seen[0].headers.get("x-feed-dispatch-start-only")).toBeNull();
  });

  it("manual retry starts a fresh workflow before submitting the retry wrapper", async () => {
    const h = makeAsyncHarness();
    const starts: Request[] = [];
    h.routeRequest.mockImplementation(async (request: Request) => {
      starts.push(request);
      if (request.headers.get("x-feed-dispatch-start-only") !== "1") {
        throw new Error("retry must start before submit");
      }
      return Response.json(
        { jobId: "alpaca-quotes", dispatchId: "wf-retry-6715", residency: "host", status: "queued" },
        { status: 202 },
      );
    });
    await seedRow(h, { jobId: "job-feed-failed", status: "failed", payload: feedPayload() });
    const retried = await retryAsyncJob(undefined, undefined, h.ctx, "job-feed-failed");
    expect(starts).toHaveLength(1);
    expect(starts[0].headers.get("x-feed-dispatch-id")).toBeNull();
    const row = readRow(h, retried.jobId);
    const payload = JSON.parse(String(row.payload_json)) as Record<string, unknown>;
    expect(payload.retryOf).toBe("job-feed-failed");
    expect(payload.feedDispatchId).toBe("wf-retry-6715");
    expect(payload.feedResidency).toBe("host");
  });

  it("recovery re-arm preserves the stamped feed dispatch id", async () => {
    const h = makeAsyncHarness();
    await seedRow(h, {
      jobId: "job-feed-stale",
      status: "running",
      payload: feedPayload({ feedDispatchId: "wf-stale-6715", feedResidency: "host" }),
      startedAt: isoAgo(23 * MIN),
      lastActivityAt: isoAgo(30 * MIN),
    });
    const result = await recoverStaleRunningAsyncJobs(undefined, undefined, h.ctx);
    expect(result.rearmed).toBe(1);
    const rearmed = allRows(h).filter((row) => row.job_id !== "job-feed-stale");
    expect(rearmed).toHaveLength(1);
    const payload = JSON.parse(String(rearmed[0].payload_json)) as Record<string, unknown>;
    expect(payload.feedDispatchId).toBe("wf-stale-6715");
    expect(payload.feedResidency).toBe("host");
    expect(payload.recoveryRearmOf).toBe("job-feed-stale");
  });
});
