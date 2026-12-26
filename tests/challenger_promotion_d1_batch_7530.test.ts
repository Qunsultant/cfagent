// @vitest-environment node
/**
 * #7530 DO-exit — challenger/policy/weights transitions as ONE
 * D1 batch (D1ChallengerPromotion). Pins: promotion applies
 * weights + version records + audit + promotion record + status
 * atomically; a second promote is refused without re-applying;
 * kill switch refuses; retire/rollback restore the gate exactly
 * (including "no row existed"); a sabotaged leg rolls back the
 * whole batch.
 */
import { describe, expect, it } from "vitest";
import { FakeD1Database } from "./helpers/fakeD1";
import { D1ChallengerPromotion } from "../src/supra/suprares/core/challengerPromotionD1";
import { D1ChallengerStore } from "../src/supra/suprares/adapters/d1ChallengerAdapter";
import { D1StrategyWeightsStore } from "../src/supra/suprares/adapters/d1StrategyWeightsAdapter";
import { D1StrategyPolicyStore } from "../src/supra/suprares/adapters/d1StrategyPolicyAdapter";
import type { Challenger } from "../src/data/challengerPorts";

const NOW = new Date("2026-12-22T12:00:00.000Z");

function setup() {
  const fake = new FakeD1Database(true);
  fake.sqlite.exec(`
    CREATE TABLE mas_challengers (id TEXT PRIMARY KEY, user_login TEXT NOT NULL, kind TEXT NOT NULL,
      title TEXT NOT NULL, regime TEXT, spec_json TEXT NOT NULL, criteria_json TEXT NOT NULL,
      eval_set_version TEXT NOT NULL, source_proposal_id TEXT, status TEXT NOT NULL,
      evaluation_json TEXT, created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE mas_challenger_approvals (id TEXT PRIMARY KEY, challenger_id TEXT NOT NULL,
      user_login TEXT NOT NULL, approver TEXT NOT NULL, decision TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE mas_challenger_promotions (id TEXT PRIMARY KEY, challenger_id TEXT NOT NULL,
      user_login TEXT NOT NULL, action TEXT NOT NULL, prior_json TEXT NOT NULL,
      applied_json TEXT NOT NULL, weights_version INTEGER, actor TEXT NOT NULL,
      reason TEXT, created_at TEXT NOT NULL);
    CREATE TABLE mas_strategy_bank_active (id TEXT PRIMARY KEY, user_login TEXT NOT NULL,
      version INTEGER NOT NULL, strategies_json TEXT NOT NULL, challenger_id TEXT, created_at TEXT NOT NULL);
    CREATE TABLE mas_strategy_weights_v2 (strategy TEXT NOT NULL, regime TEXT NOT NULL,
      weight REAL NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (strategy, regime));
    CREATE TABLE mas_strategy_weight_versions (id TEXT PRIMARY KEY, version INTEGER NOT NULL,
      strategy TEXT NOT NULL, regime TEXT NOT NULL, before_weight REAL, after_weight REAL NOT NULL,
      signal REAL, evaluated INTEGER NOT NULL DEFAULT 0, win_rate_after_cost REAL,
      avg_r_after_cost REAL, actor TEXT NOT NULL, rationale TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE mas_strategy_weight_caps (strategy TEXT PRIMARY KEY, cap REAL NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE mas_strategy_gates (strategy TEXT PRIMARY KEY, gated_off INTEGER NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE mas_adaptation_audit (id TEXT PRIMARY KEY, actor TEXT NOT NULL, subject TEXT NOT NULL,
      parameter TEXT NOT NULL, before_value TEXT NOT NULL, after_value TEXT NOT NULL, delta REAL,
      rationale TEXT NOT NULL, data_window TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'applied',
      block_reason TEXT, created_at TEXT NOT NULL);
    CREATE TABLE mas_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
  `);
  const db = fake as unknown as D1Database;
  return {
    fake, db,
    promotion: new D1ChallengerPromotion(db),
    challengers: new D1ChallengerStore(db),
    weights: new D1StrategyWeightsStore(db),
    policy: new D1StrategyPolicyStore(db),
  };
}

