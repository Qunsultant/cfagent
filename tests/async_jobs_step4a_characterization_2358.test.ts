// @vitest-environment node
/**
 * #2358 (#1976 step 4a) — async-job family CHARACTERIZATION.
 *
 * Written against the UNMODIFIED implementation (the legacy
 * modules src/supra/supraflo/core/asyncJobs.ts, src/services/
 * asyncJobGate.ts, src/supra/supraflo/core/shardJobs.ts, src/agents/
 * routes/workflowRuns.ts and src/server/routes/handlers/maintenance.ts,
 * before any of them served through the ports) and passing
 * pre-cutover; the same file must pass post-cutover unchanged,
 * which is what proves the port move changed no behaviour.
 *
 * Pins: the submit/claim/complete/fail lifecycle incl. the
 * guarded claim (a second claim is an honest no-op), the
 * stale-running reap INSIDE the read path, retention pruning at
 * submit (30d + 500-per-session cap), retry's duplicate guard,
 * the screener-run bridge row, the gate's active-payload scan,
 * the chain-rows reader, the chain-executor overlay, the
 * workflow-runs job read, and the maintenance clears (running
 * jobs never deleted; the mas_job_outcomes_meta watermark
 * preserved).
 */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { createMemoryAuditStore } from "@supra/sec/audit/iaaaAudit";

import {
  executeAsyncJob,
  getAsyncJob,
  listAsyncJobs,
  recordScreenerRunMainJob,
  recoverQueuedAsyncJobs,
  retryAsyncJob,
  submitAsyncJob,
  type AsyncJobsDeps,
} from "../src/supra/supraflo/index";
import { ACTIVE_JOB_PAYLOADS_SQL, hasActiveChain } from "../src/supra/supraflo/core/asyncJobGate";
import { createAsyncJobPorts   } from "@supra/flo/data/ports/createAsyncJobPorts";
import { MockD1Database as MockD1OverSql } from "./mock-sql";
import { asyncJobTestDb, ensureAsyncJobTestSchema } from "./async-job-test-db";
import { chainRowsFromSql } from "../src/supra/supraflo/core/shardJobs";
import { handleMaintenanceRoutes } from "../src/server/routes/handlers/maintenance";
import { createChainLegExecutor } from "../src/agentic/chainExecutor";
import { MockD1Database } from "./mock-d1";
import { createJobRunRecordAdapter   } from "@supra/flo/data/ports/createJobRunRecordPorts";

// Issue #6503 step 8b — the platform-admin identity stubs for the
// one gated clear in this file (mas_job_outcomes); same shape as
// tests/maintenanceClearTable.test.ts. The mas_async_jobs clears
// stay anonymous: that table is ungated by design.
const ADMIN_LOGIN = "venus-admin";
const ADMIN_USER_ID = "user-admin-1";

function stubKv(entries: Record<string, string>) {
  const store = new Map<string, string>();
  for (const [login, userId] of Object.entries(entries)) {
    store.set(`iaaa-alias:login:${login}`, JSON.stringify({ internalUserId: userId }));
  }
  return {
    get: async (key: string) => store.get(key) ?? null,
    put: async (key: string, value: string) => {
      store.set(key, value);
    },
    delete: async (key: string) => {
      store.delete(key);
    },
  };
}

function stubMembershipStore() {
  const byUser: Record<string, Array<Record<string, unknown>>> = {
    [ADMIN_USER_ID]: [
      {
        membershipId: "m-admin-1",
        internalUserId: ADMIN_USER_ID,
        tenantId: "platform",
        roleBindings: [{ role: "platform-admin", scope: "platform", grantedBy: "test" }],
        createdBy: "test",
        createdAtMs: 1,
      },
    ],
  };
  return {
    getMembershipsByUser: async (internalUserId: string) => byUser[internalUserId] ?? [],
    put: async () => {},
    revokeMembership: async () => false,
  };
}

/** The step-8b gate inputs for a maintenance ctx (admin identity). */
function withAdminIdentity(ctx: any) {
  return {
    ...ctx,
    getScreenerExecutionContext: async () => undefined,
    flagAliasKv: stubKv({ [ADMIN_LOGIN]: ADMIN_USER_ID }),
    flagMembershipStore: stubMembershipStore(),
  };
}

