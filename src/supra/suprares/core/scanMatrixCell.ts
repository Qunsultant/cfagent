/** Scan matrix cell contract — leaf type module. */
export interface ScanMatrixCellBest {
  candidateId: string;
  label: string;
  compositeScore: number;
  score: number;
  expirationDate: string;
  legs: Array<{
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
  }>;
  netDebit: number;
  maxLoss: number;
  maxProfit: number | null;
  maxProfitUnbounded: boolean;
  targetRewardRisk: number;
  probabilityOfProfit: number;
}
