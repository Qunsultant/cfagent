// @vitest-environment node
/**
 * #2356 (#1976 step 4c) — evidence-satellite ports conformance.
 *
 * One contract suite per port, run over EVERY adapter:
 * the D1 adapters (FakeD1Database as AGENT_DB, #7530; the
 * createEvidenceSatellitePorts root is deleted) and the
 * in-memory adapters. The
 * contract is the legacy modules' behaviour as characterized
 * in evidence_satellites_step4c_characterization_2356:
 * tenant scoping where the family has it, referential
 * honesty, upsert-merge, append-only tracking, the reader's
 * in-code sort, and never-throws activity recording.
 */
import { describe, expect, it } from "vitest";
import { FakeD1Database } from "./helpers/fakeD1";
import { D1GoalScenarioStore } from "../src/supra/suprares/adapters/d1GoalScenarioAdapter";
import { D1StrategyReviewStore } from "../src/supra/suprares/adapters/d1StrategyReviewAdapter";
import { D1JobOutcomeStore } from "../src/supra/suprarec/adapters/d1JobOutcomeAdapter";
import { D1ScreeningActivityStore } from "../src/supra/suprarec/adapters/d1ScreeningActivityAdapter";
import { D1OutcomeTrackingStore } from "../src/supra/supralin/adapters/d1OutcomeTrackingAdapter";
import { D1ComparisonLedgerStore } from "../src/supra/supralin/adapters/d1ComparisonLedgerAdapter";
import { InMemoryGoalScenarioStore } from "../src/data/inMemoryGoalScenarioAdapter";
import { InMemoryJobOutcomeStore   } from "@supra/flo/data/adapters/inMemoryJobOutcomeAdapter";
import { InMemoryStrategyReviewStore   } from "@supra/res/data/adapters/inMemoryStrategyReviewAdapter";
import { InMemoryOutcomeTrackingStore } from "../src/data/inMemoryOutcomeTrackingAdapter";
import { InMemoryComparisonLedgerStore } from "../src/data/inMemoryComparisonLedgerAdapter";
import { InMemoryScreeningActivityStore   } from "@supra/res/data/adapters/inMemoryScreeningActivityAdapter";

/** The satellite port set (createEvidenceSatellitePorts deleted, #7530). */
type EvidenceSatellitePorts = ReturnType<typeof makeD1Ports>;

function makeD1Ports() {
  const db = new FakeD1Database() as never;
  const goals = new D1GoalScenarioStore(db);
  const comparison = new D1ComparisonLedgerStore(db);
  return {
    goals,
    jobOutcomes: new D1JobOutcomeStore(db),
    strategyReviews: new D1StrategyReviewStore(db),
    outcomeTracking: new D1OutcomeTrackingStore(db, goals),
    // Schema pre-deploy in D1: ensureTable is the fail-closed no-op.
    comparisonLedger: {
      ensureTable: async () => {},
      recordOutcome: (input: never) => comparison.recordOutcome(input),
      listOutcomes: (runId?: string) => comparison.listOutcomes(runId),
    },
    screeningActivity: new D1ScreeningActivityStore(db),
  };
}

function makeInMemoryPorts() {
  const goals = new InMemoryGoalScenarioStore();
  return {
    goals,
    jobOutcomes: new InMemoryJobOutcomeStore(),
    strategyReviews: new InMemoryStrategyReviewStore(),
    outcomeTracking: new InMemoryOutcomeTrackingStore(goals),
    comparisonLedger: new InMemoryComparisonLedgerStore(),
    screeningActivity: new InMemoryScreeningActivityStore(),
  };
}

function spinWait(ms: number): void {
  const until = Date.now() + ms;
  while (Date.now() < until) { /* force distinct created_at timestamps */ }
}

const ADAPTERS: Array<[string, () => any]> = [
  ["D1", () => makeD1Ports()],
  ["in-memory", () => makeInMemoryPorts()],
];