/** SqlStorage-shaped executor over node:sqlite (real semantics,
 *  rowsWritten surfaced like the DO cursor). */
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

interface Harness {
  db: DatabaseSync;
  sql: ReturnType<typeof makeSql>;
  ctx: AsyncJobsDeps;
  scheduled: Array<{ delay: unknown; callback: string; payload: unknown }>;
  audits: Array<{ type: string; payload: Record<string, unknown> }>;
}

/**
 * Issue #4623 — this harness models a deployment WITHOUT an
 * account store: the commercial account lookup fails with
 * "no such table", so submissions record null honestly and audit
 * it, never a guessed tenant. Only the account lookup fails;
 * every other table still resolves on the fully-migrated mock D1.
 */
function noAccountStoreD1(): MockD1Database {
  const full = new MockD1Database();
  const prepare = full.prepare.bind(full);
  return {
    prepare(query: string) {
      if (/agent_commercial_accounts/.test(query)) {
        throw new Error(
          "no such table: agent_commercial_accounts (characterization harness: no account store)",
        );
      }
      return prepare(query);
    },
  } as unknown as MockD1Database;
}

function makeHarness(session = "sess-1"): Harness {
  const db = new DatabaseSync(":memory:");
  const sql = makeSql(db);
  const scheduled: Harness["scheduled"] = [];
  const audits: Harness["audits"] = [];
  const ctx = {
    env: { AGENT_DB: asyncJobTestDb(sql, noAccountStoreD1()) },
    agentCtx: { storage: { sql } },
    ensureTables: () => {
      sql.exec(BASE_DDL);
      void createAsyncJobPorts({
        AGENT_DB: new MockD1OverSql(sql as never),
      }).queue.ensureGateIndexes();
      return sql;
    },
    sessionKey: () => session,
    schedule: async (when: unknown, callback: string, payload?: unknown) => {
      scheduled.push({ delay: when, callback, payload });
      return {};
    },
    audit: (type: string, _agent: unknown, payload: Record<string, unknown>) => {
      audits.push({ type, payload });
    },
    getOrm: () => {
      throw new Error("no orm in characterization harness");
    },
    routeRequest: async () => new Response("{}"),
    nlqSchedulingPort: () => {
      throw new Error("unused");
    },
    copilotStockScreenPort: () => {
      throw new Error("unused");
    },
  } as unknown as AsyncJobsDeps;
  return { db, sql, ctx, scheduled, audits };
}

async function seedJob(
  db: DatabaseSync,
  row: {
    jobId: string;
    session?: string;
    status: string;
    capability?: string;
    payload?: unknown;
    result?: string | null;
    createdAt?: string;
    startedAt?: string | null;
    chainId?: string | null;
    stage?: string | null;
  },
): Promise<void> {
  // Seeds write graph columns, so the graph migration must have
  // run — exactly as production ensureTables runs it on every call.
  ensureAsyncJobTestSchema(makeSql(db) as never);
  db.prepare(
    "INSERT INTO mas_async_jobs (job_id, session_id, capability, display_name, status, payload_json, result_json, created_at, updated_at, started_at, stage, chain_id) VALUES (?, ?, ?, 'seeded', ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    row.jobId,
    row.session ?? "sess-1",
    row.capability ?? "task.draft",
    row.status,
    JSON.stringify(row.payload ?? { title: "seed" }),
    row.result ?? null,
    row.createdAt ?? "2026-10-29T00:00:00.000Z",
    row.createdAt ?? "2026-10-29T00:00:00.000Z",
    row.startedAt ?? null,
    row.stage ?? null,
    row.chainId ?? null,
  );
}

function rawJob(db: DatabaseSync, jobId: string): Record<string, unknown> | undefined {
  return db.prepare("SELECT * FROM mas_async_jobs WHERE job_id = ?").get(jobId) as
    Record<string, unknown> | undefined;
}

