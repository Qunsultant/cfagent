// @vitest-environment node
/**
 * #7530 DO-exit — strategy-cluster consumers on D1: champion/
 * challenger, weights v2, policy state, adaptation audit and
 * reselection all serve from AGENT_DB (env-first, async), and an
 * unbound AGENT_DB fails closed (kill switch reads halted).
 */
import { describe, expect, it } from "vitest";
import { FakeD1Database } from "./helpers/fakeD1";
import {
  createChallenger,
  getChallenger,
  listChallengers,
  promoteChallenger,
  recordChallengerApproval,
  rollbackChallengerPromotion,
} from "../src/services/championChallenger";
import {
  applyWeightsV2Targets,
  getStrategyWeightsV2ForRegime,
} from "../src/services/strategyWeightsV2";
import {
  getStrategyWeightCap,
  isStrategyGatedOff,
  setStrategyGate,
  setStrategyWeightCap,
} from "../src/services/strategyPolicyState";
import {
  isAdaptationHalted,
  listAdaptationAudit,
  recordAdaptation,
} from "../src/services/adaptationAudit";
import {
  listReselectionProposals,
  recordReselectionProposal,
  reselectStrategyBank,
} from "../src/services/strategyBankReselection";
import { createD1StrategyClusterPorts   } from "@supra/res/data/ports/createStrategyClusterPorts";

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
    CREATE TABLE mas_strategy_bank_proposals (id TEXT PRIMARY KEY, user_login TEXT NOT NULL,
      regime TEXT NOT NULL, proposal_json TEXT NOT NULL, created_at TEXT NOT NULL);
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
  return { fake, env: { AGENT_DB: fake as unknown as D1Database } };
}

describe("strategy-cluster D1 consumers (#7530)", () => {
  it("fails closed without AGENT_DB", async () => {
    await expect(listChallengers({}, "owner")).rejects.toThrow();
    await expect(getStrategyWeightsV2ForRegime({}, "bull")).rejects.toThrow();
    await expect(getStrategyWeightCap({}, "alpha")).rejects.toThrow();
    await expect(listReselectionProposals({}, "owner")).rejects.toThrow();
    expect(() => createD1StrategyClusterPorts({})).toThrow();
    // Kill switch: unreadable = halted, never silently open.
    expect(await isAdaptationHalted({})).toBe(true);
  });

  it("weights/policy/audit/reselection round-trip on D1", async () => {
    const { env } = setup();
    const applied = await applyWeightsV2Targets(
      env,
      [{ strategy: "alpha", regime: "bull", weight: 1.5 }],
      { actor: "owner", rationale: "test", now: NOW },
    );
    expect(applied.applied).toHaveLength(1);
    expect(await getStrategyWeightsV2ForRegime(env, "bull")).toEqual({ alpha: 1.5 });

    await setStrategyWeightCap(env, "alpha", 1.2, NOW);
    await setStrategyWeightCap(env, "alpha", 1.4, NOW);
    expect(await getStrategyWeightCap(env, "alpha")).toBe(1.4);
    await setStrategyGate(env, "alpha", true, NOW);
    expect(await isStrategyGatedOff(env, "alpha")).toBe(true);

    await recordAdaptation(env, {
      actor: "owner", subject: "s", parameter: "p",
      before: "0", after: "1", delta: 1, rationale: "r", dataWindow: "w",
    }, NOW);
    expect(await listAdaptationAudit(env, "s")).toHaveLength(1);
    expect(await listAdaptationAudit(env)).toHaveLength(2); // + weights apply

    const proposal = reselectStrategyBank({
      regime: "bull", now: NOW, overallWinRate: 0.5, evidence: [],
    });
    const id = await recordReselectionProposal(env, "owner", proposal);
    const listed = await listReselectionProposals(env, "owner");
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe(id);
  });

  it("challenger create/approve/promote/rollback through the service", async () => {
    const { fake, env } = setup();
    const created = await createChallenger(env, "owner", {
      kind: "weights", title: "t", regime: "bull",
      spec: { weights: { alpha: 1.5 } },
      criteria: { minHoldoutEdge: 0.01, minEvaluated: 5 },
      evalSetVersion: "v1", createdBy: "research-agent", now: NOW,
    });
    expect((await getChallenger(env, "owner", created.id))?.status).toBe("proposed");
    // Seed the evaluated/pass state the frozen-set evaluation writes.
    fake.sqlite.prepare(
      `UPDATE mas_challengers SET status = 'evaluated', evaluation_json = ? WHERE id = ?`,
    ).run(JSON.stringify({
      datasetVersion: "v1", evaluatedAt: NOW.toISOString(),
      selection: { championScore: 0, challengerScore: 0, evaluated: 10 },
      holdout: { championScore: 0, challengerScore: 1, evaluated: 10 },
      verdict: "pass", criteria: { minHoldoutEdge: 0.01, minEvaluated: 5 },
    }), created.id);
    expect(await recordChallengerApproval(env, "owner", created.id, {
      approver: "owner", decision: "approved", now: NOW,
    })).toEqual({ ok: true });
    expect(await promoteChallenger(env, "owner", created.id, {
      actor: "owner", now: NOW,
    })).toEqual({ ok: true });
    expect(await getStrategyWeightsV2ForRegime(env, "bull")).toEqual({ alpha: 1.5 });
    expect(await rollbackChallengerPromotion(env, "owner", created.id, {
      actor: "owner", now: NOW,
    })).toEqual({ ok: true });
    expect(await getStrategyWeightsV2ForRegime(env, "bull")).toEqual({});
    expect((await listChallengers(env, "owner"))[0].status).toBe("rolled_back");
  });
});
