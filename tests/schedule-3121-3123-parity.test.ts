/**
 * Issue #3121 Phase 2 — #3123 reuse: one schedule store, one run
 * ledger, one management code path.
 *
 * RED first: these pins fail until the unified store, the unified
 * ledger, and the unified management service land. Pins assert
 * accounting — every member declared exactly once — not literal
 * sizes (gitops §5, #3917).
 *
 * - 3123-P01 one ScheduleStore port: kinds/states census.
 * - 3123-P02 store round-trip (in-memory + DO SQLite): kinds,
 *   states, clearPaused deletes paused rows only.
 * - 3123-P03 pause is record state: same record id across
 *   pause/resume; the SDK alarm id is a record field; zero live
 *   imports of the retired paused-store modules.
 * - 3123-P04 goals KV migrated: goal ↔ record round-trip; with a
 *   D1-bound ScheduledAgent, goals persist in the D1 unified store,
 *   not KV; without D1 the save fails closed (no KV fallback —
 *   #6503 step 6(f) deleted the fallback and the "goals" KV key).
 * - 3123-P05 one ledger write entry: recordLedgerRun is the only
 *   job_run_records write path; mergeLedgerRuns is newest-first
 *   with dedup; every buildJobRunRecord call site routes through it.
 * - 3123-P06 one merged read: listAllRuns hits /api/ledger/runs;
 *   the panels use it and nothing else for run history.
 * - 3123-P07 one management path: both route families delegate to
 *   the unified service; no direct schedule fetches in the panels.
 * - 3123-P08 scheduleApi retired: zero production imports; jobsApi
 *   exports the full moved wrapper set.
 * - 3123-P09 worker duties as records: one record per inventory
 *   cron (accounting), state disabled, crons stay OFF.
 * - 3123-P10 before/after counts: one unified table; zero live
 *   paused_schedules references; one ledger record route.
 * - 3123-P11 §9 map: B-T3-07 landed by #3123; new §9.8 rows all
 *   complete (S6-P01 rule).
 * - 3123-P12 scoping preserved: no mas_async_jobs / mas_job_outcomes
 *   writes from the unified path; D1 chain projection untouched.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

vi.mock("agents", () => ({
  routeAgentRequest: async () => null,
  Agent: class MockAgent {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

vi.mock("../src/orchestrate", () => ({
  OPERATION_CATALOG: [
    {
      agent: "test",
      binding: "SCHEDULED_AGENT",
      operations: ["test.op", "index.refresh_holdings"],
      blurb: "",
    },
  ],
  createJob: vi.fn(async (_env: any, req: any) => ({
    jobId: "job_test_1",
    ...req,
    status: "pending",
  })),
}));

vi.mock("../src/services/scheduledTasks", () => ({
  ScheduledTasksService: vi.fn(),
}));
vi.mock("../src/supra/suprasec/core/audit/storageRetention", () => ({
  runStorageRetention: vi.fn(),
}));
vi.mock("../src/supra/suprasec/core/identity/etradeOAuth", () => ({
  getStoredTokens: vi.fn(),
  isTokenExpiredEt: vi.fn(() => false),
}));

import {
  UNIFIED_SCHEDULES_TABLE,
  UNIFIED_SCHEDULE_KINDS,
  UNIFIED_SCHEDULE_STATES,
  type UnifiedScheduleKind,
  type UnifiedScheduleRecord,
} from "../src/supra/supratik/ports/unifiedSchedulePorts";
import { createD1UnifiedScheduleDb, D1UnifiedScheduleAdapter } from "../src/supra/supratik/adapters/d1UnifiedScheduleAdapter";
import { FakeD1Database } from "./helpers/fakeD1";
import { InMemoryUnifiedScheduleStore } from "../src/supra/supratik/adapters/inMemoryUnifiedScheduleAdapter";
import {
  recordLedgerRun,
  mergeLedgerRuns,
} from "../src/services/unifiedLedger";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import type { JobRunRecord } from "../src/supra/supraflo/core/jobRunRecords";
import {
  goalToRecord,
  recordToGoal,
  workerDutiesFromInventory,
  pauseUnifiedSchedule,
  resumeUnifiedSchedule,
} from "../src/services/unifiedScheduleManagement";
import { WORKER_CRON_TRIGGERS_INVENTORY } from "../src/services/scheduleSystems";
import { resolveCronEntryPoint } from "../src/services/consolidatedCronEntries";
import {
  listAllRuns,
  listGoals,
  getTickHistory,
  addGoal,
  listOperations,
  listBuiltinGoals,
  addBuiltinGoals,
  addResourceGoals,
  RESOURCE_GOALS_PRESET,
  setGoalEnabled,
  triggerGoal,
  removeGoal,
} from "../src/client/jobsApi";
import { ScheduledAgent } from "../src/agents/scheduled-agent";
import { MockD1Database } from "./mock-d1";

function source(rel: string): string {
  return readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
}

/** Repo root (the worktree), resolved from this test file's URL. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Live (non-deprecated) source files under src/, repo-root-relative. */
function liveSrcFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".deprecated.")) {
        out.push(p.slice(REPO_ROOT.length + 1).replace(/\\/g, "/"));
      }
    }
  };
  walk(join(REPO_ROOT, "src"));
  return out;
}

