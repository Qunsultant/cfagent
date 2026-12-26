/**
 * Portfolio risk report types — leaf home so concentration
 * analysis consumes the report shape without importing the
 * aggregator module (which reaches broker/beta services and
 * cycles back through the recommendation graph).
 */
import type { BetaSource } from "./betaService";

export interface PositionRiskRow {
  symbol: string;
  kind: "equity" | "option";
  signedQuantity: number;
  /** Delta expressed in shares of the underlying (signed). */
  deltaShares: number | null;
  deltaDollars: number | null;
  betaWeightedDeltaDollars: number | null;
  /** Beta-weighted delta expressed as an equivalent SPY share count. */
  betaWeightedSpyShares: number | null;
  /** Change in delta (shares) per $1 move in the underlying. */
  gammaSharesPerDollar: number | null;
  thetaDollarsPerDay: number | null;
  /** P&L change per +0.01 (one vol point) move in implied volatility. */
  vegaDollarsPerVolPoint: number | null;
  /** P&L change per +1% move in interest rates (the panels' "/1%" convention). */
  rhoDollarsPerRatePoint: number | null;
  beta: number | null;
  betaSource: BetaSource;
  /** Standalone defined max loss in dollars; null when not defined (see undefinedRiskPositions). */
  definedMaxLoss: number | null;
}

export interface PortfolioRiskTotals {
  deltaShares: number;
  deltaDollars: number;
  /** Null when no position in the book has a known beta. */
  betaWeightedDeltaDollars: number | null;
  betaWeightedSpyShares: number | null;
  gammaSharesPerDollar: number;
  thetaDollarsPerDay: number;
  vegaDollarsPerVolPoint: number;
  rhoDollarsPerRatePoint: number;
  /** Sum over positions whose standalone max loss is defined. */
  definedMaxLoss: number;
  definedMaxLossPctOfNav: number | null;
  /** Positions whose beta is known / total positions contributing delta,
   *  split by provenance: computed live, or unavailable (excluded from
   *  beta-weighted totals, never assumed). */
  betaCoverage: { covered: number; total: number; computedLive: number; unavailable: number };
}

export interface PortfolioRiskReport {
  asOf: string;
  nav: number;
  spyPrice: number | null;
  totals: PortfolioRiskTotals;
  rows: PositionRiskRow[];
  /** Positions that contributed nothing, with the reason. */
  excluded: Array<{ symbol: string; reason: string }>;
  /** Positions that contributed partially (e.g. raw delta yes, beta-weighted no). */
  partial: Array<{ symbol: string; reason: string }>;
  /** Symbols with undefined standalone max risk (short options, short equity). */
  undefinedRiskPositions: string[];
}