for (const [name, make] of ADAPTERS) {
  describe(`conformance 4c [${name}]: GoalScenarioStore`, () => {
    it("create/get round-trips with payload JSON intact", async () => {
      const p = make();
      const g = (await p.goals.createGoal({ userLogin: "alice", kind: "income", title: "T", payload: { x: [1, 2] } }));
      expect((await p.goals.getGoal("alice", g.id))?.payload).toEqual({ x: [1, 2] });
      expect(g.status).toBe("proposed");
      expect(g.source).toBe("user");
    });

    it("createGoal refuses a missing owner", async () => {
      const p = make();
      await expect(async () => p.goals.createGoal({ kind: "income", title: "T" })).rejects.toThrow(/owning userLogin/);
    });

    it("tenant isolation: cross-tenant reads are invisible, updates fail", async () => {
      const p = make();
      const g = (await p.goals.createGoal({ userLogin: "alice", kind: "income", title: "T" }));
      expect((await p.goals.getGoal("bob", g.id))).toBeNull();
      expect((await p.goals.listGoals("bob"))).toEqual([]);
      expect((await p.goals.updateGoalStatus("bob", g.id, "active"))).toBe(false);
      expect((await p.goals.updateGoalStatus("alice", g.id, "active"))).toBe(true);
      expect((await p.goals.listGoals("alice", "active"))).toHaveLength(1);
      expect((await p.goals.listGoals("alice", "paused"))).toEqual([]);
    });

    it("lists newest first", async () => {
      const p = make();
      const a = (await p.goals.createGoal({ userLogin: "alice", kind: "income", title: "A" }));
      spinWait(3);
      const b = (await p.goals.createGoal({ userLogin: "alice", kind: "directional", title: "B" }));
      expect((await p.goals.listGoals("alice")).map((g) => g.id)).toEqual([b.id, a.id]);
    });

    it("scenario attach: orphan and cross-tenant attaches return null", async () => {
      const p = make();
      const g = (await p.goals.createGoal({ userLogin: "alice", kind: "repair", title: "R" }));
      expect((await p.goals.createScenario({ userLogin: "alice", goalId: "nope", portfolioRef: { kind: "real" } }))).toBeNull();
      expect((await p.goals.createScenario({ userLogin: "bob", goalId: g.id, portfolioRef: { kind: "real" } }))).toBeNull();
      const s = (await p.goals.createScenario({ userLogin: "alice", goalId: g.id, portfolioRef: { kind: "real", ref: "x" }, shocks: { v: 1 } }));
      expect(s?.shocks).toEqual({ v: 1 });
      expect((await p.goals.listScenarios("alice", g.id))).toHaveLength(1);
      expect((await p.goals.getScenario("bob", s!.id))).toBeNull();
    });

    it("outcome attach: named parents must exist for the tenant; filters work", async () => {
      const p = make();
      const g = (await p.goals.createGoal({ userLogin: "alice", kind: "income", title: "I" }));
      expect((await p.goals.recordOutcome({ userLogin: "alice", goalId: "nope", kind: "paper" }))).toBeNull();
      const o = (await p.goals.recordOutcome({ userLogin: "alice", goalId: g.id, kind: "paper", recommendationRef: "r1" }));
      expect(o?.goalId).toBe(g.id);
      expect((await p.goals.listOutcomes("alice", { goalId: g.id }))).toHaveLength(1);
      expect((await p.goals.listOutcomes("alice", { scenarioId: "none" }))).toEqual([]);
      expect((await p.goals.listOutcomes("bob"))).toEqual([]);
    });
  });

  describe(`conformance 4c [${name}]: JobOutcomeStore`, () => {
    it("record/list round-trips the full row shape", async () => {
      const p = make();
      const row = (await p.jobOutcomes.record({
        id: "j1", kind: "goal", trigger: "manual", status: "partial",
        scanned: 5, matched: 2, origin: "test", createdAt: "2026-10-29T00:00:00.000Z",
      }));
      expect(row.scanned).toBe(5);
      expect((await p.jobOutcomes.list()).map((r) => r.id)).toEqual(["j1"]);
    });

    it("upsert-merge: undefined never wipes, delivery merges, completed clears error", async () => {
      const p = make();
      (await p.jobOutcomes.record({
        id: "j1", kind: "stock", trigger: "scheduled", status: "failed",
        scanned: 9, codedError: "E", deliveryStates: { a: "1" }, origin: "x",
        createdAt: "2026-10-28T00:00:00.000Z",
      }));
      const merged = (await p.jobOutcomes.record({
        id: "j1", kind: "stock", trigger: "scheduled", status: "completed",
        deliveryStates: { b: "2" }, origin: "y",
      }));
      expect(merged.scanned).toBe(9);
      expect(merged.codedError).toBeNull();
      expect(merged.deliveryStates).toEqual({ a: "1", b: "2" });
      expect(merged.createdAt).toBe("2026-10-28T00:00:00.000Z");
    });

    it("list is newest-first and honours the limit", async () => {
      const p = make();
      (await p.jobOutcomes.record({ id: "old", kind: "stock", trigger: "manual", status: "completed", origin: "t", createdAt: "2026-10-27T00:00:00.000Z" }));
      (await p.jobOutcomes.record({ id: "new", kind: "stock", trigger: "manual", status: "completed", origin: "t", createdAt: "2026-10-28T00:00:00.000Z" }));
      expect((await p.jobOutcomes.list()).map((r) => r.id)).toEqual(["new", "old"]);
      expect((await p.jobOutcomes.list(1)).map((r) => r.id)).toEqual(["new"]);
    });

    it("prune: age rule and cap rule are independent", async () => {
      const p = make();
      const now = Date.parse("2026-10-29T00:00:00.000Z");
      (await p.jobOutcomes.record({ id: "ancient", kind: "stock", trigger: "manual", status: "completed", origin: "t", createdAt: "2026-01-01T00:00:00.000Z" }));
      (await p.jobOutcomes.record({ id: "fresh", kind: "stock", trigger: "manual", status: "completed", origin: "t", createdAt: "2026-10-28T00:00:00.000Z" }));
      expect((await p.jobOutcomes.prune({ retentionDays: 90, now: () => now })).deletedByAge).toBe(1);
      for (let i = 0; i < 4; i++) {
        (await p.jobOutcomes.record({ id: `c${i}`, kind: "stock", trigger: "manual", status: "completed", origin: "t", createdAt: `2026-10-28T0${i}:00:00.000Z` }));
      }
      expect((await p.jobOutcomes.prune({ retentionDays: 0, keepRows: 2, now: () => now })).deletedByCap).toBe(3);
    });

    it("maybePrune watermark gates to once per interval", async () => {
      const p = make();
      const t0 = Date.parse("2026-10-29T00:00:00.000Z");
      expect((await p.jobOutcomes.maybePrune(t0))).toBe(true);
      expect((await p.jobOutcomes.maybePrune(t0 + 60_000))).toBe(false);
      expect((await p.jobOutcomes.maybePrune(t0 + 25 * 3_600_000))).toBe(true);
    });
  });

  describe(`conformance 4c [${name}]: StrategyReviewStore`, () => {
    it("record/list: pending by default, rank order within the same instant", async () => {
      const p = make();
      (await p.strategyReviews.recordCandidates("AAPL", [
        { id: "c2", label: "B", rank: 2, rationale: "r2", quantStatus: "verified" },
        { id: "c1", label: "A", rank: 1, rationale: "r1", quantStatus: "unverified" },
      ]));
      const rows = (await p.strategyReviews.list());
      expect(rows.map((r) => r.candidateId)).toEqual(["c1", "c2"]);
      expect(rows[0].decision).toBe("pending");
    });

    it("same-day re-record replaces and re-pends", async () => {
      const p = make();
      (await p.strategyReviews.recordCandidates("AAPL", [
        { id: "c1", label: "A", rank: 1, rationale: "r", quantStatus: "verified" },
      ]));
      const row = (await p.strategyReviews.list())[0];
      expect((await p.strategyReviews.decide(row.id, "approved"))).toBe(true);
      (await p.strategyReviews.recordCandidates("AAPL", [
        { id: "c1", label: "A2", rank: 1, rationale: "r2", quantStatus: "verified" },
      ]));
      const after = (await p.strategyReviews.list());
      expect(after).toHaveLength(1);
      expect(after[0].label).toBe("A2");
      expect(after[0].decision).toBe("pending");
    });

    it("decide moves only a pending row, exactly once; decision filter works", async () => {
      const p = make();
      (await p.strategyReviews.recordCandidates("MSFT", [
        { id: "c1", label: "A", rank: 1, rationale: "r", quantStatus: "verified" },
      ]));
      const row = (await p.strategyReviews.list())[0];
      expect((await p.strategyReviews.decide(row.id, "rejected"))).toBe(true);
      expect((await p.strategyReviews.decide(row.id, "approved"))).toBe(false);
      expect((await p.strategyReviews.list("rejected"))).toHaveLength(1);
      expect((await p.strategyReviews.list("pending"))).toEqual([]);
      expect((await p.strategyReviews.list())[0].decidedAt).not.toBeNull();
    });
  });

  describe(`conformance 4c [${name}]: OutcomeTrackingStore`, () => {
    async function seed(p: EvidenceSatellitePorts): Promise<void> {
      const g = (await p.goals.createGoal({ userLogin: "alice", kind: "income", title: "I" }));
      (await p.goals.recordOutcome({ userLogin: "alice", goalId: g.id, kind: "paper", recommendationRef: "rec-1" }));
    }

    it("start returns null without an outcome row; summary is open/pending after", async () => {
      const p = make();
      expect((await p.outcomeTracking.start("alice", { recommendationRef: "ghost" }))).toBeNull();
      await seed(p);
      const s = (await p.outcomeTracking.start("alice", { recommendationRef: "rec-1" }));
      expect(s?.status).toBe("open");
      expect(s?.quality).toBe("pending");
      expect(s?.provenance.goalId).not.toBeNull();
    });

    it("start is idempotent (first provenance wins)", async () => {
      const p = make();
      await seed(p);
      const s1 = (await p.outcomeTracking.start("alice", { recommendationRef: "rec-1", now: new Date("2026-10-20T00:00:00.000Z") }));
      const s2 = (await p.outcomeTracking.start("alice", { recommendationRef: "rec-1", now: new Date("2026-10-22T00:00:00.000Z") }));
      expect(s2?.trackedAt).toBe(s1?.trackedAt);
      expect((await p.outcomeTracking.list("alice"))).toHaveLength(1);
    });

    it("first terminal stands; no-price terminal is Unverified; priced is Verified", async () => {
      const p = make();
      await seed(p);
      (await p.outcomeTracking.start("alice", { recommendationRef: "rec-1" }));
      expect((await p.outcomeTracking.recordTerminal("alice", "rec-1", { kind: "expired" })).appended).toBe(true);
      expect((await p.outcomeTracking.recordTerminal("alice", "rec-1", { kind: "realized", pnlAfterCost: 1 })).appended).toBe(false);
      const s = (await p.outcomeTracking.list("alice"))[0];
      expect(s.quality).toBe("unverified");
      expect(s.pnlAfterCost).toBeNull();
    });

    it("expireDue awaits a supplied price, then expires with it", async () => {
      const p = make();
      await seed(p);
      (await p.outcomeTracking.start("alice", { recommendationRef: "rec-1", expiryDate: "2026-10-01" }));
      const now = new Date("2026-10-29T00:00:00.000Z");
      expect((await p.outcomeTracking.expireDue("alice", { now, finalPnlByRef: {} })))
        .toEqual({ expired: [], awaitingPrice: ["rec-1"] });
      expect((await p.outcomeTracking.expireDue("alice", { now, finalPnlByRef: { "rec-1": 4 } })))
        .toEqual({ expired: ["rec-1"], awaitingPrice: [] });
      expect((await p.outcomeTracking.list("alice"))[0].quality).toBe("verified");
    });

    it("tenant isolation and the joined outcomes path", async () => {
      const p = make();
      await seed(p);
      (await p.outcomeTracking.start("alice", { recommendationRef: "rec-1" }));
      expect((await p.outcomeTracking.list("bob"))).toEqual([]);
      const path = (await p.outcomeTracking.buildPath("alice", { ideas: [] } as never));
      expect(path).toHaveLength(1);
      expect(path[0].tracking?.recommendationRef).toBe("rec-1");
      expect(path[0].outcome.recommendationRef).toBe("rec-1");
    });
  });

  describe(`conformance 4c [${name}]: ComparisonLedgerStore`, () => {
    it("record/list round-trips with the in-code sort (created_at, arm, candidate)", async () => {
      const p = make();
      (await p.comparisonLedger.ensureTable()); // the kernel seam ensures before recording (legacy contract)
      const rec = async (id: string, runId: string, arm: string, cand: string, at: string) =>
        (await p.comparisonLedger.recordOutcome({
          id, runId, arm, candidateId: cand, structure: "spread",
          symbol: "AAPL", status: "ranked", provenance: "panel", createdAt: at,
        }));
      await rec("1", "run-1", "quant", "c2", "2026-10-29T00:00:02.000Z");
      await rec("2", "run-1", "llm", "c1", "2026-10-29T00:00:02.000Z");
      await rec("3", "run-1", "llm", "c0", "2026-10-29T00:00:01.000Z");
      expect((await p.comparisonLedger.listOutcomes("run-1")).map((r) => r.id)).toEqual(["3", "2", "1"]);
    });

    it("total order (#2367): rows tied on (created_at, arm, candidate) order by id, independent of insertion order", async () => {
      const p = make();
      (await p.comparisonLedger.ensureTable());
      const q = make();
      (await q.comparisonLedger.ensureTable());
      const rec = async (s: EvidenceSatellitePorts, id: string) =>
        (await s.comparisonLedger.recordOutcome({
          id, runId: "run-1", arm: "llm", candidateId: "c1", structure: "spread",
          symbol: "AAPL", status: "ranked", provenance: "panel",
          createdAt: "2026-10-29T00:00:00.000Z",
        }));
      await rec(p, "z-row");
      await rec(p, "a-row");
      await rec(q, "a-row");
      await rec(q, "z-row");
      expect((await p.comparisonLedger.listOutcomes("run-1")).map((r) => r.id)).toEqual(["a-row", "z-row"]);
      expect((await q.comparisonLedger.listOutcomes("run-1")).map((r) => r.id)).toEqual(["a-row", "z-row"]);
    });

    it("runId filter: unfiltered lists all runs; filtered lists one", async () => {
      const p = make();
      (await p.comparisonLedger.ensureTable());
      const rec = async (id: string, runId: string) =>
        (await p.comparisonLedger.recordOutcome({
          id, runId, arm: "llm", candidateId: id, structure: "s",
          symbol: "AAPL", status: "ranked", provenance: "panel", createdAt: "2026-10-29T00:00:00.000Z",
        }));
      await rec("a", "run-1");
      await rec("b", "run-2");
      expect((await p.comparisonLedger.listOutcomes())).toHaveLength(2);
      expect((await p.comparisonLedger.listOutcomes("run-2")).map((r) => r.id)).toEqual(["b"]);
    });
  });

  describe(`conformance 4c [${name}]: ScreeningActivityStore`, () => {
    it("record returns an id; list is tenant-scoped and newest-first", async () => {
      const p = make();
      const id = (await p.screeningActivity.record({
        userLogin: "alice", kind: "screen_run", summary: "ran",
        detail: { n: 1 }, createdAt: "2026-10-28T00:00:00.000Z",
      }));
      expect(id).toMatch(/^sact_/);
      (await p.screeningActivity.record({
        userLogin: "alice", kind: "delivery", summary: "sent",
        createdAt: "2026-10-29T00:00:00.000Z",
      }));
      (await p.screeningActivity.record({
        userLogin: "bob", kind: "screen_run", summary: "other",
        createdAt: "2026-10-29T01:00:00.000Z",
      }));
      const rows = (await p.screeningActivity.list("alice"));
      expect(rows.map((r) => r.summary)).toEqual(["sent", "ran"]);
      expect(rows[1].detail).toEqual({ n: 1 });
    });

    it("record never throws: incomplete input returns null; empty login lists empty", async () => {
      const p = make();
      expect((await p.screeningActivity.record({ userLogin: "", kind: "screen_run", summary: "x" }))).toBeNull();
      expect((await p.screeningActivity.record({ userLogin: "alice", kind: "screen_run", summary: "" }))).toBeNull();
      expect((await p.screeningActivity.list(""))).toEqual([]);
    });

    it("list limit is honoured and capped", async () => {
      const p = make();
      for (let i = 0; i < 3; i++) {
        (await p.screeningActivity.record({
          userLogin: "alice", kind: "screen_run", summary: `s${i}`,
          createdAt: `2026-10-2${i}T00:00:00.000Z`,
        }));
      }
      expect((await p.screeningActivity.list("alice", 2))).toHaveLength(2);
      expect((await p.screeningActivity.list("alice", 2))[0].summary).toBe("s2");
    });
  });
}