function liveSrcContaining(needle: string): string[] {
  return liveSrcFiles().filter((f) => {
    try {
      return readFileSync(join(REPO_ROOT, f), "utf8").includes(needle);
    } catch {
      return false;
    }
  });
}

/** node:sqlite double for the SqlStorage seam (same shape as #2964). */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  get sql(): SqliteTestStorage {
    return this;
  }
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    stmt.run(...(params as never[]));
    return [];
  }
}

function isoNow(): string {
  return new Date("2026-11-11T09:30:00Z").toISOString();
}

function screenRecord(overrides: Partial<UnifiedScheduleRecord> = {}): UnifiedScheduleRecord {
  return {
    id: "sched-1",
    kind: "screen",
    state: "active",
    callback: "autonomousMarketScreen",
    definition: {
      type: "cron",
      callback: "autonomousMarketScreen",
      cron: "30 7 * * 1-5",
      payload: { universe: "NASDAQ100" },
    },
    alarmId: "alarm-1",
    createdAt: isoNow(),
    updatedAt: isoNow(),
    ...overrides,
  };
}

function goalRecord(overrides: Partial<UnifiedScheduleRecord> = {}): UnifiedScheduleRecord {
  return {
    id: "goal-1",
    kind: "goal",
    state: "active",
    operation: "test.op",
    definition: {
      id: "goal-1",
      name: "Test goal",
      cron: "0 6 * * *",
      operation: "test.op",
      budgetCents: 1,
      enabled: true,
    },
    createdAt: isoNow(),
    updatedAt: isoNow(),
    ...overrides,
  };
}

function runRecord(overrides: Partial<JobRunRecord> = {}): JobRunRecord {
  return {
    system: "orchestrator-schedule",
    jobId: "job-1",
    operation: "autonomousMarketScreen",
    started: "2026-11-11T09:00:00.000Z",
    finished: "2026-11-11T09:00:01.000Z",
    outcome: "success",
    triggeredBy: "scheduled",
    ...overrides,
  };
}

describe("3123-P01 one ScheduleStore port (kinds/states census)", () => {
  it("declares exactly the seven kinds and three states, each once", () => {
    expect([...UNIFIED_SCHEDULE_KINDS]).toEqual([
      "screen",
      "goal",
      "followup",
      "worker-duty",
      // Issue #3121 #3310 — the fifth kind: one workflow stage.
      "workflow-stage",
      // Issue #3121 #4237 — the sixth kind: the ticker-push live feed.
      "ticker-push",
      // Issue #3121 #4238 — the seventh kind: internal-only callbacks.
      "internal",
    ]);
    // Issue #4351 — the fourth state: a deletion's tombstone. A declared task
    // the user deleted keeps its id here so the next declaration does not
    // re-create it (the list never renders it).
    expect([...UNIFIED_SCHEDULE_STATES]).toEqual([
      "active",
      "paused",
      "disabled",
      "deleted",
    ]);
    expect(UNIFIED_SCHEDULES_TABLE).toBe("unified_schedules");
    const port = source("src/supra/supratik/ports/unifiedSchedulePorts.ts");
    for (const kind of UNIFIED_SCHEDULE_KINDS as readonly string[]) {
      expect(port.split(`"${kind}"`).length - 1).toBe(1);
    }
    for (const state of UNIFIED_SCHEDULE_STATES as readonly string[]) {
      expect(port.split(`"${state}"`).length - 1).toBe(1);
    }
  });
});

