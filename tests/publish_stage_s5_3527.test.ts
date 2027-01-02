/**
 * Issue #3527 S5 — registration + surfacing for the two tick jobs
 * that S1–S4 left unobserved: the corpus sync and the reports
 * canonical-index sweep.
 *
 * Before S5 (characterization): the closed ScheduledJobId
 * vocabulary named only reflection/research/adaptation, neither
 * dispatch path was observed, neither rider was wrapped in
 * observeTickDispatch, and a run of either job — fired, skipped,
 * or failed — left NO record in the system: no
 * `scheduled_job.outcome` row in mas_events, no `mas_job_outcomes`
 * run row. The pins below assert the registered state:
 *
 * - the vocabulary and dispatch-path set grow by exactly the two
 *   jobs (the invariant is a closed, exact set — extended, not
 *   loosened);
 * - both queue.ts riders dispatch through observeTickDispatch
 *   under the new ids (a rejected dispatch now records a failure
 *   like the sibling jobs);
 * - each route records its summary outcome in the single
 *   mas_events sink from inside the route (the #2037 idiom):
 *   ran / skipped (guard reason) / failed (stable code);
 * - each ACTUAL run also records a mas_job_outcomes detail row
 *   (#1333) under a new kind ("corpus" / "reports") with the
 *   job's own per-item detail in deliveryStates (corpus:
 *   per-document integrity + index states by bucket key; sweep:
 *   page totals). A guard-skipped tick records NO run row —
 *   dispatch record only, the distinction the jobs' idiom draws;
 * - manual route invocations record with trigger "manual",
 *   background dispatches with "scheduled" (actor attribution);
 * - recording NEVER changes a route response: the S4 response
 *   shapes are pinned byte-for-byte in the characterization
 *   tests, and a context without an ORM degrades to no records,
 *   not to an error.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  SCHEDULED_JOB_OUTCOME_TYPE,
  buildScheduledJobOutcomePayload,
  isScheduledJobDispatchPath,
  isScheduledJobId,
  recordScheduledJobOutcome,
  type ScheduledJobOutcomeInput,
  type ScheduledJobOutcomeStore,
} from "../src/observability/scheduledJobOutcomes";
import { handleKnowledgeCorpusRoutes } from "../src/server/routes/handlers/knowledgeCorpus";
import { handleReportsRoutes } from "../src/server/routes/handlers/reports";
import {
  listJobOutcomes,
  recordJobOutcome,
} from "../src/supra/supraflo/core/jobOutcomes";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";
import { listD1JobOutcomes } from "../src/services/runLedgerReads";
import { foldReportsBackfillRunOutcome } from "../src/supra/supraflo/core/discreteJobExecutors";
import {
  createD1JobRunRecordDb } from "@supra/flo/data/adapters/d1JobRunRecordAdapter";
import {
  ensureJobRunRecordsSchema  } from "@supra/flo/data/ports/createJobRunRecordPorts";
import {
  createD1AuditEventDb,
  D1AuditEventStore,
} from "@supra/aud";
import { createAuditReportAdapter } from "../src/data/createAuditReportPorts";
import { ensureAuditReportSchema } from "../src/data/d1AuditReportAdapter";

const TRACE_ID = "0123456789abcdef0123456789abcdef";

/* ------------------------------------------------------------------ */
/* D1 audit sink (#6102)                                               */
/* ------------------------------------------------------------------ */

/**
 * #6102: the routes record their summary outcomes in D1 now, via
 * `recordScheduledJobOutcome` over `auditEventPort(ctx.env)` — the
 * write is awaited by the route, so a direct store read (no poll)
 * settles it. One fresh mock per test: the port is memoized per
 * env object, and the ctx env carries the mock.
 */
function makeD1Audit() {
  const mock = new MockD1Database();
  const store = new D1AuditEventStore(createD1AuditEventDb(mock as never));
  return { mock, store };
}

/**
 * #6101 step 8 follow-up — the backfill page reads D1 when
 * AGENT_DB is bound, so the section-C fixtures seed the report
 * rows into the mock D1 (the DO stub's reportRows no longer feed
 * the sweep once the binding is present). Oldest-first order:
 * r1, r2, r3.
 */
