// @vitest-environment node
/**
 * Issue #2733 (tracker #2708 A9) — recovery for interrupted
 * screener runs, as it stands after #5828 deleted the
 * ScreenerAgent Durable Object.
 *
 * The DO-era design was incarnation-keyed start-up recovery: a
 * fresh incarnation's onStart terminally marked every active
 * #607 task-ledger record failed → escalated (never auto-rerun,
 * the #615 doctrine; never silently dropped). That trigger died
 * with the DO — there is no incarnation and no onStart. The new
 * reality these pins assert:
 *
 * - The disposition survives in the ledger itself
 *   (`recoverInterrupted` / `markInterrupted` on
 *   ScreenerTaskLedger, now D1-resident): every active record is
 *   marked failed → escalated with the interruption recorded,
 *   terminal records are untouched, a second pass is a no-op,
 *   and the idempotency slot frees for a genuinely new run.
 * - The production trigger is the heartbeat-gated stale sweep
 *   through the SupraRes doors (`sweepStaleScreenerTasks`, called
 *   by the orchestrator's sweepStaleLedgerTasks): a fresh-
 *   heartbeat active record is NOT swept — incarnation-keyed
 *   recovery no longer fires at start-up.
 * - Recovery never frees the screen run lock; the lock's own
 *   stale takeover (#1993) remains the release valve.
 * - A recovery write failure surfaces to the caller (no onStart
 *   swallow), and the doors fail closed by name when AGENT_DB is
 *   unbound.
 *
 * Pins drive the REAL ScreenerTaskLedger over one shared
 * in-memory store, constructing a fresh ledger over the same
 * store to model a new process over the same D1 records.
 */
import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import {
  ScreenerTaskLedger,
  evaluateScreenerOutcome,
  DEFAULT_STALE_AFTER_MS,
  type ScreenerTask,
  type ScreenerTaskStore,
} from "../src/services/screenerTaskLedger";
import { createScreenerDoors } from "../src/supra/suprares/doors/screenerDoors";
import { createScreenRunLockPort } from "../src/data/createScreenRunLockPorts";
import { SCREEN_RUN_LOCK_STALE_MS } from "../src/data/screenRunLockPorts";

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