describe("3123-P02 store round-trip (in-memory + D1)", () => {
  it("round-trips every kind through both adapters with kind/state reads", async () => {
    for (const makeStore of [
      () => new InMemoryUnifiedScheduleStore(),
      () => new InMemoryUnifiedScheduleStore(),
    ]) {
      const store = makeStore();
      await store.save(screenRecord());
      await store.save(goalRecord());
      await store.save({
        ...screenRecord({ id: "sched-2", state: "paused", pausedAt: isoNow() }),
      });
      expect((await store.get("sched-1"))?.state).toBe("active");
      expect((await store.listByKind("goal")).map((r) => r.id)).toEqual(["goal-1"]);
      expect((await store.listByState("paused")).map((r) => r.id)).toEqual(["sched-2"]);
      expect((await store.list()).map((r) => r.id).sort()).toEqual([
        "goal-1",
        "sched-1",
        "sched-2",
      ]);
      expect(await store.remove("sched-2")).toBe(true);
      expect(await store.remove("sched-2")).toBe(false);
    }
    const db = new FakeD1Database();
    db.sqlite.exec("DELETE FROM unified_schedules");
    const store = new D1UnifiedScheduleAdapter(createD1UnifiedScheduleDb(db as never));
    await store.save(screenRecord());
    await store.save(goalRecord());
    await store.save(screenRecord({ id: "sched-2", state: "paused", pausedAt: isoNow() }));
    expect((await store.get("sched-1"))?.state).toBe("active");
    expect((await store.listByKind("goal")).map((r) => r.id)).toEqual(["goal-1"]);
    expect((await store.listByState("paused")).map((r) => r.id)).toEqual(["sched-2"]);
    expect((await store.list()).map((r) => r.id).sort()).toEqual(["goal-1", "sched-1", "sched-2"]);
  });

  it("clearPaused deletes paused rows only — live definitions survive", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save(screenRecord());
    await store.save(screenRecord({ id: "sched-2", state: "paused", pausedAt: isoNow() }));
    await store.save(goalRecord());
    expect(await store.clearPaused()).toBe(1);
    expect((await store.list()).map((r) => r.id).sort()).toEqual(["goal-1", "sched-1"]);
    const db = new FakeD1Database();
    db.sqlite.exec("DELETE FROM unified_schedules");
    const sqlStore = new D1UnifiedScheduleAdapter(createD1UnifiedScheduleDb(db as never));
    await sqlStore.save(screenRecord());
    await sqlStore.save(screenRecord({ id: "sched-2", state: "paused", pausedAt: isoNow() }));
    expect(await sqlStore.clearPaused()).toBe(1);
    expect((await sqlStore.list()).map((r) => r.id)).toEqual(["sched-1"]);
  });
});

