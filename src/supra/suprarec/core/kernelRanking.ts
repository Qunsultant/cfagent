/** Kernel candidate + ranking policy contract — leaf module. */
import type { ResearchLeg, StructureEconomics } from "../../../services/researchEconomics";
import type { ChainProvenance, IdeaStatus } from "../../../services/researchTypes";

export type KernelRiskProfile = "conservative" | "balanced" | "aggressive";

export interface WrappedEngineCandidate {
  id?: string;
  score: number;
  netDebit: number;
  legs: unknown[];
  targetRewardRisk?: unknown;
}

export interface RankedEngineCandidate {
  candidate: { id: string };
  compositeScore: number;
}

export type KernelProvenance = "llm" | "quant" | "composed";

export interface KernelCandidate {
  id: string;
  symbol: string;
  structure: string;
  label: string;
  legs: ResearchLeg[];
  economics: StructureEconomics | null;
  status: IdeaStatus;
  provenance: KernelProvenance;
  chainProvenance: ChainProvenance;
  definedRisk: boolean;
  marginEstimate: number | null;
  assignmentRisk: boolean;
  gateReasons: string[];
  limitations: string[];
  rationale: string;
  builderId: string;
  model?: string;
  temperature?: number;
  scenario?: {
    worstPnlTotal: number;
    meanPnlTotal: number;
    bestPnlTotal: number;
    withinConstraints: boolean;
  };
  engineScore?: number;
  /** The wrapped source candidate (engine / discovery / fit), for route-shape mapping. */
  source?: unknown;
  /** Builder-asserted falsification evidence; absent ⇒ falsify demotes. */
  falsificationEvidence?: string;
  /** Rank-stage outputs. */
  score?: number;
  rank?: number;
  /** Strategy→Names fit score (PerNameBestFit orders on this). */
  fitScore?: number;
}

/** Severity order: qualified 0 < watchlist 1 < unverified 2 < rejected 3. */
export const STATUS_TIERS: Record<IdeaStatus, number> = {
  qualified: 0,
  watchlist: 1,
  unverified: 2,
  rejected: 3,
};

export function tierOf(status: IdeaStatus): number {
  return STATUS_TIERS[status] ?? 2;
}

export function isWrappedEngineCandidate<T extends WrappedEngineCandidate = WrappedEngineCandidate>(
  source: unknown,
): source is T {
  if (!source || typeof source !== "object") return false;
  const s = source as Record<string, unknown>;
  return typeof s.score === "number" && typeof s.netDebit === "number" && Array.isArray(s.legs);
}

export interface RankingContext {
  request?: unknown;
  riskProfile?: KernelRiskProfile;
}

export interface RankingPolicy {
  id: string;
  rank(candidates: KernelCandidate[], ctx: RankingContext): KernelCandidate[];
}

/**
 * RiskProfileComposite: wraps RecommendationAgent.rank over wrapped
 * StrategyCandidates (injected rank function). Candidates without a
 * wrapped engine candidate fall back to engineScore / status ordering
 * and never crash the run; a failing rank function falls back too.
 */
export class RiskProfileComposite<
  C extends WrappedEngineCandidate = WrappedEngineCandidate,
  R extends RankedEngineCandidate = RankedEngineCandidate,
> implements RankingPolicy {
  readonly id = "risk-profile-composite";
  constructor(
    private readonly opts: {
      rankFn?: (
        candidates: C[],
        request: { maxPlannedLoss: number; minRewardRisk: number },
        profile: KernelRiskProfile,
      ) => R[];
    } = {},
  ) {}

  rank(candidates: KernelCandidate[], ctx: RankingContext): KernelCandidate[] {
    const request = ctx.request as
      { maxPlannedLoss?: unknown; minRewardRisk?: unknown } | undefined;
    const profile = ctx.riskProfile ?? "balanced";
    const composites = new Map<string, number>();
    const wrapped = candidates.filter((c) => isWrappedEngineCandidate(c.source));
    if (
      this.opts.rankFn &&
      typeof request?.maxPlannedLoss === "number" &&
      typeof request?.minRewardRisk === "number" &&
      wrapped.every(
        (c) => typeof (c.source as WrappedEngineCandidate).targetRewardRisk === "number",
      )
    ) {
      try {
        for (const r of this.opts.rankFn(
          wrapped.map((c) => c.source as C),
          {
            maxPlannedLoss: request.maxPlannedLoss as number,
            minRewardRisk: request.minRewardRisk as number,
          },
          profile,
        )) {
          composites.set(r.candidate.id, r.compositeScore);
        }
      } catch {
        composites.clear();
      }
    }
    const sorted = [...candidates].sort((a, b) => {
      const sa = composites.get(a.id) ?? a.engineScore ?? 0;
      const sb = composites.get(b.id) ?? b.engineScore ?? 0;
      return sb - sa || tierOf(a.status) - tierOf(b.status) || a.id.localeCompare(b.id);
    });
    return sorted.map((c, i) => ({
      ...c,
      score: composites.get(c.id) ?? c.engineScore ?? 0,
      rank: i + 1,
    }));
  }
}

