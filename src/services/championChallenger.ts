/**
 * Issue #1140 (epic #1096 Phase 5) — the champion/challenger
 * promotion gate: how a Phase 3 re-selection proposal
 * (proposal_only_not_promoted) — or any weights / ranking /
 * active-set change — earns promotion, and how it is reversed.
 *
 * The gate has THREE locks, and all three must open:
 *  1. FROZEN-SET EVIDENCE. The challenger is scored against the
 *     champion walk-forward on a frozen, versioned evaluation
 *     dataset (#583 mechanism; v2 sets ship with this issue). The
 *     HOLDOUT fold decides — selection-fold scores are reported for
 *     context and can never promote anything.
 *  2. FROZEN CRITERIA. The acceptance criteria are written at
 *     challenger creation and are immutable thereafter: a candidate
 *     may never edit its own acceptance criteria (mission.md rule).
 *     There is no update path for them — reviseChallengerCriteria
 *     exists only to refuse, on the record.
 *  3. AUTHORIZED APPROVAL. Promotion requires an approval record
 *     from a human/owner actor who is neither the challenger's
 *     creator nor any system/nightly actor. The nightly re-selection
 *     can create challengers; it can NEVER approve or promote them.
 *     The promoter must be the approver of record.
 *
 * Valid outcomes beyond promotion: keep-champion (the evidence did
 * not earn the change; nothing moves) and retire-strategy (gate a
 * persistent loser off through strategyPolicyState). Every state
 * change is applied through the #755 adaptation seam (audited;
 * kill switch halts promotion), snapshots its prior state, and is
 * reversible with exact restore (#760 semantics — including "the
 * row did not exist"). Evaluation is deterministic over the frozen
 * set (runResearchEvaluation, #583/#340 idiom) — no model call
 * decides a promotion.
 *
 * #7530 DO-exit: the promotion transition — promote / resolve /
 * rollback — is ONE guarded D1 batch (D1ChallengerPromotion,
 * challengerPromotionD1): claim + apply legs + adaptation audit +
 * promotion record commit atomically or not at all, with the
 * same refusal set and order as the legacy gate. Challenger CRUD
 * runs on the D1 challenger store (SupraRes adapters barrel)
 * over AGENT_DB; unbound AGENT_DB fails closed — there is no DO
 * leg and no sequential fallback.
 */

import { loadEvaluationDataset } from "./researchEvaluationDatasets";
import {
  runResearchEvaluation,
  type QuoteSnapshot,
  type StoredIdeaRecord,
} from "./researchPipeline";
import { RESEARCH_CONFIG_DEFAULTS } from "./researchConfig";
import type { WeightsV2Regime } from "./strategyWeightsV2";
import { D1ChallengerStore } from "../supra/suprares/adapters";
import {
  CHALLENGER_SYSTEM_ACTORS,
  D1ChallengerPromotion,
} from "../supra/suprares/core/challengerPromotionD1";
// Direct file, not the core barrel: the barrel also re-exports the
// screener service/doors, whose import graph cycles back here
// (verified: optionsProviderContext undefined at load).
import {
  requireAgentDb,
  type StrategyClusterEnv,
} from "../data/createStrategyClusterPorts";

export type { StrategyClusterEnv };

export type {
  ActiveStrategySet,
  Challenger,
  ChallengerApprovalRecord,
  ChallengerCriteria,
  ChallengerEvaluation,
  ChallengerKind,
  ChallengerSpec,
  ChallengerStatus,
  FoldScore,
} from "../data/challengerPorts";
import type {
  ActiveStrategySet,
  Challenger,
  ChallengerApprovalRecord,
  ChallengerCriteria,
  ChallengerEvaluation,
  ChallengerKind,
  ChallengerSpec,
  ChallengerStatus,
} from "../data/challengerPorts";

function challengerStore(env: StrategyClusterEnv): D1ChallengerStore {
  return new D1ChallengerStore(requireAgentDb(env, "challenger"));
}

function promotion(env: StrategyClusterEnv): D1ChallengerPromotion {
  return new D1ChallengerPromotion(requireAgentDb(env, "challenger"));
}