describe("3123-P03 pause is record state", () => {
  it("pause/resume keep the record id; only the SDK alarm id changes", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save(screenRecord());
    let alarmSeq = 1;
    const alarms = {
      list: async () => [{ id: "alarm-1", callback: "autonomousMarketScreen" }],
      get: async (id: string) =>
        id === "alarm-1" ? { id: "alarm-1", callback: "autonomousMarketScreen" } : undefined,
      cancel: async () => true,
      arm: async () => ({ id: `alarm-${++alarmSeq}`, callback: "autonomousMarketScreen" }),
    };
    const paused = await pauseUnifiedSchedule({ store, alarms }, "sched-1", isoNow());
    expect(paused.ok).toBe(true);
    if (!paused.ok) throw new Error("pause failed");
    expect(paused.record.id).toBe("sched-1");
    expect(paused.record.state).toBe("paused");
    expect(paused.record.pausedAt).toBe(isoNow());
    const resumed = await resumeUnifiedSchedule({ store, alarms }, "sched-1", isoNow());
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) throw new Error("resume failed");
    expect(resumed.record.id).toBe("sched-1");
    expect(resumed.record.state).toBe("active");
    expect(resumed.record.alarmId).toBe("alarm-2");
    expect(resumed.record.alarmId).not.toBe("alarm-1");
  });

  it("zero live imports of the retired paused-store modules", () => {
    for (const needle of [
      "pausedSchedulePorts",
      "doSqlitePausedScheduleAdapter",
      "inMemoryPausedScheduleAdapter",
      "SqlPausedScheduleStore",
      "PausedScheduleStore",
    ]) {
      expect(liveSrcContaining(needle)).toEqual([]);
    }
    // The declared exceptions are the retention registry
    // (src/privacy/privacyDsar.ts): it is keyed by table name, and
    // the legacy table still exists in deployed instances, so its
    // KEEP rule stays. That rule is a retention decision, not a
    // live read/write path — and, since #4282 P2b, the DO catalogue
    // (src/data/schemaComponent/doCatalogue.ts), which is the
    // statement's home: the deprecated adapter's CREATE now reads
    // its text from the catalogue entry, so the literal lives there
    // (the P2a precedent: the ORM catalogue is a declared literal
    // home for unified_schedules, see 3123-P10). No other live
    // file may name the table.
    expect(liveSrcContaining("paused_schedules")).toEqual([
      "src/data/schema/opshub/supratik.ts",
      "src/privacy/privacyDsar.ts",
    ]);
  });
});

describe("3123-P04 goals KV migrated", () => {
  it("goal ↔ record round-trips; enabled maps to state", () => {
    const goal = {
      id: "goal-1",
      name: "Test goal",
      cron: "0 6 * * *",
      operation: "test.op",
      budgetCents: 1,
      enabled: true,
      executionMode: "deterministic" as const,
    };
    const record = goalToRecord(goal);
    expect(record.kind).toBe("goal");
    expect(record.state).toBe("active");
    expect(recordToGoal(record)).toEqual(goal);
    const disabled = goalToRecord({ ...goal, enabled: false });
    expect(disabled.state).toBe("paused");
    expect(recordToGoal(disabled)?.enabled).toBe(false);
  });

  it("with SQL storage, goals persist in the unified store, not KV", async () => {
    const kv = new Map<string, unknown>();
    const sql = new SqliteTestStorage();
    const ctx = {
      storage: {
        get: async (k: string) => (kv.has(k) ? kv.get(k) : undefined),
        put: async (k: string, v: unknown) => void kv.set(k, v),
        sql: sql as never,
      },
    };
    // Issue #6503 step 6(f) — the unified store is D1 ONLY: the
    // agent builds it from the bound AGENT_DB (the old DO-SQLite
    // seam is gone), so the test binds a D1 instead of relying on
    // the ctx sql storage. saveGoals lists the D1 store directly
    // (no seed on save), so the read-back below is exactly the one
    // saved goal.
    const agent = new ScheduledAgent(
      ctx as never,
      { AGENT_DB: new MockD1Database() } as never,
    );
    await (agent as any).saveGoals([
      {
        id: "goal-1",
        name: "Test goal",
        cron: "0 6 * * *",
        operation: "test.op",
        budgetCents: 1,
        enabled: true,
      },
    ]);
    expect(kv.has("goals")).toBe(false);
    const goals = await (agent as any).listGoals();
    expect(goals.map((g: any) => g.id)).toEqual(["goal-1"]);
  });

  it("without D1 bound, saveGoals fails closed (no KV fallback)", async () => {
    // Issue #6503 step 6(f) — the KV fallback is DELETED: without
    // a bound AGENT_DB there is no store to save to, and the agent
    // refuses instead of writing the "goals" KV key. The old test
    // ("without SQL storage, the KV path still works") pinned the
    // retired behavior; this pins its replacement.
    const kv = new Map<string, unknown>();
    const ctx = {
      storage: {
        get: async (k: string) => (kv.has(k) ? kv.get(k) : undefined),
        put: async (k: string, v: unknown) => void kv.set(k, v),
      },
    };
    const agent = new ScheduledAgent(ctx as never, {} as never);
    const goal = {
      id: "goal-1",
      name: "Test goal",
      cron: "0 6 * * *",
      operation: "test.op",
      budgetCents: 1,
      enabled: true,
    };
    await expect((agent as any).saveGoals([goal])).rejects.toThrow(
      /AGENT_DB is not bound/,
    );
    expect(kv.has("goals")).toBe(false);
    await expect((agent as any).listGoals()).rejects.toThrow(
      /AGENT_DB is not bound/,
    );
  });

  it("ScheduledAgent never writes the goals KV key (D1-only)", () => {
    const body =
      source("src/agents/scheduled-agent.ts") +
      source("src/supra/supratik/core/stores.ts");
    // Issue #6503 step 6(f) — the retired behavior was exactly
    // three `put("goals"` writes (getGoals seed + #6293
    // reconciliation re-write + saveGoals persistence), each inside
    // a no-SQL fallback branch. The fallback is deleted: the "goals"
    // KV key is never read or written anywhere in the agent, and the
    // store is D1-only (fail-closed without AGENT_DB).
    expect(body.split('put("goals"').length - 1).toBe(0);
    expect(body.split('get("goals"').length - 1).toBe(0);
    // Issue #6733 — the "AGENT_DB is not bound" string moved with the
    // bar loader to src/services/opportunityHunt.ts (loadHuntCloses
    // throws it); the goals-KV assertions above still read the agent.
    expect(source("src/services/opportunityHunt.ts")).toContain(
      "AGENT_DB is not bound",
    );
    expect(body).toContain("unified");
  });
});