export interface LlmContractDetail {
  symbol: string;
  expiration: string;
  contract: {
    optionType: "CALL" | "PUT";
    strikePrice: number;
    symbol: string;
    bid: number;
    ask: number;
    impliedVolatility?: number;
    volume?: number;
    openInterest?: number;
  };
}

export interface LlmGeneratorResponse {
  model?: string;
  answer: string;
  contractSymbols?: string[];
  contractDetails?: LlmContractDetail[];
}

/** Structural engine-candidate contract (trading candidate satisfies it). */
export interface KernelStrategyLeg {
  symbol: string;
  optionType: "CALL" | "PUT" | "STOCK";
  side: "BUY" | "SELL";
  quantity: number;
  strike: number;
  expirationDate: string;
  daysToExpiration?: number;
  entryPrice: number;
  bid: number;
  ask: number;
  impliedVolatility: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  openInterest: number;
  volume: number;
  spreadPct: number;
  quoteTimestamp: string;
  quoteAgeSeconds?: number;
  quoteFreshness: "FRESH" | "STALE" | "UNKNOWN";
  multiplier: number;
}

export interface KernelStrategyCandidate extends WrappedEngineCandidate {
  id: string;
  rank: number;
  type: string;
  label: string;
  symbol: string;
  underlyingPrice: number;
  expirationDate: string;
  dataFreshness: "FRESH" | "STALE" | "UNKNOWN";
  legs: KernelStrategyLeg[];
  estimatedFees: number;
  maxProfit: number | null;
  maxProfitUnbounded: boolean;
  maxLoss: number;
  breakevens: number[];
  targetPnl: number;
  targetRewardRisk: number;
  modelImpliedProbabilityOfProfit: number;
  netGreeks: { delta: number; gamma: number; theta: number; vega: number };
  liquidityScore: number;
  scoreBreakdown: {
    thesisAlignment: number;
    targetRewardRisk: number;
    liquidity: number;
    volatilityAlignment: number;
    thetaBurden: number;
    freshness: number;
    popAlignment: number;
    cushion: number;
    capitalEfficiency: number;
    weights: Record<
      | "thesisAlignment"
      | "targetRewardRisk"
      | "liquidity"
      | "volatilityAlignment"
      | "thetaBurden"
      | "freshness"
      | "popAlignment"
      | "cushion"
      | "capitalEfficiency",
      number
    >;
  };
  payoffCurve: Array<{ underlyingPrice: number; pnl: number }>;
  scenarios: Array<{
    underlyingPrice: number;
    daysToExpiry: number;
    ivChangePct: number;
    pnl: number;
  }>;
  explanations: string[];
  warnings: string[];
  assumptions: string[];
}

export interface KernelStrategyRequest {
  symbol: string;
  thesis: "bullish" | "bearish" | "range_bound" | "large_move";
  targetPrice: number;
  targetDate: string;
  expectedIvDirection: "rise" | "unchanged" | "fall";
  maxPlannedLoss: number;
  minRewardRisk: number;
  minDte?: number;
  maxDte?: number;
  candidateLimit?: number;
  allowedStrategies: string[];
}

export interface KernelRankedStrategy {
  candidate: KernelStrategyCandidate;
  rank: number;
  compositeScore: number;
  components: {
    engineScore: number;
    probability: number;
    rewardRisk: number;
    capitalSafety: number;
    liquidity: number;
  };
}

export interface KernelBestTradePick {
  status: "recommended" | "research_only" | "no_trade";
  riskProfile: KernelRiskProfile;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  best?: KernelRankedStrategy;
  alternatives: KernelRankedStrategy[];
  tradePlan?: Array<{
    action: "BUY" | "SELL";
    quantity: number;
    contract: string;
    optionType: "CALL" | "PUT" | "STOCK";
    strike: number;
    expiration: string;
    limitPrice: number;
  }>;
  rationale: string[];
  blockers: string[];
  humanApprovalRequired: true;
  disclaimer: string;
}

export interface KernelStrategyScreenFilter {
  strategyTypes?: string[];
  minProbabilityOfProfit?: number;
  maxNetDebit?: number;
  minNetCredit?: number;
  minTargetPnl?: number;
  minMaxProfit?: number;
  minRewardRisk?: number;
  maxProfitGreaterThanMaxLoss?: boolean;
  maxBreakevenDistancePct?: number;
  maxLegs?: number;
  requireFresh?: boolean;
}

export interface KernelRawOptionsIdeasResponse {
  model: string;
  answer: string;
  contractSymbols: string[];
  contractWarnings: string[];
  contractDetails: Array<{
    symbol: string;
    expiration: string;
    contract: {
      optionType: "CALL" | "PUT";
      strikePrice: number;
      symbol: string;
      bid: number;
      ask: number;
      lastPrice?: number;
      impliedVolatility?: number;
      volume?: number;
      openInterest?: number;
    };
  }>;
}

export interface PanelFetchBand {
  minDte: number;
  maxDte: number;
  maxExpirations: number;
}