/** Actors that run the autonomous loop. They may CREATE challengers;
 *  they may never APPROVE or PROMOTE them. */
export const SYSTEM_ACTORS = CHALLENGER_SYSTEM_ACTORS;

/* ------------------------------------------------------------------ */
/* Stores (D1 challenger store — #7530)                                */
/* ------------------------------------------------------------------ */

export async function ensureChallengerTables(
  env: StrategyClusterEnv,
): Promise<void> {
  await challengerStore(env).ensureSchema(); // D1 schema pre-deploy (#7530)
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function getChallenger(
  env: StrategyClusterEnv,
  userLogin: string,
  id: string,
): Promise<Challenger | null> {
  await ensureChallengerTables(env);
  return challengerStore(env).getChallenger(userLogin, id);
}

/**
 * Consolidation #1257: the hub Review inbox lists challengers (the
 * /adaptation/candidates read path after the challenger re-point).
 * Tenant-scoped, newest first.
 */
export async function listChallengers(
  env: StrategyClusterEnv,
  userLogin: string,
): Promise<Challenger[]> {
  await ensureChallengerTables(env);
  return challengerStore(env).listChallengers(userLogin);
}

async function setChallengerStatus(
  env: StrategyClusterEnv,
  challenger: Challenger,
  status: ChallengerStatus,
  evaluation: ChallengerEvaluation | null | undefined,
  now: Date,
): Promise<void> {
  await challengerStore(env).setChallengerStatus(
    challenger,
    status,
    evaluation,
    now,
  );
}

/**
 * Create a challenger. The eval set must exist (frozen sets are
 * versioned fixtures — an unknown version throws, loudly, via the
 * #583 loader). Criteria are stored once, here, and never updated.
 */
export async function createChallenger(
  env: StrategyClusterEnv,
  userLogin: string,
  input: {
    kind: ChallengerKind;
    title: string;
    regime?: WeightsV2Regime | null;
    spec: ChallengerSpec;
    criteria: ChallengerCriteria;
    evalSetVersion: string;
    sourceProposalId?: string | null;
    createdBy: string;
    now?: Date;
  }
): Promise<Challenger> {
  await ensureChallengerTables(env);
  loadEvaluationDataset(input.evalSetVersion); // throws on unknown/frozen-missing
  const now = input.now ?? new Date();
  const challenger: Challenger = {
    id: newId("chl"),
    userLogin,
    kind: input.kind,
    title: input.title,
    regime: input.regime ?? null,
    spec: input.spec,
    criteria: input.criteria,
    evalSetVersion: input.evalSetVersion,
    sourceProposalId: input.sourceProposalId ?? null,
    createdBy: input.createdBy,
    status: "proposed",
    evaluation: null,
    createdAt: now.toISOString(),
  };
  await challengerStore(env).insertChallenger(challenger);
  return challenger;
}

/**
 * The mission.md rule, as an explicit refusal: acceptance criteria
 * are frozen at creation. A candidate (or anyone) attempting to
 * revise them after seeing evaluation results is rejected, and the
 * stored criteria are returned unchanged by getChallenger.
 */
export function reviseChallengerCriteria(
  _env: StrategyClusterEnv,
  _userLogin: string,
  _challengerId: string,
  _criteria: ChallengerCriteria
): { ok: false; reason: string } {
  return {
    ok: false,
    reason:
      "Acceptance criteria are frozen at challenger creation (mission.md): " +
      "a candidate may never edit its own acceptance criteria. File a new challenger instead.",
  };
}

/* ------------------------------------------------------------------ */
/* Approvals                                                           */
/* ------------------------------------------------------------------ */

export async function recordChallengerApproval(
  env: StrategyClusterEnv,
  userLogin: string,
  challengerId: string,
  input: { approver: string; decision: "approved" | "rejected"; now?: Date }
): Promise<{ ok: boolean; reason?: string }> {
  await ensureChallengerTables(env);
  const challenger = await getChallenger(env, userLogin, challengerId);
  if (!challenger) return { ok: false, reason: "challenger not found for this tenant" };
  if (input.decision === "approved") {
    if (input.approver === challenger.createdBy) {
      return {
        ok: false,
        reason: "self-approval is prohibited: the approver must be distinct from the challenger's creator",
      };
    }
    if ((SYSTEM_ACTORS as readonly string[]).includes(input.approver)) {
      return {
        ok: false,
        reason: "system/nightly actors cannot approve promotions; an authorized human/owner approval record is required",
      };
    }
  }
  const now = input.now ?? new Date();
  await challengerStore(env).insertApproval({
    id: newId("apr"),
    challengerId,
    userLogin,
    approver: input.approver,
    decision: input.decision,
    createdAt: now.toISOString(),
  });
  return { ok: true };
}

/**
 * Consolidation #1257: the hub Review inbox's approval read path
 * (the /adaptation/candidates/approvals read path after the
 * challenger re-point). Tenant-scoped, oldest first. Note there is
 * no pending state: recording an approval IS the decision (the old
 * #759 request-then-decide two-step is retired with the panel
 * rework).
 */
export async function listChallengerApprovals(
  env: StrategyClusterEnv,
  userLogin: string,
  challengerId: string,
): Promise<ChallengerApprovalRecord[]> {
  await ensureChallengerTables(env);
  return challengerStore(env).listApprovals(userLogin, challengerId);
}

/* ------------------------------------------------------------------ */
/* Frozen-set evaluation (walk-forward; holdout decides)               */
/* ------------------------------------------------------------------ */

export interface ScoringSpec {
  weights: Record<string, number>;
  activeStrategies: string[] | null;
}

interface ScoredIdea {
  structure: string;
  r: number | null;
}

function scoreFold(cases: Array<{ scored: ScoredIdea[] }>, spec: ScoringSpec): { score: number | null; evaluated: number } {
  let wSum = 0;
  let wR = 0;
  let evaluated = 0;
  for (const c of cases) {
    for (const s of c.scored) {
      if (s.r === null) continue;
      if (spec.activeStrategies && !spec.activeStrategies.includes(s.structure)) continue;
      const w = spec.weights[s.structure] ?? 1;
      wSum += w;
      wR += w * s.r;
      evaluated++;
    }
  }
  return { score: wSum > 0 ? wR / wSum : null, evaluated };
}

export async function evaluateChallenger(
  env: StrategyClusterEnv,
  userLogin: string,
  challengerId: string,
  input: {
    championSpec: ScoringSpec;
    challengerSpec: ScoringSpec;
    now?: Date;
  }
): Promise<ChallengerEvaluation> {
  await ensureChallengerTables(env);
  const challenger = await getChallenger(env, userLogin, challengerId);
  if (!challenger) throw new Error(`challenger ${challengerId} not found for this tenant`);
  const now = input.now ?? new Date();
  const ds = loadEvaluationDataset(challenger.evalSetVersion);

  // Walk-forward order: by the ideas' recorded creation time.
  const cases = [...ds.cases].sort((a, b) => {
    const ka = a.ideas[0]?.createdAt ?? a.caseId;
    const kb = b.ideas[0]?.createdAt ?? b.caseId;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });

  const scoredCases: Array<{ scored: ScoredIdea[] }> = [];
  for (const c of cases) {
    const provider = {
      getQuote: async (symbol: string): Promise<QuoteSnapshot | null> => {
        const price = c.followUp[symbol];
        if (typeof price !== "number") return null;
        return {
          symbol,
          price,
          timestamp: now.getTime(),
          quoteStatus: "live",
          source: "frozen-eval-set",
        } as QuoteSnapshot;
      },
    };
    const evaluation = await runResearchEvaluation(
      { provider } as any,
      c.ideas as StoredIdeaRecord[],
      c.runId,
      RESEARCH_CONFIG_DEFAULTS,
      now.getTime()
    );
    const byKey = new Map(
      evaluation.ideas.map((e) => [`${e.symbol}|${e.structure}`, e])
    );
    scoredCases.push({
      scored: c.ideas.map((idea) => {
        const ev = byKey.get(`${idea.symbol}|${idea.structure}`);
        const pnl = ev?.pnlEstimatePerUnit ?? null;
        const maxLoss = (idea.economics as any)?.maxLoss;
        return {
          structure: idea.structure,
          r:
            pnl !== null && typeof maxLoss === "number" && maxLoss > 0
              ? pnl / maxLoss
              : null,
        };
      }),
    });
  }

  const holdoutCount = Math.max(1, Math.ceil(scoredCases.length / 2));
  const selectionCases = scoredCases.slice(0, scoredCases.length - holdoutCount);
  const holdoutCases = scoredCases.slice(scoredCases.length - holdoutCount);

  const selChamp = scoreFold(selectionCases, input.championSpec);
  const selChal = scoreFold(selectionCases, input.challengerSpec);
  const holdChamp = scoreFold(holdoutCases, input.championSpec);
  const holdChal = scoreFold(holdoutCases, input.challengerSpec);

  const edge =
    holdChamp.score !== null && holdChal.score !== null
      ? holdChal.score - holdChamp.score
      : null;
  const verdict: "pass" | "fail" =
    edge !== null &&
    holdChal.evaluated >= challenger.criteria.minEvaluated &&
    edge >= challenger.criteria.minHoldoutEdge
      ? "pass"
      : "fail";

  const evaluation: ChallengerEvaluation = {
    datasetVersion: challenger.evalSetVersion,
    evaluatedAt: now.toISOString(),
    selection: {
      championScore: selChamp.score,
      challengerScore: selChal.score,
      evaluated: selChal.evaluated,
    },
    holdout: {
      championScore: holdChamp.score,
      challengerScore: holdChal.score,
      evaluated: holdChal.evaluated,
    },
    verdict,
    criteria: challenger.criteria,
  };
  await setChallengerStatus(env, challenger, "evaluated", evaluation, now);
  return evaluation;
}

/* ------------------------------------------------------------------ */
/* Promotion records + active set                                      */
/* ------------------------------------------------------------------ */

export async function listPromotionRecords(
  env: StrategyClusterEnv,
  userLogin: string,
  challengerId: string,
): Promise<Array<{ action: string; prior: any; applied: any; actor: string; reason: string | null }>> {
  await ensureChallengerTables(env);
  return challengerStore(env).listPromotionRecords(userLogin, challengerId);
}

export async function getActiveStrategySet(
  env: StrategyClusterEnv,
  userLogin: string,
): Promise<ActiveStrategySet | null> {
  await ensureChallengerTables(env);
  return challengerStore(env).getActiveStrategySet(userLogin);
}

/* ------------------------------------------------------------------ */
/* Promotion / outcomes / rollback — one guarded D1 batch each         */
/* (D1ChallengerPromotion; same refusal set and order as the legacy    */
/* gate, no DO leg, no sequential fallback)                            */
/* ------------------------------------------------------------------ */

export async function promoteChallenger(
  env: StrategyClusterEnv,
  userLogin: string,
  challengerId: string,
  input: { actor: string; now?: Date },
): Promise<{ ok: boolean; reason?: string }> {
  await ensureChallengerTables(env);
  return promotion(env).promote(userLogin, challengerId, input);
}

export async function resolveChallengerOutcome(
  env: StrategyClusterEnv,
  userLogin: string,
  challengerId: string,
  input: {
    outcome: "keep_champion" | "retire_strategy";
    actor: string;
    reason: string;
    now?: Date;
  },
): Promise<{ ok: boolean; reason?: string }> {
  await ensureChallengerTables(env);
  return promotion(env).resolveOutcome(userLogin, challengerId, input);
}

export async function rollbackChallengerPromotion(
  env: StrategyClusterEnv,
  userLogin: string,
  challengerId: string,
  input: { actor: string; now?: Date },
): Promise<{ ok: boolean; reason?: string }> {
  await ensureChallengerTables(env);
  return promotion(env).rollback(userLogin, challengerId, input);
}
