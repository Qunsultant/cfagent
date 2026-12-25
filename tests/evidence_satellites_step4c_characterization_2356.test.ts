// @vitest-environment node
/**
 * Issue #2356 (#1976 step 4c, ADR 0022 D-I step 4) —
 * CHARACTERIZATION pins for the evidence satellites, written
 * against the UNPORTED service modules before the port cutover.
 * They pin current behaviour through the existing public surface
 * (the same import paths the cutover turns into §22 re-export
 * shims over src/data ports):
 *
 *  - goalScenarioStore: tables enumerated from DDL (mas_goals,
 *    mas_scenarios, mas_outcomes); tenant scoping on every read/
 *    write; createGoal refuses a missing owner; scenario/outcome
 *    referential honesty (no orphan / cross-tenant attaches);
 *  - jobOutcomes: BOTH tables from DDL (mas_job_outcomes AND
 *    mas_job_outcomes_meta — audit R-9); upsert-merge semantics
 *    (undefined never wipes, delivery states merge key-wise, a
 *    completed re-record clears a stale coded error); the prune
 *    watermark (first maybePrune true, immediate repeat false);
 *    age + cap pruning;
 *  - strategyReviews: same-day INSERT OR REPLACE dedupe by the
 *    derived id, list ordering (created_at DESC, rank ASC),
 *    decide only from pending;
 *  - outcomeTracking: append-only lifecycle (start is
 *    idempotent, first terminal stands, no UPDATE ever issued
 *    against the tracking table), Unverified when no price,
 *    expireDueOutcomes never invents a P&L;
 *  - comparison ledger (recommendationKernel writer +
 *    comparisonRunner reader): round-trip + the reader's
 *    in-code sort (created_at, arm, candidate_id, id —
 *    the id tie-break added by #2367; the writer-stamped
 *    created_at pins run on a frozen clock, see in-line);
 *  - screeningActivity: never-throws record (null on missing
 *    fields), tenant-scoped newest-first list, detail JSON
 *    round-trip, corrupt detail reads back as { raw }.
 *
 * These pins must be green before the cutover and green after
 * it — that is what makes the cutover behaviour-preserving.
 *
 * DOUBLES: FakeD1Database as AGENT_DB (real SQLite semantics,
 * pre-deployed schema, #7530); the service fns are async and
 * resolve the D1 store from env.
 */
import { FakeD1Database } from "./helpers/fakeD1";
import { describe, expect, it, vi } from "vitest";

import {
  GOAL_SCENARIO_TABLES,
  createGoal,
  createScenario,
  getGoal,
  getScenario,
  listGoals,
  listOutcomes,
  listScenarios,
  recordOutcome,
  updateGoalStatus,
} from "../src/services/goalScenarioStore";
import {
  JOB_OUTCOMES_KEEP_ROWS,
  listJobOutcomes,
  maybePruneJobOutcomes,
  pruneJobOutcomes,
  recordJobOutcome,
} from "../src/supra/supraflo/core/jobOutcomes";
import {
  decideStrategyReview,
  listStrategyReviews,
  recordStrategyCandidates,
} from "../src/services/strategyReviews";
import {
  buildOutcomesPath,
  expireDueOutcomes,
  listOutcomeTracking,
  recordOutcomeTerminal,
  startOutcomeTracking,
} from "../src/services/outcomeTracking";
import {
  ensureComparisonLedgerTable,
  recordComparisonArmOutcome,
} from "../src/services/recommendationKernel";
import { listComparisonOutcomes } from "../src/services/comparisonRunner";
import {
  buildScreeningActivityFeed,
  listScreeningActivity,
  recordScreeningActivity,
} from "../src/services/screeningActivity";

/** D1 fixture: FakeD1Database (pre-deployed schema) as AGENT_DB. */
type SqliteTestStorage = FakeD1Database;

function freshSql(): FakeD1Database {
  return new FakeD1Database();
}

function tableNames(sql: FakeD1Database): string[] {
  const rows = sql.sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all() as Array<{ name: string }>;
  return rows.map((r) => r.name);
}

// ---------------------------------------------------------------------------
// goalScenarioStore
// ---------------------------------------------------------------------------