describe("characterization 4a: submit", () => {
  it("inserts a queued row with graph defaults, arms immediately, audits queued", async () => {
    const h = makeHarness();
    const out = await submitAsyncJob(undefined, undefined, h.ctx, {
      capability: "task.draft",
      payload: { title: "Hello" },
    });
    expect(out.status).toBe("queued");
    expect(out.statusUrl).toBe(`/api/jobs/${out.jobId}`);
    const row = rawJob(h.db, out.jobId)!;
    expect(row.status).toBe("queued");
    expect(row.session_id).toBe("sess-1");
    expect(row.display_name).toBe("Task: Hello");
    expect(row.job_kind).toBe("main");
    expect(row.parent_job_id).toBeNull();
    expect(h.scheduled).toEqual([
      {
        delay: 0,
        callback: "executeAsyncJob",
        payload: {
          jobId: out.jobId,
          // Issue #3121 S1 — provenance travels in the arm payload
          // (origin system / async-job-arm); createdAt is minted at
          // submit time, so it is pinned by shape, not by value.
          provenance: expect.objectContaining({
            origin: "system",
            createdBy: "system",
            reason: "async-job-arm",
            createdAt: expect.any(String),
          }),
        },
      },
    ]);
    // Issue #4623 (pin update, §7): a submission with no tenant on the
    // submission and no account store in this harness records null honestly
    // and says so BEFORE the queued audit — the tenant is decided at the
    // door, then the row is queued.
    expect(h.audits).toEqual([
      {
        type: "async_job.tenant_unresolved",
        payload: { jobId: out.jobId, capability: "task.draft", userLogin: "sess-1" },
      },
      { type: "async_job.queued", payload: { jobId: out.jobId, capability: "task.draft" } },
    ]);
  });

  it("rejects a payload over the 17 MB limit and inserts nothing", async () => {
    const h = makeHarness();
    await expect(
      submitAsyncJob(undefined, undefined, h.ctx, {
        capability: "task.draft",
        payload: { blob: "x".repeat(17_000_001) },
      } as never),
    ).rejects.toThrow(/17 MB/);
    const n = (h.db.prepare("SELECT COUNT(*) AS n FROM mas_async_jobs").get() as { n: number }).n;
    expect(n).toBe(0);
  });

  it("a schedule failure marks the row failed and rethrows", async () => {
    const h = makeHarness();
    (h.ctx as { schedule: unknown }).schedule = async () => {
      throw new Error("alarm down");
    };
    await expect(
      submitAsyncJob(undefined, undefined, h.ctx, {
        capability: "task.draft",
        payload: { title: "t" },
      }),
    ).rejects.toThrow("alarm down");
    const rows = h.db.prepare("SELECT status, error FROM mas_async_jobs").all() as Array<{
      status: string;
      error: string;
    }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("failed");
    expect(rows[0].error).toContain("Could not schedule async work: alarm down");
  });

  it("prunes terminal rows older than 30 days at submit; queued and fresh rows survive", async () => {
    const h = makeHarness();
    h.sql.exec(BASE_DDL);
    await seedJob(h.db, {
      jobId: "old-terminal",
      status: "completed",
      createdAt: "2026-08-01T00:00:00.000Z",
    });
    await seedJob(h.db, {
      jobId: "old-queued",
      status: "queued",
      createdAt: "2026-08-01T00:00:00.000Z",
    });
    await seedJob(h.db, {
      jobId: "fresh-terminal",
      status: "failed",
      createdAt: new Date().toISOString(),
    });
    await submitAsyncJob(undefined, undefined, h.ctx, {
      capability: "task.draft",
      payload: { title: "new" },
    });
    expect(rawJob(h.db, "old-terminal")).toBeUndefined();
    expect(rawJob(h.db, "old-queued")).toBeDefined();
    expect(rawJob(h.db, "fresh-terminal")).toBeDefined();
  });

  it("caps terminal rows at 500 per session at submit, dropping the oldest", async () => {
    const h = makeHarness();
    h.sql.exec(BASE_DDL);
    const insert = h.db.prepare(
      "INSERT INTO mas_async_jobs (job_id, session_id, capability, display_name, status, payload_json, created_at, updated_at) VALUES (?, 'sess-1', 'task.draft', 'seeded', 'completed', '{}', ?, ?)",
    );
    for (let i = 0; i < 505; i++) {
      const ts = new Date(Date.now() - (600 - i) * 1000).toISOString();
      insert.run(`cap-${String(i).padStart(3, "0")}`, ts, ts);
    }
    await submitAsyncJob(undefined, undefined, h.ctx, {
      capability: "task.draft",
      payload: { title: "new" },
    });
    const n = (
      h.db.prepare("SELECT COUNT(*) AS n FROM mas_async_jobs WHERE status = 'completed'").get() as {
        n: number;
      }
    ).n;
    expect(n).toBe(500);
    expect(rawJob(h.db, "cap-000")).toBeUndefined();
    expect(rawJob(h.db, "cap-504")).toBeDefined();
  });
});

