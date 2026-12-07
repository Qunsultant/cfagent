// @vitest-environment node
/**
 * Issue #2981 (monetization Phase 2.18) — digest content provider,
 * route level. Issue #6798 (D11): the run-due route no longer sends
 * inline — it dispatches the digest pass to the discrete-job
 * workflow, and the executor runs the content provider there
 * (projection highlights + operator override; other-tenant rows
 * never leak). These tests pin the route's queued receipt and the
 * itemsByUser the dispatch carries; the send behaviour itself is
 * pinned in tests/discrete_job_executors_6798.test.ts.
 *
 * Harness mirrors tests/lifecycle_digest_pass_2659.test.ts
 * (MockD1Database over node:sqlite). The agent_reports rows are
 * seeded directly into the mock's sqlite handle after
 * ensureAuditReportSchema creates the projection table.
 */
import { describe, expect, it, vi } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import {
  createD1LifecycleDb,
  D1LifecycleAdapter,
  ensureLifecycleSchema,
} from "../src/data/d1LifecycleAdapter";
import {
  createD1AuditReportDb,
  ensureAuditReportSchema,
} from "../src/data/d1AuditReportAdapter";
import {
  handleAgenticPaymentsRoutes,
  type AgenticPaymentsRouteDeps,
} from "../src/server/routes/handlers/agenticPayments";

/** Minimal D1Database stand-in over node:sqlite (mirrors #2659). */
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
            return db
              .prepare(sql)
              .all(...(params as any[]))
              .map((row: any) => Object.values(row));
          },
        };
      },
    };
  }
  // S1 (#6115): the batched writes (plan + version row, identity +
  // child row) call D1Database.batch(), which this stand-in did
  // not implement — the batched adapters never ran through it
  // before S1. Mirrors tests/mock-d1.ts (the shared stand-in).
  async batch(statements: any[]) {
    const results: any[] = [];
    this.sqlite.exec("BEGIN");
    try {
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      this.sqlite.exec("COMMIT");
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
    return results;
  }

}

async function setup() {
  const mock = new MockD1Database();
  const db = createD1LifecycleDb(mock as unknown as D1Database);
  await ensureLifecycleSchema(db);
  await ensureAuditReportSchema(createD1AuditReportDb(mock as unknown as D1Database));
  const emailSend = vi.fn(async () => undefined);
  const started: Array<{ job: string; params: Record<string, unknown> }> = [];
  const env: Record<string, unknown> = {
    AGENT_DB: mock,
    COMMERCIAL_STORE_OPERATORS: "op1",
    EMAIL: { send: emailSend },
    LIFECYCLE_UNSUBSCRIBE_SECRET: "route-test-secret",
    SERVICE_USER_LOGIN: "svc",
    // Issue #6798 (D11) — the route dispatches through this seam;
    // the workflow itself never starts in this test.
    DISCRETE_JOB_DISPATCH_SEAMS: {
      startWorkflow: async (job: string, params: Record<string, unknown>) => {
        started.push({ job, params });
        return { instanceId: "wf-digest-2981" };
      },
    },
  };
  const ctx = {
    env,
    getOrm: () => ({}),
    audit: vi.fn(),
  } as unknown as AgenticPaymentsRouteDeps;
  const store = new D1LifecycleAdapter(db);
  return { ctx, emailSend, mock, store, started };
}

const RUN_DUE = "/payments/agentic/commercial/lifecycle/digest/run-due";