describe("characterization 4c: goalScenarioStore", () => {
  it("declares and creates exactly its three DDL tables", async () => {
    const sql = freshSql();
    expect(GOAL_SCENARIO_TABLES).toEqual(["mas_goals", "mas_scenarios", "mas_outcomes"]);
    const g = await createGoal(sql as never, { userLogin: "alice", kind: "income", title: "T" }, { AGENT_DB: sql });
    expect(g.id).toMatch(/^goal:/);  // #5175 slice 3: goal records mint goal:<time36>-<rand6>
    const names = tableNames(sql);
    for (const t of GOAL_SCENARIO_TABLES) expect(names, t).toContain(t);
  });

  it("createGoal refuses a missing owner (no default identity)", async () => {
    const sql = freshSql();
    await expect(
      createGoal(sql as never, { kind: "income", title: "T" } as never, { AGENT_DB: sql }),
    ).rejects.toThrow(/requires an owning userLogin/);
  });

  it("goal CRUD round-trips with tenant isolation", async () => {
    const sql = freshSql();
    const g = await createGoal(sql as never, {
      userLogin: "alice", kind: "income", title: "Income", payload: { x: 1 },
    }, { AGENT_DB: sql });
    expect((await getGoal(sql as never, "alice", g.id, { AGENT_DB: sql }))?.title).toBe("Income");
    expect((await getGoal(sql as never, "alice", g.id, { AGENT_DB: sql }))?.payload).toEqual({ x: 1 });
    expect(await getGoal(sql as never, "bob", g.id, { AGENT_DB: sql })).toBeNull();
    expect(await listGoals(sql as never, "bob", undefined, { AGENT_DB: sql })).toEqual([]);
    expect(await listGoals(sql as never, "alice", undefined, { AGENT_DB: sql })).toHaveLength(1);
    expect(await listGoals(sql as never, "alice", "active", { AGENT_DB: sql })).toEqual([]);
    expect(await updateGoalStatus(sql as never, "bob", g.id, "active", { AGENT_DB: sql })).toBe(false);
    expect(await updateGoalStatus(sql as never, "alice", g.id, "active", { AGENT_DB: sql })).toBe(true);
    expect((await getGoal(sql as never, "alice", g.id, { AGENT_DB: sql }))?.status).toBe("active");
    expect(await listGoals(sql as never, "alice", "active", { AGENT_DB: sql })).toHaveLength(1);
  });

  it("scenario attach is referentially honest and tenant-scoped", async () => {
    const sql = freshSql();
    const g = await createGoal(sql as never, { userLogin: "alice", kind: "hedge_protect", title: "H" }, { AGENT_DB: sql });
    expect(
      await createScenario(sql as never, {
        userLogin: "alice", goalId: "missing", portfolioRef: { kind: "real" },
      }, { AGENT_DB: sql }),
    ).toBeNull();
    expect(
      await createScenario(sql as never, {
        userLogin: "bob", goalId: g.id, portfolioRef: { kind: "real" },
      }, { AGENT_DB: sql }),
    ).toBeNull();
    const s = await createScenario(sql as never, {
      userLogin: "alice", goalId: g.id,
      portfolioRef: { kind: "hypothetical", ref: "p1" }, shocks: { spy: -0.1 },
    }, { AGENT_DB: sql });
    expect(s?.id).toMatch(/^scen:/);  // #5175 slice 3: scenario rows mint scen:<uuid>
    expect(s?.portfolioRef).toEqual({ kind: "hypothetical", ref: "p1" });
    expect(await getScenario(sql as never, "bob", s!.id, { AGENT_DB: sql })).toBeNull();
    expect(await listScenarios(sql as never, "alice", g.id, { AGENT_DB: sql })).toHaveLength(1);
  });

  it("outcome recording checks named parents for the same tenant", async () => {
    const sql = freshSql();
    const g = await createGoal(sql as never, { userLogin: "alice", kind: "income", title: "I" }, { AGENT_DB: sql });
    expect(
      await recordOutcome(sql as never, { userLogin: "alice", goalId: "nope", kind: "paper" }, { AGENT_DB: sql }),
    ).toBeNull();
    const o = await recordOutcome(sql as never, {
      userLogin: "alice", goalId: g.id, kind: "paper",
      recommendationRef: "rec-1", metrics: { pnl: 3 },
    }, { AGENT_DB: sql });
    expect(o?.id).toMatch(/^outc:/);  // #5175 slice 3: outcome rows mint outc:<uuid>
    expect(await listOutcomes(sql as never, "alice", { goalId: g.id }, { AGENT_DB: sql })).toHaveLength(1);
    expect(await listOutcomes(sql as never, "bob", undefined, { AGENT_DB: sql })).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// jobOutcomes (BOTH tables — audit R-9)
// ---------------------------------------------------------------------------

describe("characterization 4c: jobOutcomes", () => {
  it("creates BOTH DDL tables (outcomes + meta watermark)", async () => {
    const sql = freshSql();
    await recordJobOutcome(sql as never, {
      id: "j1", kind: "stock", trigger: "manual", status: "completed", origin: "test",
    }, { AGENT_DB: sql });
    await maybePruneJobOutcomes(sql as never, Date.parse("2026-10-29T00:00:00.000Z"), { AGENT_DB: sql });
    const names = tableNames(sql);
    expect(names).toContain("mas_job_outcomes");
    expect(names).toContain("mas_job_outcomes_meta");
  });

  it("upsert-merge: undefined never wipes, delivery merges key-wise, completed clears stale error", async () => {
    const sql = freshSql();
    await recordJobOutcome(sql as never, {
      id: "j1", kind: "options", trigger: "scheduled", status: "failed",
      scanned: 10, codedError: "E1", deliveryStates: { email: "sent" }, origin: "bus",
      createdAt: "2026-10-28T00:00:00.000Z",
    }, { AGENT_DB: sql });
    const merged = await recordJobOutcome(sql as never, {
      id: "j1", kind: "options", trigger: "scheduled", status: "completed",
      deliveryStates: { slack: "sent" }, origin: "tree",
    }, { AGENT_DB: sql });
    expect(merged.scanned).toBe(10);
    expect(merged.codedError).toBeNull();
    expect(merged.deliveryStates).toEqual({ email: "sent", slack: "sent" });
    expect(merged.createdAt).toBe("2026-10-28T00:00:00.000Z");
    expect(await listJobOutcomes(sql as never, undefined, { AGENT_DB: sql })).toHaveLength(1);
  });

  it("lists newest first and honours the limit", async () => {
    const sql = freshSql();
    await recordJobOutcome(sql as never, {
      id: "old", kind: "stock", trigger: "manual", status: "completed", origin: "t",
      createdAt: "2026-10-27T00:00:00.000Z",
    }, { AGENT_DB: sql });
    await recordJobOutcome(sql as never, {
      id: "new", kind: "stock", trigger: "manual", status: "completed", origin: "t",
      createdAt: "2026-10-28T00:00:00.000Z",
    }, { AGENT_DB: sql });
    expect((await listJobOutcomes(sql as never, undefined, { AGENT_DB: sql })).map((r) => r.id)).toEqual(["new", "old"]);
    expect(await listJobOutcomesSafe(sql)).toEqual(["new"]);
  });

  it("maybePrune watermark: first call prunes, immediate repeat is a no-op", async () => {
    const sql = freshSql();
    const t0 = Date.parse("2026-10-29T00:00:00.000Z");
    expect(await maybePruneJobOutcomes(sql as never, t0, { AGENT_DB: sql })).toBe(true);
    expect(await maybePruneJobOutcomes(sql as never, t0 + 1000, { AGENT_DB: sql })).toBe(false);
    expect(await maybePruneJobOutcomes(sql as never, t0 + 25 * 3_600_000, { AGENT_DB: sql })).toBe(true);
  });

  it("prune applies age and cap rules independently", async () => {
    const sql = freshSql();
    const now = Date.parse("2026-10-29T00:00:00.000Z");
    await recordJobOutcome(sql as never, {
      id: "ancient", kind: "stock", trigger: "manual", status: "completed", origin: "t",
      createdAt: "2026-01-01T00:00:00.000Z",
    }, { AGENT_DB: sql });
    await recordJobOutcome(sql as never, {
      id: "fresh", kind: "stock", trigger: "manual", status: "completed", origin: "t",
      createdAt: "2026-10-28T00:00:00.000Z",
    }, { AGENT_DB: sql });
    const byAge = await pruneJobOutcomes(sql as never, { retentionDays: 90, now: () => now }, { AGENT_DB: sql });
    expect(byAge.deletedByAge).toBe(1);
    expect((await listJobOutcomes(sql as never, undefined, { AGENT_DB: sql })).map((r) => r.id)).toEqual(["fresh"]);
    for (let i = 0; i < 5; i++) {
      await recordJobOutcome(sql as never, {
        id: `cap-${i}`, kind: "stock", trigger: "manual", status: "completed", origin: "t",
        createdAt: `2026-10-28T0${i}:00:00.000Z`,
      }, { AGENT_DB: sql });
    }
    const byCap = await pruneJobOutcomes(sql as never, {
      retentionDays: 0, keepRows: 2, now: () => now,
    }, { AGENT_DB: sql });
    expect(byCap.deletedByCap).toBe(4);
    expect(JOB_OUTCOMES_KEEP_ROWS).toBe(500);
  });
});

async function listJobOutcomesSafe(sql: SqliteTestStorage): Promise<string[]> {
  return (await listJobOutcomes(sql as never, 1, { AGENT_DB: sql })).map((r) => r.id);
}

// ---------------------------------------------------------------------------
// strategyReviews
// ---------------------------------------------------------------------------

describe("characterization 4c: strategyReviews", () => {
  it("records, lists newest/rank-ordered, and dedupes same-day by derived id", async () => {
    const sql = freshSql();
    await recordStrategyCandidates(sql as never, "AAPL", [
      { id: "c2", label: "B", rank: 2, rationale: "r2", quantStatus: "verified" },
      { id: "c1", label: "A", rank: 1, rationale: "r1", quantStatus: "unverified" },
    ], { AGENT_DB: sql });
    const rows = await listStrategyReviews(sql as never, undefined, { AGENT_DB: sql });
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.candidateId)).toEqual(["c1", "c2"]);
    expect(rows[0].decision).toBe("pending");
    await recordStrategyCandidates(sql as never, "AAPL", [
      { id: "c1", label: "A2", rank: 1, rationale: "r1b", quantStatus: "verified" },
    ], { AGENT_DB: sql });
    const after = await listStrategyReviews(sql as never, undefined, { AGENT_DB: sql });
    expect(after).toHaveLength(2);
    expect(after.find((r) => r.candidateId === "c1")?.label).toBe("A2");
  });

  it("decide moves only pending rows, exactly once", async () => {
    const sql = freshSql();
    await recordStrategyCandidates(sql as never, "MSFT", [
      { id: "c1", label: "A", rank: 1, rationale: "r", quantStatus: "verified" },
    ], { AGENT_DB: sql });
    const row = (await listStrategyReviews(sql as never, undefined, { AGENT_DB: sql }))[0];
    expect(await decideStrategyReview(sql as never, row.id, "approved", { AGENT_DB: sql })).toBe(true);
    expect(await decideStrategyReview(sql as never, row.id, "rejected", { AGENT_DB: sql })).toBe(false);
    expect(await listStrategyReviews(sql as never, "approved", { AGENT_DB: sql })).toHaveLength(1);
    expect(await listStrategyReviews(sql as never, "pending", { AGENT_DB: sql })).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// outcomeTracking
// ---------------------------------------------------------------------------

describe("characterization 4c: outcomeTracking", () => {
  async function seedOutcome(sql: SqliteTestStorage): Promise<void> {
    const g = await createGoal(sql as never, { userLogin: "alice", kind: "income", title: "I" }, { AGENT_DB: sql });
    await recordOutcome(sql as never, {
      userLogin: "alice", goalId: g.id, kind: "paper", recommendationRef: "rec-1",
    }, { AGENT_DB: sql });
  }

  it("start requires an existing outcome row and is idempotent", async () => {
    const sql = freshSql();
    expect(
      await startOutcomeTracking(sql as never, "alice", { recommendationRef: "ghost" }, { AGENT_DB: sql }),
    ).toBeNull();
    await seedOutcome(sql);
    const s1 = await startOutcomeTracking(sql as never, "alice", {
      recommendationRef: "rec-1", now: new Date("2026-10-20T00:00:00.000Z"),
    }, { AGENT_DB: sql });
    expect(s1?.status).toBe("open");
    expect(s1?.quality).toBe("pending");
    const s2 = await startOutcomeTracking(sql as never, "alice", {
      recommendationRef: "rec-1", now: new Date("2026-10-21T00:00:00.000Z"),
    }, { AGENT_DB: sql });
    expect(s2?.trackedAt).toBe(s1?.trackedAt);
    expect(await listOutcomeTracking(sql as never, "alice", { AGENT_DB: sql })).toHaveLength(1);
    expect(await listOutcomeTracking(sql as never, "bob", { AGENT_DB: sql })).toEqual([]);
  });

  it("first terminal stands; a terminal without a price is Unverified", async () => {
    const sql = freshSql();
    await seedOutcome(sql);
    await startOutcomeTracking(sql as never, "alice", { recommendationRef: "rec-1" }, { AGENT_DB: sql });
    expect(
      (await recordOutcomeTerminal(sql as never, "alice", "rec-1", { kind: "expired" }, { AGENT_DB: sql })).appended,
    ).toBe(true);
    const again = await recordOutcomeTerminal(sql as never, "alice", "rec-1", {
      kind: "realized", pnlAfterCost: 5,
    }, { AGENT_DB: sql });
    expect(again.appended).toBe(false);
    const summary = (await listOutcomeTracking(sql as never, "alice", { AGENT_DB: sql }))[0];
    expect(summary.status).toBe("expired");
    expect(summary.quality).toBe("unverified");
    expect(summary.pnlAfterCost).toBeNull();
  });

  it("never issues an UPDATE against the tracking table (append-only)", async () => {
    const sql = freshSql();
    await seedOutcome(sql);
    const queries: string[] = [];
    const recording = {
      prepare: (q: string) => {
        queries.push(q);
        return sql.prepare(q);
      },
      batch: (stmts: unknown[]) => (sql as any).batch(stmts),
      exec: (q: string) => sql.exec(q),
    };
    await startOutcomeTracking(recording as never, "alice", { recommendationRef: "rec-1" }, { AGENT_DB: recording });
    await recordOutcomeTerminal(recording as never, "alice", "rec-1", {
      kind: "realized", pnlAfterCost: 1,
    }, { AGENT_DB: recording });
    expect(
      queries.some((q) => /^\s*UPDATE\s+mas_outcome_tracking/i.test(q)),
    ).toBe(false);
  });

  it("expireDueOutcomes awaits a supplied price instead of inventing one", async () => {
    const sql = freshSql();
    await seedOutcome(sql);
    await startOutcomeTracking(sql as never, "alice", {
      recommendationRef: "rec-1", expiryDate: "2026-10-01",
    }, { AGENT_DB: sql });
    const now = new Date("2026-10-29T00:00:00.000Z");
    expect(await expireDueOutcomes(sql as never, "alice", { now, finalPnlByRef: {} }, { AGENT_DB: sql }))
      .toEqual({ expired: [], awaitingPrice: ["rec-1"] });
    expect(
      await expireDueOutcomes(sql as never, "alice", { now, finalPnlByRef: { "rec-1": 2.5 } }, { AGENT_DB: sql }),
    ).toEqual({ expired: ["rec-1"], awaitingPrice: [] });
    const path = await buildOutcomesPath(sql as never, "alice", { ideas: [] } as never, { AGENT_DB: sql });
    expect(path[0].tracking?.quality).toBe("verified");
  });
});

// ---------------------------------------------------------------------------
// comparison ledger (kernel writer + runner reader)
// ---------------------------------------------------------------------------

describe("characterization 4c: comparison ledger", () => {
  it("round-trips writer rows through the reader, sorted in code", async () => {
    const sql = freshSql();
    await ensureComparisonLedgerTable(sql as never, { AGENT_DB: sql });
    const cand = (id: string, structure: string) =>
      ({ id, structure, symbol: "AAPL", status: "ranked", provenance: "panel" }) as never;
    // #2367 (§7 adaptation): the writer stamps wall-clock
    // created_at per record, and the asserted order below is
    // the reader's (arm, candidate) tie-break — which only
    // engages when the stamps tie. Unfrozen, the two run-1
    // records land in the same millisecond only ~93% of the
    // time (measured), so the pin flaked whenever a boundary
    // fell between the stamps and created_at — correctly —
    // ordered quant first. The clock is frozen so the tie
    // this pin exercises happens by construction; every
    // assertion below is unchanged.
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-10-29T00:00:00.000Z"));
      await recordComparisonArmOutcome(sql as never, {
        runId: "run-1", arm: "quant", candidate: cand("c2", "spread"),
      }, { AGENT_DB: sql });
      await recordComparisonArmOutcome(sql as never, {
        runId: "run-1", arm: "llm", candidate: cand("c1", "spread"),
      }, { AGENT_DB: sql });
      await recordComparisonArmOutcome(sql as never, {
        runId: "run-2", arm: "llm", candidate: cand("c9", "naked"),
      }, { AGENT_DB: sql });
    } finally {
      vi.useRealTimers();
    }
    const all = await listComparisonOutcomes(sql as never, undefined, { AGENT_DB: sql });
    expect(all).toHaveLength(3);
    const run1 = await listComparisonOutcomes(sql as never, "run-1", { AGENT_DB: sql });
    expect(run1.map((r) => r.arm)).toEqual(["llm", "quant"]);
    expect(run1[0].candidate_id).toBe("c1");
    const names = tableNames(sql);
    expect(names).toContain("mas_comparison_arm_outcomes");
  });

  it("created_at is the reader's primary sort key (clock-controlled, #2367)", async () => {
    const sql = freshSql();
    await ensureComparisonLedgerTable(sql as never, { AGENT_DB: sql });
    const cand = (id: string, structure: string) =>
      ({ id, structure, symbol: "AAPL", status: "ranked", provenance: "panel" }) as never;
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-10-29T00:00:00.000Z"));
      await recordComparisonArmOutcome(sql as never, {
        runId: "run-1", arm: "quant", candidate: cand("c2", "spread"),
      }, { AGENT_DB: sql });
      vi.setSystemTime(new Date("2026-10-29T00:00:01.000Z"));
      await recordComparisonArmOutcome(sql as never, {
        runId: "run-1", arm: "llm", candidate: cand("c1", "spread"),
      }, { AGENT_DB: sql });
    } finally {
      vi.useRealTimers();
    }
    // Distinct stamps: created_at decides before arm is ever
    // consulted — the exact configuration that used to flake
    // the round-trip pin when it arose by chance.
    const run1 = await listComparisonOutcomes(sql as never, "run-1", { AGENT_DB: sql });
    expect(run1.map((r) => r.arm)).toEqual(["quant", "llm"]);
    expect(run1.map((r) => r.created_at)).toEqual([
      "2026-10-29T00:00:00.000Z",
      "2026-10-29T00:00:01.000Z",
    ]);
  });
});

// ---------------------------------------------------------------------------
// screeningActivity
// ---------------------------------------------------------------------------

describe("characterization 4c: screeningActivity", () => {
  it("records and lists tenant-scoped, newest first, with detail round-trip", async () => {
    const sql = freshSql();
    const id = await recordScreeningActivity(sql as never, {
      userLogin: "alice", kind: "screen_run", summary: "ran",
      detail: { n: 1 }, createdAt: "2026-10-28T00:00:00.000Z",
    }, { AGENT_DB: sql });
    expect(id).toMatch(/^sact_/);
    await recordScreeningActivity(sql as never, {
      userLogin: "alice", kind: "delivery", summary: "sent",
      createdAt: "2026-10-29T00:00:00.000Z",
    }, { AGENT_DB: sql });
    await recordScreeningActivity(sql as never, {
      userLogin: "bob", kind: "screen_run", summary: "other",
      createdAt: "2026-10-29T01:00:00.000Z",
    }, { AGENT_DB: sql });
    const rows = await listScreeningActivity(sql as never, "alice", undefined, { AGENT_DB: sql });
    expect(rows.map((r) => r.summary)).toEqual(["sent", "ran"]);
    expect(rows[1].detail).toEqual({ n: 1 });
    expect(tableNames(sql)).toContain("mas_screening_activity");
  });

  it("record never throws: missing fields return null; feed merges the activity source", async () => {
    const sql = freshSql();
    expect(
      await recordScreeningActivity(sql as never, {
        userLogin: "", kind: "screen_run", summary: "x",
      } as never, { AGENT_DB: sql }),
    ).toBeNull();
    await recordScreeningActivity(sql as never, {
      userLogin: "alice", kind: "screen_run", summary: "ran",
      createdAt: "2026-10-29T00:00:00.000Z",
    }, { AGENT_DB: sql });
    const feed = await buildScreeningActivityFeed(sql as never, "alice", undefined, { AGENT_DB: sql });
    expect(feed).toHaveLength(1);
    expect(feed[0].source).toBe("activity");
  });

  it("corrupt detail_json reads back as { raw }", async () => {
    const sql = freshSql();
    await recordScreeningActivity(sql as never, {
      userLogin: "alice", kind: "screen_run", summary: "ran",
    }, { AGENT_DB: sql });
    sql.sqlite
      .prepare("UPDATE mas_screening_activity SET detail_json = 'not-json' WHERE user_login = 'alice'")
      .run();
    expect((await listScreeningActivity(sql as never, "alice", undefined, { AGENT_DB: sql }))[0].detail)
      .toEqual({ raw: "not-json" });
  });
});