describe("characterization 4a: claim / execute", () => {
  it("claims a queued job exactly once: the second claim is a no-op (guarded UPDATE)", async () => {
    const h = makeHarness();
    const out = await submitAsyncJob(undefined, undefined, h.ctx, {
      capability: "task.draft",
      payload: { title: "once" },
    });
    await Promise.all([
      executeAsyncJob(undefined, undefined, h.ctx, { jobId: out.jobId }),
      executeAsyncJob(undefined, undefined, h.ctx, { jobId: out.jobId }),
    ]);
    const rec = (await getAsyncJob(undefined, undefined, h.ctx, out.jobId))!;
    expect(rec.status).toBe("completed");
    expect((rec.result as { status?: string }).status).toBe("draft");
    expect(h.audits.filter((a) => a.type === "async_job.completed")).toHaveLength(1);
    const completedAt = rec.completedAt;
    await executeAsyncJob(undefined, undefined, h.ctx, { jobId: out.jobId });
    expect((await getAsyncJob(undefined, undefined, h.ctx, out.jobId))?.completedAt).toBe(
      completedAt,
    );
  });

  it("refuses to claim a deferred job early: re-arms for the remainder", async () => {
    const h = makeHarness();
    const runAt = new Date(Date.now() + 3600_000).toISOString();
    const out = await submitAsyncJob(undefined, undefined, h.ctx, {
      capability: "task.draft",
      payload: { title: "later" },
      runAt,
    });
    h.scheduled.length = 0;
    await executeAsyncJob(undefined, undefined, h.ctx, { jobId: out.jobId });
    expect(rawJob(h.db, out.jobId)?.status).toBe("queued");
    expect(h.scheduled).toHaveLength(1);
    expect(Number(h.scheduled[0].delay)).toBeGreaterThan(3500);
  });

  it("an unsupported capability fails the job with the error recorded", async () => {
    const h = makeHarness();
    const out = await submitAsyncJob(undefined, undefined, h.ctx, {
      capability: "bogus.capability",
      payload: {},
    } as never);
    await executeAsyncJob(undefined, undefined, h.ctx, { jobId: out.jobId });
    const rec = (await getAsyncJob(undefined, undefined, h.ctx, out.jobId))!;
    expect(rec.status).toBe("failed");
    // Issue #6554 (F1) — the refusal now comes from the engine's async
    // mode, which names the unknown capability and the registered set
    // (`async_capability_unknown`); the verdict is unchanged (failed,
    // error recorded), only the message moved to the engine.
    expect(rec.error).toContain('Unknown async capability "bogus.capability"');
  });

  it("executing a missing job is a silent no-op", async () => {
    const h = makeHarness();
    h.sql.exec(BASE_DDL);
    await expect(
      executeAsyncJob(undefined, undefined, h.ctx, { jobId: "nope" }),
    ).resolves.toBeUndefined();
  });
});

