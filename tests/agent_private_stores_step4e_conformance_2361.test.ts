// @vitest-environment node
/**
 * Issue #2361 (#1976 step 4e) — CONFORMANCE for the agent-private
 * store families: the ResearchStore ports (research_settings /
 * research_task_store / research_runs / research_evaluations) and
 * the ScreenRunLockPort. The contract describes run over BOTH
 * adapter sets (async D1 over MockD1Database — #7530 DO-exit,
 * schema pre-deploy in the 0000 baseline — and the in-memory
 * doubles) via a [name, make] table — the step-4d conformance
 * shape. Every call is awaited; awaiting the sync in-memory
 * doubles is a no-op, so one contract body pins both.
 *
 * Pinned beyond the shared contracts:
 *  - R-7 counting pins: composing either family executes ZERO
 *    statements, and ensureSchema executes ZERO DDL — the three
 *    research tables and screen_run_locks ship pre-deploy in
 *    0000_initial_schema.sql; no family creates a shared-schema
 *    (mas_*) table at runtime, ever.
 *  - The D1 lock adapter's release asymmetry (release does not
 *    ensure/create; against an unmigrated D1 it rejects — pinned
 *    here for the D1 set only, the in-memory double has no table
 *    concept).
 *  - Source-scan pins: both agent files now hold ZERO surface-1
 *    and ZERO surface-2 census-pattern matches, and the legacy
 *    lock module holds no lock statement strings (they live in
 *    the D1 adapter, SupraRec home). These are the local form of
 *    the deltas the global census pin will record at ship time.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createResearchStorePorts,
  createInMemoryResearchStorePorts,
} from "../src/data/createResearchStorePorts";
import {
  createD1ScreenRunLockPort,
  createInMemoryScreenRunLockPort,
} from "../src/data/createScreenRunLockPorts";
import { SCREEN_RUN_LOCK_STALE_MS } from "../src/data/screenRunLockPorts";
import { MockD1Database } from "./mock-d1";

/** Counting D1 wrapper: records every prepared statement (R-7 pins). */
class CountingD1 {
  statements: string[] = [];
  constructor(readonly inner: MockD1Database) {}
  prepare(sql: string) {
    this.statements.push(sql);
    return this.inner.prepare(sql);
  }
  batch(statements: any[]) {
    return this.inner.batch(statements);
  }
  creates(): string[] {
    return this.statements.filter((q) => /CREATE TABLE/i.test(q));
  }
  tableNames(): string[] {
    const rows = this.inner.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>;
    return rows.map((r) => r.name);
  }
}

const researchSets: Array<[string, () => any]> = [
  ["d1", () => createResearchStorePorts(new MockD1Database() as any)],
  ["in-memory", () => createInMemoryResearchStorePorts()],
];

const lockSets: Array<[string, () => any]> = [
  ["d1", () => createD1ScreenRunLockPort(new MockD1Database() as any)],
  ["in-memory", () => createInMemoryScreenRunLockPort()],
];