function req(method: string, path: string, login: string | null, body?: unknown) {
  return new Request(`https://agent.internal${path}`, {
    method,
    headers: {
      ...(login ? { "x-user-login": login } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function call(
  ctx: AgenticPaymentsRouteDeps,
  method: string,
  path: string,
  login: string | null,
  body?: unknown,
) {
  const url = new URL(`https://agent.internal${path}`);
  return handleAgenticPaymentsRoutes(undefined, undefined, ctx, req(method, path, login, body), url, url.pathname, "sess-1");
}

function seedReport(
  mock: MockD1Database,
  over: {
    tenant: string;
    reportId: string;
    title: string;
    summary: string;
    createdAtMs: number;
  },
) {
  mock.sqlite
    .prepare(
      `INSERT INTO agent_reports (tenant_id, workspace_id, report_id, run_id, generation_id, title, source, summary, body, created_at_ms, updated_at_ms, version, provenance_writer, provenance_source_do, provenance_source_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      over.tenant,
      "primary",
      over.reportId,
      `run-${over.reportId}`,
      null,
      over.title,
      "screener",
      over.summary,
      "{}",
      over.createdAtMs,
      over.createdAtMs,
      1,
      "test-seed",
      "test-do",
      "1",
    );
}

async function subscribe(
  ctx: AgenticPaymentsRouteDeps,
  store: D1LifecycleAdapter,
) {
  await call(ctx, "POST", "/payments/agentic/commercial/lifecycle/preferences", "u1", {
    userId: "u1",
    tenantId: "t1",
    digestEnabled: true,
  });
  await store.setSubscriberEmail("u1", "t1", "u1@example.com");
}

describe("digest run-due tick path with the content provider (#2981)", () => {
  it("tick (no itemsByUser) queues the pass with an empty override — the executor reads the projection", async () => {
    const { ctx, emailSend, mock, store, started } = await setup();
    await subscribe(ctx, store);
    const now = Date.now();
    seedReport(mock, {
      tenant: "t1",
      reportId: "r-recent",
      title: "Screener highlights",
      summary: "AAPL flagged",
      createdAtMs: now - 3600_000,
    });

    const run = await call(ctx, "POST", RUN_DUE, "svc", {});
    const body = (await run?.json()) as any;
    expect(run?.status).toBe(200);
    expect(body.code).toBe("SUCCESS_LIFECYCLE_DIGEST_QUEUED");
    expect(body.fired).toBe(true);
    expect(body.queued).toBe(true);
    expect(body.workflowInstanceId).toBe("wf-digest-2981");
    expect(body.dateKey).toBeTruthy();
    // The route sends nothing itself: the send (with projection
    // highlights) is the executor's job.
    expect(emailSend).not.toHaveBeenCalled();
    expect(started).toHaveLength(1);
    expect(started[0].job).toBe("lifecycle-digest");
    expect(started[0].params).toMatchObject({ itemsByUser: {}, trigger: "scheduled" });
  });

  it("operator itemsByUser override rides the dispatch (it wins over projection rows in the executor)", async () => {
    const { ctx, emailSend, mock, store, started } = await setup();
    await subscribe(ctx, store);
    seedReport(mock, {
      tenant: "t1",
      reportId: "r-recent",
      title: "Screener highlights",
      summary: "AAPL flagged",
      createdAtMs: Date.now() - 3600_000,
    });

    const run = await call(ctx, "POST", RUN_DUE, "svc", {
      itemsByUser: { u1: ["manual highlight"] },
    });
    const body = (await run?.json()) as any;
    expect(body.code).toBe("SUCCESS_LIFECYCLE_DIGEST_QUEUED");
    expect(body.queued).toBe(true);
    expect(emailSend).not.toHaveBeenCalled();
    expect(started).toHaveLength(1);
    expect(started[0].params).toMatchObject({
      itemsByUser: { u1: ["manual highlight"] },
      trigger: "scheduled",
    });
  });

  it("tick with no projection rows still queues (the honest skip is the executor's)", async () => {
    const { ctx, emailSend, store, started } = await setup();
    await subscribe(ctx, store);
    const run = await call(ctx, "POST", RUN_DUE, "svc", {});
    const body = (await run?.json()) as any;
    expect(body.code).toBe("SUCCESS_LIFECYCLE_DIGEST_QUEUED");
    expect(body.queued).toBe(true);
    expect(emailSend).not.toHaveBeenCalled();
    expect(started).toHaveLength(1);
  });
});