async function seedD1Reports(
  d1Mock: MockD1Database,
  rows: Array<{ id: string; title: string; source: string; summary: string; body: string; body_r2_key: string | null }>
) {
  const adapter = createAuditReportAdapter({ AGENT_DB: d1Mock as never });
  if (!adapter) throw new Error("seedD1Reports: no AGENT_DB");
  await ensureAuditReportSchema(adapter.db);
  let ms = 0;
  for (const r of rows) {
    ms += 1;
    await adapter.recordReport({
      tenantId: "test-tenant",
      workspaceId: "test-workspace",
      reportId: r.id,
      runId: r.id,
      generationId: r.id,
      title: r.title,
      source: r.source,
      summary: r.summary,
      body: r.body,
      createdAtMs: ms,
      updatedAtMs: ms,
      version: 1,
      provenanceWriter: "publish_stage_s5_3527.test.ts",
      provenanceSourceDo: "test",
      provenanceSourceVersion: "1",
      linkedJobRunId: null,
      userLogin: "tester",
      bodyR2Key: r.body_r2_key,
    });
  }
}

/**
 * #6101 step 8 follow-up — the D1 equivalent of the DO stub's
 * `failReports`: the agent_reports SELECT throws "store gone"
 * (schema CREATEs still run, so the failure lands on the read,
 * exactly where the old DO failure did).
 */
function failingD1Reports(d1Mock: MockD1Database) {
  const origPrepare = d1Mock.prepare.bind(d1Mock);
  (d1Mock as any).prepare = (sql: string) => {
    if (/^\s*select/i.test(sql) && sql.includes("agent_reports")) throw new Error("store gone");
    return origPrepare(sql);
  };
  return d1Mock;
}

/** The stubOrmEvents().outcomePayloads() read, against the D1 store. */
async function outcomePayloads(store: D1AuditEventStore) {
  // Insertion order, not findMany order: the unordered findMany
  // comes back newest-first off the (type, created_at DESC) index,
  // and the two guard-skipped rows can share a created_at
  // millisecond — so read the chain window, which is rowid ASC.
  const rows = await store.readChainWindow(0);
  return rows
    .filter((r) => r.type === SCHEDULED_JOB_OUTCOME_TYPE)
    .map((r) => JSON.parse(r.payload as unknown as string) as Record<string, any>);
}

/* ------------------------------------------------------------------ */
/* Fakes                                                               */
/* ------------------------------------------------------------------ */

/** mas_events stub behind the ORM events port shape the sink uses. */
function stubOrmEvents() {
  const created: Array<Record<string, any>> = [];
  return {
    created,
    outcomePayloads() {
      return created
        .filter((r) => r.type === SCHEDULED_JOB_OUTCOME_TYPE)
        .map((r) => r.payload as Record<string, any>);
    },
    events: {
      create: (row: Record<string, any>) => {
        created.push(row);
      },
      findMany: (options: { limit?: number }) =>
        [...created].reverse().slice(0, options.limit ?? created.length),
    },
  };
}

const JOB_OUTCOME_COLUMNS = [
  "id", "kind", "trigger", "status", "scanned", "matched", "coded_error",
  "report_url", "pdf_key", "xlsx_key", "csv_key", "delivery_json",
  "origin", "created_at",
] as const;

/**
 * Sql fake in the corpus_sync_p1169 / publish_stage_s4 style,
 * extended with a column-mapped mas_job_outcomes table so the
 * REAL #1333 adapter round-trips through it.
 */