describe("conformance 4e: ResearchStore ports", () => {
  for (const [name, make] of researchSets) {
    describe(name, () => {
      it("settings: fail-soft reads, single-row overwrite semantics", async () => {
        const ports = make();
        // No ensureSchema yet: reads are fail-soft by contract.
        expect(await ports.settings.get("missing")).toBeNull();
        await ports.ensureSchema();
        expect(await ports.settings.get("missing")).toBeNull();
        await ports.settings.set("k", "v1");
        expect(await ports.settings.get("k")).toBe("v1");
        await ports.settings.set("k", "v2");
        expect(await ports.settings.get("k")).toBe("v2");
        await ports.settings.set("other", "x");
        expect(await ports.settings.get("other")).toBe("x");
      });

      it("tasks port retired (#7895): the aggregate carries no task store", () => {
        const ports = make();
        // The task ledger is D1 research_tasks behind
        // ResearchTaskLedgerStore; the KV tasks port is gone from
        // both aggregates (DO adapter deprecated, frozen history).
        expect("tasks" in ports).toBe(false);
      });

      it("runs: replace upserts by run_id; report feed is newest-first; refs scan in write order", async () => {
        const ports = make();
        await ports.ensureSchema();
        const run = (runId: string, createdAt: string, json: string) => ({
          runId,
          trigger: "manual",
          userLogin: "alice",
          createdAt,
          rulesVersion: "1.0.0",
          status: "published",
          ideasCount: 1,
          reportJson: json,
        });
        await ports.runs.replaceRun(run("r1", "2026-10-20T00:00:00.000Z", "J1"));
        await ports.runs.replaceRun(run("r2", "2026-10-22T00:00:00.000Z", "J2"));
        await ports.runs.replaceRun(run("r3", "2026-10-21T00:00:00.000Z", "J3"));
        expect(await ports.runs.listReportJsonValues()).toEqual(["J2", "J3", "J1"]);
        expect(await ports.runs.getReportJsonValue("r3")).toBe("J3");
        expect(await ports.runs.getReportJsonValue("nope")).toBeUndefined();
        expect(await ports.runs.listRunRefs()).toEqual([
          { runId: "r1", createdAt: "2026-10-20T00:00:00.000Z" },
          { runId: "r2", createdAt: "2026-10-22T00:00:00.000Z" },
          { runId: "r3", createdAt: "2026-10-21T00:00:00.000Z" },
        ]);
        // Replace: one row, latest JSON wins.
        await ports.runs.replaceRun(run("r1", "2026-10-20T00:00:00.000Z", "J1b"));
        expect(await ports.runs.getReportJsonValue("r1")).toBe("J1b");
        expect(await ports.runs.listRunRefs()).toHaveLength(3);
      });

      it("evaluations: insert-or-throw on id; feed is oldest-first; run ids in write order", async () => {
        const ports = make();
        await ports.ensureSchema();
        const ev = (id: string, runId: string, at: string, json: string) => ({
          id,
          runId,
          evaluatedAt: at,
          evaluationJson: json,
        });
        await ports.evaluations.insertEvaluation(ev("e2", "r1", "2026-10-23T00:00:00.000Z", "E2"));
        await ports.evaluations.insertEvaluation(ev("e1", "r1", "2026-10-22T00:00:00.000Z", "E1"));
        await ports.evaluations.insertEvaluation(ev("e3", "r2", "2026-10-24T00:00:00.000Z", "E3"));
        expect(await ports.evaluations.listEvaluationJsonValues()).toEqual(["E1", "E2", "E3"]);
        expect(await ports.evaluations.listEvaluatedRunIds()).toEqual(["r1", "r1", "r2"]);
        // Insert-or-throw: duplicate id surfaces the storage
        // error (drizzle wraps it; the UNIQUE cause is in chain).
        let insertError: unknown = null;
        try {
          await ports.evaluations.insertEvaluation(ev("e1", "r9", "2026-10-25T00:00:00.000Z", "EX"));
        } catch (err) {
          insertError = err;
        }
        expect(insertError).not.toBeNull();
        const chain: string[] = [];
        for (let e: any = insertError; e; e = e.cause) chain.push(String(e.message ?? e));
        expect(chain.join(" | ")).toMatch(/UNIQUE constraint failed/);
        // The failed insert changed nothing.
        expect(await ports.evaluations.listEvaluationJsonValues()).toEqual(["E1", "E2", "E3"]);
      });
    });
  }
});