describe("characterization 4a: reads and the reap-inside-a-read", () => {
  it("get is session-scoped; list is newest-first with the limit clamped to >= 1", async () => {
    const h = makeHarness();
    h.sql.exec(BASE_DDL);
    await seedJob(h.db, { jobId: "a", status: "completed", createdAt: "2026-10-29T01:00:00.000Z" });
    await seedJob(h.db, { jobId: "b", status: "queued", createdAt: "2026-10-29T02:00:00.000Z" });
    await seedJob(h.db, { jobId: "other", session: "sess-2", status: "queued" });
    expect(await getAsyncJob(undefined, undefined, h.ctx, "other")).toBeUndefined();
    expect((await listAsyncJobs(undefined, undefined, h.ctx)).map((j) => j.jobId)).toEqual([
      "b",
      "a",
    ]);
    expect(await listAsyncJobs(undefined, undefined, h.ctx, 0)).toHaveLength(1);
  });

  it("reaps a stale running job inside getAsyncJob (a read that writes)", async () => {
    const h = makeHarness();
    h.sql.exec(BASE_DDL);
    await seedJob(h.db, {
      jobId: "stale",
      status: "running",
      startedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
    });
    await seedJob(h.db, {
      jobId: "fresh",
      status: "running",
      startedAt: new Date().toISOString(),
    });
    const reaped = (await getAsyncJob(undefined, undefined, h.ctx, "stale"))!;
    expect(reaped.status).toBe("failed");
    expect(reaped.error).toContain("Execution stopped before a result was recorded");
    expect(rawJob(h.db, "stale")?.status).toBe("failed");
    expect((await getAsyncJob(undefined, undefined, h.ctx, "fresh"))?.status).toBe("running");
  });

  it("get throws on a corrupt stored result, naming the job", async () => {
    const h = makeHarness();
    h.sql.exec(BASE_DDL);
    await seedJob(h.db, { jobId: "corrupt", status: "completed", result: "{not json" });
    await expect(getAsyncJob(undefined, undefined, h.ctx, "corrupt")).rejects.toThrow(
      /invalid JSON/,
    );
  });

  it("recover re-arms queued jobs only, honouring not_before delays", async () => {
    const h = makeHarness();
    h.sql.exec(BASE_DDL);
    await seedJob(h.db, { jobId: "q1", status: "queued" });
    await seedJob(h.db, { jobId: "r1", status: "running" });
    h.db
      .prepare("UPDATE mas_async_jobs SET not_before = ? WHERE job_id = 'q1'")
      .run(new Date(Date.now() + 600_000).toISOString());
    await recoverQueuedAsyncJobs(undefined, undefined, h.ctx);
    expect(h.scheduled).toHaveLength(1);
    // Issue #3121 S1 — a recovery re-arm carries origin system /
    // recovery in its payload; createdAt is minted at re-arm time.
    expect(h.scheduled[0].payload).toEqual({
      jobId: "q1",
      provenance: expect.objectContaining({
        origin: "system",
        createdBy: "system",
        reason: "recovery",
        createdAt: expect.any(String),
      }),
    });
    expect(Number(h.scheduled[0].delay)).toBeGreaterThan(500);
  });
});

describe("characterization 4a: retry", () => {
  it("resubmits a failed job with retryOf and its graph identity; the failed row stays failed", async () => {
    const h = makeHarness();
    const out = await submitAsyncJob(undefined, undefined, h.ctx, {
      capability: "task.draft",
      payload: { title: "retry me" },
      jobKind: "report",
      stage: "serve",
      chainId: "chain-9",
    });
    h.db
      .prepare("UPDATE mas_async_jobs SET status = 'failed', error = 'boom' WHERE job_id = ?")
      .run(out.jobId);
    const retried = await retryAsyncJob(undefined, undefined, h.ctx, out.jobId);
    expect(retried.status).toBe("queued");
    const row = rawJob(h.db, retried.jobId)!;
    expect(JSON.parse(String(row.payload_json)).retryOf).toBe(out.jobId);
    expect(row.stage).toBe("serve");
    expect(row.chain_id).toBe("chain-9");
    expect(rawJob(h.db, out.jobId)?.status).toBe("failed");
    await expect(retryAsyncJob(undefined, undefined, h.ctx, out.jobId)).rejects.toThrow(
      /already retried/,
    );
  });

  it("refuses to retry a non-failed or missing job", async () => {
    const h = makeHarness();
    const out = await submitAsyncJob(undefined, undefined, h.ctx, {
      capability: "task.draft",
      payload: { title: "queued" },
    });
    await expect(retryAsyncJob(undefined, undefined, h.ctx, out.jobId)).rejects.toThrow(
      /Only a failed job/,
    );
    await expect(retryAsyncJob(undefined, undefined, h.ctx, "missing")).rejects.toThrow(
      /was not found/,
    );
  });
});