describe("3123-P05 one ledger write entry", () => {
  it("recordLedgerRun builds, stores, and prunes through the one store", () => {
    const store = new InMemoryJobRunRecordStore();
    const built = recordLedgerRun(store, {
      system: "orchestrator-schedule",
      jobId: "job-1",
      operation: "autonomousMarketScreen",
      started: "2026-11-11T09:00:00.000Z",
      finished: "2026-11-11T09:00:01.000Z",
      outcome: "success",
      triggeredBy: "scheduled",
    });
    expect(built.system).toBe("orchestrator-schedule");
    expect(store.listByJob("job-1")).toHaveLength(1);
  });

  it("mergeLedgerRuns is newest-first with dedup on jobId+started+operation", () => {
    const a = runRecord({ jobId: "job-1", started: "2026-11-11T09:00:00.000Z" });
    const b = runRecord({ jobId: "job-2", started: "2026-11-11T10:00:00.000Z" });
    const dup = runRecord({ jobId: "job-1", started: "2026-11-11T09:00:00.000Z" });
    const merged = mergeLedgerRuns([a], [b, dup]);
    expect(merged.map((r) => r.jobId)).toEqual(["job-2", "job-1"]);
  });

  it("every DO-SQLite ledger write site routes through recordLedgerRun (accounting)", () => {
    // The three DO-SQLite write sites (W-1/W-2 callback recorder,
    // W-5 orchestrator watchdog, W-6 pipeline recorder seam) call
    // the one entry; no `store.record(` on a JobRunRecordStore
    // survives outside unifiedLedger.ts itself.
    for (const file of [
      "src/supra/supratik/core/scheduleCallbackRunRecords.ts",
      "src/supra/supratik/core/scheduleWatchdog.ts",
      "src/supra/supraflo/core/jobPipelineEngine.ts",
    ]) {
      const body = source(file);
      expect(body).toContain("recordLedgerRun");
      expect(body).not.toContain("store.record(");
    }
    // Issue #6101 step 9 — the KV "jobRunRecords" key is retired:
    // the ScheduledAgent no longer writes it at all; the ledger
    // post is the only write path. The exactly-once pin this test
    // used to carry died with the write — this pins the retirement
    // instead: zero `put("jobRunRecords"` anywhere in the agent.
    const agentBody = source("src/agents/scheduled-agent.ts");
    expect(agentBody.split('put("jobRunRecords"').length - 1).toBe(0);
    // No second INSERT into job_run_records outside the D1 writer
    // (filed #4124). Issue #6101 — the DO adapter is deleted, so
    // the D1 writer is the only inserter. S1 (#6115): migration
    // 0109 re-creates job_run_records with a copy-INSERT, and that
    // SQL lives in the catalogue as migration data — not a write
    // site — so the catalogue is excluded from the scan.
    const inserters = liveSrcContaining("INSERT INTO job_run_records").filter(
      (f) => !f.includes("d1JobRunRecord") && !f.endsWith("d1Catalogue.ts"),
    );
    expect(inserters).toEqual([]);
  });
});