describe("conformance 4e: ScreenRunLockPort", () => {
  for (const [name, make] of lockSets) {
    describe(name, () => {
      it("acquire / contention / token-release cycle with per-scope isolation", async () => {
        const lock = make();
        const t0 = 1_700_000_000_000;
        const first = await lock.acquire("alice", "nasdaq100", t0);
        expect(first.acquired).toBe(true);
        expect(first.tookOverStale).toBe(false);
        expect(first.startedAt).toBe(t0);
        const blocked = await lock.acquire("alice", "nasdaq100", t0 + 1000);
        expect(blocked).toEqual({
          acquired: false,
          token: null,
          startedAt: t0,
          tookOverStale: false,
        });
        expect((await lock.acquire("alice", "sp500", t0)).acquired).toBe(true);
        expect((await lock.acquire("bob", "nasdaq100", t0)).acquired).toBe(true);
        await lock.release("alice", "nasdaq100", "not-the-token");
        expect((await lock.isRunning("alice", "nasdaq100", t0 + 2000)).running).toBe(true);
        await lock.release("alice", "nasdaq100", null);
        expect((await lock.isRunning("alice", "nasdaq100", t0 + 2000)).running).toBe(true);
        await lock.release("alice", "nasdaq100", first.token);
        expect(await lock.isRunning("alice", "nasdaq100", t0 + 2000)).toEqual({
          running: false,
          startedAt: null,
        });
      });

      it("staleness boundary and takeover transfer ownership", async () => {
        const lock = make();
        const t0 = 1_700_000_000_000;
        const holder = await lock.acquire("alice", "nasdaq100", t0);
        expect(holder.acquired).toBe(true);
        expect(await lock.isRunning("alice", "nasdaq100", t0 + SCREEN_RUN_LOCK_STALE_MS)).toEqual({
          running: true,
          startedAt: t0,
        });
        expect(
          await lock.isRunning("alice", "nasdaq100", t0 + SCREEN_RUN_LOCK_STALE_MS + 1)
        ).toEqual({ running: false, startedAt: t0 });
        // Not yet stale: a contender at exactly the boundary loses.
        expect(
          (await lock.acquire("alice", "nasdaq100", t0 + SCREEN_RUN_LOCK_STALE_MS)).acquired
        ).toBe(false);
        const takeover = await lock.acquire(
          "alice",
          "nasdaq100",
          t0 + SCREEN_RUN_LOCK_STALE_MS + 1
        );
        expect(takeover.acquired).toBe(true);
        expect(takeover.tookOverStale).toBe(true);
        await lock.release("alice", "nasdaq100", holder.token);
        expect(
          (await lock.isRunning("alice", "nasdaq100", t0 + SCREEN_RUN_LOCK_STALE_MS + 2)
            ).running
        ).toBe(true);
        await lock.release("alice", "nasdaq100", takeover.token);
        expect(
          (await lock.isRunning("alice", "nasdaq100", t0 + SCREEN_RUN_LOCK_STALE_MS + 2)
            ).running
        ).toBe(false);
      });
    });
  }

  it("D1 adapter only: release does not ensure/create the table (asymmetry, #7530 form)", async () => {
    // Unmigrated D1 (no pre-deploy schema): release rejects and
    // creates nothing — ensureSchema is a pre-deploy no-op, it
    // does not create the table at runtime either.
    const empty = new MockD1Database({ empty: true });
    const lock = createD1ScreenRunLockPort(empty as any);
    await expect(lock.release("alice", "nasdaq100", "tok")).rejects.toThrow(
      /no such table/
    );
    await lock.ensureSchema();
    await expect(lock.release("alice", "nasdaq100", "tok")).rejects.toThrow(
      /no such table/
    );
    const names = (
      empty.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>
    ).map((r) => r.name);
    expect(names).not.toContain("screen_run_locks");
    // Migrated D1 (0000 baseline): release resolves.
    const migrated = createD1ScreenRunLockPort(new MockD1Database() as any);
    await expect(
      migrated.release("alice", "nasdaq100", "tok")
    ).resolves.toBeUndefined();
  });
});

describe("conformance 4e: R-7 counting pins", () => {
  it("composing either family executes zero statements", () => {
    const researchCounting = new CountingD1(new MockD1Database());
    createResearchStorePorts(researchCounting as any);
    expect(researchCounting.statements).toEqual([]);
    const lockCounting = new CountingD1(new MockD1Database());
    createD1ScreenRunLockPort(lockCounting as any);
    expect(lockCounting.statements).toEqual([]);
  });

  it("the research family's ensureSchema executes zero DDL; its three tables ship pre-deploy (#7895 retired the tasks port)", async () => {
    const counting = new CountingD1(new MockD1Database());
    const ports = createResearchStorePorts(counting as any);
    const before = counting.tableNames();
    await ports.ensureSchema();
    await ports.ensureSchema(); // idempotent
    expect(counting.creates()).toEqual([]);
    expect(counting.statements).toEqual([]);
    // Nothing was created at runtime — least of all a mas_* table.
    expect(counting.tableNames()).toEqual(before);
    for (const t of [
      "research_evaluations",
      "research_runs",
      "research_settings",
    ]) {
      expect(before).toContain(t);
    }
    expect("tasks" in ports).toBe(false);
  });

  it("the lock family's ensureSchema executes zero DDL; screen_run_locks ships pre-deploy", async () => {
    const counting = new CountingD1(new MockD1Database());
    const lock = createD1ScreenRunLockPort(counting as any);
    const before = counting.tableNames();
    await lock.ensureSchema();
    expect(counting.creates()).toEqual([]);
    expect(counting.statements).toEqual([]);
    expect(counting.tableNames()).toEqual(before);
    expect(before).toContain("screen_run_locks");
  });
});

