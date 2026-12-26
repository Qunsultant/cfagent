/**
 * E*TRADE service port (leaf contract): the surface portfolio,
 * shard, screener, NLQ-execution, and data-provider consumers need
 * from the E*TRADE service, without importing the service
 * implementation graph. The concrete ETradeService
 * (services/etrade) satisfies this shape; composition roots
 * inject the factory below, and consumers fail closed by name
 * when it is absent.
 */
import type {
  Env,
  ETradeAccount,
  ETradeBrokerStatus,
  ETradeOptionChain,
  ETradeOptionExpireDate,
  ETradeOrderDraft,
  ETradeOrderExecutionResult,
  ETradePosition,
  ETradeQuote,
  ETradeWatchlist,
  SaveWatchlistResult,
  StockScreenResult,
  StockScreenerFilter,
} from "../types";
import type { QuoteScopedModes } from "../config/quoteModes";
import type { ETradeRestClient } from "../trading/etrade/client";
import type { OrderPreviewParams } from "../trading/interfaces";

export interface ETradeServicePort {
  readonly client: ETradeRestClient;
  fetchPortfolioRemote(
    accountKey?: string,
    includeBalance?: boolean,
    sessionId?: string,
  ): Promise<{ account: ETradeAccount; positions: ETradePosition[] }>;
  getOptionChains(
    params: {
      symbol: string;
      expiryYear?: number;
      expiryMonth?: number;
      expiryDay?: number;
      strikePrice?: number;
      noOfStrikes?: number;
      includeWeekly?: boolean;
      chainType?: "CALL" | "PUT" | "CALLPUT";
    },
    requestBudget?: unknown,
  ): Promise<ETradeOptionChain | null>;
  getQuote(
    symbol: string,
    opts?: { unknownMode?: unknown; scoped?: QuoteScopedModes },
  ): ETradeQuote;
  fetchQuoteRemote(
    symbol: string,
    options?: { includeRawResponse?: boolean },
  ): Promise<ETradeQuote>;
  getWatchlists(): Promise<ETradeWatchlist[]>;
  screenMarketsAsync(filter?: StockScreenerFilter): Promise<StockScreenResult>;
  screenStocks(filter?: StockScreenerFilter): StockScreenResult;
  previewOrder(params: OrderPreviewParams): Promise<ETradeOrderDraft>;
  executeOrder(
    orderOrDraft: string | ETradeOrderDraft,
    userLogin: string,
    decision?: "approved" | "rejected",
  ): Promise<ETradeOrderExecutionResult>;
  getPositions(
    sessionId?: string,
  ): Promise<{ account: ETradeAccount; positions: ETradePosition[] }>;
  saveScanAsWatchlist(
    name: string,
    symbols: string[],
    screenItems?: unknown[],
  ): Promise<SaveWatchlistResult>;
  getStatus(): ETradeBrokerStatus;
  getQuoteAsync(symbol: string, options?: { includeRawResponse?: boolean }): Promise<ETradeQuote>;
  fetchQuotesRemote(
    symbols: string[],
    trace?: unknown,
    onWireResponse?: (symbols: string[], payload: unknown) => void,
  ): Promise<ETradeQuote[]>;
  getOptionExpireDates(
    symbol: string,
    expiryType?: string,
    requestBudget?: unknown,
  ): Promise<ETradeOptionExpireDate[]>;
}

/**
 * The injected E*TRADE service factory: the concrete
 * constructor's shape (ORM-or-env first argument), bound by
 * composition roots that already import the service.
 */
export type ETradeServiceFactory = (
  ormOrEnv: unknown,
  env: Env | undefined,
  userLogin: string,
  overrideEnv?: string,
  storage?: unknown,
) => ETradeServicePort;

/** Fail closed by name when a consumer was not given the factory. */
export function requireETradeServiceFactory(
  factory: ETradeServiceFactory | undefined,
  consumer: string,
): ETradeServiceFactory {
  if (!factory) {
    throw new Error(
      `${consumer}: E*TRADE service factory port is required — refusing to run trading actions without the injected ETradeService composition`,
    );
  }
  return factory;
}