function stubSql(options: { reportRows?: Array<Record<string, unknown>>; failReports?: boolean } = {}) {
  const settings = new Map<string, string>();
  const jobOutcomeRows = new Map<string, Record<string, unknown>>();
  const exec = (query: string, ...args: unknown[]) => {
    const q = String(query);
    if (q.includes("CREATE TABLE") || q.includes("CREATE INDEX")) return [];
    if (q.startsWith("SELECT value FROM mas_settings")) {
      const v = settings.get(String(args[0]));
      return v === undefined ? [] : [{ value: v }];
    }
    // #4386 (#4282 P6c): the settings get() now dispatches the
    // catalogue's Repository findById entry, so the Repository's
    // SELECT * shape arrives here; the row is the mapped record.
    if (q.startsWith("SELECT * FROM mas_settings WHERE")) {
      const v = settings.get(String(args[0]));
      return v === undefined ? [] : [{ key: String(args[0]), value: v }];
    }
    if (q.startsWith("DELETE FROM mas_settings")) {
      settings.delete(String(args[0]));
      return [];
    }
    if (q.startsWith("INSERT INTO mas_settings")) {
      settings.set(String(args[0]), String(args[1]));
      return [];
    }
    if (q.includes("mas_job_outcomes_meta")) {
      if (q.startsWith("SELECT")) return [];
      return [];
    }
    if (q.startsWith("INSERT OR REPLACE INTO mas_job_outcomes")) {
      const row: Record<string, unknown> = {};
      JOB_OUTCOME_COLUMNS.forEach((col, i) => {
        row[col] = args[i] ?? null;
      });
      jobOutcomeRows.set(String(args[0]), row);
      return [];
    }
    if (q.includes("FROM mas_job_outcomes")) {
      if (q.includes("COUNT(*)")) return [{ count: jobOutcomeRows.size }];
      if (q.includes("WHERE id = ?")) {
        const row = jobOutcomeRows.get(String(args[0]));
        return row ? [row] : [];
      }
      if (q.startsWith("DELETE")) return [];
      const rows = [...jobOutcomeRows.values()].sort((a, b) =>
        String(a.created_at) < String(b.created_at) ? 1 : -1
      );
      const limit = typeof args[args.length - 1] === "number" ? (args[args.length - 1] as number) : rows.length;
      return rows.slice(0, limit);
    }
    if (q.includes("FROM mas_reports")) {
      if (options.failReports) throw new Error("store gone");
      const rows = options.reportRows ?? [];
      const limit = typeof args[0] === "number" ? args[0] : 100;
      const offset = typeof args[1] === "number" ? args[1] : 0;
      return rows.slice(offset, offset + limit);
    }
    return [];
  };
  return { settings, jobOutcomeRows, exec: exec as any };
}

function stubRecordStore(records: Record<string, { contentHash: string }> = {}) {
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return records[key] as T | undefined;
    },
    async put(): Promise<void> {
      throw new Error("stub store is read-only");
    },
  };
}

function stubR2Bucket(pages: Array<Array<{ key: string; bytes: Uint8Array }>>) {
  const flat = pages.flat();
  return {
    async list(options?: { prefix?: string; cursor?: string }) {
      const idx = options?.cursor ? Number(options.cursor) : 0;
      const page = pages[idx] ?? [];
      return {
        objects: page.map((o) => ({ key: o.key })),
        truncated: idx + 1 < pages.length,
        cursor: idx + 1 < pages.length ? String(idx + 1) : undefined,
      };
    },
    async get(key: string) {
      const found = flat.find((o) => o.key === key);
      if (!found) return null;
      return {
        async arrayBuffer() {
          return found.bytes.buffer.slice(
            found.bytes.byteOffset,
            found.bytes.byteOffset + found.bytes.byteLength
          ) as ArrayBuffer;
        },
      };
    },
  };
}

/* ------------------------------------------------------------------ */
/* A. Registration: vocabulary, dispatch paths, tick wrap              */
/* ------------------------------------------------------------------ */

