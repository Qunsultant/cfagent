// @vitest-environment node
/**
 * Issue #6798 — discrete-job executors, direct: the Worker-side bodies
 * of the four registry jobs, run without a workflow and without the
 * routes/ticks that dispatch them.
 *
 * - lifecycle-digest: the run-due route's send behaviour moved here
 *   (operator itemsByUser override, tenant-projection highlights,
 *   once-per-day guard, day marker) — the route tests pin only the
 *   queued receipt now.
 * - reports-index-backfill: the guard-skip path and
 *   latestSuccessfulBackfillRunAt against seeded ledger rows; the
 *   full path against seeded D1 reports.
 * - opportunity-hunt: the unbound-store named failure (the full
 *   path needs live feed stores / fetch and is covered by the tick
 *   tests through the dispatch seams). The index-refresh executor
 *   is deprecated in place (#6799 — the refresh rides the feed
 *   job); its direct-call test below pins that the retired
 *   function still executes, not that any live path dispatches it.
 */
import { describe, expect, it, vi } from "vitest";
import { MockD1Database } from "./mock-d1";
import {
  executeIndexRefreshJob,
  executeLifecycleDigestJob,
  executeOpportunityHuntJob,
  executeReportsIndexBackfillJob,
  foldReportsBackfillRunOutcome,
  latestSuccessfulBackfillRunAt,
} from "../src/supra/supraflo/core/discreteJobExecutors";
import {
  createD1LifecycleDb,
  D1LifecycleAdapter,
  ensureLifecycleSchema,
} from "../src/data/d1LifecycleAdapter";
import { digestDayKey } from "../src/data/lifecyclePorts";
import {
  createD1JobRunRecordDb } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";
import {
  ensureJobRunRecordsSchema  } from "@supra/flo/data/ports/createJobRunRecordPorts";
import { createAuditReportAdapter } from "../src/data/createAuditReportPorts";
import { ensureAuditReportSchema } from "../src/data/d1AuditReportAdapter";
import { listD1JobOutcomes } from "../src/services/runLedgerReads";

const NOW_MS = new Date("2026-11-29T12:00:00.000Z").getTime();
const DAY = digestDayKey(NOW_MS);

async function lifecycleEnv(opts: { withEmail?: boolean } = {}) {
  const mock = new MockD1Database();
  const db = createD1LifecycleDb(mock as unknown as D1Database);
  await ensureLifecycleSchema(db);
  const emailSend = vi.fn(async () => undefined);
  const env: Record<string, unknown> = {
    AGENT_DB: mock,
    COMMERCIAL_STORE_OPERATORS: "op1",
    ...(opts.withEmail === false ? {} : { EMAIL: { send: emailSend } }),
    LIFECYCLE_UNSUBSCRIBE_SECRET: "test-secret",
    SERVICE_USER_LOGIN: "svc",
  };
  const store = new D1LifecycleAdapter(db);
  return { env, emailSend, mock, store };
}

async function subscribe(store: D1LifecycleAdapter) {
  await store.setPreferences({ userId: "u1", tenantId: "t1", digestEnabled: true });
  await store.setSubscriberEmail("u1", "t1", "u1@example.com");
}

