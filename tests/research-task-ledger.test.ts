/**
 * Issue #577 — durable research task ledger (transformation mandate §6;
 * design: docs/agents/agentic-architecture.md §5/§7).
 *
 * Issue #7895 — the ledger lives in D1 (`research_tasks`, SupraRec
 * run-ledger contract) behind the async ResearchTaskLedgerStore port.
 *
 * Unit tests run the real ResearchTaskLedger over the in-memory
 * adapter (the D1 adapter's test twin). The wiring tests pin the
 * orchestrator/agent integration by source evidence, matching the
 * repo's extraction/conformance test style: the Durable Objects
 * cannot be instantiated under Node, so the pinned contract is that
 * runResearchAndPublish creates, begins, completes, and escalates
 * tasks exactly where the design says it does.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  ResearchTaskLedger,
  evaluateResearchOutcome,
  type ResearchTaskLedgerStore,
} from "../src/services/researchTaskLedger";
import { InMemoryResearchTaskLedgerStore } from "../src/data/inMemoryResearchTaskLedgerAdapter";

function memStore(): ResearchTaskLedgerStore {
  return new InMemoryResearchTaskLedgerStore();
}

let tick = 0;
let ids = 0;
function ledger(store: ResearchTaskLedgerStore): ResearchTaskLedger {
  tick = 0;
  ids = 0;
  return new ResearchTaskLedger(store, {
    now: () => `2026-10-20T10:00:${String(tick++).padStart(2, "0")}.000Z`,
    newId: () => `task-${++ids}`,
  });
}

const INPUT = {
  trigger: "manual" as const,
  userLogin: "alice",
  idempotencyKey: "research:manual:alice:run-0",
};

const GOOD_EVAL = evaluateResearchOutcome(
  {
    reportRunId: "run-1",
    previousRunId: "run-0",
    expectedTrigger: "manual",
    expectedUserLogin: "alice",
    reportTrigger: "manual",
    reportUserLogin: "alice",
    summary: "3 ideas",
    ideas: 3,
    watchlist: 2,
    rejected: 5,
  },
  "2026-10-20T10:01:00.000Z",
);

describe("ResearchTaskLedger lifecycle", () => {
  it("creates a queued task with history and round-trips through the store", async () => {
    const store = memStore();
    const { task, created } = await ledger(store).create(INPUT);
    expect(created).toBe(true);
    expect(task.status).toBe("queued");
    expect(task.history.map((h) => h.status)).toEqual(["queued"]);
    // A fresh ledger over the same store sees the same record.
    expect((await ledger(store).get(task.id))?.idempotencyKey).toBe(INPUT.idempotencyKey);
  });

  it("dedups the record while a task for the idempotency key is active", async () => {
    const store = memStore();
    const l = ledger(store);
    const first = await l.create(INPUT);
    const dupe = await l.create(INPUT);
    expect(dupe.created).toBe(false);
    expect(dupe.task.id).toBe(first.task.id);
    // Once the task reaches a terminal state, a new create is a new task.
    await l.claim(first.task.id);
    await l.start(first.task.id);
    await l.complete(first.task.id, {
      path: "executor",
      reportRunId: "run-1",
      evaluation: GOOD_EVAL,
    });
    const next = await l.create(INPUT);
    expect(next.created).toBe(true);
    expect(next.task.id).not.toBe(first.task.id);
  });

  it("walks claimed → running → completed, recording path, report, evaluation", async () => {
    const l = ledger(memStore());
    const { task } = await l.create(INPUT);
    await l.claim(task.id);
    await l.start(task.id);
    await l.heartbeat(task.id);
    const done = await l.complete(task.id, {
      path: "executor",
      reportRunId: "run-1",
      evaluation: GOOD_EVAL,
    });
    expect(done.status).toBe("completed");
    expect(done.path).toBe("executor");
    expect(done.reportRunId).toBe("run-1");
    expect(done.evaluation?.verdict).toBe("pass");
    expect(done.history.map((h) => h.status)).toEqual([
      "queued",
      "claimed",
      "running",
      "completed",
    ]);
  });

  it("fail → escalate retains the error for a human", async () => {
    const l = ledger(memStore());
    const { task } = await l.create(INPUT);
    await l.claim(task.id);
    await l.start(task.id);
    await l.fail(task.id, "provider down");
    const escalated = await l.escalate(task.id, "awaiting human review");
    expect(escalated.status).toBe("escalated");
    expect(escalated.error).toContain("provider down");
    expect(escalated.error).toContain("escalated:");
  });

  it("cancel works from queued, and invalid transitions throw", async () => {
    const l = ledger(memStore());
    const { task } = await l.create(INPUT);
    await expect(l.start(task.id)).rejects.toThrow(/cannot move from queued to running/);
    await expect(
      l.complete(task.id, { path: "executor", reportRunId: "r", evaluation: GOOD_EVAL }),
    ).rejects.toThrow();
    expect((await l.cancel(task.id)).status).toBe("cancelled");
    await expect(l.claim(task.id)).rejects.toThrow(/cannot move from cancelled to claimed/);
    await expect(l.claim("task-999")).rejects.toThrow(/not found/);
    expect(await l.get("task-999")).toBeNull();
  });
});

describe("evaluateResearchOutcome (deterministic, not model-graded)", () => {
  it("passes a fresh, matching, complete report", async () => {
    expect(GOOD_EVAL.verdict).toBe("pass");
    expect(GOOD_EVAL.checks).toHaveLength(6);
    expect(GOOD_EVAL.checks.every((c) => c.ok)).toBe(true);
  });

  it("fails a stale runId (the stale-report case from #543)", async () => {
    const ev = evaluateResearchOutcome(
      {
        reportRunId: "run-0",
        previousRunId: "run-0",
        expectedTrigger: "manual",
        expectedUserLogin: "alice",
        reportTrigger: "manual",
        reportUserLogin: "alice",
        summary: "old",
        ideas: 1,
        watchlist: 0,
        rejected: 0,
      },
      "2026-10-20T10:02:00.000Z",
    );
    expect(ev.verdict).toBe("fail");
    expect(ev.checks.find((c) => c.name === "run_id_fresh")?.ok).toBe(false);
  });

  it("fails mismatched trigger/login, empty summary, and negative counts", async () => {
    const ev = evaluateResearchOutcome(
      {
        reportRunId: "run-9",
        previousRunId: "run-0",
        expectedTrigger: "scheduled",
        expectedUserLogin: "alice",
        reportTrigger: "manual",
        reportUserLogin: "bob",
        summary: "  ",
        ideas: -1,
        watchlist: 0,
        rejected: 0,
      },
      "2026-10-20T10:03:00.000Z",
    );
    expect(ev.verdict).toBe("fail");
    const byName = Object.fromEntries(ev.checks.map((c) => [c.name, c.ok]));
    expect(byName).toMatchObject({
      report_present: true,
      run_id_fresh: true,
      trigger_match: false,
      login_match: false,
      summary_present: false,
      counts_sane: false,
    });
  });
});

describe("slice wiring (source evidence)", () => {
  const orchestrator = fs.readFileSync(
    path.resolve(__dirname, "../src/supra/suprares/adapters/researchPublish.ts"),
    "utf8",
  );
  const researchAgent = fs.readFileSync(
    path.resolve(__dirname, "../src/supra/suprares/core/researchExecutor.ts"),
    "utf8",
  );
  const section = orchestrator.slice(
    orchestrator.indexOf("function runResearchAndPublish("),
    orchestrator.indexOf("export async function sendResearchSummaryEmail"),
  );

  it("ResearchAgent delegates the ledger to D1 and defines no onStart (#7895)", async () => {
    expect(researchAgent).toContain("createResearchTaskLedgerFromD1");
    expect(researchAgent).not.toContain("research_task_store");
    expect(researchAgent).not.toContain("onStart(");
    for (const m of [
      "createResearchTask",
      "beginResearchTask",
      "completeResearchTask",
      "failResearchTask",
    ]) {
      expect(researchAgent).toContain(m);
    }
  });

  it("the orchestrator creates + begins before dispatch, completes after publish, escalates on total failure", async () => {
    const createAt = section.indexOf("createResearchTask");
    const dispatchAt = section.indexOf("agent.runResearch({");
    const completeAt = section.indexOf("completeResearchTask");
    const failAt = section.indexOf("failResearchTask");
    expect(createAt).toBeGreaterThan(-1);
    expect(section).toContain("beginResearchTask");
    expect(createAt).toBeLessThan(dispatchAt);
    expect(completeAt).toBeGreaterThan(dispatchAt);
    expect(failAt).toBeGreaterThan(dispatchAt);
    // The evaluation fed to completion is the deterministic one.
    expect(section).toContain("evaluateResearchOutcome");
    // The execution path is the agent dispatch only (#6250 removed
    // the direct-pipeline fallback, so "fallback" can never be recorded).
    expect(section).toContain('executionPath: ResearchExecutionPath = "executor"');
    expect(section).not.toContain('= "fallback"');
  });
});

describe("stale detection and sweep (#615, R4; #7895 bounded sweep)", () => {
  const T0 = Date.parse("2026-10-20T10:00:00.000Z");
  const MIN = 60_000;

  function clockLedger(store: ResearchTaskLedgerStore) {
    let nowMs = T0;
    let n = 0;
    const l = new ResearchTaskLedger(store, {
      now: () => new Date(nowMs).toISOString(),
      newId: () => `task-${++n}`,
    });
    return {
      l,
      advance: (ms: number) => {
        nowMs += ms;
      },
    };
  }

  async function runningTask(l: ResearchTaskLedger, key: string) {
    const { task } = await l.create({ ...INPUT, idempotencyKey: key });
    await l.claim(task.id);
    await l.start(task.id);
    return task.id;
  }

  it("does not flag a fresh active task", async () => {
    const { l } = clockLedger(memStore());
    await runningTask(l, "k-fresh");
    expect(await l.findStale(30 * MIN)).toEqual([]);
  });

  it("flags queued, claimed and running tasks whose heartbeat aged out", async () => {
    const { l, advance } = clockLedger(memStore());
    const q = (await l.create({ ...INPUT, idempotencyKey: "k-q" })).task.id;
    const c = (await l.create({ ...INPUT, idempotencyKey: "k-c" })).task.id;
    await l.claim(c);
    const r = await runningTask(l, "k-r");
    advance(31 * MIN);
    expect((await l.findStale(30 * MIN)).map((t) => t.id).sort()).toEqual([c, q, r].sort());
  });

  it("never flags terminal tasks, however old", async () => {
    const { l, advance } = clockLedger(memStore());
    const done = await runningTask(l, "k-done");
    await l.complete(done, { path: "executor", reportRunId: "run-1", evaluation: GOOD_EVAL });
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

  it("sweepStale escalates stale tasks as interrupted, with the interruption recorded", async () => {
    const { l, advance } = clockLedger(memStore());
    const id = await runningTask(l, "k-sweep");
    advance(45 * MIN);
    const { recovered: swept, remaining } = await l.sweepStale(30 * MIN);
    expect(swept.map((t) => t.id)).toEqual([id]);
    expect(remaining).toBe(0);
    const after = await l.get(id);
    expect(after?.status).toBe("escalated");
    expect(after?.error).toContain("interrupted");
    expect(after?.error).toContain("1800000");
    expect(after?.history.map((h) => h.status)).toEqual([
      "queued",
      "claimed",
      "running",
      "failed",
      "escalated",
    ]);
    expect(after?.history.at(-1)?.note).toContain("interrupted run recovery");
  });

  it("sweepStale is bounded and reports the remainder", async () => {
    const { l, advance } = clockLedger(memStore());
    await runningTask(l, "k-b1");
    await runningTask(l, "k-b2");
    await runningTask(l, "k-b3");
    advance(31 * MIN);
    const first = await l.sweepStale(30 * MIN, { limit: 2 });
    expect(first.recovered).toHaveLength(2);
    expect(first.remaining).toBe(1);
    const second = await l.sweepStale(30 * MIN, { limit: 2 });
    expect(second.recovered).toHaveLength(1);
    expect(second.remaining).toBe(0);
  });

  it("sweepStale leaves fresh and terminal tasks untouched and does not re-sweep", async () => {
    const { l, advance } = clockLedger(memStore());
    const staleId = await runningTask(l, "k-old");
    advance(31 * MIN);
    const freshId = await runningTask(l, "k-new");
    const doneId = await runningTask(l, "k-fin");
    await l.complete(doneId, { path: "executor", reportRunId: "run-9", evaluation: GOOD_EVAL });
    const { recovered: swept } = await l.sweepStale(30 * MIN);
    expect(swept.map((t) => t.id)).toEqual([staleId]);
    expect((await l.get(freshId))?.status).toBe("running");
    expect((await l.get(doneId))?.status).toBe("completed");
    expect((await l.sweepStale(30 * MIN)).recovered).toEqual([]);
  });

  it("the sweep runs as a service on the maintenance dispatch, not on the agent (source evidence)", async () => {
    const agent = fs.readFileSync(
      path.join(process.cwd(), "src/supra/suprares/core/researchExecutor.ts"),
      "utf8",
    );
    expect(agent).not.toContain("sweepStaleResearchTasks");
    expect(agent).not.toContain("recoverInterruptedResearchTasks");
    const sweepHost = fs.readFileSync(
      path.join(process.cwd(), "src/supra/supratik/core/ledgerSweep.ts"),
      "utf8",
    );
    expect(sweepHost).toContain("runResearchTaskRecoverySweep");
    expect(sweepHost).not.toContain("sweepStaleResearchTasks()");
  });
});

describe("record retention / pruneExpired (#635)", () => {
  const T0 = Date.parse("2026-10-20T10:00:00.000Z");
  const DAY = 24 * 60 * 60_000;

  function clockLedger(store: ResearchTaskLedgerStore) {
    let nowMs = T0;
    let n = 0;
    const l = new ResearchTaskLedger(store, {
      now: () => new Date(nowMs).toISOString(),
      newId: () => `task-${++n}`,
    });
    return {
      l,
      advance: (ms: number) => {
        nowMs += ms;
      },
    };
  }

  async function completedTask(l: ResearchTaskLedger, key: string) {
    const { task } = await l.create({ ...INPUT, idempotencyKey: key });
    await l.claim(task.id);
    await l.start(task.id);
    await l.complete(task.id, { path: "executor", reportRunId: "run-1", evaluation: GOOD_EVAL });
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
    const cancelled = (await l.create({ ...INPUT, idempotencyKey: "k-cx" })).task.id;
    await l.cancel(cancelled);
    advance(91 * DAY);
    expect((await l.pruneExpired()).sort()).toEqual([cancelled, done].sort());
    expect(await l.get(done)).toBeNull();
    expect(await l.get(cancelled)).toBeNull();
  });

  it("keeps failed/escalated records at 100 days but prunes them after 365", async () => {
    const { l, advance } = clockLedger(memStore());
    const { task } = await l.create({ ...INPUT, idempotencyKey: "k-esc" });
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
    const { task } = await l.create({ ...INPUT, idempotencyKey: "k-live" });
    await l.claim(task.id);
    await l.start(task.id);
    advance(400 * DAY);
    expect(await l.pruneExpired()).toEqual([]);
    expect((await l.get(task.id))?.status).toBe("running");
  });

  it("the same key creates fresh after a prune", async () => {
    const { l, advance } = clockLedger(memStore());
    const first = await completedTask(l, "k-reuse");
    advance(91 * DAY);
    expect(await l.pruneExpired()).toEqual([first]);
    const again = await l.create({ ...INPUT, idempotencyKey: "k-reuse" });
    expect(again.created).toBe(true);
    expect(again.task.id).not.toBe(first);
  });

  it("respects custom retention values", async () => {
    const { l, advance } = clockLedger(memStore());
    const id = await completedTask(l, "k-custom");
    advance(10 * DAY);
    expect(await l.pruneExpired({ retentionMs: 5 * DAY })).toEqual([id]);
  });

  it("pruning runs in the sweep service, not on ResearchAgent (source evidence)", async () => {
    const agent = fs.readFileSync(
      path.join(process.cwd(), "src/supra/suprares/core/researchExecutor.ts"),
      "utf8",
    );
    expect(agent).not.toContain("pruneExpiredResearchTasks");
    const sweep = fs.readFileSync(
      path.join(process.cwd(), "src/services/researchTaskRecoverySweep.ts"),
      "utf8",
    );
    expect(sweep).toContain("pruneExpired(");
  });
});

describe("research ledger D1 census (#7895)", () => {
  // Folded from the mirrored static pin this PR first carried:
  // existing-suite assertions, no new manual test file (Policy
  // Gate check (r) census). The research task ledger lives in D1
  // (`research_tasks` + `research_task_history`) behind the async
  // ResearchTaskLedgerStore port; recovery is the bounded sweep
  // service; ResearchExecutor defines no onStart and no live code
  // path imports the deprecated DO task store.
  const SRC = path.join(process.cwd(), "src");
  function walk(dir: string, out: string[] = []): string[] {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) walk(full, out);
      else if (name.endsWith(".ts")) out.push(full);
    }
    return out;
  }
  const sources = walk(SRC).map((full) => ({
    path: full.slice(SRC.length + 1),
    text: fs.readFileSync(full, "utf8"),
  }));

  it("ResearchExecutor defines no onStart and no wake-triggered recovery", () => {
    const agent = sources.find((s) => s.path === "supra/suprares/core/researchExecutor.ts")!;
    expect(agent.text).not.toContain("onStart(");
    expect(agent.text).not.toContain("recoverInterruptedResearchTasks");
    expect(agent.text).not.toContain("sweepStaleResearchTasks");
    expect(agent.text).not.toContain("research_task_store");
  });

  it("no live source imports the deprecated DO task store", () => {
    const importers = sources.filter(
      (s) =>
        !s.path.endsWith(".deprecated.ts") &&
        /from "[^"]*doSqliteResearchTaskStore\.deprecated"/.test(s.text),
    );
    expect(importers.map((s) => s.path)).toEqual([]);
  });

  it("the deprecated DO task store exists with its superseded-by marker", () => {
    const dep = sources.find((s) => s.path === "data/doSqliteResearchTaskStore.deprecated.ts")!;
    expect(dep).toBeDefined();
    expect(dep.text).toContain("@deprecated");
    expect(dep.text).toContain("#7895");
  });

  it("the D1 ledger adapter and sweep service exist and are the live path", () => {
    const adapter = sources.find((s) => s.path === "data/d1ResearchTaskLedgerAdapter.ts")!;
    expect(adapter).toBeDefined();
    expect(adapter.text).toContain("with: { history:");
    const sweep = sources.find((s) => s.path === "services/researchTaskRecoverySweep.ts")!;
    expect(sweep).toBeDefined();
    expect(sweep.text).toContain("runResearchTaskRecoverySweep");
    const agent = sources.find((s) => s.path === "supra/suprares/core/researchExecutor.ts")!;
    expect(agent.text).toContain("createResearchTaskLedgerFromD1");
    const sweepHost = sources.find((s) => s.path === "supra/supratik/core/ledgerSweep.ts")!;
    expect(sweepHost.text).toContain("runResearchTaskRecoverySweep");
  });

  it("relations() are declared for the ledger tables (owner direction 2026-12-17)", () => {
    const schema = sources.find((s) => s.path === "data/schema/wishub/suprarec.ts")!;
    expect(schema.text).toContain("researchTasksRelations = relations(");
    expect(schema.text).toContain("researchTaskHistoryRelations = relations(");
    expect(schema.text).toMatch(/sqliteTable\(\s*"research_task_history"/);
  });

  it("the kit-generated migration ships both ledger tables", () => {
    const journal = JSON.parse(
      fs.readFileSync(path.join(SRC, "data/migrations/meta/_journal.json"), "utf8"),
    ) as { entries: Array<{ tag: string }> };
    const entry = journal.entries.find((e) => e.tag.endsWith("research_tasks_7895"));
    expect(entry).toBeDefined();
    const sql = fs.readFileSync(path.join(SRC, `data/migrations/${entry!.tag}.sql`), "utf8");
    expect(sql).toContain("CREATE TABLE `research_tasks`");
    expect(sql).toContain("CREATE TABLE `research_task_history`");
    expect(sql).toContain("ON DELETE cascade");
  });
});