describe("A. registration (#3527 S5)", () => {
  it("the closed vocabulary names exactly the five tick jobs", () => {
    for (const job of ["reflection", "research", "adaptation", "corpus-sync", "reports-index-backfill"]) {
      expect(isScheduledJobId(job)).toBe(true);
    }
    expect(isScheduledJobId("digest")).toBe(false);
    expect(isScheduledJobId("corpus")).toBe(false);
    expect(isScheduledJobId("")).toBe(false);
  });

  it("both new dispatch paths are observed (POST only)", () => {
    expect(isScheduledJobDispatchPath("/knowledge/corpus-sync", "POST")).toBe(true);
    expect(isScheduledJobDispatchPath("/trading/reports/index-backfill-sweep", "POST")).toBe(true);
    expect(isScheduledJobDispatchPath("/knowledge/corpus-sync", "GET")).toBe(false);
    expect(isScheduledJobDispatchPath("/trading/reports/index-backfill-sweep", "GET")).toBe(false);
    // The paged manual backfill route is NOT a scheduled dispatch.
    expect(isScheduledJobDispatchPath("/trading/reports/index-backfill", "POST")).toBe(false);
  });

  it("payloads build for the new jobs with the tick linkage default", () => {
    const payload = buildScheduledJobOutcomePayload({
      job: "corpus-sync",
      outcome: "skipped",
      traceId: TRACE_ID,
      reason: "too-soon",
    });
    expect(payload.job).toBe("corpus-sync");
    expect(payload.outcome).toBe("skipped");
    expect(payload.reason).toBe("too-soon");
    expect(payload.traceId).toBe(TRACE_ID);
    expect(payload.linkage.trigger).toBe("worker-cron");
  });

  it("failure streaks + alerts extend to a new job unchanged", async () => {
    const rows: Array<{ job: string; outcome: string; createdAt: string }> = [];
    let seq = 0;
    const store: ScheduledJobOutcomeStore = {
      writeOutcome(input: ScheduledJobOutcomeInput) {
        seq += 1;
        rows.push({
          job: input.job,
          outcome: input.outcome,
          createdAt: `2026-11-06T00:00:${String(seq).padStart(2, "0")}.000Z`,
        });
      },
      recentOutcomes: () => [...rows],
    };
    const alert = vi.fn(async () => {});
    let last;
    for (let i = 0; i < 3; i += 1) {
      last = await recordScheduledJobOutcome(
        { store, alert, threshold: 3 },
        { job: "reports-index-backfill", outcome: "failed", traceId: TRACE_ID, errorCode: "reports_index_backfill_failed" }
      );
    }
    expect(last).toEqual({ recorded: true, streak: 3, alerted: true });
    expect(alert).toHaveBeenCalledTimes(1);
    expect(String(alert.mock.calls[0][0])).toContain("reports-index-backfill");
  });

  it("the tick entry point wraps BOTH riders in observeTickDispatch under the new ids, corpus before sweep", () => {
    // Issue #3121 S5 moved the tick dispatch out of queue.ts into
    // the named entry points module — the observer wiring lives there.
    // Issue #4234 moves the tick's six POSTs into the shared rider
    // list (src/services/tickRiders.ts) — the observer wiring lives
    // there now, used by both the Worker entry point and the SDK
    // alarm tick.
    const tickSrc = readFileSync("src/services/tickRiders.ts", "utf8");
    expect(tickSrc).toMatch(/observeTickDispatch\(\s*"corpus-sync",/);
    expect(tickSrc).toMatch(/observeTickDispatch\(\s*"reports-index-backfill",/);
    expect(tickSrc.indexOf('"corpus-sync"')).toBeLessThan(
      tickSrc.indexOf('"reports-index-backfill"')
    );
  });
});

/* ------------------------------------------------------------------ */
/* B. Corpus sync route recording                                      */
/* ------------------------------------------------------------------ */

describe("B. corpus sync route recording (#3527 S5)", () => {
  const SERVICE_LOGIN = "svc-bot";

  function corpusCtx(overrides: Record<string, unknown> = {}) {
    const orm = stubOrmEvents();
    const sql = stubSql();
    const { mock: d1Mock, store: d1Store } = makeD1Audit();
    // An env override replaces the base env wholesale (the
    // integrity-failed test relies on REPORTS_BUCKET being absent);
    // AGENT_DB rides on whichever env wins.
    const { env: envOverride, ...rest } = overrides as { env?: Record<string, unknown> };
    const ctx = {
      env: {
        ...(envOverride ?? { REPORTS_BUCKET: stubR2Bucket([[]]), SERVICE_USER_LOGIN: SERVICE_LOGIN }),
        AGENT_DB: d1Mock,
      },
      storage: stubRecordStore({}),
      userLogin: SERVICE_LOGIN,
      sql,
      getOrm: () => ({ events: orm.events }),
      ...rest,
    };
    return { ctx, orm, sql, d1Store, d1Mock };
  }

  function callSync(ctx: Record<string, unknown>, headers: Record<string, string> = {}) {
    return handleKnowledgeCorpusRoutes(undefined, undefined, ctx as any, new Request("https://agent.internal/knowledge/corpus-sync", { method: "POST", headers }), new URL("https://agent.internal/knowledge/corpus-sync"), "/knowledge/corpus-sync", "s1");
  }

  const backgroundHeaders = {
    "x-user-login": SERVICE_LOGIN,
    "x-actor-kind": "background",
  };

  it("characterization: the fired response shape is exactly the S4 shape", async () => {
    // No getOrm in ctx — today's context shape. This pin passes
    // before and after S5: registration must not change the
    // response the Corpus tab renders.
    const sql = stubSql();
    const res = await callSync({
      env: { REPORTS_BUCKET: stubR2Bucket([[]]) },
      storage: stubRecordStore({}),
      userLogin: "tester",
      sql,
    });
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      ["completed", "corpusIndex", "integrity", "ranAt", "success"].sort()
    );
    expect(body.success).toBe(true);
    expect(body.completed).toBe(true);
  });

  it("a fired run records the summary outcome AND the per-item run row (scheduled trigger)", async () => {
    const { ctx, sql, d1Store, d1Mock } = corpusCtx();
    const res = await callSync(ctx, backgroundHeaders);
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, any>;
    expect(body.completed).toBe(true);

    const outcomes = await outcomePayloads(d1Store);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].job).toBe("corpus-sync");
    expect(outcomes[0].outcome).toBe("ran");

    const runs = await listD1JobOutcomes({ AGENT_DB: d1Mock }, { limit: 10 });
    expect(runs).toHaveLength(1);
    const run = runs[0];
    expect(run.id).toBe(`corpus-sync:${body.ranAt}`);
    expect(run.kind).toBe("corpus");
    expect(run.origin).toBe("corpus-sync");
    expect(run.trigger).toBe("scheduled");
    expect(run.createdAt).toBe(body.ranAt);
    // The real seed manifest against an empty store/bucket: the
    // three hashed seeds are missing and one entry is not
    // ingested — findings make the run partial, never completed.
    expect(run.status).toBe("partial");
    expect(run.scanned).toBe(body.integrity.entries.length);
    expect(run.matched).toBe(
      body.integrity.entries.filter((e: any) => e.status === "present").length
    );
    for (const entry of body.integrity.entries) {
      if (entry.bucketKey) {
        expect(run.deliveryStates[`integrity:${entry.bucketKey}`]).toBe(entry.status);
      }
    }
    const manifestKeys = Object.keys(run.deliveryStates).filter((k) =>
      k.startsWith("integrity:manifest:")
    );
    expect(manifestKeys).toHaveLength(1);
    expect(run.deliveryStates[manifestKeys[0]]).toBe("not-ingested");
    // Per-item index states ride the same row, keyed by bucket key.
    for (const item of body.corpusIndex.items) {
      expect(run.deliveryStates[`index:${item.bucketKey}`]).toContain(item.state);
    }
  });

  it("a manual invocation records trigger manual", async () => {
    const { ctx, sql, d1Mock } = corpusCtx({ userLogin: "alice" });
    const res = await callSync(ctx, { "x-user-login": "alice" });
    expect(res!.status).toBe(200);
    const runs = await listD1JobOutcomes({ AGENT_DB: d1Mock }, { limit: 10 });
    expect(runs).toHaveLength(1);
    expect(runs[0].trigger).toBe("manual");
  });

  it("a guard-skipped tick records the skip outcome and NO run row", async () => {
    const { ctx, sql, d1Store, d1Mock } = corpusCtx();
    const first = await callSync(ctx, backgroundHeaders);
    expect(first!.status).toBe(200);
    const second = await callSync(ctx, backgroundHeaders);
    const secondBody = (await second!.json()) as Record<string, any>;
    expect(secondBody.skipped).toBe(true);
    expect(secondBody.reason).toBe("too-soon");

    const outcomes = await outcomePayloads(d1Store);
    expect(outcomes.map((o) => o.outcome)).toEqual(["ran", "skipped"]);
    expect(outcomes[1].job).toBe("corpus-sync");
    expect(outcomes[1].reason).toBe("too-soon");
    expect(await listD1JobOutcomes({ AGENT_DB: d1Mock }, { limit: 10 })).toHaveLength(1);
  });

  it("a run whose integrity leg cannot execute records failed + the stable code in both stores", async () => {
    const { ctx, sql, d1Store, d1Mock } = corpusCtx({
      env: { SERVICE_USER_LOGIN: SERVICE_LOGIN },
    });
    const res = await callSync(ctx, backgroundHeaders);
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, any>;
    expect(body.completed).toBe(false);

    const outcomes = await outcomePayloads(d1Store);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].outcome).toBe("failed");
    expect(outcomes[0].errorCode).toBe("corpus_sync_incomplete");

    const runs = await listD1JobOutcomes({ AGENT_DB: d1Mock }, { limit: 10 });
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe("failed");
    expect(runs[0].codedError).toBe("corpus_sync_incomplete");
  });

  it("a context without an ORM records nothing and still answers (never-fail invariant)", async () => {
    const sql = stubSql();
    // #6101: the detail row folds onto D1, so the ctx needs
    // AGENT_DB — sql alone no longer lands the row.
    const d1Mock = new MockD1Database();
    const res = await callSync(
      {
        env: { REPORTS_BUCKET: stubR2Bucket([[]]), AGENT_DB: d1Mock },
        storage: stubRecordStore({}),
        userLogin: "tester",
        sql,
      },
      backgroundHeaders
    );
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, any>;
    expect(body.success).toBe(true);
    // The detail row needs AGENT_DB, which IS present.
    expect(await listD1JobOutcomes({ AGENT_DB: d1Mock }, { limit: 10 })).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ */
/* C. Reports sweep route recording                                    */
/* ------------------------------------------------------------------ */

describe("C. reports sweep route recording (#3527 S5)", () => {
  const reportRows = [
    { id: "r1", title: "t1", source: "research_report", summary: "s", body: "", body_r2_key: null },
    { id: "r2", title: "t2", source: "retention", summary: "", body: "", body_r2_key: null },
    { id: "r3", title: "t3", source: "screener", summary: "s", body: "", body_r2_key: null },
  ];
  const stubIndexEnv = {
    AI: { run: async () => ({ data: [[0.1, 0.2]] }) },
    VECTOR_MEMORY: { upsert: async () => {} },
  };

  /** Env that dispatches the sweep through the start seam (no workflow starts). */
  function dispatchEnv(extra: Record<string, unknown> = {}) {
    const started: Array<{ job: string; params: Record<string, unknown> }> = [];
    return {
      env: {
        ...stubIndexEnv,
        ...extra,
        DISCRETE_JOB_DISPATCH_SEAMS: {
          startWorkflow: async (job: string, params: Record<string, unknown>) => {
            started.push({ job, params });
            return { instanceId: "wf-backfill-s5" };
          },
        },
      },
      started,
    };
  }

  function callSweep(ctx: Record<string, unknown>, headers: Record<string, string> = { "x-user-login": "tester" }) {
    return handleReportsRoutes(undefined, undefined, ctx as any, new Request("https://agent.internal/trading/reports/index-backfill-sweep", {
        method: "POST",
        headers,
      }), new URL("https://agent.internal/trading/reports/index-backfill-sweep"), "/trading/reports/index-backfill-sweep", "sess");
  }

  it("characterization: the fired response shape is the queued receipt (#6798 D12 — no inline totals)", async () => {
    const sql = stubSql({ reportRows });
    const { env, started } = dispatchEnv();
    const res = await callSweep({ ensureTables: () => sql, env });
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, any>;
    expect(body.success).toBe(true);
    expect(body.queued).toBe(true);
    expect(body.workflowInstanceId).toBe("wf-backfill-s5");
    expect(typeof body.ranAt).toBe("string");
    // The route runs nothing inline: no sweep totals ride the receipt.
    expect("upserted" in body).toBe(false);
    expect("rows" in body).toBe(false);
    expect("pages" in body).toBe(false);
    expect(started).toHaveLength(1);
    expect(started[0].job).toBe("reports-index-backfill");
  });

  it("a fired sweep records the summary outcome and NO run row (the executor folds it, #6798 D12)", async () => {
    const orm = stubOrmEvents();
    const sql = stubSql({ reportRows });
    const { mock: d1Mock, store: d1Store } = makeD1Audit();
    const { env, started } = dispatchEnv({ SERVICE_USER_LOGIN: "svc-bot", AGENT_DB: d1Mock });
    const res = await callSweep({
      ensureTables: () => sql,
      env,
      getOrm: () => ({ events: orm.events }),
    }, { "x-user-login": "svc-bot", "x-actor-kind": "background" });
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, any>;
    expect(body.queued).toBe(true);
    // The service-identity caller rides trigger "scheduled".
    expect(started[0].params).toMatchObject({ trigger: "scheduled" });

    const outcomes = await outcomePayloads(d1Store);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].job).toBe("reports-index-backfill");
    expect(outcomes[0].outcome).toBe("ran");

    // The totals run row is the executor's fold, not the route's:
    // no run row exists until the workflow runs.
    const runs = await listD1JobOutcomes({ AGENT_DB: d1Mock }, { limit: 10 });
    expect(runs).toHaveLength(0);
  });

  it("a guard-skipped sweep records the skip outcome and NO run row", async () => {
    const orm = stubOrmEvents();
    const sql = stubSql({ reportRows });
    const { mock: d1Mock, store: d1Store } = makeD1Audit();
    // Issue #6798 (D12) — the guard reads the ledger: seed a
    // recent successful run row the way the executor folds it, so
    // the tick skips before any dispatch.
    await ensureJobRunRecordsSchema(createD1JobRunRecordDb(d1Mock as never));
    const recentAt = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
    await foldReportsBackfillRunOutcome({ AGENT_DB: d1Mock } as never, {
      ranAt: recentAt,
      status: "completed",
      trigger: "scheduled",
    });
    const { env } = dispatchEnv({ AGENT_DB: d1Mock });
    const ctx = {
      ensureTables: () => sql,
      env,
      getOrm: () => ({ events: orm.events }),
    };
    const res = await callSweep(ctx);
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as Record<string, any>;
    expect(body.skipped).toBe(true);
    expect(body.reason).toBe("too-soon");
    expect(body.lastFiredAt).toBe(recentAt);

    const outcomes = await outcomePayloads(d1Store);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].job).toBe("reports-index-backfill");
    expect(outcomes[0].outcome).toBe("skipped");
    expect(outcomes[0].reason).toBe("too-soon");
    // The seeded row is the only run row: the skipped tick folds none.
    const runs = await listD1JobOutcomes({ AGENT_DB: d1Mock }, { limit: 10 });
    expect(runs).toHaveLength(1);
    expect(runs[0].id).toBe(`reports-index-backfill:${recentAt}`);
  });

  it("a throwing dispatch records failed in the outcome sink only and still answers 500 with no marker", async () => {
    const orm = stubOrmEvents();
    const sql = stubSql({ reportRows });
    const { mock: d1Mock, store: d1Store } = makeD1Audit();
    // Issue #6798 (D12) — the route never reads reports now, so the
    // throw moves onto the dispatch: the start seam refuses, the
    // route records the failed outcome, and no run row exists (no
    // run was created).
    const res = await callSweep({
      ensureTables: () => sql,
      env: {
        ...stubIndexEnv,
        AGENT_DB: d1Mock,
        DISCRETE_JOB_DISPATCH_SEAMS: {
          startWorkflow: async () => {
            throw new Error("discrete_job_workflow_not_configured: no binding");
          },
        },
      },
      getOrm: () => ({ events: orm.events }),
    });
    expect(res!.status).toBe(500);
    expect(sql.settings.has("reports_index_backfill_last_run")).toBe(false);

    const outcomes = await outcomePayloads(d1Store);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].job).toBe("reports-index-backfill");
    expect(outcomes[0].outcome).toBe("failed");
    expect(outcomes[0].errorCode).toBe("reports_index_backfill_failed");

    const runs = await listD1JobOutcomes({ AGENT_DB: d1Mock }, { limit: 10 });
    expect(runs).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* D. Job-outcome kinds + feed labels                                  */