function seedReport(
  mock: MockD1Database,
  over: { tenant: string; reportId: string; title: string; summary: string; createdAtMs: number },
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

describe("lifecycle-digest executor (#6798)", () => {
  it("refuses without AGENT_DB (named failure, no marker)", async () => {
    await expect(
      executeLifecycleDigestJob({} as never, { nowMs: NOW_MS }),
    ).rejects.toThrow("lifecycle_digest_store_unbound");
  });

  it("refuses without an email transport, writing no marker", async () => {
    const { env, store } = await lifecycleEnv({ withEmail: false });
    await subscribe(store);
    await expect(
      executeLifecycleDigestJob(env as never, { nowMs: NOW_MS }),
    ).rejects.toThrow("lifecycle_digest_sender_unbound");
    expect(await store.hasDigestPassRun(DAY)).toBe(false);
  });

  it("skips when the day is already marked and sends nothing", async () => {
    const { env, emailSend, store } = await lifecycleEnv();
    await subscribe(store);
    await store.markDigestPassRun(DAY);
    const out = await executeLifecycleDigestJob(env as never, { nowMs: NOW_MS });
    expect(out).toMatchObject({
      job: "lifecycle-digest",
      outcome: "skipped",
      descriptor: "already-ran-today",
      detail: DAY,
    });
    expect(emailSend).not.toHaveBeenCalled();
  });

  it("sends to an opted-in subscriber with operator items and marks the day", async () => {
    const { env, emailSend, store } = await lifecycleEnv();
    await subscribe(store);
    const out = await executeLifecycleDigestJob(env as never, {
      itemsByUser: { u1: ["hello"] },
      nowMs: NOW_MS,
    });
    expect(out.outcome).toBe("success");
    expect(out.descriptor).toContain("sent=1");
    expect(emailSend).toHaveBeenCalledTimes(1);
    expect(((emailSend.mock.calls[0][0] as any).text as string)).toContain("hello");
    expect(await store.hasDigestPassRun(DAY)).toBe(true);
    // A second direct dispatch the same day is a skip, not a resend.
    const again = await executeLifecycleDigestJob(env as never, { nowMs: NOW_MS });
    expect(again.outcome).toBe("skipped");
    expect(emailSend).toHaveBeenCalledTimes(1);
  });

  it("tick (no itemsByUser) sends projection highlights, never stale or other-tenant rows", async () => {
    const { env, emailSend, mock, store } = await lifecycleEnv();
    await subscribe(store);
    const adapter = createAuditReportAdapter({ AGENT_DB: mock as never });
    await ensureAuditReportSchema(adapter!.db);
    seedReport(mock, {
      tenant: "t1",
      reportId: "r-recent",
      title: "Screener highlights",
      summary: "AAPL flagged",
      createdAtMs: NOW_MS - 3600_000,
    });
    seedReport(mock, {
      tenant: "t1",
      reportId: "r-old",
      title: "Stale highlights",
      summary: "OLD flagged",
      createdAtMs: NOW_MS - 5 * 24 * 3600_000,
    });
    seedReport(mock, {
      tenant: "t2",
      reportId: "r-other",
      title: "Other tenant highlights",
      summary: "OTHER flagged",
      createdAtMs: NOW_MS - 3600_000,
    });
    const out = await executeLifecycleDigestJob(env as never, { nowMs: NOW_MS });
    expect(out.outcome).toBe("success");
    expect(emailSend).toHaveBeenCalledTimes(1);
    const sentBody = ((emailSend.mock.calls[0][0] as any).text as string);
    expect(sentBody).toContain("Screener highlights: AAPL flagged");
    expect(sentBody).not.toContain("Stale highlights");
    expect(sentBody).not.toContain("Other tenant highlights");
    expect(await store.hasDigestPassRun(DAY)).toBe(true);
  });
});

describe("reports-index-backfill executor (#6798)", () => {
  const stubIndexEnv = {
    AI: { run: async () => ({ data: [[0.1, 0.2]] }) },
    VECTOR_MEMORY: { upsert: async () => {} },
  };

  async function backfillEnv() {
    const mock = new MockD1Database();
    await ensureJobRunRecordsSchema(createD1JobRunRecordDb(mock as never));
    return { mock, env: { ...stubIndexEnv, AGENT_DB: mock } as never };
  }

  async function seedReports(mock: MockD1Database) {
    const adapter = createAuditReportAdapter({ AGENT_DB: mock as never });
    await ensureAuditReportSchema(adapter!.db);
    let ms = 0;
    for (const r of [
      { id: "r1", title: "t1", source: "research_report", summary: "s" },
      { id: "r2", title: "t2", source: "retention", summary: "" },
      { id: "r3", title: "t3", source: "screener", summary: "s" },
    ]) {
      ms += 1;
      await adapter!.recordReport({
        tenantId: "test-tenant",
        workspaceId: "test-workspace",
        reportId: r.id,
        runId: r.id,
        generationId: r.id,
        title: r.title,
        source: r.source,
        summary: r.summary,
        body: "",
        createdAtMs: ms,
        updatedAtMs: ms,
        version: 1,
        provenanceWriter: "discrete_job_executors_6798.test.ts",
        provenanceSourceDo: "test",
        provenanceSourceVersion: "1",
        linkedJobRunId: null,
        userLogin: "tester",
        bodyR2Key: null,
      });
    }
  }

  it("refuses without AGENT_DB (named failure)", async () => {
    await expect(
      executeReportsIndexBackfillJob({} as never, { nowMs: NOW_MS }),
    ).rejects.toThrow("reports_backfill_store_unbound");
  });

  it("guard-skips on a recent successful row and folds nothing new", async () => {
    const { mock, env } = await backfillEnv();
    const recentAt = new Date(NOW_MS - 6 * 24 * 60 * 60 * 1000).toISOString();
    await foldReportsBackfillRunOutcome(env, {
      ranAt: recentAt,
      status: "completed",
      trigger: "scheduled",
    });
    const out = await executeReportsIndexBackfillJob(env, { nowMs: NOW_MS });
    expect(out).toMatchObject({
      job: "reports-index-backfill",
      outcome: "skipped",
      detail: recentAt,
    });
    expect(out.descriptor).toMatch(/^too-soon/);
    expect(await listD1JobOutcomes({ AGENT_DB: mock }, { limit: 10 })).toHaveLength(1);
  });

  it("latestSuccessfulBackfillRunAt: null when empty, the row after a success, null after only failures, max of two", async () => {
    const { mock, env } = await backfillEnv();
    expect(await latestSuccessfulBackfillRunAt(env)).toBeNull();
    const failedAt = new Date(NOW_MS - 2 * 24 * 60 * 60 * 1000).toISOString();
    await foldReportsBackfillRunOutcome(env, {
      ranAt: failedAt,
      status: "failed",
      trigger: "scheduled",
      codedError: "reports_index_backfill_failed",
    });
    expect(await latestSuccessfulBackfillRunAt(env)).toBeNull();
    const firstAt = new Date(NOW_MS - 8 * 24 * 60 * 60 * 1000).toISOString();
    const secondAt = new Date(NOW_MS - 9 * 24 * 60 * 60 * 1000).toISOString();
    await foldReportsBackfillRunOutcome(env, { ranAt: secondAt, status: "completed", trigger: "scheduled" });
    await foldReportsBackfillRunOutcome(env, { ranAt: firstAt, status: "completed", trigger: "scheduled" });
    expect(await latestSuccessfulBackfillRunAt(env)).toBe(firstAt);
  });

  it("runs the full backfill and folds its own run row", async () => {
    const { mock, env } = await backfillEnv();
    await seedReports(mock);
    const out = await executeReportsIndexBackfillJob(env, { nowMs: NOW_MS });
    expect(out.outcome).toBe("success");
    expect(out.descriptor).toBe("backfilled 2 rows across 1 pages (3 rows)");
    const runs = await listD1JobOutcomes({ AGENT_DB: mock }, { limit: 10 });
    expect(runs).toHaveLength(1);
    expect(runs[0].id).toBe(`reports-index-backfill:${new Date(NOW_MS).toISOString()}`);
    expect(runs[0].kind).toBe("reports");
    expect(runs[0].origin).toBe("reports-index-backfill");
    expect(runs[0].trigger).toBe("scheduled");
    expect(runs[0].status).toBe("completed");
    expect(runs[0].scanned).toBe(3);
    expect(runs[0].matched).toBe(2);
  });
});

describe("opportunity-hunt / index-refresh executors, unbound stores (#6798)", () => {
  it("hunt returns a failure outcome naming the store-unbound error", async () => {
    // Issue #6734 — a hunt failure returns a failure outcome, never a
    // throw, so the tick's hunt branch can record the tick error
    // without recording a second row; the failure record itself is
    // best-effort (here AGENT_DB is unbound, so no row can land).
    const out = await executeOpportunityHuntJob({} as never, {
      nowMs: NOW_MS,
    });
    expect(out).toMatchObject({
      job: "opportunity-hunt",
      outcome: "failure",
    });
    expect(out.error ?? out.descriptor).toContain(
      "opportunity_hunt_store_unbound",
    );
  });

  it("index refresh refuses without AGENT_DB (named failure)", async () => {
    await expect(
      executeIndexRefreshJob({} as never, { nowMs: NOW_MS }),
    ).rejects.toThrow("index_refresh_store_unbound");
  });
});