function memStore(): ScreenerTaskStore {
  const raw = new Map<string, string>();
  return {
    get: async (k) => (raw.has(k) ? raw.get(k)! : null),
    set: async (k, v) => void raw.set(k, v),
    delete: async (k) => void raw.delete(k),
    list: async (prefix) =>
      [...raw.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .map(([key, value]) => ({ key, value })),
  };
}

/** A fresh ledger over the same store: a new process, same records. */
function makeLedger(store: ScreenerTaskStore): ScreenerTaskLedger {
  return new ScreenerTaskLedger(store);
}

const REASON =
  "interrupted: agent restarted before the run completed (start-up recovery)";

/** Claim + start: the old beginScreenerTask, in ledger terms. */
async function begin(l: ScreenerTaskLedger, id: string): Promise<void> {
  await l.claim(id);
  await l.start(id);
}

const MANUAL = {
  trigger: "manual" as const,
  universe: "nasdaq100",
  sector: "ALL",
  userLogin: "alice",
};

const GOOD_EVAL = evaluateScreenerOutcome(
  {
    success: true,
    runTimestamp: "2026-11-01T12:00:30.000Z",
    totalScanned: 100,
    matchedCount: 10,
    opportunities: 5,
    partial: false,
    qualificationPresent: false,
    error: null,
  },
  "2026-11-01T12:01:00.000Z"
);

/* ------------------------------------------------------------------ */
/* Recovery over the shared ledger (no DO, no onStart)                 */
/* ------------------------------------------------------------------ */

describe("screener interrupted-run recovery (#2733, post-#5828)", () => {
  it("a fresh-heartbeat running task is not swept (no incarnation recovery); recoverInterrupted marks it escalated", async () => {
    const store = memStore();
    const a = makeLedger(store);
    const { task } = await a.create({ ...MANUAL, idempotencyKey: "k-running" });
    await begin(a, task.id);
    // The executing process is gone; the heartbeat is seconds old.

    // The production trigger — the doors' stale sweep — is
    // heartbeat-gated, so it leaves this record alone. (The seam
    // delegates to the real ledger, as the D1-backed doors do.)
    const b = makeLedger(store);
    const doors = createScreenerDoors(
      {},
      { userLogin: "alice", sweepTasks: () => b.sweepStale(DEFAULT_STALE_AFTER_MS) },
    );
    expect(await doors.sweepStaleScreenerTasks()).toEqual([]);
    expect((await b.get(task.id))?.status).toBe("running");

    // The interrupted disposition itself is unchanged.
    const recovered = await b.recoverInterrupted(REASON);
    expect(recovered.map((t) => t.id)).toEqual([task.id]);

    const after = await b.get(task.id);
    expect(after?.status).toBe("escalated");
    expect(after?.error).toContain("interrupted");
    expect(after?.history.map((h) => h.status)).toEqual([
      "queued",
      "claimed",
      "running",
      "failed",
      "escalated",
    ]);
    expect(after?.history.at(-2)?.note).toContain("interrupted");
    expect(after?.history.at(-1)?.note).toContain("interrupted run recovery");
  });

  it("recovers a queued record too, and returns the recovered tasks", async () => {
    const store = memStore();
    const a = makeLedger(store);
    const { task } = await a.create({ ...MANUAL, idempotencyKey: "k-queued" });
    // Died between create and claim: still queued.

    const b = makeLedger(store);
    const recovered = await b.recoverInterrupted(REASON);
    expect(recovered.map((t) => t.id)).toEqual([task.id]);
    expect(recovered[0]?.status).toBe("escalated");
    expect((await b.get(task.id))?.status).toBe("escalated");
  });

  it("leaves terminal records byte-identical", async () => {
    const store = memStore();
    const a = makeLedger(store);

    const done = await a.create({ ...MANUAL, idempotencyKey: "k-done" });
    await begin(a, done.task.id);
    await a.complete(done.task.id, {
      runTimestamp: "2026-11-01T12:00:30.000Z",
      totalScanned: 100,
      matchedCount: 10,
      opportunitiesCount: 5,
      partial: false,
      evaluation: GOOD_EVAL,
    });

    const cancelled = await a.create({ ...MANUAL, idempotencyKey: "k-cancelled" });
    await a.cancel(cancelled.task.id, "duplicate suppressed");

    const failed = await a.create({ ...MANUAL, idempotencyKey: "k-failed" });
    await begin(a, failed.task.id);
    await a.fail(failed.task.id, "provider down");
    await a.escalate(failed.task.id, "provider down");

    const ids = [done.task.id, cancelled.task.id, failed.task.id];
    const before = new Map<string, ScreenerTask | null>();
    for (const id of ids) {
      before.set(id, JSON.parse(JSON.stringify(await a.get(id))));
    }

    const b = makeLedger(store);
    expect(await b.recoverInterrupted(REASON)).toEqual([]);

    for (const id of ids) {
      expect(await b.get(id)).toEqual(before.get(id));
    }
  });

  it("is replay-safe: a second recovery pass changes nothing", async () => {
    const store = memStore();
    const a = makeLedger(store);
    const { task } = await a.create({ ...MANUAL, idempotencyKey: "k-replay" });
    await begin(a, task.id);

    const b = makeLedger(store);
    await b.recoverInterrupted(REASON);
    const afterFirst = JSON.parse(JSON.stringify(await b.get(task.id)));

    const c = makeLedger(store);
    expect(await c.recoverInterrupted(REASON)).toEqual([]);
    expect(await c.get(task.id)).toEqual(afterFirst);
  });

  it("frees the idempotency slot: a genuinely new run creates a fresh task", async () => {
    const store = memStore();
    const a = makeLedger(store);
    const first = await a.create({ ...MANUAL, idempotencyKey: "k-slot" });
    await begin(a, first.task.id);

    const b = makeLedger(store);
    await b.recoverInterrupted(REASON);

    const second = await b.create({ ...MANUAL, idempotencyKey: "k-slot" });
    expect(second.created).toBe(true);
    expect(second.task.id).not.toBe(first.task.id);
    expect(second.task.status).toBe("queued");
  });

  it("does not free a fresh run lock; the stale takeover still admits a new run and the recovered record stays terminal", async () => {
    const db = new DatabaseSync(":memory:");
    const sql = {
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
    const lock = createScreenRunLockPort(sql as any, { env: {} });
    const t0 = Date.now();
    const held = lock.acquire("alice", "nasdaq100", t0);
    expect(held.acquired).toBe(true);

    const store = memStore();
    const a = makeLedger(store);
    const { task } = await a.create({ ...MANUAL, idempotencyKey: "k-lock" });
    await begin(a, task.id);

    const b = makeLedger(store);
    await b.recoverInterrupted(REASON);
    expect((await b.get(task.id))?.status).toBe("escalated");

    // Recovery did NOT touch the lock: a fresh row still refuses.
    expect(lock.isRunning("alice", "nasdaq100", t0)).toEqual({
      running: true,
      startedAt: t0,
    });
    expect(lock.acquire("alice", "nasdaq100", t0 + 60_000).acquired).toBe(false);

    // The lock's own stale takeover (#1993) is the release valve…
    const takeover = lock.acquire(
      "alice",
      "nasdaq100",
      t0 + SCREEN_RUN_LOCK_STALE_MS + 1
    );
    expect(takeover.acquired).toBe(true);
    expect(takeover.tookOverStale).toBe(true);

    // …and it cannot resurrect the recovered record: no collision,
    // no double execution of the interrupted run.
    expect((await b.get(task.id))?.status).toBe("escalated");
  });

  it("a recovery write failure surfaces to the caller (no onStart swallow)", async () => {
    const store = memStore();
    const a = makeLedger(store);
    const { task } = await a.create({ ...MANUAL, idempotencyKey: "k-broken" });
    await begin(a, task.id);

    store.set = async () => {
      throw new Error("storage down");
    };
    const b = makeLedger(store);
    await expect(b.recoverInterrupted(REASON)).rejects.toThrow("storage down");
  });

  it("the doors' sweep fails closed by name when AGENT_DB is unbound", async () => {
    const doors = createScreenerDoors({}, { userLogin: "alice" });
    await expect(doors.sweepStaleScreenerTasks()).rejects.toThrow(/AGENT_DB/);
  });

  it("recovery on an empty ledger is a no-op", async () => {
    const b = makeLedger(memStore());
    expect(await b.recoverInterrupted(REASON)).toEqual([]);
    expect(await b.list()).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Ledger-level transition rules                                       */
/* ------------------------------------------------------------------ */

let tick = 0;
let ids = 0;
function ledger(store: ScreenerTaskStore): ScreenerTaskLedger {
  tick = 0;
  ids = 0;
  return new ScreenerTaskLedger(store, {
    now: () =>
      `2026-11-01T12:00:${String(tick++).padStart(2, "0")}.000Z`,
    newId: () => `stask-${++ids}`,
  });
}

const LEDGER_INPUT = {
  trigger: "scheduled" as const,
  universe: "TECH",
  sector: "ALL",
  userLogin: "alice",
  idempotencyKey: "screener:scheduled:TECH:ALL:2026-11-01T12:00",
};

describe("ScreenerTaskLedger interrupted recovery (#2733)", () => {
  it("markInterrupted moves every active state to escalated with the reason recorded", async () => {
    const store = memStore();
    const l = ledger(store);

    const queued = await l.create({ ...LEDGER_INPUT, idempotencyKey: "q" });
    const claimed = await l.create({ ...LEDGER_INPUT, idempotencyKey: "c" });
    await l.claim(claimed.task.id);
    const running = await l.create({ ...LEDGER_INPUT, idempotencyKey: "r" });
    await l.claim(running.task.id);
    await l.start(running.task.id);

    for (const t of [queued.task, claimed.task, running.task]) {
      const marked = await l.markInterrupted(
        t.id,
        "interrupted: agent restarted before the run completed (start-up recovery)"
      );
      expect(marked.status).toBe("escalated");
      expect(marked.error).toContain("interrupted: agent restarted");
      expect(marked.error).toContain("interrupted run recovery");
      expect(marked.history.map((h) => h.status).slice(-2)).toEqual([
        "failed",
        "escalated",
      ]);
    }
  });

  it("markInterrupted refuses a terminal task", async () => {
    const store = memStore();
    const l = ledger(store);
    const { task } = await l.create(LEDGER_INPUT);
    await l.cancel(task.id, "suppressed");
    await expect(l.markInterrupted(task.id, "interrupted")).rejects.toThrow(
      /cannot move from cancelled to failed/
    );
  });

  it("recoverInterrupted returns only the active records it marked", async () => {
    const store = memStore();
    const l = ledger(store);
    const active = await l.create({ ...LEDGER_INPUT, idempotencyKey: "a" });
    const done = await l.create({ ...LEDGER_INPUT, idempotencyKey: "d" });
    await l.cancel(done.task.id, "suppressed");

    const recovered = await l.recoverInterrupted(
      "interrupted: agent restarted before the run completed (start-up recovery)"
    );
    expect(recovered.map((t) => t.id)).toEqual([active.task.id]);
    expect((await l.get(done.task.id))?.status).toBe("cancelled");
    expect(await l.recoverInterrupted("interrupted")).toEqual([]);
  });
});
