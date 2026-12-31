// @vitest-environment node
/**
 * Issue #3810 — provenance stamped at submission onto the
 * mas_async_jobs row (trigger / triggered_by / schedule_id).
 *
 * Pins (submit path, node:sqlite harness — same shape as the
 * #2358 characterization harness):
 *  - an explicit trigger/triggeredBy/scheduleId on the submission
 *    lands on the row;
 *  - a follow-up payload's ledgerLinkage is the fallback source
 *    (scheduled / worker-cron map; async-chain maps to NULL —
 *    the chain step inherits its trigger from the chain, never
 *    from a guessed value);
 *  - no provenance anywhere leaves the columns NULL (honest);
 *  - a retry keeps the source row's provenance;
 *  - the probed migration adds the columns to a legacy table.
 */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";

import {
  getAsyncJob,
  retryAsyncJob,
  retryFailedChainJobs,
  recoverStaleRunningAsyncJobs,
  submitAsyncJob,
  type AsyncJobsDeps,
} from "../src/supra/supraflo/index";
import { createAsyncJobPorts   } from "@supra/flo/data/ports/createAsyncJobPorts";
import { MockD1Database } from "./mock-sql";
import { asyncJobTestDb, ensureAsyncJobTestSchema } from "./async-job-test-db";
import type { AsyncJobSubmission } from "../src/types";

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