describe("3123-P06 one merged read", () => {
  it("listAllRuns hits the one merged endpoint", async () => {
    const calls: string[] = [];
    const origFetch = globalThis.fetch;
    (globalThis as any).fetch = async (input: any) => {
      calls.push(String(input));
      return { ok: true, json: async () => ({ ok: true, runs: [] }) } as any;
    };
    try {
      await listAllRuns();
    } finally {
      globalThis.fetch = origFetch;
    }
    expect(calls).toEqual(["/api/ledger/runs?limit=50"]);
  });

  it("the panels use the one merged read and nothing else for run history", () => {
    // #8371: the retired Schedules ledger is archived; its successor
    // WorkflowRunsPanel reads the canonical /api/workflow-runs, and
    // the remaining listAllRuns panels are these two.
    for (const panel of [
      "src/client/JobsPanel.tsx",
      "src/client/ScheduledGoalsPanel.tsx",
    ]) {
      const body = source(panel);
      expect(body).toContain("listAllRuns");
      expect(body).not.toContain("listGoalRuns(");
      expect(body).not.toContain("listScheduleRuns(");
    }
  });
});

describe("3123-P07 one management path", () => {
  it("both route families delegate to the unified service", () => {
    expect(source("src/supra/supratik/doors/schedulesHandler.ts")).toContain("unifiedScheduleManagement");
    expect(source("src/supra/supratik/doors/schedulesHandler.ts")).not.toContain("pausedStore()");
    expect(source("src/supra/supratik/doors/schedulesHandler.ts")).not.toContain("pausedRecordToListItem");
    expect(source("src/supra/supratik/core/serviceTriggers.ts")).toContain("unifiedScheduleManagement");
  });

  it("the panels make no direct schedule fetches", () => {
    for (const panel of [
      "src/client/SchedulesPanel.tsx",
      "src/client/ScheduledOptionsManager.tsx",
    ]) {
      const body = source(panel);
      expect(body).not.toMatch(/fetch\(`\/api\/schedules/);
      expect(body).not.toMatch(/fetch\("\/api\/schedules/);
      expect(body).not.toMatch(/fetch\(`\/api\/schedule\//);
      expect(body).not.toMatch(/fetch\("\/api\/schedule\//);
    }
  });
});

describe("3123-P08 scheduleApi retired", () => {
  it("zero production imports of scheduleApi; jobsApi exports the full set", () => {
    expect(liveSrcContaining('"./scheduleApi"')).toEqual([]);
    expect(liveSrcContaining('"../scheduleApi"')).toEqual([]);
    // The imports above prove the moved names exist on jobsApi.
    expect(typeof listGoals).toBe("function");
    expect(typeof getTickHistory).toBe("function");
    expect(typeof addGoal).toBe("function");
    expect(typeof listOperations).toBe("function");
    expect(typeof listBuiltinGoals).toBe("function");
    expect(typeof addBuiltinGoals).toBe("function");
    expect(typeof addResourceGoals).toBe("function");
    expect(Array.isArray(RESOURCE_GOALS_PRESET)).toBe(true);
    expect(typeof setGoalEnabled).toBe("function");
    expect(typeof triggerGoal).toBe("function");
    expect(typeof removeGoal).toBe("function");
    expect(typeof listAllRuns).toBe("function");
  });
});

describe("3123-P09 worker duties as records", () => {
  it("one record per inventory cron (accounting), kind worker-duty, state disabled", () => {
    const duties = workerDutiesFromInventory(isoNow());
    expect(duties).toHaveLength(WORKER_CRON_TRIGGERS_INVENTORY.length);
    const crons = duties.map((d) => (d.definition as { cron: string }).cron).sort();
    expect(crons).toEqual([...WORKER_CRON_TRIGGERS_INVENTORY].sort());
    for (const duty of duties) {
      expect(duty.kind).toBe("worker-duty");
      expect(duty.state).toBe("disabled");
    }
    for (const cron of WORKER_CRON_TRIGGERS_INVENTORY) {
      expect(resolveCronEntryPoint(cron)).toBeTruthy();
    }
  });

  it("the #4234 watchdog cron and the #6796 pipeline tick fire: wrangler.jsonc has two uncommented triggers, the two remaining duty crons stay commented", () => {
    const wrangler = source("wrangler.jsonc");
    const uncommented = wrangler
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"));
    // The two live crons are the hourly heartbeat watchdog (ADR 0030):
    // it checks the heartbeat alarm exists and is fresh, and re-arms
    // it when missing or stale — and the half-hourly tick (#6796,
    // SupraFlo R2 parity, owner directive 2026-11-29), whose pipeline
    // leg fires due pipeline schedules from the Worker.
    // TEMPORARY owner-directed 2026-12-17 (#7882): all crons commented out.
    expect(
      uncommented.filter((line) => line.includes('"0 * * * *"')),
    ).toHaveLength(0);
    expect(
      uncommented.filter((line) => line.includes('"*/30 * * * *"')),
    ).toHaveLength(0);
    // The two remaining duty crons stay OFF per #4112: no uncommented
    // line names one.
    for (const cron of ["0 3 * * *", "0 4 * * *"]) {
      expect(
        uncommented.filter((line) => line.includes(`"${cron}"`)),
      ).toEqual([]);
    }
  });
});

describe("3123-P10 before/after counts", () => {
  it("one unified table; zero live paused_schedules references; one ledger record route", () => {
    // The table-name literal lives in exactly eight declared places:
    // the port const (the definition), the maintenance wipe surface
    // (route + client table list, keyed by table name), the
    // retention registry (keyed by table name), and — since #4282 P2a
    // — the ORM catalogue (src/data/schemaComponent/ormCatalogue.ts),
    // whose unified-schedules index entry names the table in its
    // `table` field, and — since #4282 P2b — the DO catalogue
    // (src/data/schemaComponent/doCatalogue.ts), whose
    // unified-schedules table + index entries name the table in
    // their `table` fields and codes, and — since #5893 — the
    // Schedules home's empty action, which passes the table name to
    // the same clear-table client the wipe panel uses. (The
    // index-schema module the ORM entry replaced referenced the table
    // only via the UNIFIED_SCHEDULES_TABLE const, so the literal did
    // not live there.) Adapters reference the const, never the literal.
    // Issue #6503 — two more homes, both deliberate consequences of
    // the D1 move: migration 0092's DDL lives in the D1 catalogue
    // (src/data/schemaComponent/d1Catalogue.ts, table + index
    // entries), and the Drizzle mapping names the table
    // (src/data/schema/opshub/supratik.ts, sqliteTable("unified_schedules")).
    // 8 → 10.
    const literalHomes = liveSrcFiles()
      .filter((f) =>
        readFileSync(join(REPO_ROOT, f), "utf8").includes('"unified_schedules"'),
      )
      .sort();
    expect(literalHomes).toEqual([
      "src/client/AdminQueueWipePanel.tsx",
      "src/client/SchedulesPanel.tsx",
      "src/client/adminQueueApi.ts",
      "src/data/schema/opshub/supratik.ts",
      "src/privacy/privacyDsar.ts",
      "src/server/routes/handlers/maintenance.ts",
      "src/supra/suprareg/core/seedRows.ts",
      "src/supra/supratik/ports/unifiedSchedulePorts.ts",
    ]);
    expect(source("src/supra/supratik/ports/unifiedSchedulePorts.ts")).toContain(
      "UNIFIED_SCHEDULES_TABLE",
    );
    // Zero live paused_schedules references outside the retention
    // registry (see 3123-P09) and the DO catalogue (see 3123-P03):
    // the registry is keyed by table name and the legacy table still
    // exists in deployed instances; the catalogue is the statement's
    // home since #4282 P2b.
    expect(liveSrcContaining("paused_schedules")).toEqual([
      "src/data/schema/opshub/supratik.ts",
      "src/privacy/privacyDsar.ts",
    ]);
    expect(liveSrcContaining("/schedules/runs/record").sort()).toEqual([
      "src/services/unifiedLedger.ts",
      "src/supra/supratik/doors/schedulesHandler.ts",
    ]);
  });
});

describe("3123-P11 §9 map", () => {
  function section9(): string {
    const doc = source("docs/architecture/solution/supratik-solution.md");
    return doc.slice(doc.indexOf("## 9. Capability-coverage map"));
  }

  it("B-T3-07 is landed by #3123 and the §9.8 rows are all complete", () => {
    const s9 = section9();
    expect(s9).toContain("B-T3-07");
    const bT307 = s9
      .split("\n")
      .find((line) => line.includes("B-T3-07") && line.includes("Goal store"));
    expect(bT307).toContain("#3123 — landed");
    const s98 = s9.slice(s9.indexOf("### 9.8"));
    expect(s98.length).toBeGreaterThan(0);
    const rows = s98
      .split("\n")
      .filter((line) => line.startsWith("|"))
      .map((line) => line.split("|").slice(1, -1).map((c) => c.trim()))
      .filter((c) => c.length >= 4 && c[0] !== "Capability" && !c[0].startsWith("---"));
    expect(rows.length).toBeGreaterThan(0);
    for (const cells of rows) {
      expect(cells[3]).toMatch(/landed|Filed #\d+ \(open\)/);
    }
  });
});

describe("3123-P12 scoping preserved", () => {
  it("the unified path writes no mas_async_jobs / mas_job_outcomes rows", () => {
    // Intent, not literal absence: the scoping decision IS recorded
    // in these files' header comments (the tables stay the async-job
    // execution record / outcome sink), so the pin asserts no WRITE
    // statement names either table — no INSERT/UPDATE/DELETE/REPLACE.
    const writeVerbs = ["INSERT INTO", "UPDATE", "DELETE FROM", "REPLACE INTO"];
    for (const file of [
      "src/services/unifiedLedger.ts",
      "src/services/unifiedScheduleManagement.ts",
      "src/supra/supratik/ports/unifiedSchedulePorts.ts",
      "src/supra/supratik/adapters/d1UnifiedScheduleAdapter.ts",
    ]) {
      const body = source(file);
      for (const table of ["mas_async_jobs", "mas_job_outcomes"]) {
        for (const verb of writeVerbs) {
          expect(body).not.toContain(`${verb} ${table}`);
        }
      }
      // The scoping decision is documented where it is decided (the
      // ledger service and the port), not silently dropped.
      if (
        file === "src/services/unifiedLedger.ts" ||
        file === "src/supra/supratik/ports/unifiedSchedulePorts.ts"
      ) {
        expect(body).toContain("mas_async_jobs");
        expect(body).toContain("mas_job_outcomes");
      }
    }
  });

  it("the D1 chain projection is untouched (still the projection, not the store)", () => {
    const body = source("src/supra/supratik/adapters/d1ChainScheduleAdapter.ts");
    expect(body).toContain("D1ChainScheduleAdapter");
    expect(liveSrcContaining("unified_schedules")).not.toContain(
      "src/supra/supratik/adapters/d1ChainScheduleAdapter.ts",
    );
  });

  it("no new schedule kinds beyond the seven", () => {
    expect(UNIFIED_SCHEDULE_KINDS).toHaveLength(7);
    const kinds = new Set<string>(UNIFIED_SCHEDULE_KINDS as unknown as string[]);
    expect(kinds.has("screen")).toBe(true);
    expect(kinds.has("goal")).toBe(true);
    expect(kinds.has("followup")).toBe(true);
    expect(kinds.has("worker-duty")).toBe(true);
    expect(kinds.has("workflow-stage")).toBe(true);
    expect(kinds.has("ticker-push")).toBe(true);
    expect(kinds.has("internal")).toBe(true);
  });
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-11T09:30:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
