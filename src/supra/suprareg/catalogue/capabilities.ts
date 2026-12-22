/**
 * Issue #8016 — the capability vocabulary, defined once in the SupraReg
 * catalogue. Provider/broker entries declare capabilities as `+`-joined
 * tokens drawn from this list (pinned by
 * tests/vocabulary_singularity_8016.test.ts); capability routes
 * (./routes.ts), the dataset axis and the provider x dataset matrix
 * (./vocabulary.ts) all read these ids. No consumer restates the list:
 * the trading data-provider contract derives its capability list from
 * DATASETS below.
 */
import type { PickerEntry } from "./types";

export interface CapabilityEntry {
  id: string;
  label: string;
  description: string;
}

export const CAPABILITIES = [
  { id: "quotes", label: "Quotes", description: "Live/delayed quote snapshots." },
  { id: "optionsChains", label: "Options chains", description: "Option chain contracts and greeks." },
  { id: "screenUniverse", label: "Screen universe", description: "Universe membership / listings for screening." },
  { id: "historicalBars", label: "Historical bars", description: "OHLCV history bars." },
  { id: "fundamentals", label: "Fundamentals", description: "Company fundamentals." },
  { id: "news", label: "News", description: "News headlines and sentiment inputs." },
  { id: "listings", label: "Listings", description: "Exchange listings directory." },
  { id: "holdings", label: "Holdings", description: "ETF/fund holdings." },
  { id: "reference", label: "Reference", description: "Reference/index constituent data." },
  { id: "technicals", label: "Technicals", description: "Derived technical indicators." },
  { id: "sentiment", label: "Sentiment", description: "Derived sentiment signals." },
  { id: "stockScreen", label: "Stock screen", description: "May serve as a stock-screen run provider." },
  { id: "trading", label: "Trading", description: "Order placement / broker execution." },
] as const satisfies readonly CapabilityEntry[];

export type CapabilityId = (typeof CAPABILITIES)[number]["id"];

/**
 * The dataset axis (#5494/#5515): the capabilities a feed/job dataset
 * delivers, in registry order, with the spellings consumers already
 * submit (`aliases`) and whether the dataset is pulled in one batch
 * call where a provider serves it (`batch`).
 */
export const DATASETS = [
  { id: "quotes", label: "Quotes", aliases: [] as string[], batch: true },
  { id: "optionsChains", label: "Options chains", aliases: ["options-chains"], batch: false },
  { id: "screenUniverse", label: "Screen universe", aliases: ["universe"], batch: false },
  { id: "historicalBars", label: "Historical bars", aliases: ["technicals"], batch: false },
  { id: "fundamentals", label: "Fundamentals", aliases: [] as string[], batch: false },
  { id: "news", label: "News", aliases: ["sentiment"], batch: false },
] as const;

export type DatasetId = (typeof DATASETS)[number]["id"];

/** The capability tokens one catalogue entry declares. */
export function providerCapabilities(entry: PickerEntry): string[] {
  return entry.capability.split("+").map((token) => token.trim()).filter(Boolean);
}
