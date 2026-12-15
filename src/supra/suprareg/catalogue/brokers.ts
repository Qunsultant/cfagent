/** Issue #7743 — catalogue: broker picker. */
import { picker, type PickerEntry } from "./types";

export const BROKERS: readonly PickerEntry[] = [
  picker("broker", "alpaca", "Alpaca", "Broker and market-data provider; paper mode has platform precedence.", "trading+quotes+optionsChains", 1),
  picker("broker", "etrade", "E*TRADE", "Broker and data provider (OAuth per user).", "trading+quotes+optionsChains", 2),
  picker("broker", "public", "Public.com", "Broker descriptor; adapter pending.", "trading", 3, "registered"),
  picker("broker", "tastytrade", "tastytrade", "Broker and data provider.", "trading+quotes", 4, "registered"),
  picker("broker", "ibkr", "IBKR", "Interactive Brokers via hosted MCP; broker registration.", "trading", 5, "registered"),
];
