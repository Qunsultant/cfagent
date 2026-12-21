// @vitest-environment node
/**
 * Issue #2761 (A10) — ResearchAgent interrupted-run recovery.
 * Issue #7895 — recovery is now a bounded, heartbeat-gated service
 * sweep over the D1 ledger, NOT an onStart wake pass. The agent
 * defines no onStart; a fresh incarnation changes nothing.
 *
 * Semantics pinned (the #7895 contract, superseding the #2761
 * incarnation-keyed onStart pass while preserving its outcomes):
 *  - a stale active record (queued/claimed/running past the stale
 *    bound) is marked failed → escalated with the interruption
 *    reason recorded; it is never auto-rerun;
 *  - an active record with a fresh heartbeat is untouched;
 *  - terminal records stay byte-identical;
 *  - the sweep is bounded (limit + remainder) and replay-safe;
 *  - idempotency: an active record dedupes; a recovered (terminal)
 *    record frees the slot for a genuinely new run;
 *  - a fresh agent incarnation performs NO recovery (no onStart);
 *  - the agent fails closed with a named error when AGENT_DB is
 *    unbound.
 *
 * The harness runs the real ResearchAgent against MockD1Database
 * (baseline = every committed migration), so the D1 ledger adapter,
 * the sweep service, and the agent's delegation are exercised end
 * to end.
 */
import { describe, it, expect } from "vitest";
import { ResearchAgent } from "../src/agents/research-agent";
import {
  ResearchTaskLedger,
  type ResearchTaskLedgerStore,
} from "../src/services/researchTaskLedger";
import { runResearchTaskRecoverySweep } from "../src/services/researchTaskRecoverySweep";
import { InMemoryResearchTaskLedgerStore } from "../src/data/inMemoryResearchTaskLedgerAdapter";
import { MockD1Database } from "./mock-d1";

function makeDb(): MockD1Database {
  // The mock baseline applies every committed migration, including
  // 20261218001338_research_tasks_7895 (#7895).
  return new MockD1Database();
}

function makeAgent(db: MockD1Database): ResearchAgent {
  return new ResearchAgent(
    { storage: { sql: { exec: () => [] } } } as any,
    { AGENT_DB: db } as any
  );
}

const STALE_MS = 30 * 60_000;

/** Force a record's heartbeat into the past, as a crashed run leaves it. */
function ageHeartbeat(db: MockD1Database, taskId: string, ageMs: number): void {
  const then = new Date(Date.now() - ageMs).toISOString();
  db.sqlite.exec(`UPDATE research_tasks SET heartbeat_at = '${then}' WHERE id = '${taskId}'`);
}