function challenger(over: Partial<Challenger>): Challenger {
  return {
    id: "chl-1", userLogin: "owner", kind: "weights", title: "t",
    regime: "bull" as Challenger["regime"],
    spec: { weights: { alpha: 1.5, beta: 0.5 } },
    criteria: { minHoldoutEdge: 0.01, minEvaluated: 5 },
    evalSetVersion: "v1", sourceProposalId: null, createdBy: "research-agent",
    status: "evaluated",
    evaluation: {
      datasetVersion: "v1", evaluatedAt: NOW.toISOString(),
      selection: { championScore: 0, challengerScore: 0, evaluated: 10 },
      holdout: { championScore: 0, challengerScore: 1, evaluated: 10 },
      verdict: "pass", criteria: { minHoldoutEdge: 0.01, minEvaluated: 5 },
    },
    createdAt: NOW.toISOString(), ...over,
  };
}

async function seedEvaluated(s: ReturnType<typeof setup>, over: Partial<Challenger> = {}) {
  const c = challenger(over);
  await s.challengers.insertChallenger(c);
  await s.challengers.setChallengerStatus(c, "evaluated", c.evaluation, NOW);
  await s.challengers.insertApproval({
    id: "apr-1", challengerId: c.id, userLogin: "owner",
    approver: "owner", decision: "approved", createdAt: NOW.toISOString(),
  });
  return c;
}