function makeHarness(session = "sess-3810") {
  const db = new DatabaseSync(":memory:");
  const sql = makeSql(db);
  const scheduled: Array<{
    delay: unknown;
    callback: string;
    payload: unknown;
  }> = [];
  const audits: Array<{ type: string; payload: Record<string, unknown> }> = [];
  const ctx = {
    env: { AGENT_DB: asyncJobTestDb(sql) },
    agentCtx: { storage: { sql } },
    ensureTables: () => {
      sql.exec(BASE_DDL);
      void createAsyncJobPorts({
        AGENT_DB: new MockD1Database(sql as never),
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
      throw new Error("no orm in provenance harness");
    },
    routeRequest: async () => new Response("{}"),
    nlqSchedulingPort: () => {
      throw new Error("unused");
    },
    copilotStockScreenPort: () => {
      throw new Error("unused");
    },
    followupReportPort: () => ({
      getStockPdf: async () => null,
      getOptionsPdf: async () => null,
    }),
    followupDeliveryPort: () => ({
      deliver: async () => ({ ok: true }),
      notify: async () => ({ ok: true }),
    }),
  } as unknown as AsyncJobsDeps;
  return { db, sql, ctx };
}

function mcpJob(overrides: Partial<AsyncJobSubmission> = {}): AsyncJobSubmission {
  return {
    capability: "mcp.tool",
    payload: { toolName: "mcp_flo_run_pipeline_chain", arguments: {} },
    ...overrides,
  } as AsyncJobSubmission;
}

describe("async-job provenance stamping (#3810)", () => {
  it("stamps an explicit trigger + actor + schedule on the row", async () => {
    const { ctx } = makeHarness();
    const submitted = await submitAsyncJob(
      undefined,
      undefined,
      ctx,
      mcpJob({ trigger: "agent", triggeredBy: "spr9s", scheduleId: null }),
    );
    const record = await getAsyncJob(undefined, undefined, ctx, submitted.jobId);
    expect(record).toBeDefined();
    expect(record!.trigger).toBe("agent");
    expect(record!.triggeredBy).toBe("spr9s");
    expect(record!.scheduleId).toBeNull();
    // Issue #6926 — the readWorkflowRunJobs read-back is gone with
    // the orchestrator-stub SQL reads: the stamp is asserted via
    // getAsyncJob above, which is the same row.
  });

  it("falls back to the payload ledgerLinkage for follow-up jobs", async () => {
    const { ctx } = makeHarness();
    const submitted = await submitAsyncJob(undefined, undefined, ctx, {
      capability: "followup.report",
      payload: {
        outcome: { kind: "stock" },
        userLogin: "spr9s",
        ledgerLinkage: {
          trigger: "scheduled",
          scheduleId: "goal-7",
          asyncJobId: null,
          workflowId: null,
        },
      },
    } as unknown as AsyncJobSubmission);
    const record = await getAsyncJob(undefined, undefined, ctx, submitted.jobId);
    expect(record!.trigger).toBe("scheduled");
    expect(record!.scheduleId).toBe("goal-7");
  });

  it("maps a worker-cron ledger trigger to scheduled", async () => {
    const { ctx } = makeHarness();
    const submitted = await submitAsyncJob(undefined, undefined, ctx, {
      capability: "followup.report",
      payload: {
        outcome: { kind: "stock" },
        userLogin: "spr9s",
        ledgerLinkage: {
          trigger: "worker-cron",
          scheduleId: null,
          asyncJobId: null,
          workflowId: null,
        },
      },
    } as unknown as AsyncJobSubmission);
    expect((await getAsyncJob(undefined, undefined, ctx, submitted.jobId))!.trigger).toBe(
      "scheduled",
    );
  });

  it("leaves async-chain ledger linkage unmapped — the chain inherits, never guessed", async () => {
    const { ctx } = makeHarness();
    const submitted = await submitAsyncJob(undefined, undefined, ctx, {
      capability: "followup.report",
      payload: {
        outcome: { kind: "stock" },
        userLogin: "spr9s",
        ledgerLinkage: {
          trigger: "async-chain",
          scheduleId: null,
          asyncJobId: null,
          workflowId: null,
        },
      },
    } as unknown as AsyncJobSubmission);
    const record = await getAsyncJob(undefined, undefined, ctx, submitted.jobId);
    expect(record!.trigger).toBeNull();
    expect(record!.scheduleId).toBeNull();
  });

  it("leaves the columns NULL when no provenance exists anywhere", async () => {
    const { ctx } = makeHarness();
    const submitted = await submitAsyncJob(undefined, undefined, ctx, mcpJob());
    const record = await getAsyncJob(undefined, undefined, ctx, submitted.jobId);
    expect(record!.trigger).toBeNull();
    expect(record!.triggeredBy).toBeNull();
    expect(record!.scheduleId).toBeNull();
  });

  it("keeps the source row's provenance on retry", async () => {
    const { db, ctx } = makeHarness();
    const submitted = await submitAsyncJob(
      undefined,
      undefined,
      ctx,
      mcpJob({ trigger: "agent", triggeredBy: "spr9s" }),
    );
    db.prepare("UPDATE mas_async_jobs SET status = 'failed', error = 'boom' WHERE job_id = ?").run(
      submitted.jobId,
    );
    const retried = await retryAsyncJob(undefined, undefined, ctx, submitted.jobId);
    const record = await getAsyncJob(undefined, undefined, ctx, retried.jobId);
    expect(record!.trigger).toBe("agent");
    expect(record!.triggeredBy).toBe("spr9s");
  });

  it("adds the provenance columns to a legacy table via the pre-deployment migration", async () => {
    const { db, sql } = makeHarness();
    sql.exec(`CREATE TABLE mas_async_jobs (
      job_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, capability TEXT NOT NULL,
      display_name TEXT NOT NULL, status TEXT NOT NULL, payload_json TEXT NOT NULL,
      result_json TEXT, response_status INTEGER, error TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, started_at TEXT, completed_at TEXT
    )`);
    const before = (
      db.prepare("PRAGMA table_info(mas_async_jobs)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    expect(before).not.toContain("trigger");
    ensureAsyncJobTestSchema(sql as never);
    const after = (
      db.prepare("PRAGMA table_info(mas_async_jobs)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    expect(after).toContain("trigger");
    expect(after).toContain("triggered_by");
    expect(after).toContain("schedule_id");
    // Idempotent: a second ensure is a no-op, not an error.
    ensureAsyncJobTestSchema(sql as never);
  });
});
describe("chain-level bulk retry (#4416)", () => {
  it("retries only the chain's failed shards — completed shards and other chains untouched", async () => {
    const { db, ctx } = makeHarness();
    const shard = (symbol: string, chainId: string): AsyncJobSubmission =>
      ({
        capability: "shard.execute",
        payload: {
          shard: { stage: "feed", key: symbol },
          chain: { chainId, userLogin: "venus", trigger: "scheduled" },
        },
        chainId,
      }) as unknown as AsyncJobSubmission;
    const completed = await submitAsyncJob(undefined, undefined, ctx, shard("AAPL", "chain-9"));
    const failedA = await submitAsyncJob(undefined, undefined, ctx, shard("MSFT", "chain-9"));
    const failedB = await submitAsyncJob(undefined, undefined, ctx, shard("NVDA", "chain-9"));
    const otherChain = await submitAsyncJob(
      undefined,
      undefined,
      ctx,
      shard("AMZN", "chain-other"),
    );
    db.prepare("UPDATE mas_async_jobs SET status = 'completed' WHERE job_id = ?").run(
      completed.jobId,
    );
    db.prepare(
      "UPDATE mas_async_jobs SET status = 'failed', error = 'boom' WHERE job_id IN (?, ?)",
    ).run(failedA.jobId, failedB.jobId);
    db.prepare("UPDATE mas_async_jobs SET status = 'failed', error = 'boom' WHERE job_id = ?").run(
      otherChain.jobId,
    );

    const result = await retryFailedChainJobs(undefined, undefined, ctx, "chain-9");
    expect(result.retried).toHaveLength(2);
    expect(result.untouched).toBe(1);
    expect(result.failures).toEqual([]);

    const rows = db
      .prepare("SELECT payload_json FROM mas_async_jobs WHERE payload_json LIKE '%retryOf%'")
      .all() as Array<{
      payload_json: string;
    }>;
    const retriedOf = rows.map(
      (row) => (JSON.parse(row.payload_json) as { retryOf?: string }).retryOf,
    );
    expect(retriedOf.sort()).toEqual([failedA.jobId, failedB.jobId].sort());
  });
});
describe("shard-chain re-arm after host death (#4424)", () => {
  it("re-arms a stale running shard of a chain, never a completed one", async () => {
    const { db, ctx } = makeHarness();
    const shard = (symbol: string): AsyncJobSubmission =>
      ({
        capability: "shard.execute",
        payload: {
          shard: { stage: "feed", key: symbol },
          chain: {
            chainId: "chain-9",
            userLogin: "venus",
            trigger: "scheduled",
          },
        },
        chainId: "chain-9",
      }) as unknown as AsyncJobSubmission;
    const stale = await submitAsyncJob(undefined, undefined, ctx, shard("AAPL"));
    const done = await submitAsyncJob(undefined, undefined, ctx, shard("MSFT"));
    // Issue #6216: the stale shard PROGRESSED before it died — its
    // last activity is 5 minutes after its start, so the stillborn
    // gate (which refuses a re-arm for a dispatch that died on
    // arrival) does not apply. Both stamps equal would read as
    // stillborn (last activity IS the claim) and the gate would
    // refuse the re-arm this test pins.
    const stamp = "2020-01-01T00:00:00.000Z";
    const progressed = "2020-01-01T00:05:00.000Z";
    db.prepare(
      "UPDATE mas_async_jobs SET status = 'running', started_at = ?, last_activity_at = ? WHERE job_id = ?",
    ).run(stamp, progressed, stale.jobId);
    db.prepare("UPDATE mas_async_jobs SET status = 'completed' WHERE job_id = ?").run(done.jobId);

    const result = await recoverStaleRunningAsyncJobs(undefined, undefined, ctx);
    expect(result.rearmed).toBe(1);

    const rows = db
      .prepare(
        "SELECT payload_json FROM mas_async_jobs WHERE payload_json LIKE '%recoveryRearmOf%'",
      )
      .all() as Array<{ payload_json: string }>;
    expect(rows).toHaveLength(1);
    const rearmed = JSON.parse(rows[0].payload_json) as {
      retryOf?: string;
      recoveryRearmOf?: string;
      chain?: { chainId?: string };
    };
    expect(rearmed.recoveryRearmOf).toBe(stale.jobId);
    expect(rearmed.retryOf).toBe(stale.jobId);
    // The chain identity rides the re-arm, so the advance hook still assembles.
    expect(rearmed.chain?.chainId).toBe("chain-9");
    // The completed shard was never a sweep candidate: no re-arm names it.
    const forDone = db
      .prepare("SELECT COUNT(*) AS n FROM mas_async_jobs WHERE payload_json LIKE ?")
      .get(`%recoveryRearmOf":"${done.jobId}"%`) as { n: number };
    expect(forDone.n).toBe(0);
  });
});
describe("orphan attribution (#4418)", () => {
  const runningStale = (db: any, jobId: string, stamp: string) =>
    db
      .prepare(
        "UPDATE mas_async_jobs SET status = 'running', started_at = ?, last_activity_at = ? WHERE job_id = ?",
      )
      .run(stamp, stamp, jobId);

  it("preserves the pre-reap last activity and names the host the platform reports", async () => {
    const { db, ctx } = makeHarness();
    (ctx as unknown as { env: Record<string, unknown> }).env = {
      ...(ctx as unknown as { env: Record<string, unknown> }).env,
      CF_VERSION_METADATA: { id: "ver-1" },
    };
    const submitted = await submitAsyncJob(undefined, undefined, ctx, mcpJob({}));
    const stamp = "2020-01-01T00:00:00.000Z";
    runningStale(db, submitted.jobId, stamp);

    await recoverStaleRunningAsyncJobs(undefined, undefined, ctx);
    const row = db
      .prepare("SELECT status, error, last_activity_at FROM mas_async_jobs WHERE job_id = ?")
      .get(submitted.jobId) as {
      status: string;
      error: string;
      last_activity_at: string;
    };
    expect(row.status).toBe("failed");
    // The reap must not overwrite the evidence it is explaining.
    expect(row.last_activity_at).toBe(stamp);
    expect(row.error).toContain("host ver-1");
    expect(row.error).toContain("restart cause not reported by the platform");
  });

  it("says host unknown when the platform reports none — never invented", async () => {
    const { db, ctx } = makeHarness();
    const submitted = await submitAsyncJob(undefined, undefined, ctx, mcpJob({}));
    runningStale(db, submitted.jobId, "2020-01-01T00:00:00.000Z");
    await recoverStaleRunningAsyncJobs(undefined, undefined, ctx);
    const row = db
      .prepare("SELECT error FROM mas_async_jobs WHERE job_id = ?")
      .get(submitted.jobId) as {
      error: string;
    };
    expect(row.error).toContain("host unknown");
  });
});