describe("characterization 4a: screener-run bridge", () => {
  it("records a terminal main-job row and a job-outcome for a finished run", async () => {
    const h = makeHarness();
    // #6101: this bridge folds the outcome onto D1 — bind a fresh
    // D1 on this test's ctx only.
    const d1 = new MockD1Database();
    h.ctx.env = { AGENT_DB: d1 };
    const jobId = await recordScreenerRunMainJob(
      undefined,
      undefined,
      h.ctx,
      {
        kind: "stock",
        trigger: "manual",
        success: true,
        matchedCount: 3,
        totalScanned: 50,
        pdfKeys: [],
      } as never,
      "alice",
      { chainReport: false },
    );
    // #7505: the bridge writes through the D1 queue port, so the
    // row lives on the bound D1 (d1), not the harness sqlite —
    // read it back through the port over the same D1.
    const row = await createAsyncJobPorts({ AGENT_DB: d1 }).read.getRow(jobId, "sess-1");
    expect(row?.capability).toBe("screener.run");
    expect(row?.status).toBe("completed");
    expect(row?.job_kind).toBe("main");
    // #6101: the outcome folds onto D1 (the DO mas_job_outcomes
    // table receives no new writes).
    const outcome = await createJobRunRecordAdapter({ AGENT_DB: d1 } as never)!.latestByJob(jobId);
    expect(outcome).toBeDefined();
    expect(outcome).toMatchObject({
      jobId,
      operation: "stock",
      outcome: "success",
      origin: "job-tree",
    });
    expect(h.audits.some((a) => a.type === "screener.run_bridged")).toBe(true);
  });
});

describe("characterization 4a: gate, chain rows, workflow read, overlay", () => {
  it("the gate scan returns only queued/running payloads and matches chains exactly", async () => {
    const h = makeHarness();
    h.sql.exec(BASE_DDL);
    void createAsyncJobPorts({
      AGENT_DB: new MockD1OverSql(h.sql as never),
    }).queue.ensureGateIndexes();
    await seedJob(h.db, {
      jobId: "g1",
      status: "queued",
      payload: { chain: { userLogin: "alice", universe: "NASDAQ100" } },
    });
    await seedJob(h.db, {
      jobId: "g2",
      status: "completed",
      payload: { chain: { userLogin: "alice", universe: "NASDAQ100" } },
    });
    await seedJob(h.db, {
      jobId: "g3",
      status: "running",
      payload: { chain: { userLogin: "bob", universe: "SP100" } },
    });
    const rows = Array.from(h.sql.exec(ACTIVE_JOB_PAYLOADS_SQL)) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(2);
    expect(hasActiveChain(rows, "alice", "NASDAQ100")).toBe(true);
    expect(hasActiveChain(rows, "alice", "SP100")).toBe(false);
    expect(hasActiveChain(rows, "carol", "NASDAQ100")).toBe(false);
  });

  it("chainRowsFromSql projects a chain's rows, tolerating corrupt JSON", async () => {
    const h = makeHarness();
    h.sql.exec(BASE_DDL);
    await seedJob(h.db, {
      jobId: "c1",
      status: "completed",
      stage: "feed",
      chainId: "chain-1",
      createdAt: "2026-10-29T01:00:00.000Z",
      payload: { shard: { stage: "feed", key: "nasdaq" } },
      result: JSON.stringify({ listings: 3 }),
    });
    await seedJob(h.db, {
      jobId: "c2",
      status: "failed",
      stage: "feed",
      chainId: "chain-1",
      createdAt: "2026-10-29T02:00:00.000Z",
      payload: "{broken",
      result: "{broken",
    });
    await seedJob(h.db, { jobId: "c3", status: "queued", chainId: "chain-2" });
    const rows = await chainRowsFromSql(h.ctx.env, "chain-1", "sess-1");
    expect(rows.map((r) => r.jobId)).toEqual(["c1", "c2"]);
    expect(rows[0].shardKey).toBe("nasdaq");
    expect(rows[0].result).toEqual({ listings: 3 });
    expect(rows[1].shardKey).toBeUndefined();
    expect(rows[1].result).toBeUndefined();
  });

  it("the chain-executor overlay composes in-memory siblings over the base read", async () => {
    const baseSql = {
      exec: (_query: string, ..._params: unknown[]) => [] as Record<string, unknown>[],
    };
    const seenSiblingCounts: number[] = [];
    const runner = async (
      deps: { env: { AGENT_DB?: unknown }; chainOverlayRows?: Array<Record<string, unknown>> },
      payload: { shard: { stage: string; key: string } },
    ) => {
      const rows = await chainRowsFromSql(
        deps.env,
        "chain-ov",
        "sess-1",
        deps.chainOverlayRows ?? [],
      );
      seenSiblingCounts.push(rows.length);
      return { ok: payload.shard.key };
    };
    const executeLeg = createChainLegExecutor(
      {
        sql: baseSql as never,
        env: { AGENT_DB: asyncJobTestDb(baseSql) },
        orm: {},
        storage: {},
        createETradeService: () => ({}) as never,
        sessionId: "sess-1",
      },
      { chainId: "chain-ov", userLogin: "alice", universe: "NASDAQ100" },
      { shardRunner: runner as never },
    );
    const out = await executeLeg({ capabilityId: "feed-dataprovider", stage: "feed" } as never);
    // First shard sees no siblings; later shards see the earlier
    // in-memory completions through the overlay — with NO durable rows.
    expect(seenSiblingCounts).toEqual([0, 1, 2]);
    expect((out as { shardJobIds: string[] }).shardJobIds).toHaveLength(3);
  });
});

