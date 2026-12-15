/** Issue #7743 — catalogue: provider picker. */
import { picker, type PickerEntry } from "./types";

export const PROVIDERS: readonly PickerEntry[] = [
  picker("provider", "alpaca", "Alpaca", "Quotes and options chains; paper precedence.", "quotes+optionsChains+historicalBars", 1),
  picker("provider", "etrade", "E*TRADE", "Quotes and options chains.", "quotes+optionsChains", 2),
  picker("provider", "public", "Public.com", "Registered provider descriptor.", "quotes", 3, "registered"),
  picker("provider", "tastytrade", "tastytrade", "Broker data provider.", "quotes", 4, "registered"),
  picker("provider", "ibkr", "IBKR", "Broker data provider via MCP.", "quotes", 5, "registered"),
  picker("provider", "yahoo", "Yahoo Finance", "Bars, fundamentals, news; no trading.", "historicalBars+fundamentals+news", 6),
  picker("provider", "nasdaq", "Nasdaq Listings", "Listings and screen universe; no trading.", "screenUniverse+listings", 7),
  picker("provider", "ishares", "iShares", "ETF holdings and universes; no trading.", "holdings+screenUniverse", 8),
  picker("provider", "wikipedia", "Wikipedia", "Reference/index constituents; no trading.", "reference", 9, "registered"),
];
