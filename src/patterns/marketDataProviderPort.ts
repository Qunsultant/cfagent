/**
 * GoF Strategy Pattern: Market Data Provider Strategy contract for
 * market-data research & quoting. Implemented by
 * YahooFinanceProvider, AlpacaMarketDataProvider, and
 * HybridMarketDataProvider.
 *
 * Leaf contract home: research consumers read the provider seam
 * without importing the full pattern-interfaces graph.
 */
import type {
  AlpacaMarketSnapshot,
  Env,
  MarketDataResearchCompanyFundamentals,
  MarketDataResearchHistoricalBar,
  MarketDataResearchQuote,
} from "../types";

export interface IMarketDataProvider {
  readonly providerId: "yfinance" | "alpaca" | "hybrid";
  readonly name: string;
  isConfigured(env?: Env): boolean;
  getQuote(symbol: string): Promise<MarketDataResearchQuote>;
  getFundamentals(symbol: string): Promise<MarketDataResearchCompanyFundamentals>;
  getHistoricalBars(
    symbol: string,
    timeframe?: string,
    limit?: number,
  ): Promise<MarketDataResearchHistoricalBar[]>;
  getMarketSnapshot?(symbol: string): Promise<AlpacaMarketSnapshot>;
}