describe("conformance 4e: source-scan pins (the census deltas, local form)", () => {
  const SURFACE_1 = /(?:\bsql|\bstorage|this\.sql|ctx\.storage(?:\.sql)?|\.sql)\s*\.\s*exec\s*\(/g;
  const SURFACE_2 = /\(\s*[\w.[\]]+\s+as\s+any\s*\)\s*\.\s*exec\s*\(/g;
  const read = (rel: string) =>
    readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

  it("research-agent.ts and the screener live homes hold zero surface-1 and zero surface-2 sites (#5828)", () => {
    // #5828: ScreenerAgent DO deleted (screener-agent.ts renamed
    // .deprecated.ts, frozen); its live homes are the stage
    // services + doors, which must hold the same zero.
    expect(existsSync(new URL("../src/agents/screener-agent.ts", import.meta.url))).toBe(false);
    for (const rel of [
      "../src/supra/suprares/core/researchExecutor.ts",
      "../src/services/screenerStageServices.ts",
      "../src/supra/suprares/doors/screenerDoors.ts",
    ]) {
      const text = read(rel);
      expect(text.match(SURFACE_1) ?? []).toEqual([]);
      expect(text.match(SURFACE_2) ?? []).toEqual([]);
    }
  });

  it("services/screenRunLock.ts holds no lock statement strings (they live in the D1 adapter, SupraRec home)", () => {
    const text = read("../src/services/screenRunLock.ts");
    for (const fragment of [
      "INSERT INTO screen_run_locks",
      "UPDATE screen_run_locks",
      "DELETE FROM screen_run_locks",
      "CREATE TABLE IF NOT EXISTS screen_run_locks",
      "SELECT token, started_at",
    ]) {
      expect(text).not.toContain(fragment);
    }
    // #7530: the DO adapter is deleted; DML lives in the D1
    // adapter (SupraRec home), DDL ships pre-deploy in 0000 —
    // the adapter itself creates nothing.
    expect(
      existsSync(new URL("../src/data/doSqliteScreenRunLockAdapter.ts", import.meta.url))
    ).toBe(false);
    const adapter = read(
      "../src/supra/suprarec/adapters/d1ScreenRunLockAdapter.ts"
    );
    for (const fragment of [
      "INSERT INTO screen_run_locks",
      "UPDATE screen_run_locks",
      "DELETE FROM screen_run_locks",
    ]) {
      expect(adapter).toContain(fragment);
    }
    expect(adapter).not.toMatch(/CREATE TABLE/i);
    const initialSql = read("../src/data/migrations/0000_initial_schema.sql");
    expect(initialSql).toMatch(/CREATE TABLE `?screen_run_locks`?/i);
  });

  it("the mas_learnings read is gone with the DO; learnings skip by name (#5828)", () => {
    // The audit R-1 fence read lived on the deleted DO. Workflow
    // residency reads applied learnings as [] with a named log
    // until the learnings table moves — never a DO-sql read.
    const text = read("../src/services/screenerStageServices.ts");
    expect(text).not.toContain('getActiveLearnings(this.sql, "screener")');
    expect(text).toContain("screenerStageServices.learnings_skipped");
    expect(text).toContain("appliedLearnings: restore?.appliedLearnings ?? []");
    expect(read("../src/supra/suprares/doors/screenerDoors.ts")).not.toContain(
      "getActiveLearnings",
    );
  });
});