describe("characterization 4a: maintenance clears", () => {
  async function maintenanceHarness() {
    const db = new DatabaseSync(":memory:");
    const sql = makeSql(db);
    db.exec(BASE_DDL);
    db.exec(
      "CREATE TABLE mas_job_outcomes (id TEXT PRIMARY KEY, kind TEXT, trigger TEXT, status TEXT, scanned INTEGER, matched INTEGER, coded_error TEXT, report_url TEXT, pdf_key TEXT, xlsx_key TEXT, csv_key TEXT, delivery_json TEXT, origin TEXT, created_at TEXT)",
    );
    db.exec("CREATE TABLE mas_job_outcomes_meta (k TEXT PRIMARY KEY, v TEXT)");
    db.exec(
      "CREATE TABLE paused_schedules (id TEXT PRIMARY KEY, callback TEXT NOT NULL, payload_json TEXT, sched_type TEXT NOT NULL, cron TEXT, interval_seconds INTEGER, time INTEGER, delay_seconds INTEGER, paused_at TEXT NOT NULL)",
    );
    await seedJob(db, { jobId: "m1", status: "queued" });
    await seedJob(db, { jobId: "m2", status: "running" });
    await seedJob(db, { jobId: "m3", status: "completed" });
    await seedJob(db, { jobId: "m4", session: "sess-2", status: "queued" });
    db.prepare(
      "INSERT INTO mas_job_outcomes (id, kind, trigger, status, created_at) VALUES ('o1', 'stock', 'manual', 'completed', '2026-10-29')",
    ).run();
    db.prepare(
      "INSERT INTO mas_job_outcomes_meta (k, v) VALUES ('pruned_at', '2026-10-29T00:00:00.000Z')",
    ).run();
    const audit = vi.fn();
    // #7530: the mas_job_outcomes clear serves through the D1
    // job-outcome store over AGENT_DB; route those statements to
    // this harness's seeded store (asyncJobTestDb routes only
    // mas_async_jobs there, everything else to a fresh full mock).
    const baseDb = asyncJobTestDb(sql as never);
    const agentDb = {
      prepare(query: string) {
        if (!/mas_job_outcomes/.test(query)) return baseDb.prepare(query);
        const stmt = (params: unknown[]): any => ({
          bind: (...p: unknown[]) => stmt(p),
          all: async () => ({ results: db.prepare(query).all(...(params as never[])) }),
          run: async () => {
            const info = db.prepare(query).run(...(params as never[]));
            return { success: true, meta: { changes: Number(info.changes) }, results: [] };
          },
          first: async () => db.prepare(query).get(...(params as never[])) ?? null,
        });
        return stmt([]);
      },
    };
    const ctx = {
      env: { AGENT_DB: agentDb },
      agentCtx: { storage: { sql } },
      audit,
      // Issue #6503 step 9 (G2) — the gated mas_job_outcomes clear
      // blocks without a working audit store; the fixture carries
      // the memory store.
      auditStore: createMemoryAuditStore(),
    } as never;
    return { db, ctx, audit };
  }

  async function postClear(
    ctx: never,
    sessionId: string,
    body: Record<string, unknown>,
    login?: string,
  ) {
    const req = new Request("https://agent.test/api/maintenance/clear-table", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(login ? { "x-user-login": login } : {}),
      },
      body: JSON.stringify(body),
    });
    const res = await handleMaintenanceRoutes(
      undefined,
      undefined,
      ctx,
      req,
      new URL("https://agent.test/api/maintenance/clear-table"),
      "/api/maintenance/clear-table",
      sessionId,
    );
    return { status: res!.status, body: (await res!.json()) as Record<string, unknown> };
  }

  it("preview counts the caller's non-running jobs; confirm deletes them, running survives", async () => {
    const { db, ctx, audit } = await maintenanceHarness();
    const preview = await postClear(ctx, "sess-1", { table: "mas_async_jobs" });
    expect(preview.body.wouldDelete).toBe(2);
    expect(preview.body.skippedRunning).toBe(1);
    expect(preview.body.breakdown).toEqual({ queued: 1, running: 1, completed: 1 });
    expect(audit).not.toHaveBeenCalled();
    const done = await postClear(ctx, "sess-1", { table: "mas_async_jobs", confirm: true });
    expect(done.body.deleted).toBe(2);
    const left = db.prepare("SELECT job_id FROM mas_async_jobs ORDER BY job_id").all() as Array<{
      job_id: string;
    }>;
    expect(left.map((r) => r.job_id)).toEqual(["m2", "m4"]);
  });

  it("status-filtered clear deletes only the requested non-running statuses", async () => {
    const { db, ctx } = await maintenanceHarness();
    const done = await postClear(ctx, "sess-1", {
      table: "mas_async_jobs",
      confirm: true,
      statuses: ["queued", "running"],
    });
    expect(done.body.deleted).toBe(1);
    expect(rawJob(db, "m1")).toBeUndefined();
    expect(rawJob(db, "m2")).toBeDefined();
    expect(rawJob(db, "m3")).toBeDefined();
  });

  it("the job-outcomes clear preserves the pruned_at watermark exactly", async () => {
    const { db, ctx } = await maintenanceHarness();
    // Issue #6503 step 8b — mas_job_outcomes is platform-admin only.
    const done = await postClear(
      withAdminIdentity(ctx),
      "sess-1",
      { table: "mas_job_outcomes", confirm: true },
      ADMIN_LOGIN,
    );
    expect(done.body.deleted).toBe(1);
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM mas_job_outcomes").get() as { n: number }).n,
    ).toBe(0);
    const meta = db.prepare("SELECT v FROM mas_job_outcomes_meta WHERE k = 'pruned_at'").get() as {
      v: string;
    };
    expect(meta.v).toBe("2026-10-29T00:00:00.000Z");
  });

  it("a missing table previews as zero and confirms without error", async () => {
    const db = new DatabaseSync(":memory:");
    const sql = makeSql(db);
    const ctx = {
      env: { AGENT_DB: asyncJobTestDb(sql as never) },
      agentCtx: { storage: { sql } },
      audit: vi.fn(),
    } as never;
    const preview = await postClear(ctx, "sess-1", { table: "mas_async_jobs" });
    expect(preview.status).toBe(200);
    expect(preview.body.wouldDelete).toBe(0);
    const done = await postClear(ctx, "sess-1", { table: "mas_async_jobs", confirm: true });
    expect(done.status).toBe(200);
    expect(done.body.deleted).toBe(0);
  });
});