describe("D1 challenger promotion batch (#7530)", () => {
  it("promotes weights atomically: weights, versions, audit, record, status", async () => {
    const s = setup();
    await seedEvaluated(s);
    await s.weights.writeWeightRow("alpha", "bull", 1.0, 1, NOW);
    const out = await s.promotion.promote("owner", "chl-1", { actor: "owner", now: NOW });
    expect(out).toEqual({ ok: true });
    expect(await s.weights.getWeightsForRegime("bull")).toEqual({ alpha: 1.5, beta: 0.5 });
    expect((await s.challengers.getChallenger("owner", "chl-1"))?.status).toBe("promoted");
    const records = await s.challengers.listPromotionRecords("owner", "chl-1");
    expect(records).toHaveLength(1);
    expect(records[0].action).toBe("promoted");
    expect(records[0].prior.weights).toEqual([
      { strategy: "alpha", regime: "bull", weight: 1.0, rowExisted: true },
      { strategy: "beta", regime: "bull", weight: null, rowExisted: false },
    ]);
    const audit = s.fake.sqlite.prepare(
      `SELECT COUNT(*) AS n FROM mas_adaptation_audit WHERE status = 'applied'`,
    ).get() as { n: number };
    expect(audit.n).toBe(2);
    expect(await s.weights.currentVersion()).toBe(2);
  });

  it("refuses a second promote without re-applying", async () => {
    const s = setup();
    await seedEvaluated(s);
    expect((await s.promotion.promote("owner", "chl-1", { actor: "owner", now: NOW })).ok).toBe(true);
    const again = await s.promotion.promote("owner", "chl-1", { actor: "owner", now: NOW });
    expect(again.ok).toBe(false);
    expect(await s.challengers.listPromotionRecords("owner", "chl-1")).toHaveLength(1);
    expect(await s.weights.currentVersion()).toBe(2);
  });

  it("kill switch refuses promotion and applies nothing", async () => {
    const s = setup();
    await seedEvaluated(s);
    s.fake.sqlite.prepare(
      `INSERT INTO mas_settings (key, value, updated_at) VALUES ('adaptation.killSwitch', 'on', ?)`,
    ).run(NOW.toISOString());
    const out = await s.promotion.promote("owner", "chl-1", { actor: "owner", now: NOW });
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("kill switch");
    expect(await s.weights.getWeights()).toEqual({});
    expect((await s.challengers.getChallenger("owner", "chl-1"))?.status).toBe("evaluated");
  });

  it("promotes an active set and rolls back to the prior set", async () => {
    const s = setup();
    await seedEvaluated(s, {
      kind: "active_set", regime: null, spec: { activeStrategies: ["alpha", "beta"] },
    });
    expect((await s.promotion.promote("owner", "chl-1", { actor: "owner", now: NOW })).ok).toBe(true);
    expect((await s.challengers.getActiveStrategySet("owner"))?.strategies).toEqual(["alpha", "beta"]);
    expect((await s.promotion.rollback("owner", "chl-1", { actor: "owner", now: NOW })).ok).toBe(true);
    expect((await s.challengers.getActiveStrategySet("owner"))?.strategies).toEqual([]);
    expect((await s.challengers.getChallenger("owner", "chl-1"))?.status).toBe("rolled_back");
    const again = await s.promotion.rollback("owner", "chl-1", { actor: "owner", now: NOW });
    expect(again.ok).toBe(false);
  });

  it("rollback restores prior weights exactly, deleting rows that did not exist", async () => {
    const s = setup();
    await seedEvaluated(s);
    await s.weights.writeWeightRow("alpha", "bull", 1.0, 1, NOW);
    await s.promotion.promote("owner", "chl-1", { actor: "owner", now: NOW });
    expect((await s.promotion.rollback("owner", "chl-1", { actor: "owner", now: NOW })).ok).toBe(true);
    expect(await s.weights.getWeightsForRegime("bull")).toEqual({ alpha: 1.0 });
  });

  it("retire gates the strategy in the batch; rollback deletes the gate row", async () => {
    const s = setup();
    await seedEvaluated(s, {
      kind: "active_set", regime: null, spec: { retireStrategy: "alpha" },
    });
    const out = await s.promotion.resolveOutcome("owner", "chl-1", {
      outcome: "retire_strategy", actor: "owner", reason: "loser", now: NOW,
    });
    expect(out).toEqual({ ok: true });
    expect(await s.policy.isGatedOff("alpha")).toBe(true);
    expect((await s.promotion.rollback("owner", "chl-1", { actor: "owner", now: NOW })).ok).toBe(true);
    expect(await s.policy.hasGateRow("alpha")).toBe(false);
  });

  it("keep-champion records and resolves in one batch", async () => {
    const s = setup();
    await seedEvaluated(s);
    const out = await s.promotion.resolveOutcome("owner", "chl-1", {
      outcome: "keep_champion", actor: "owner", reason: "no edge", now: NOW,
    });
    expect(out).toEqual({ ok: true });
    expect((await s.challengers.getChallenger("owner", "chl-1"))?.status).toBe("kept_champion");
    expect(await s.weights.getWeights()).toEqual({});
  });

  it("a sabotaged leg rolls back the whole batch", async () => {
    const s = setup();
    await seedEvaluated(s);
    // Version-record id collision mid-batch: pre-seed the id the
    // first weight leg will mint (version 2 for alpha/bull).
    s.fake.sqlite.prepare(
      `INSERT INTO mas_strategy_weight_versions
       (id, version, strategy, regime, before_weight, after_weight, evaluated, actor, rationale, created_at)
       VALUES ('wv-2-alpha-bull', 1, 'alpha', 'bull', NULL, 1, 0, 'x', 'x', ?)`,
    ).run(NOW.toISOString());
    await expect(
      s.promotion.promote("owner", "chl-1", { actor: "owner", now: NOW }),
    ).rejects.toThrow();
    expect(await s.weights.getWeights()).toEqual({});
    expect((await s.challengers.getChallenger("owner", "chl-1"))?.status).toBe("evaluated");
    expect(await s.challengers.listPromotionRecords("owner", "chl-1")).toHaveLength(0);
  });

  it("policy cap/gate writes upsert instead of throwing on the second write", async () => {
    const s = setup();
    await s.policy.setCap("alpha", 1.2, NOW);
    await s.policy.setCap("alpha", 1.4, NOW);
    expect(await s.policy.getCap("alpha")).toBe(1.4);
    await s.policy.setGate("alpha", true, NOW);
    await s.policy.setGate("alpha", false, NOW);
    expect(await s.policy.isGatedOff("alpha")).toBe(false);
    expect(await s.policy.hasGateRow("alpha")).toBe(true);
  });
});
