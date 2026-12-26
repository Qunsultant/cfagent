/**
 * Saga trade contract types (leaf): caller-supplied intent and
 * risk limits shared by the trade leg, risk stage, and options
 * pipeline request without importing either implementation.
 */

/** Caller-supplied risk limits for the trade intent (entry-optional). */
export interface SagaRiskLimits {
  maxPlannedLoss: number;
  minRewardRisk: number;
}

/** Trade intent, caller-supplied like screenerCommand. The saga never invents what to trade. */
export interface SagaTradeIntent {
  kind: "stock" | "options";
  symbol: string;
  action: "buy" | "sell";
  quantity: number;
  orderType?: string;
  limitPrice?: number;
  stopPrice?: number;
  optionLegs?: Array<Record<string, unknown>>;
  strategyNetDebit?: number;
  provider?: string;
  /** Issue #3000: caller-supplied risk limits for the risk stage (optional). */
  riskLimits?: SagaRiskLimits;
}
