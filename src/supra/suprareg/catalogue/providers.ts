/**
 * Issue #7743 — catalogue: provider picker. Issue #8016: the one
 * provider definition. Capability tokens are drawn from
 * ./capabilities.ts; a provider that may serve a stock-screen run
 * declares the `stockScreen` capability, and the stock-screen provider
 * list (src/shared/stockScreenProviders.ts) derives from that
 * declaration — never a hand-narrowed list beside the catalogue.
 * Dataset-serving providers (the job vocabulary provider axis) are
 * the providers named by the provider x dataset matrix in
 * ./vocabulary.ts.
 */
import { picker } from "./types";
import { providerCapabilities } from "./capabilities";

export const PROVIDERS = [
  picker("provider", "alpaca", "Alpaca", "Quotes and options chains; paper precedence.", "quotes+optionsChains+historicalBars+news+stockScreen", 1),
  picker("provider", "etrade", "E*TRADE", "Quotes and options chains.", "quotes+optionsChains+stockScreen", 2),
  picker("provider", "public", "Public.com", "Registered provider descriptor.", "quotes+optionsChains+historicalBars+stockScreen", 3, "registered"),
  picker("provider", "tastytrade", "tastytrade", "Broker data provider.", "quotes", 4, "registered"),
  picker("provider", "ibkr", "IBKR", "Broker data provider via MCP.", "quotes", 5, "registered"),
  picker("provider", "yahoo", "Yahoo Finance", "Quotes, bars, fundamentals, news; no trading.", "quotes+historicalBars+fundamentals+news+stockScreen", 6),
  picker("provider", "nasdaq", "Nasdaq Listings", "Listings and screen universe; no trading.", "screenUniverse+listings", 7),
  picker("provider", "ishares", "iShares", "ETF holdings and universes; no trading.", "holdings+screenUniverse", 8),
  picker("provider", "wikipedia", "Wikipedia", "Reference/index constituents; no trading.", "reference", 9, "registered"),
] as const;

export type ProviderSlug = (typeof PROVIDERS)[number]["id"];

/** Ids of providers declaring the stockScreen capability (type-level derivation). */
export type StockScreenProviderId = {
  [P in (typeof PROVIDERS)[number] as P["capability"] extends `${string}stockScreen${string}`
    ? P["id"]
    : never]: P["id"];
}[keyof {
  [P in (typeof PROVIDERS)[number] as P["capability"] extends `${string}stockScreen${string}`
    ? P["id"]
    : never]: P["id"];
}];

/** Providers declaring the stockScreen capability, in catalogue precedence order. */
export const STOCK_SCREEN_PROVIDER_IDS: readonly StockScreenProviderId[] = PROVIDERS
  .filter((provider) => providerCapabilities(provider).includes("stockScreen"))
  .map((provider) => provider.id as StockScreenProviderId);
