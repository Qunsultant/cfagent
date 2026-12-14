/**
 * Issue #607 (phase-2 P2-3.1) — durable task records for screener runs.
 *
 * Mirrors the research ledger contract (#577). Unit tests run the
 * real ScreenerTaskLedger over an in-memory async store; the wiring
 * tests pin the live integration by source evidence: since #5828
 * deleted the ScreenerAgent DO, the ledger is the D1 ledger driven
 * by the stage services (create/claim/start before screening,
 * complete on the store leg, cancel on duplicate suppression) and
 * swept/pruned through the screener doors.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  ScreenerTaskLedger,
  evaluateScreenerOutcome,
  type ScreenerTaskStore,
} from "../src/services/screenerTaskLedger";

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

let tick = 0;
let ids = 0;
function ledger(store: ScreenerTaskStore): ScreenerTaskLedger {
  tick = 0;
  ids = 0;
  return new ScreenerTaskLedger(store, {
    now: () => `2026-10-20T12:00:${String(tick++).padStart(2, "0")}.000Z`,
    newId: () => `stask-${++ids}`,
  });
}

const SCHEDULED = {
  trigger: "scheduled" as const,
  universe: "TECH",
  sector: "ALL",
  userLogin: "alice",
  idempotencyKey: "screener:scheduled:TECH:ALL:2026-10-20T12:00",
};

const GOOD_EVAL = evaluateScreenerOutcome(
  {
    success: true,
    runTimestamp: "2026-10-20T12:00:30.000Z",
    totalScanned: 100,
    matchedCount: 10,
    opportunities: 5,
    partial: false,
    qualificationPresent: false,
    error: null,
  },
  "2026-10-20T12:01:00.000Z"
);

describe("ScreenerTaskLedger lifecycle", () => {
  it("creates a queued task and round-trips through the store", async () => {
    const store = memStore();
    const { task, created } = await ledger(store).create(SCHEDULED);
    expect(created).toBe(true);
    expect(task.status).toBe("queued");
    expect(task.universe).toBe("TECH");
    expect((await ledger(store).get(task.id))?.idempotencyKey).toBe(
      SCHEDULED.idempotencyKey
    );
  });

  it("dedups the record for a scheduled slot while a task is active", async () => {
    const l = ledger(memStore());
    const first = await l.create(SCHEDULED);
    const dupe = await l.create(SCHEDULED);
    expect(dupe.created).toBe(false);
    expect(dupe.task.id).toBe(first.task.id);
    await l.claim(first.task.id);
    await l.start(first.task.id);
    await l.complete(first.task.id, {
      runTimestamp: "2026-10-20T12:00:30.000Z",
      totalScanned: 100,
      matchedCount: 10,
      opportunitiesCount: 5,
      partial: false,
      evaluation: GOOD_EVAL,
    });
    const next = await l.create(SCHEDULED);
    expect(next.created).toBe(true);
    expect(next.task.id).not.toBe(first.task.id);
  });

  it("walks to completed, recording run identity, counts, and evaluation", async () => {
    const l = ledger(memStore());
    const { task } = await l.create(SCHEDULED);
    await l.claim(task.id);
    await l.start(task.id);
    const done = await l.complete(task.id, {
      runTimestamp: "2026-10-20T12:00:30.000Z",
      totalScanned: 100,
      matchedCount: 10,
      opportunitiesCount: 5,
      partial: false,
      evaluation: GOOD_EVAL,
    });
    expect(done.status).toBe("completed");
    expect(done.runTimestamp).toBe("2026-10-20T12:00:30.000Z");
    expect(done.totalScanned).toBe(100);
    expect(done.evaluation?.verdict).toBe("pass");
    expect(done.history.map((h) => h.status)).toEqual([
      "queued",
      "claimed",
      "running",
      "completed",
    ]);
  });

  it("fail → escalate retains the error; suppressed duplicates cancel", async () => {
    const l = ledger(memStore());
    const a = await l.create(SCHEDULED);
    await l.claim(a.task.id);
    await l.start(a.task.id);
    await l.fail(a.task.id, "E*TRADE unavailable");
    const esc = await l.escalate(a.task.id, "screen failed; awaiting human review");
    expect(esc.status).toBe("escalated");
    expect(esc.error).toContain("E*TRADE unavailable");

    const b = await l.create({
      ...SCHEDULED,
      idempotencyKey: "screener:scheduled:TECH:ALL:2026-10-20T12:05",
    });
    await l.claim(b.task.id);
    await l.start(b.task.id);
    const cancelled = await l.cancel(b.task.id, "duplicate scheduled delivery suppressed");
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.history.at(-1)?.note).toContain("duplicate");
  });

  it("rejects invalid transitions and unknown ids", async () => {
    const l = ledger(memStore());
    const { task } = await l.create(SCHEDULED);
    await expect(l.start(task.id)).rejects.toThrow(/cannot move from queued to running/);
    await expect(l.claim("stask-999")).rejects.toThrow(/not found/);
    expect(await l.get("stask-999")).toBeNull();
  });
});

describe("evaluateScreenerOutcome (deterministic honesty checks)", () => {
  it("passes a clean, consistent run", () => {
    expect(GOOD_EVAL.verdict).toBe("pass");
    expect(GOOD_EVAL.checks.every((c) => c.ok)).toBe(true);
  });

  it("passes a partial run that carries its qualification (#462)", () => {
    const ev = evaluateScreenerOutcome(
      {
        success: true,
        runTimestamp: "2026-10-20T12:00:30.000Z",
        totalScanned: 40,
        matchedCount: 4,
        opportunities: 2,
        partial: true,
        qualificationPresent: true,
        error: null,
      },
      "2026-10-20T12:01:00.000Z"
    );
    expect(ev.verdict).toBe("pass");
  });

  it("fails a partial run missing its qualification", () => {
    const ev = evaluateScreenerOutcome(
      {
        success: true,
        runTimestamp: "2026-10-20T12:00:30.000Z",
        totalScanned: 40,
        matchedCount: 4,
        opportunities: 2,
        partial: true,
        qualificationPresent: false,
        error: null,
      },
      "2026-10-20T12:01:00.000Z"
    );
    expect(ev.verdict).toBe("fail");
    expect(ev.checks.find((c) => c.name === "partial_qualified")?.ok).toBe(false);
  });

  it("fails a zero-scan success (zero quotes must fail honestly, #462)", () => {
    const ev = evaluateScreenerOutcome(
      {
        success: true,
        runTimestamp: "2026-10-20T12:00:30.000Z",
        totalScanned: 0,
        matchedCount: 0,
        opportunities: 0,
        partial: false,
        qualificationPresent: false,
        error: null,
      },
      "2026-10-20T12:01:00.000Z"
    );
    expect(ev.verdict).toBe("fail");
    expect(ev.checks.find((c) => c.name === "success_honest")?.ok).toBe(false);
  });

  it("fails insane counts and a failure result without an error", () => {
    const insane = evaluateScreenerOutcome(
      {
        success: true,
        runTimestamp: "2026-10-20T12:00:30.000Z",
        totalScanned: 5,
        matchedCount: 10,
        opportunities: 11,
        partial: false,
        qualificationPresent: false,
        error: null,
      },
      "2026-10-20T12:01:00.000Z"
    );
    expect(insane.checks.find((c) => c.name === "counts_sane")?.ok).toBe(false);

    const silent = evaluateScreenerOutcome(
      {
        success: false,
        runTimestamp: "2026-10-20T12:00:30.000Z",
        totalScanned: 0,
        matchedCount: 0,
        opportunities: 0,
        partial: false,
        qualificationPresent: false,
        error: null,
      },
      "2026-10-20T12:01:00.000Z"
    );
    expect(silent.verdict).toBe("fail");
    expect(silent.checks.find((c) => c.name === "error_consistent")?.ok).toBe(false);

    // A properly recorded failure (with error) evaluates consistently.
    const honest = evaluateScreenerOutcome(
      {
        success: false,
        runTimestamp: "2026-10-20T12:00:30.000Z",
        totalScanned: 0,
        matchedCount: 0,
        opportunities: 0,
        partial: false,
        qualificationPresent: false,
        error: "E*TRADE unavailable",
      },
      "2026-10-20T12:01:00.000Z"
    );
    expect(honest.verdict).toBe("pass");
  });
});

describe("screener wiring (source evidence)", () => {
  // Issue #5828: src/agents/screener-agent.ts is deleted (the frozen
  // .deprecated.ts twin is not a live home and is never pinned);
  // the stage services own the ledger lifecycle.
  const stage = fs.readFileSync(
    path.resolve(__dirname, "../src/services/screenerStageServices.ts"),
    "utf8"
  );

  it("the deleted agent file stays deleted; the ledger is D1-resident", () => {
    expect(
      fs.existsSync(path.resolve(__dirname, "../src/agents/screener-agent.ts"))
    ).toBe(false);
    expect(stage).toContain("ScreenerTaskLedger");
    expect(stage).toContain("createD1ScreenerTaskStore");
    expect(stage).not.toContain("screener:task:");
  });

  it("stage services create + claim + start before screening and resolve the task", () => {
    const createAt = stage.indexOf("ledger.create(");
    const acquireAt = stage.indexOf("acquireUniverse({");
    expect(createAt).toBeGreaterThan(-1);
    expect(stage).toContain("ledger.claim(");
    expect(stage).toContain("ledger.start(");
    expect(createAt).toBeLessThan(acquireAt);
    // Completion (with evaluation) on the store leg; duplicate
    // scheduled delivery cancels the task.
    expect(stage).toContain("evaluateScreenerOutcome");
    expect(stage).toContain(")?.complete(state.taskId");
    expect(stage).toContain(")?.cancel(state.taskId");
  });
});

describe("stale detection and sweep (#615, R4)", () => {
  const T0 = Date.parse("2026-10-20T12:00:00.000Z");
  const MIN = 60_000;

  function clockLedger(store: ScreenerTaskStore) {
    let nowMs = T0;
    let n = 0;
    const l = new ScreenerTaskLedger(store, {
      now: () => new Date(nowMs).toISOString(),
      newId: () => `stask-${++n}`,
    });
    return { l, advance: (ms: number) => { nowMs += ms; } };
  }

  const GOOD = evaluateScreenerOutcome(
    {
      success: true,
      runTimestamp: "2026-10-20T12:01:00.000Z",
      totalScanned: 10,
      matchedCount: 3,
      opportunities: 1,
      partial: false,
      qualificationPresent: false,
    },
    "2026-10-20T12:01:00.000Z"
  );

  async function runningTask(l: ScreenerTaskLedger, key: string) {
    const { task } = await l.create({ ...SCHEDULED, idempotencyKey: key });
    await l.claim(task.id);
    await l.start(task.id);
    return task.id;
  }

  async function completeTask(l: ScreenerTaskLedger, id: string) {
    await l.complete(id, {
      runTimestamp: "2026-10-20T12:01:00.000Z",
      totalScanned: 10,
      matchedCount: 3,
      opportunitiesCount: 1,
      partial: false,
      evaluation: GOOD,
    });
  }

  it("does not flag a fresh active task", async () => {
    const { l } = clockLedger(memStore());
    await runningTask(l, "k-fresh");
    expect(await l.findStale(30 * MIN)).toEqual([]);
  });

  it("flags queued, claimed and running tasks whose heartbeat aged out", async () => {
    const { l, advance } = clockLedger(memStore());
    const q = (await l.create({ ...SCHEDULED, idempotencyKey: "k-q" })).task.id;
    const c = (await l.create({ ...SCHEDULED, idempotencyKey: "k-c" })).task.id;
    await l.claim(c);
    const r = await runningTask(l, "k-r");
    advance(31 * MIN);
    expect((await l.findStale(30 * MIN)).map((t) => t.id).sort()).toEqual([c, q, r].sort());
  });

  it("never flags terminal tasks, however old", async () => {
    const { l, advance } = clockLedger(memStore());
    const done = await runningTask(l, "k-done");
    await completeTask(l, done);
    const dead = await runningTask(l, "k-dead");
    await l.fail(dead, "boom");
    advance(24 * 60 * MIN);
    expect(await l.findStale(30 * MIN)).toEqual([]);
  });

  it("a heartbeat refresh clears staleness", async () => {
    const { l, advance } = clockLedger(memStore());
    const id = await runningTask(l, "k-hb");
    advance(20 * MIN);
    await l.heartbeat(id);
    advance(20 * MIN);
    expect(await l.findStale(30 * MIN)).toEqual([]);
  });

  it("respects a custom threshold and findStale is read-only", async () => {
    const { l, advance } = clockLedger(memStore());
    const id = await runningTask(l, "k-th");
    advance(10 * MIN);
    expect((await l.findStale(5 * MIN)).map((t) => t.id)).toEqual([id]);
    expect(await l.findStale(30 * MIN)).toEqual([]);
    expect((await l.get(id))?.status).toBe("running");
  });

  it("sweepStale escalates stale tasks with the stale reason recorded", async () => {
    const { l, advance } = clockLedger(memStore());
    const id = await runningTask(l, "k-sweep");
    advance(45 * MIN);
    const swept = await l.sweepStale(30 * MIN);
    expect(swept.map((t) => t.id)).toEqual([id]);
    const after = await l.get(id);
    expect(after?.status).toBe("escalated");
    expect(after?.error).toContain("stale");
    expect(after?.error).toContain("1800000");
    expect(after?.history.map((h) => h.status)).toEqual([
      "queued", "claimed", "running", "failed", "escalated",
    ]);
  });

  it("sweepStale leaves fresh and terminal tasks untouched and does not re-sweep", async () => {
    const { l, advance } = clockLedger(memStore());
    const staleId = await runningTask(l, "k-old");
    advance(31 * MIN);
    const freshId = await runningTask(l, "k-new");
    const doneId = await runningTask(l, "k-fin");
    await completeTask(l, doneId);
    const swept = await l.sweepStale(30 * MIN);
    expect(swept.map((t) => t.id)).toEqual([staleId]);
    expect((await l.get(freshId))?.status).toBe("running");
    expect((await l.get(doneId))?.status).toBe("completed");
    expect(await l.sweepStale(30 * MIN)).toEqual([]);
  });

  it("exposes sweeping on the screener doors (source evidence, #5828)", () => {
    const doors = fs.readFileSync(
      path.join(process.cwd(), "src/supra/suprares/doors/screenerDoors.ts"),
      "utf8"
    );
    expect(doors).toContain("sweepStaleScreenerTasks");
    expect(doors).toContain(".sweepStale(");
    // Owner audit 2026-12-13: no-caller != dead; useful task
    // capabilities preserved as doors.
    expect(doors).toContain("findStaleScreenerTasks");
    expect(doors).toContain("getScreenerTask");
    expect(doors).toContain("cancelScreenerTask");
    expect(doors).toContain("recoverInterruptedScreenerTasks");
  });
});

describe("record retention / pruneExpired (#635)", () => {
  const T0 = Date.parse("2026-10-20T12:00:00.000Z");
  const DAY = 24 * 60 * 60_000;

  function clockLedger(store: ScreenerTaskStore) {
    let nowMs = T0;
    let n = 0;
    const l = new ScreenerTaskLedger(store, {
      now: () => new Date(nowMs).toISOString(),
      newId: () => `stask-${++n}`,
    });
    return { l, advance: (ms: number) => { nowMs += ms; } };
  }

  const GOOD = evaluateScreenerOutcome(
    {
      success: true,
      runTimestamp: "2026-10-20T12:01:00.000Z",
      totalScanned: 10,
      matchedCount: 3,
      opportunities: 1,
      partial: false,
      qualificationPresent: false,
    },
    "2026-10-20T12:01:00.000Z"
  );

  async function completedTask(l: ScreenerTaskLedger, key: string) {
    const { task } = await l.create({ ...SCHEDULED, idempotencyKey: key });
    await l.claim(task.id);
    await l.start(task.id);
    await l.complete(task.id, {
      runTimestamp: "2026-10-20T12:01:00.000Z",
      totalScanned: 10,
      matchedCount: 3,
      opportunitiesCount: 1,
      partial: false,
      evaluation: GOOD,
    });
    return task.id;
  }

  it("keeps terminal records younger than the retention window", async () => {
    const { l, advance } = clockLedger(memStore());
    const id = await completedTask(l, "k-young");
    advance(89 * DAY);
    expect(await l.pruneExpired()).toEqual([]);
    expect(await l.get(id)).not.toBeNull();
  });

  it("prunes completed and cancelled records older than 90 days", async () => {
    const { l, advance } = clockLedger(memStore());
    const done = await completedTask(l, "k-done");
    const cancelled = (await l.create({ ...SCHEDULED, idempotencyKey: "k-cx" })).task.id;
    await l.cancel(cancelled, "suppressed duplicate");
    advance(91 * DAY);
    expect((await l.pruneExpired()).sort()).toEqual([cancelled, done].sort());
    expect(await l.get(done)).toBeNull();
    expect(await l.get(cancelled)).toBeNull();
  });

  it("keeps failed/escalated records at 100 days but prunes them after 365", async () => {
    const { l, advance } = clockLedger(memStore());
    const { task } = await l.create({ ...SCHEDULED, idempotencyKey: "k-esc" });
    await l.claim(task.id);
    await l.start(task.id);
    await l.fail(task.id, "boom");
    await l.escalate(task.id, "needs a human");
    advance(100 * DAY);
    expect(await l.pruneExpired()).toEqual([]);
    advance(300 * DAY);
    expect(await l.pruneExpired()).toEqual([task.id]);
  });

  it("never prunes active records, however old", async () => {
    const { l, advance } = clockLedger(memStore());
    const { task } = await l.create({ ...SCHEDULED, idempotencyKey: "k-live" });
    await l.claim(task.id);
    await l.start(task.id);
    advance(400 * DAY);
    expect(await l.pruneExpired()).toEqual([]);
    expect((await l.get(task.id))?.status).toBe("running");
  });

  it("cleans the idempotency entry so the same key creates fresh after a prune", async () => {
    const { l, advance } = clockLedger(memStore());
    const first = await completedTask(l, "k-reuse");
    advance(91 * DAY);
    expect(await l.pruneExpired()).toEqual([first]);
    const again = await l.create({ ...SCHEDULED, idempotencyKey: "k-reuse" });
    expect(again.created).toBe(true);
    expect(again.task.id).not.toBe(first);
  });

  it("respects custom retention values", async () => {
    const { l, advance } = clockLedger(memStore());
    const id = await completedTask(l, "k-custom");
    advance(10 * DAY);
    expect(await l.pruneExpired({ retentionMs: 5 * DAY })).toEqual([id]);
  });

  it("exposes pruning on the screener doors (source evidence, #5828)", () => {
    const doors = fs.readFileSync(
      path.join(process.cwd(), "src/supra/suprares/doors/screenerDoors.ts"),
      "utf8"
    );
    expect(doors).toContain("async pruneExpiredScreenerTasks(");
    expect(doors).toContain(".pruneExpired(");
  });
});