/* ------------------------------------------------------------------ */

describe("D. job-outcome kind extension (#3527 S5)", () => {
  it("the #1333 sink round-trips the two new kinds", () => {
    const sql = new MockSqlStorage();
    recordJobOutcome(sql as any, {
      id: "corpus-sync:2026-11-06T00:00:00.000Z",
      kind: "corpus" as any,
      trigger: "scheduled",
      status: "partial",
      origin: "corpus-sync",
    });
    recordJobOutcome(sql as any, {
      id: "reports-index-backfill:2026-11-06T00:00:00.000Z",
      kind: "reports" as any,
      trigger: "scheduled",
      status: "completed",
      origin: "reports-index-backfill",
    });
    const rows = listJobOutcomes(sql as any, 10);
    expect(rows.map((r) => r.kind).sort()).toEqual(["corpus", "reports"]);
  });

  it("the Autopilot job feed labels the new kinds", () => {
    // Issue #2606: the list re-pointed at GET /api/runs, so the
    // sink-only kinds (corpus, reports) no longer have labels
    // here — those rows stay in the sink (pinned above) and in
    // the run ledger via the #6003 lossless fold. The feed now
    // labels the four screen families plus engine runs.
    const src = readFileSync("src/client/components/AutopilotControlCenter.tsx", "utf8");
    expect(src).toContain('stock: "Stock"');
    expect(src).toContain('options: "Options"');
    expect(src).toContain('goal: "Goal Screen"');
    expect(src).toContain('discovery: "Discovery"');
    expect(src).toContain('engine: "Engine Run"');
    expect(src).not.toContain('corpus: "Corpus Sync"');
    expect(src).not.toContain('reports: "Reports Index"');
  });
});
