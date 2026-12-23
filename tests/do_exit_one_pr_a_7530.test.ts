/**
 * #7530 DO-exit (one-PR slice A): the goal/scenario, job-outcome,
 * outcome-tracking, screening-activity, strategy-review, and
 * comparison-ledger service APIs run async on D1 (AGENT_DB) and
 * fail closed without the binding — no DO fallback.
 */
import { describe, expect, it } from "vitest";
import { MockD1Database } from "./mock-d1";
import { createGoal, createScenario, listGoals, listOutcomes, recordOutcome } from "../src/services/goalScenarioStore";
import { listJobOutcomes, recordJobOutcome } from "../src/supra/supraflo/core/jobOutcomes";
import { listOutcomeTracking, startOutcomeTracking } from "../src/services/outcomeTracking";
import { listScreeningActivity, recordScreeningActivity } from "../src/services/screeningActivity";
import { decideStrategyReview, listStrategyReviews, recordStrategyCandidates } from "../src/services/strategyReviews";
import { listComparisonOutcomes } from "../src/services/comparisonRunner";
import { ensureComparisonLedgerTable, recordComparisonArmOutcome } from "../src/services/recommendationKernel";

const sql = null as never;
// MockD1Database statements only expose bind(); real D1 statements
// also expose all/run/first unbound — mirror that here.
const env = () => {
  const db = new MockD1Database();
  const prepare = db.prepare.bind(db);
  (db as any).prepare = (sql: string) => {
    const stmt: any = prepare(sql);
    const bound = stmt.bind();
    stmt.all = bound.all; stmt.run = bound.run; stmt.first = bound.first;
    return stmt;
  };
  return { AGENT_DB: db } as never;
};

describe("#7530 DO-exit service APIs on D1", () => {
  it("fails closed without AGENT_DB", async () => {
    await expect(listGoals(sql, "u1")).rejects.toThrow(/settings store is unavailable/i);
    await expect(listJobOutcomes(sql)).rejects.toThrow(/settings store is unavailable/i);
    await expect(listStrategyReviews(sql)).rejects.toThrow(/settings store is unavailable/i);
    await expect(listScreeningActivity(sql, "u1")).rejects.toThrow(/settings store is unavailable/i);
    await expect(listOutcomeTracking(sql, "u1")).rejects.toThrow(/settings store is unavailable/i);
    await expect(listComparisonOutcomes(sql)).rejects.toThrow(/settings store is unavailable/i);
  });

  it("goal/scenario/outcome roundtrip + outcome tracking join", async () => {
    const e = env();
    const goal = await createGoal(sql, { userLogin: "u1", kind: "income", title: "Income" }, e);
    const scenario = await createScenario(sql, { userLogin: "u1", goalId: goal.id, portfolioRef: { kind: "hypothetical" } }, e);
    expect(scenario?.goalId).toBe(goal.id);
    const outcome = await recordOutcome(sql, { userLogin: "u1", goalId: goal.id, scenarioId: scenario!.id, recommendationRef: "rec-1", kind: "paper" }, e);
    expect(outcome?.recommendationRef).toBe("rec-1");
    expect(await listGoals(sql, "u1", undefined, e)).toHaveLength(1);
    expect(await listOutcomes(sql, "u1", undefined, e)).toHaveLength(1);
    const tracked = await startOutcomeTracking(sql, "u1", { recommendationRef: "rec-1" }, e);
    expect(tracked?.recommendationRef).toBe("rec-1");
    expect(await listOutcomeTracking(sql, "u1", e)).toHaveLength(1);
  });

  it("job outcomes, strategy reviews, screening activity roundtrip", async () => {
    const e = env();
    await recordJobOutcome(sql, { id: "job-1", kind: "options", trigger: "manual", status: "completed", origin: "test" }, e);
    expect((await listJobOutcomes(sql, 50, e)).map((r) => r.id)).toEqual(["job-1"]);

    await recordStrategyCandidates(sql, "SPY", [{ id: "c1", label: "Momentum", rank: 1, rationale: "r", quantStatus: "verified" }], e);
    const reviews = await listStrategyReviews(sql, "pending", e);
    expect(reviews).toHaveLength(1);
    expect(await decideStrategyReview(sql, reviews[0].id, "approved", e)).toBe(true);

    const id = await recordScreeningActivity(sql, { userLogin: "u1", kind: "screen_run", summary: "ran" }, e);
    expect(id).toBeTruthy();
    expect(await listScreeningActivity(sql, "u1", 100, e)).toHaveLength(1);
  });

  it("comparison ledger write/read roundtrip", async () => {
    const e = env();
    await ensureComparisonLedgerTable(sql, e);
    await recordComparisonArmOutcome(sql, {
      runId: "cmp-1",
      arm: "quant",
      candidate: { id: "cand-1", structure: "iron_condor", symbol: "SPY", status: "Watchlist", provenance: "quant" } as never,
    }, e);
    const rows = await listComparisonOutcomes(sql, "cmp-1", e);
    expect(rows).toHaveLength(1);
    expect(rows[0].candidate_id).toBe("cand-1");
  });
});