describe("ResearchAgent interrupted-run recovery sweep (#2761/#7895)", () => {
  it("a fresh agent incarnation performs no recovery (no onStart)", async () => {
    const db = makeDb();
    const a = makeAgent(db);
    const { task } = await a.createResearchTask({
      trigger: "manual",
      userLogin: "alice",
      idempotencyKey: "k-fresh-incarnation",
    });
    await a.beginResearchTask(task.id);

    // The DO restarts: a brand-new agent instance over the same
    // database. With no onStart and no sweep yet, the record is
    // exactly as the dead incarnation left it.
    const b = makeAgent(db);
    expect((b as unknown as { onStart?: unknown }).onStart).toBeUndefined();
    const after = await b.getResearchTask(task.id);
    expect(after?.status).toBe("running");
    expect(after?.history.map((h) => h.status)).toEqual([
      "queued",
      "claimed",
      "running",
    ]);
  });

  it("the sweep marks a stale orphaned run failed → escalated with the interruption recorded, never reruns it", async () => {
    const db = makeDb();
    const a = makeAgent(db);
    const { task } = await a.createResearchTask({
      trigger: "manual",
      userLogin: "alice",
      idempotencyKey: "k-orphan",
    });
    await a.beginResearchTask(task.id);
    ageHeartbeat(db, task.id, STALE_MS + 60_000);

    const ledger = (a as any).taskLedger() as ResearchTaskLedger;
    const result = await runResearchTaskRecoverySweep(ledger, {
      staleAfterMs: STALE_MS,
    });
    expect(result.recovered.map((t) => t.id)).toEqual([task.id]);
    expect(result.remaining).toBe(0);

    const after = await a.getResearchTask(task.id);
    expect(after?.status).toBe("escalated");
    expect(after?.error).toContain("interrupted");
    expect(after?.error).toContain("recovery sweep");
    expect(after?.history.map((h) => h.status)).toEqual([
      "queued",
      "claimed",
      "running",
      "failed",
      "escalated",
    ]);
    expect(after?.history.at(-1)?.note).toContain("interrupted run recovery");
    // Never auto-rerun (#615): no new record was created.
    expect(await a.listResearchTasks()).toHaveLength(1);
  });

  it("the sweep leaves an active record with a fresh heartbeat untouched", async () => {
    const db = makeDb();
    const a = makeAgent(db);
    const { task } = await a.createResearchTask({
      trigger: "manual",
      userLogin: "alice",
      idempotencyKey: "k-alive",
    });
    await a.beginResearchTask(task.id);

    const ledger = (a as any).taskLedger() as ResearchTaskLedger;
    const result = await runResearchTaskRecoverySweep(ledger, {
      staleAfterMs: STALE_MS,
    });
    expect(result.recovered).toEqual([]);
    expect((await a.getResearchTask(task.id))?.status).toBe("running");
  });

  it("terminal records stay byte-identical through the sweep", async () => {
    const db = makeDb();
    const a = makeAgent(db);
    const done = await a.createResearchTask({
      trigger: "manual",
      userLogin: "alice",
      idempotencyKey: "k-done",
    });
    await a.beginResearchTask(done.task.id);
    await a.completeResearchTask(done.task.id, {
      path: "agent",
      reportRunId: "run-1",
      evaluation: {
        verdict: "pass",
        checks: [],
        evaluatedAt: "2026-11-01T12:01:00.000Z",
      } as any,
    });
    const dead = await a.createResearchTask({
      trigger: "manual",
      userLogin: "alice",
      idempotencyKey: "k-dead",
    });
    await a.beginResearchTask(dead.task.id);
    await a.failResearchTask(dead.task.id, "provider down");

    const beforeDone = JSON.stringify(await a.getResearchTask(done.task.id));
    const beforeDead = JSON.stringify(await a.getResearchTask(dead.task.id));

    const ledger = (a as any).taskLedger() as ResearchTaskLedger;
    const result = await runResearchTaskRecoverySweep(ledger, {
      staleAfterMs: STALE_MS,
    });
    expect(result.recovered).toEqual([]);
    expect(JSON.stringify(await a.getResearchTask(done.task.id))).toBe(beforeDone);
    expect(JSON.stringify(await a.getResearchTask(dead.task.id))).toBe(beforeDead);
  });

  it("the sweep is replay-safe: a second pass recovers nothing", async () => {
    const db = makeDb();
    const a = makeAgent(db);
    const { task } = await a.createResearchTask({
      trigger: "manual",
      userLogin: "alice",
      idempotencyKey: "k-replay",
    });
    await a.beginResearchTask(task.id);
    ageHeartbeat(db, task.id, STALE_MS + 60_000);

    const ledger = (a as any).taskLedger() as ResearchTaskLedger;
    const first = await runResearchTaskRecoverySweep(ledger, { staleAfterMs: STALE_MS });
    expect(first.recovered).toHaveLength(1);
    const second = await runResearchTaskRecoverySweep(ledger, { staleAfterMs: STALE_MS });
    expect(second.recovered).toEqual([]);
    expect((await a.getResearchTask(task.id))?.status).toBe("escalated");
  });

  it("the sweep is bounded and reports the remainder for the next pass", async () => {
    const db = makeDb();
    const a = makeAgent(db);
    for (const key of ["k-b1", "k-b2", "k-b3"]) {
      const { task } = await a.createResearchTask({
        trigger: "manual",
        userLogin: "alice",
        idempotencyKey: key,
      });
      await a.beginResearchTask(task.id);
      ageHeartbeat(db, task.id, STALE_MS + 60_000);
    }
    const ledger = (a as any).taskLedger() as ResearchTaskLedger;
    const first = await runResearchTaskRecoverySweep(ledger, {
      staleAfterMs: STALE_MS,
      limit: 2,
    });
    expect(first.recovered).toHaveLength(2);
    expect(first.remaining).toBe(1);
    const second = await runResearchTaskRecoverySweep(ledger, {
      staleAfterMs: STALE_MS,
      limit: 2,
    });
    expect(second.recovered).toHaveLength(1);
    expect(second.remaining).toBe(0);
  });

  it("preserves idempotency semantics in both directions: an active record dedupes, a recovered record frees the slot", async () => {
    const db = makeDb();
    const a = makeAgent(db);
    const first = await a.createResearchTask({
      trigger: "manual",
      userLogin: "alice",
      idempotencyKey: "k-slot",
    });
    await a.beginResearchTask(first.task.id);

    const dupe = await a.createResearchTask({
      trigger: "manual",
      userLogin: "alice",
      idempotencyKey: "k-slot",
    });
    expect(dupe.created).toBe(false);
    expect(dupe.task.id).toBe(first.task.id);

    ageHeartbeat(db, first.task.id, STALE_MS + 60_000);
    const ledger = (a as any).taskLedger() as ResearchTaskLedger;
    await runResearchTaskRecoverySweep(ledger, { staleAfterMs: STALE_MS });

    const second = await a.createResearchTask({
      trigger: "manual",
      userLogin: "alice",
      idempotencyKey: "k-slot",
    });
    expect(second.created).toBe(true);
    expect(second.task.id).not.toBe(first.task.id);
    expect(second.task.status).toBe("queued");
  });

  it("the agent fails closed with a named error when AGENT_DB is unbound", async () => {
    const a = new ResearchAgent(
      { storage: { sql: { exec: () => [] } } } as any,
      {} as any
    );
    await expect(
      a.createResearchTask({
        trigger: "manual",
        userLogin: "alice",
        idempotencyKey: "k-unbound",
      })
    ).rejects.toThrow(/research_task_ledger_d1_unbound/);
  });

  it("the sweep on an empty ledger is a no-op", async () => {
    const db = makeDb();
    const a = makeAgent(db);
    const ledger = (a as any).taskLedger() as ResearchTaskLedger;
    const result = await runResearchTaskRecoverySweep(ledger, {
      staleAfterMs: STALE_MS,
    });
    expect(result.recovered).toEqual([]);
    expect(result.pruned).toEqual([]);
    expect(await a.listResearchTasks()).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Ledger-level transition rules                                       */
/* ------------------------------------------------------------------ */

let tick = 0;
let ids = 0;
function ledger(store: ResearchTaskLedgerStore): ResearchTaskLedger {
  tick = 0;
  ids = 0;
  return new ResearchTaskLedger(store, {
    now: () => `2026-11-01T12:00:${String(tick++).padStart(2, "0")}.000Z`,
    newId: () => `rtask-${++ids}`,
  });
}

const LEDGER_INPUT = {
  trigger: "scheduled" as const,
  userLogin: "alice",
  idempotencyKey: "research:scheduled:2026-11-01T12:00",
};

describe("ResearchTaskLedger interrupted recovery (#2761/#7895)", () => {
  it("markInterrupted moves every active state to escalated with the reason recorded", async () => {
    const l = ledger(new InMemoryResearchTaskLedgerStore());

    const queued = await l.create({ ...LEDGER_INPUT, idempotencyKey: "q" });
    const claimed = await l.create({ ...LEDGER_INPUT, idempotencyKey: "c" });
    await l.claim(claimed.task.id);
    const running = await l.create({ ...LEDGER_INPUT, idempotencyKey: "r" });
    await l.claim(running.task.id);
    await l.start(running.task.id);

    for (const t of [queued.task, claimed.task, running.task]) {
      const marked = await l.markInterrupted(
        t.id,
        "interrupted: no heartbeat for 2700000ms (threshold 1800000ms); recovery sweep"
      );
      expect(marked.status).toBe("escalated");
      expect(marked.error).toContain("interrupted: no heartbeat");
      expect(marked.error).toContain("interrupted run recovery");
      expect(marked.history.map((h) => h.status).slice(-2)).toEqual([
        "failed",
        "escalated",
      ]);
    }
  });

  it("markInterrupted refuses a terminal task", async () => {
    const l = ledger(new InMemoryResearchTaskLedgerStore());
    const { task } = await l.create(LEDGER_INPUT);
    await l.cancel(task.id);
    await expect(l.markInterrupted(task.id, "interrupted")).rejects.toThrow(
      /cannot move from cancelled to failed/
    );
  });

  it("sweepStale recovers only stale active records and is replay-safe", async () => {
    const l = ledger(new InMemoryResearchTaskLedgerStore());
    const stale = await l.create({ ...LEDGER_INPUT, idempotencyKey: "s" });
    const done = await l.create({ ...LEDGER_INPUT, idempotencyKey: "d" });
    await l.cancel(done.task.id);

    // All records are seconds old; a zero threshold makes the
    // active one stale while the terminal one stays untouched.
    const { recovered, remaining } = await l.sweepStale(0);
    expect(recovered.map((t) => t.id)).toEqual([stale.task.id]);
    expect(remaining).toBe(0);
    expect((await l.get(done.task.id))?.status).toBe("cancelled");
    expect((await l.sweepStale(0)).recovered).toEqual([]);
  });
});
