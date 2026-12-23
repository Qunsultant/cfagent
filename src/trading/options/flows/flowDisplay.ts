/**
 * Issue #8328 — pure flow display/provenance helpers split out of
 * flowService.ts so the browser bundle (via src/trading/client.ts) can
 * import them without the flow service's server graph (screeners,
 * E*TRADE service, node:async_hooks). flowService.ts re-exports
 * everything here, so server consumers keep their path.
 */
import type {
  CongressFlowItem,
  FlowFilterConfig,
  FlowItemProvenance,
  FlowProvenanceSummary,
  EvaluatedFlowSentiment,
  FlowLeaderboardItem,
  FlowLegDetail,
  FlowSummary,
  InsiderFlowItem,
  LiveFlowItem,
  NewsFlowItem,
  SavedFilterPreset,
} from "./types";

/**
 * Issue #119 (audit F17): this service has NO trade-tape source. Every flow
 * item is a modelled estimate and carries a `provenance` saying exactly what
 * it was derived from. These helpers keep that disclosure identical at every
 * surface (API envelopes, UI banners, NLQ answers).
 */
export const FLOW_PROVENANCE_NOTICE =
  "Options flow here is modelled from option-chain snapshots and generated templates. " +
  "It is not a live exchange trade tape, and these items are not executed trade prints.";

export const FLOW_PROVENANCE_LABELS: Record<FlowItemProvenance, string> = {
  // Issue #925: chain-derived items are modelled estimates — the label
  // says so explicitly, in the API label map and in the UI badge alike.
  "chain-derived": "Modelled chain-derived estimate",
  static: "Static sample data",
  generated: "Generated sample data",
};

export function summarizeFlowProvenance(items: LiveFlowItem[]): FlowProvenanceSummary {
  const counts: Record<FlowItemProvenance, number> = {
    "chain-derived": 0,
    static: 0,
    generated: 0,
  };
  for (const item of items) {
    counts[item.provenance] = (counts[item.provenance] || 0) + 1;
  }
  return {
    provenances: (Object.keys(counts) as FlowItemProvenance[]).filter((p) => counts[p] > 0),
    counts,
    isModelled: true,
    notice: FLOW_PROVENANCE_NOTICE,
  };
}

/**
 * One-sentence basis statement for NLQ/chat answers, e.g.
 * "modelled flow estimates (basis: 12 chain-derived from option-chain
 * snapshots, 30 generated sample items — not executed trade prints)".
 */
export function describeFlowProvenance(items: LiveFlowItem[]): string {
  if (items.length === 0) {
    return "no flow items were available (no option-chain data could be derived)";
  }
  const { counts } = summarizeFlowProvenance(items);
  const parts: string[] = [];
  if (counts["chain-derived"] > 0) {
    parts.push(`${counts["chain-derived"]} chain-derived from option-chain snapshots`);
  }
  if (counts.generated > 0) {
    parts.push(`${counts.generated} generated sample items (no chain data available)`);
  }
  if (counts.static > 0) {
    parts.push(`${counts.static} static sample items`);
  }
  return `basis: ${parts.join(", ")} — modelled estimates, not executed trade prints`;
}

/**
 * Formats options flow print timestamps in US Eastern Time (America/New_York)
 * standard to all major options exchanges (CBOE, NYSE Arca, Nasdaq).
 */
export function formatFlowDateTime(timestamp: number, refTime: number = Date.now()): string {
  try {
    const date = new Date(timestamp);
    const ref = new Date(refTime);

    const nyDateStr = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).format(date);

    const nyRefStr = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).format(ref);

    const timePart = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date).toLowerCase().replace(/\s+/g, "");

    if (nyDateStr === nyRefStr) {
      return timePart;
    }

    const monthDay = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      month: "numeric",
      day: "numeric",
    }).format(date);

    return `${monthDay} ${timePart}`;
  } catch {
    const d = new Date(timestamp);
    const hours = d.getHours();
    const mins = d.getMinutes().toString().padStart(2, "0");
    const ampm = hours >= 12 ? "pm" : "am";
    return `${hours % 12 || 12}:${mins}${ampm}`;
  }
}

export function calculateFlowSummary(items: LiveFlowItem[]): FlowSummary {
  let callPremium = 0;
  let putPremium = 0;
  let sweepCount = 0;
  let blockCount = 0;

  const symbolBullish: Record<string, { premium: number; count: number }> = {};
  const symbolBearish: Record<string, { premium: number; count: number }> = {};

  for (const item of items) {
    if (item.type === "SWEEP") sweepCount++;
    if (item.type === "BLOCK") blockCount++;

    const classification = classifyTradeSentiment(item);
    item.sentiment = classification.sentiment;
    item.sentimentReasoning = classification.reasoning;
    item.confidenceScore = classification.confidence;

    const isCall = item.strategy.toLowerCase().includes("call");
    const isPut = item.strategy.toLowerCase().includes("put");

    if (isCall) {
      callPremium += item.premium;
    } else if (isPut) {
      putPremium += item.premium;
    }

    if (classification.sentiment === "bullish") {
      if (!symbolBullish[item.symbol]) symbolBullish[item.symbol] = { premium: 0, count: 0 };
      symbolBullish[item.symbol].premium += item.premium;
      symbolBullish[item.symbol].count += 1;
    } else if (classification.sentiment === "bearish") {
      if (!symbolBearish[item.symbol]) symbolBearish[item.symbol] = { premium: 0, count: 0 };
      symbolBearish[item.symbol].premium += item.premium;
      symbolBearish[item.symbol].count += 1;
    }
  }

  const totalPremium = callPremium + putPremium;
  const bullishSentimentRatio = totalPremium > 0
    ? Math.round((callPremium / totalPremium) * 100)
    : 50;

  const topBullishSymbols = Object.entries(symbolBullish)
    .map(([symbol, data]) => ({ symbol, callPremium: data.premium, tradeCount: data.count }))
    .sort((a, b) => b.callPremium - a.callPremium)
    .slice(0, 6);

  const topBearishSymbols = Object.entries(symbolBearish)
    .map(([symbol, data]) => ({ symbol, putPremium: data.premium, tradeCount: data.count }))
    .sort((a, b) => b.putPremium - a.putPremium)
    .slice(0, 6);

  let dynamicBullishList: FlowLeaderboardItem[] = Object.entries(symbolBullish)
    .filter(([symbol, data]) => {
      const bearPrem = symbolBearish[symbol]?.premium || 0;
      return data.premium >= bearPrem;
    })
    .map(([symbol, data]) => ({
      symbol,
      tradeCount: data.count,
      premiumRaw: data.premium,
      premiumFormatted: formatFlowPremium(data.premium),
      pctWidth: 0,
    }));

  let dynamicBearishList: FlowLeaderboardItem[] = Object.entries(symbolBearish)
    .filter(([symbol, data]) => {
      const bullPrem = symbolBullish[symbol]?.premium || 0;
      return data.premium > bullPrem;
    })
    .map(([symbol, data]) => ({
      symbol,
      tradeCount: data.count,
      premiumRaw: data.premium,
      premiumFormatted: formatFlowPremium(data.premium),
      pctWidth: 0,
    }));

  if (dynamicBullishList.length === 0 && Object.keys(symbolBullish).length > 0) {
    dynamicBullishList = Object.entries(symbolBullish).map(([symbol, data]) => ({
      symbol,
      tradeCount: data.count,
      premiumRaw: data.premium,
      premiumFormatted: formatFlowPremium(data.premium),
      pctWidth: 0,
    }));
  }
  if (dynamicBearishList.length === 0 && Object.keys(symbolBearish).length > 0) {
    dynamicBearishList = Object.entries(symbolBearish).map(([symbol, data]) => ({
      symbol,
      tradeCount: data.count,
      premiumRaw: data.premium,
      premiumFormatted: formatFlowPremium(data.premium),
      pctWidth: 0,
    }));
  }

  const isBaselineFixture = items === RAW_LIVE_FLOW_ITEMS;

  const bullishLeaderboard = isBaselineFixture
    ? mergeLeaderboardWithSeed(dynamicBullishList, BULLISH_FLOW_LEADERBOARD)
    : sortAndScaleLeaderboard(dynamicBullishList);

  const bearishLeaderboard = isBaselineFixture
    ? mergeLeaderboardWithSeed(dynamicBearishList, BEARISH_FLOW_LEADERBOARD)
    : sortAndScaleLeaderboard(dynamicBearishList);

  const largestTrades = [...items]
    .sort((a, b) => b.premium - a.premium)
    .slice(0, 5);

  return {
    provenance: summarizeFlowProvenance(items),
    totalTrades: items.length,
    totalPremium,
    callPremium,
    putPremium,
    bullishSentimentRatio,
    sweepCount,
    blockCount,
    topBullishSymbols,
    topBearishSymbols,
    bullishLeaderboard,
    bearishLeaderboard,
    largestTrades,
  };
}

export const DEFAULT_SAVED_PRESETS: SavedFilterPreset[] = [
  {
    id: "yolos",
    name: "YOLOs",
    tagline: "High risk, high reward trades",
    color: "orange",
    tags: ["< 3 days", "Bullish or bearish", "Buy side only", "Chance < 20%"],
    config: {
      maxDte: 3,
      sides: ["BUY"],
      chanceOperator: "less_than",
      chanceValue: 20,
    },
  },
  {
    id: "in_the_know",
    name: "In The Know",
    tagline: "Someone knows something",
    color: "cyan",
    tags: ["< 14 days", "Bullish or bearish", "Buy side only", "Stocks only", "Small-cap only", "Vol > OI"],
    config: {
      maxDte: 14,
      sides: ["BUY"],
      assetTypes: ["stock"],
      marketCaps: ["small"],
      volOverOiOnly: true,
    },
  },
  {
    id: "highly_unusual",
    name: "Highly Unusual",
    tagline: "Large trades with high volume",
    color: "magenta",
    tags: ["> $1.00m", "Vol > OI"],
    config: {
      minPremium: 1000000,
      volOverOiOnly: true,
    },
  },
  {
    id: "ai_stocks",
    name: "AI Stocks",
    tagline: "Semiconductors & Generative AI ecosystem",
    color: "cyan",
    tags: ["NVDA", "TSM", "AMD", "META", "AI", "GOOGL"],
    config: {
      tickers: ["NVDA", "TSM", "AMD", "META", "AI", "GOOGL", "GOOG", "AMZN", "MSFT"],
    },
  },
  {
    id: "large_trades",
    name: "Large Trades",
    tagline: "Institutional million-dollar blocks",
    color: "yellow",
    tags: ["> $1.00m", "C-Suite Insiders"],
    config: {
      minPremium: 1000000,
    },
  },
];

export const DEFAULT_FILTER_CONFIG: FlowFilterConfig = {
  tickers: [],
  minPremium: 0,
  maxDte: 9999,
  sentiments: ["bullish", "bearish", "neutral"],
  sides: ["BUY", "SELL"],
  orderTypes: ["SWEEP", "SPLIT", "BLOCK", "SINGLE"],
  assetTypes: ["stock", "etf"],
  marketCaps: ["small", "mid", "large"],
  contractTypes: ["calls", "puts", "spreads"],
  isOtmOnly: false,
  volOverOiOnly: false,
  upcomingEarningsOnly: false,
  aboveAskBelowBidOnly: false,
  priceOperator: "less_than",
  priceValue: null,
  chanceOperator: "less_than",
  chanceValue: null,
  insiderNames: [],
  congressChamber: "all",
  congressParty: "all",
};

export function filterLiveFlowItems(
  items: LiveFlowItem[],
  filter: Partial<FlowFilterConfig>
): LiveFlowItem[] {
  return items.map((item) => enrichFlowItem(item)).filter((item) => {
    // 1. Tickers
    if (filter.tickers && filter.tickers.length > 0) {
      const match = filter.tickers.some((t) => item.symbol.toUpperCase() === t.toUpperCase());
      if (!match) return false;
    }

    // 2. Minimum premium
    if (filter.minPremium && filter.minPremium > 0) {
      if (item.premium < filter.minPremium) return false;
    }

    // 3. Expiration / DTE
    if (filter.maxDte !== undefined && filter.maxDte < 9999) {
      if (item.dte > filter.maxDte) return false;
    }

    // 4. Sentiments
    if (filter.sentiments && filter.sentiments.length > 0) {
      if (!filter.sentiments.includes(item.sentiment)) return false;
    }

    // 5. Sides
    if (filter.sides && filter.sides.length > 0) {
      if (!filter.sides.includes(item.side)) return false;
    }

    // 6. Order types
    if (filter.orderTypes && filter.orderTypes.length > 0) {
      if (!filter.orderTypes.includes(item.type)) return false;
    }

    // 7. Asset types
    if (filter.assetTypes && filter.assetTypes.length > 0) {
      if (!filter.assetTypes.includes(item.assetType)) return false;
    }

    // 8. Market caps
    if (filter.marketCaps && filter.marketCaps.length > 0) {
      if (!filter.marketCaps.includes(item.marketCap)) return false;
    }

    // 9. Contract types (calls / puts / spreads)
    if (filter.contractTypes && filter.contractTypes.length > 0) {
      const isSpread = item.strategy.toLowerCase().includes("spread");
      const isCall = !isSpread && item.strategy.toLowerCase().includes("call");
      const isPut = !isSpread && item.strategy.toLowerCase().includes("put");
      let matchedType = false;
      if (filter.contractTypes.includes("calls") && isCall) matchedType = true;
      if (filter.contractTypes.includes("puts") && isPut) matchedType = true;
      if (filter.contractTypes.includes("spreads") && isSpread) matchedType = true;
      if (!matchedType) return false;
    }

    // 10. Checkboxes
    if (filter.isOtmOnly && !item.isOtm) return false;
    if (filter.volOverOiOnly && !item.volOverOi) return false;
    if (filter.upcomingEarningsOnly && !item.hasEarnings) return false;
    if (filter.aboveAskBelowBidOnly && !item.aboveAskBelowBid) return false;

    // 11. Numeric comparison: Underlying Price
    if (filter.priceValue !== null && filter.priceValue !== undefined) {
      if (filter.priceOperator === "less_than" && item.underlyingPrice >= filter.priceValue) return false;
      if (filter.priceOperator === "greater_than" && item.underlyingPrice <= filter.priceValue) return false;
    }

    // 12. Numeric comparison: Chance of profit
    if (filter.chanceValue !== null && filter.chanceValue !== undefined) {
      if (filter.chanceOperator === "less_than" && item.chance >= filter.chanceValue) return false;
      if (filter.chanceOperator === "greater_than" && item.chance <= filter.chanceValue) return false;
    }

    return true;
  });
}

export function filterNewsFlowItems(
  items: NewsFlowItem[],
  tickers: string[]
): NewsFlowItem[] {
  if (!tickers || tickers.length === 0) return items;
  return items.filter((item) =>
    item.symbols.some((sym) => tickers.some((t) => t.toUpperCase() === sym.toUpperCase()))
  );
}

export function filterInsiderFlowItems(
  items: InsiderFlowItem[],
  filter: { tickers?: string[]; insiderNames?: string[]; minPremium?: number; assetTypes?: string[]; marketCaps?: string[] }
): InsiderFlowItem[] {
  return items.filter((item) => {
    if (filter.tickers && filter.tickers.length > 0) {
      if (!filter.tickers.some((t) => t.toUpperCase() === item.symbol.toUpperCase())) return false;
    }
    if (filter.insiderNames && filter.insiderNames.length > 0) {
      const match = filter.insiderNames.some((n) => item.member.toLowerCase().includes(n.toLowerCase()));
      if (!match) return false;
    }
    if (filter.minPremium && filter.minPremium > 0) {
      if (item.premium < filter.minPremium) return false;
    }
    if (filter.assetTypes && filter.assetTypes.length > 0) {
      if (!filter.assetTypes.includes(item.assetType)) return false;
    }
    if (filter.marketCaps && filter.marketCaps.length > 0) {
      if (!filter.marketCaps.includes(item.marketCap)) return false;
    }
    return true;
  });
}

export function filterCongressFlowItems(
  items: CongressFlowItem[],
  filter: { tickers?: string[]; chamber?: string; party?: string }
): CongressFlowItem[] {
  return items.filter((item) => {
    if (filter.tickers && filter.tickers.length > 0) {
      if (!filter.tickers.some((t) => t.toUpperCase() === item.symbol.toUpperCase())) return false;
    }
    if (filter.chamber && filter.chamber !== "all") {
      if (item.chamber !== filter.chamber) return false;
    }
    if (filter.party && filter.party !== "all") {
      if (item.party !== filter.party) return false;
    }
    return true;
  });
}

export const BULLISH_FLOW_LEADERBOARD: FlowLeaderboardItem[] = [
  { symbol: "WMT", tradeCount: 27, premiumFormatted: "$15.27m", premiumRaw: 15270000, pctWidth: 82 },
  { symbol: "ARM", tradeCount: 56, premiumFormatted: "$18.43m", premiumRaw: 18430000, pctWidth: 86 },
  { symbol: "SPYM", tradeCount: 24, premiumFormatted: "$2.61m", premiumRaw: 2610000, pctWidth: 32 },
  { symbol: "NKE", tradeCount: 27, premiumFormatted: "$2.98m", premiumRaw: 2980000, pctWidth: 35 },
  { symbol: "LITE", tradeCount: 34, premiumFormatted: "$22.76m", premiumRaw: 22760000, pctWidth: 89 },
  { symbol: "CRWV", tradeCount: 59, premiumFormatted: "$23.06m", premiumRaw: 23060000, pctWidth: 90 },
  { symbol: "ORCL", tradeCount: 63, premiumFormatted: "$16.39m", premiumRaw: 16390000, pctWidth: 84 },
  { symbol: "NOK", tradeCount: 33, premiumFormatted: "$2.60m", premiumRaw: 2600000, pctWidth: 32 },
  { symbol: "GOOGL", tradeCount: 67, premiumFormatted: "$20.53m", premiumRaw: 20530000, pctWidth: 87 },
  { symbol: "/GF", tradeCount: 51, premiumFormatted: "$4.95m", premiumRaw: 4950000, pctWidth: 46 },
  { symbol: "NOW", tradeCount: 20, premiumFormatted: "$3.75m", premiumRaw: 3750000, pctWidth: 40 },
  { symbol: "ASTS", tradeCount: 28, premiumFormatted: "$5.01m", premiumRaw: 5010000, pctWidth: 47 },
  { symbol: "USO", tradeCount: 28, premiumFormatted: "$6.01m", premiumRaw: 6010000, pctWidth: 52 },
  { symbol: "ECHO", tradeCount: 10, premiumFormatted: "$6.54m", premiumRaw: 6540000, pctWidth: 54 },
  { symbol: "XSP", tradeCount: 84, premiumFormatted: "$17.64m", premiumRaw: 17640000, pctWidth: 85 },
  { symbol: "RKLB", tradeCount: 33, premiumFormatted: "$4.40m", premiumRaw: 4400000, pctWidth: 43 },
  { symbol: "NFLX", tradeCount: 21, premiumFormatted: "$3.02m", premiumRaw: 3020000, pctWidth: 36 },
  { symbol: "CNC", tradeCount: 9, premiumFormatted: "$2.61m", premiumRaw: 2610000, pctWidth: 32 },
  { symbol: "IWM", tradeCount: 146, premiumFormatted: "$55.96m", premiumRaw: 55960000, pctWidth: 100 },
  { symbol: "ASML", tradeCount: 9, premiumFormatted: "$20.10m", premiumRaw: 20100000, pctWidth: 87 },
];

export const BEARISH_FLOW_LEADERBOARD: FlowLeaderboardItem[] = [
  { symbol: "ETHA", tradeCount: 116, premiumFormatted: "$7.05m", premiumRaw: 7050000, pctWidth: 48 },
  { symbol: "/HE", tradeCount: 36, premiumFormatted: "$6.23m", premiumRaw: 6230000, pctWidth: 44 },
  { symbol: "U", tradeCount: 37, premiumFormatted: "$5.38m", premiumRaw: 5380000, pctWidth: 41 },
  { symbol: "SKHY", tradeCount: 41, premiumFormatted: "$13.43m", premiumRaw: 13430000, pctWidth: 62 },
  { symbol: "SDGR", tradeCount: 18, premiumFormatted: "$3.56m", premiumRaw: 3560000, pctWidth: 32 },
  { symbol: "ETHE", tradeCount: 18, premiumFormatted: "$349k", premiumRaw: 349000, pctWidth: 18 },
  { symbol: "XLU", tradeCount: 19, premiumFormatted: "$7.13m", premiumRaw: 7130000, pctWidth: 49 },
  { symbol: "HIVE", tradeCount: 15, premiumFormatted: "$559k", premiumRaw: 559000, pctWidth: 20 },
  { symbol: "EBAY", tradeCount: 26, premiumFormatted: "$1.57m", premiumRaw: 1570000, pctWidth: 26 },
  { symbol: "LABU", tradeCount: 32, premiumFormatted: "$4.89m", premiumRaw: 4890000, pctWidth: 39 },
  { symbol: "XBI", tradeCount: 15, premiumFormatted: "$4.98m", premiumRaw: 4980000, pctWidth: 40 },
  { symbol: "NU", tradeCount: 41, premiumFormatted: "$6.26m", premiumRaw: 6260000, pctWidth: 45 },
  { symbol: "TLT", tradeCount: 16, premiumFormatted: "$31.31m", premiumRaw: 31310000, pctWidth: 78 },
  { symbol: "BA", tradeCount: 11, premiumFormatted: "$7.01m", premiumRaw: 7010000, pctWidth: 48 },
  { symbol: "EWY", tradeCount: 34, premiumFormatted: "$15.25m", premiumRaw: 15250000, pctWidth: 66 },
  { symbol: "AAPL", tradeCount: 202, premiumFormatted: "$34.77m", premiumRaw: 34770000, pctWidth: 81 },
  { symbol: "GEV", tradeCount: 15, premiumFormatted: "$11.90m", premiumRaw: 11900000, pctWidth: 59 },
  { symbol: "NVDA", tradeCount: 373, premiumFormatted: "$172.13m", premiumRaw: 172130000, pctWidth: 100 },
  { symbol: "MKL", tradeCount: 12, premiumFormatted: "$716k", premiumRaw: 716000, pctWidth: 22 },
  { symbol: "MUU", tradeCount: 12, premiumFormatted: "$3.10m", premiumRaw: 3100000, pctWidth: 30 },
];

/**
 * Classifies an options trade into Bullish, Bearish, or Neutral sentiment
 * based on standardized institutional options flow criteria:
 *
 * 1. Contract direction:
 *    - BUY CALL (Ask cross): Bullish (paying the ask for upside leverage)
 *    - SELL CALL (Bid hit): Bearish (short call ceiling or hedge)
 *    - BUY PUT (Ask cross): Bearish (downside speculation or tail risk hedge)
 *    - SELL PUT (Bid hit): Bullish (income generation / willing to buy underlying)
 *
 * 2. Multi-leg spread mechanics:
 *    - Long Combo (Buy Call + Sell Put): Very Bullish (synthetic long)
 *    - Short Combo (Buy Put + Sell Call): Very Bearish (synthetic short)
 *    - Bull Spreads: Bullish
 *    - Bear Spreads: Bearish
 *    - Straddles/Strangles/Iron Condors: Neutral
 *
 * 3. Execution vs NBBO:
 *    - Above Ask: Ultra-aggressive buyer (+confidence)
 *    - Below Bid: Ultra-aggressive seller (+confidence)
 *
 * 4. Volume vs Open Interest:
 *    - Vol > OI: Opening trade indicator (+conviction)
 */

export function classifyTradeSentiment(trade: {
  strategy?: string;
  strategyTitle?: string;
  side?: "BUY" | "SELL";
  type?: string;
  fillPrice?: number;
  bid?: number;
  ask?: number;
  volOverOi?: boolean;
  aboveAskBelowBid?: boolean;
  legsDetails?: FlowLegDetail[];
}): EvaluatedFlowSentiment {
  const strat = `${trade.strategyTitle || ""} ${trade.strategy || ""}`.toLowerCase();
  const side = trade.side || (strat.includes("buy") ? "BUY" : strat.includes("sell") ? "SELL" : "BUY");

  // Multi-leg combo detection
  const hasBuyCall = (trade.legsDetails?.some(l => l.action === "Buy" && (l.optionType === "CALL" || l.option.includes("C")))) ?? false;
  const hasSellPut = (trade.legsDetails?.some(l => l.action === "Sell" && (l.optionType === "PUT" || l.option.includes("P")))) ?? false;
  const hasBuyPut = (trade.legsDetails?.some(l => l.action === "Buy" && (l.optionType === "PUT" || l.option.includes("P")))) ?? false;
  const hasSellCall = (trade.legsDetails?.some(l => l.action === "Sell" && (l.optionType === "CALL" || l.option.includes("C")))) ?? false;

  if ((hasBuyCall && hasSellPut) || strat.includes("long combo") || (strat.includes("combo") && side === "BUY")) {
    return {
      sentiment: "bullish",
      confidence: 96,
      reasoning: "Long Combo: Synthetically replicating long delta stock by buying calls funded by selling puts.",
    };
  }

  if ((hasBuyPut && hasSellCall) || strat.includes("short combo") || (strat.includes("combo") && side === "SELL")) {
    return {
      sentiment: "bearish",
      confidence: 96,
      reasoning: "Short Combo: Synthetically replicating short delta stock by buying puts and selling calls.",
    };
  }

  // Named Spreads
  if (strat.includes("bull call") || strat.includes("bull put")) {
    return {
      sentiment: "bullish",
      confidence: 88,
      reasoning: "Bull Vertical Spread: Directional upside positioning with defined risk.",
    };
  }

  if (strat.includes("bear put") || strat.includes("bear call")) {
    return {
      sentiment: "bearish",
      confidence: 88,
      reasoning: "Bear Vertical Spread: Directional downside positioning with defined risk.",
    };
  }

  if (strat.includes("straddle") || strat.includes("strangle") || strat.includes("iron condor") || strat.includes("butterfly")) {
    return {
      sentiment: "neutral",
      confidence: 85,
      reasoning: "Volatility or Rangebound Structure: Non-directional delta with pure vega/theta profile.",
    };
  }

  const isCall = strat.includes("call") || hasBuyCall || hasSellCall;
  const isPut = strat.includes("put") || hasBuyPut || hasSellPut;

  if (isCall) {
    if (side === "BUY") {
      const aggressive = trade.aboveAskBelowBid || (trade.fillPrice && trade.ask && trade.fillPrice >= trade.ask);
      return {
        sentiment: "bullish",
        confidence: aggressive ? 92 : 82,
        reasoning: aggressive
          ? "Aggressive Call Buying: Order crossed the NBBO ask, indicating high urgency institutional accumulation."
          : "Long Call: Direct upside leveraged exposure.",
      };
    } else {
      return {
        sentiment: "bearish",
        confidence: 80,
        reasoning: "Short Call Print: Selling calls to lock in downside hedge or writing upside resistance.",
      };
    }
  }

  if (isPut) {
    if (side === "BUY") {
      const aggressive = trade.aboveAskBelowBid || (trade.fillPrice && trade.ask && trade.fillPrice >= trade.ask);
      return {
        sentiment: "bearish",
        confidence: aggressive ? 92 : 82,
        reasoning: aggressive
          ? "Aggressive Put Buying: Order crossed the ask, indicating aggressive downside speculation or large portfolio hedge."
          : "Long Put: Bearish downside positioning.",
      };
    } else {
      return {
        sentiment: "bullish",
        confidence: 82,
        reasoning: "Short Put Print: Writing cash-secured or margin puts, collecting upfront premium and willing to absorb shares at strike.",
      };
    }
  }

  // Default fallback
  return {
    sentiment: "neutral",
    confidence: 60,
    reasoning: "Neutral or mixed flow print.",
  };
}

export function enrichFlowItem(item: LiveFlowItem): LiveFlowItem {
  const evaluated = classifyTradeSentiment(item);
  item.sentiment = evaluated.sentiment;
  item.sentimentReasoning = evaluated.reasoning;
  item.confidenceScore = evaluated.confidence;
  return item;
}

export function formatFlowPremium(prem: number): string {
  if (prem >= 1_000_000) return `$${(prem / 1_000_000).toFixed(2)}m`;
  if (prem >= 1_000) return `$${Math.round(prem / 1_000)}k`;
  return `$${prem.toLocaleString()}`;
}

export function sortAndScaleLeaderboard(items: FlowLeaderboardItem[]): FlowLeaderboardItem[] {
  const sorted = [...items]
    .sort((a, b) => b.premiumRaw - a.premiumRaw)
    .slice(0, 20);

  const maxPrem = sorted.length > 0 ? Math.max(...sorted.map((r) => r.premiumRaw)) : 1;
  for (const r of sorted) {
    r.pctWidth = Math.max(15, Math.min(100, Math.round((r.premiumRaw / maxPrem) * 100)));
  }

  return sorted;
}

function mergeLeaderboardWithSeed(
  dynamicItems: FlowLeaderboardItem[],
  seedItems: FlowLeaderboardItem[]
): FlowLeaderboardItem[] {
  const mergedMap = new Map<string, FlowLeaderboardItem>();

  // Add all dynamic items first
  for (const item of dynamicItems) {
    mergedMap.set(item.symbol.toUpperCase(), { ...item });
  }

  // Top up with seed items so the leaderboard always maintains a complete 20-row view
  for (const seed of seedItems) {
    if (!mergedMap.has(seed.symbol.toUpperCase())) {
      mergedMap.set(seed.symbol.toUpperCase(), { ...seed });
    } else {
      // Merge counts and raw premium
      const existing = mergedMap.get(seed.symbol.toUpperCase())!;
      const totalPrem = Math.max(existing.premiumRaw, seed.premiumRaw);
      existing.tradeCount = Math.max(existing.tradeCount, seed.tradeCount);
      existing.premiumRaw = totalPrem;
      existing.premiumFormatted = formatFlowPremium(totalPrem);
    }
  }

  const result = Array.from(mergedMap.values())
    .sort((a, b) => b.premiumRaw - a.premiumRaw)
    .slice(0, 20);

  // Dynamically recompute percentage widths relative to the top symbol
  const maxPrem = result.length > 0 ? Math.max(...result.map((r) => r.premiumRaw)) : 1;
  for (const r of result) {
    r.pctWidth = Math.max(15, Math.min(100, Math.round((r.premiumRaw / maxPrem) * 100)));
  }

  return result;
}

/**
 * Static fixture table of sample flow rows (seed/demo data and test
 * fixtures). These are NOT market data and are never returned by
 * getDynamicLiveFlowItems; every row is stamped provenance: "static"
 * (issue #119) so any surface that ever renders them must label them.
 */
export const RAW_LIVE_FLOW_ITEMS: LiveFlowItem[] = [
  // WMT Active & Historical trades (Screenshots 2 & 3)
  {
    id: "wmt_flow_combo",
    provenance: "static",
    time: "10/6 3:51pm",
    timestamp: 1791330660000,
    symbol: "WMT",
    companyName: "Walmart",
    underlyingPrice: 107.2,
    strategy: "Buy 97.5/135 Combo",
    strategyTitle: "WMT Long Combo",
    expiration: "Jan 15 '27",
    dte: 100,
    strike: "97.5/135",
    premium: 314000,
    premiumFormatted: "$314k",
    type: "SINGLE",
    side: "BUY",
    sentiment: "bullish",
    volume: 4603,
    openInterest: 28398,
    volOverOi: false,
    isOtm: true,
    hasEarnings: false,
    chance: 68,
    marketCap: "large",
    assetType: "stock",
    legsDetails: [
      { action: "Buy", option: "135C 1/15/27", quantity: 2000, strike: 135, optionType: "CALL", expirationDate: "2027-01-15" },
      { action: "Sell", option: "97.5P 1/15/27", quantity: 2000, strike: 97.5, optionType: "PUT", expirationDate: "2027-01-15" },
    ],
    totalQuantity: 4000,
    isCredit: true,
    creditOrDebitText: "CREDIT",
    fillPrice: 1.57,
    currentContractPrice: 1.63,
    spotAtFill: 107.36,
    currentSpot: 107.2,
    flowTypeCategory: "Single",
    performanceNow: "+3.8%",
    performanceHigh: "+12.4%",
    performanceLow: "-2.1%",
    calculationText:
      "If making this trade now, you would receive a $162.50 credit. The maximum potential loss would be $9,587.50, and the maximum gain would be infinite. There is a 68% chance of profit, achieved when WMT is above $95.88 at expiry.",
    returnSinceFillText: "-$5.50 (-3.5%) return since Oct 6, 2026, 3:51 PM",
  },
  {
    id: "wmt_flow_put",
    provenance: "static",
    time: "10/6 3:50pm",
    timestamp: 1791330600000,
    symbol: "WMT",
    companyName: "Walmart",
    underlyingPrice: 107.2,
    strategy: "Buy 120 Put",
    strategyTitle: "WMT Long Put",
    expiration: "Dec 18",
    dte: 72,
    strike: 120,
    premium: 113000,
    premiumFormatted: "$113k",
    type: "SPLIT",
    side: "BUY",
    sentiment: "bearish",
    volume: 2450,
    openInterest: 1800,
    volOverOi: true,
    isOtm: false,
    hasEarnings: false,
    chance: 45,
    marketCap: "large",
    assetType: "stock",
    legsDetails: [
      { action: "Buy", option: "120P 12/18", quantity: 500, strike: 120, optionType: "PUT", expirationDate: "2026-12-18" },
    ],
    totalQuantity: 500,
    isCredit: false,
    creditOrDebitText: "DEBIT",
    fillPrice: 2.26,
    currentContractPrice: 2.3,
    spotAtFill: 107.3,
    currentSpot: 107.2,
    flowTypeCategory: "Split",
  },
  {
    id: "wmt_flow_calls",
    provenance: "static",
    time: "10/6 3:32pm",
    timestamp: 1791329520000,
    symbol: "WMT",
    companyName: "Walmart",
    underlyingPrice: 107.2,
    strategy: "Buy 108/115 Calls",
    strategyTitle: "WMT Bull Call Spread",
    expiration: "Oct 30 - Nov 20",
    dte: 30,
    strike: "108/115",
    premium: 89000,
    premiumFormatted: "$89k",
    type: "SINGLE",
    side: "BUY",
    sentiment: "bullish",
    volume: 3100,
    openInterest: 2200,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 55,
    marketCap: "large",
    assetType: "stock",
    legsDetails: [
      { action: "Buy", option: "108C 10/30", quantity: 600, strike: 108, optionType: "CALL", expirationDate: "2026-10-30" },
      { action: "Sell", option: "115C 11/20", quantity: 600, strike: 115, optionType: "CALL", expirationDate: "2026-11-20" },
    ],
    totalQuantity: 1200,
    isCredit: false,
    creditOrDebitText: "DEBIT",
    fillPrice: 1.48,
    currentContractPrice: 1.5,
    spotAtFill: 107.25,
    currentSpot: 107.2,
    flowTypeCategory: "Single",
  },
  {
    id: "wmt_flow_sweep",
    provenance: "static",
    time: "10/6 3:12pm",
    timestamp: 1791328320000,
    symbol: "WMT",
    companyName: "Walmart",
    underlyingPrice: 107.2,
    strategy: "Sell 105 Call",
    strategyTitle: "WMT Short Call",
    expiration: "Nov 20",
    dte: 44,
    strike: 105,
    premium: 241000,
    premiumFormatted: "$241k",
    type: "SWEEP",
    side: "SELL",
    sentiment: "bearish",
    volume: 5200,
    openInterest: 3100,
    volOverOi: true,
    isOtm: false,
    hasEarnings: false,
    chance: 38,
    marketCap: "large",
    assetType: "stock",
    legsDetails: [
      { action: "Sell", option: "105C 11/20", quantity: 750, strike: 105, optionType: "CALL", expirationDate: "2026-11-20" },
    ],
    totalQuantity: 750,
    isCredit: true,
    creditOrDebitText: "CREDIT",
    fillPrice: 3.21,
    currentContractPrice: 3.15,
    spotAtFill: 107.4,
    currentSpot: 107.2,
    flowTypeCategory: "Sweep",
  },
  {
    id: "wmt_flow_block",
    provenance: "static",
    time: "10/6 3:10pm",
    timestamp: 1791328200000,
    symbol: "WMT",
    companyName: "Walmart",
    underlyingPrice: 107.2,
    strategy: "Sell 115/135 Puts",
    strategyTitle: "WMT Bull Put Spread",
    expiration: "Oct 9 - Jan 15 '27",
    dte: 100,
    strike: "115/135",
    premium: 404000,
    premiumFormatted: "$404k",
    type: "BLOCK",
    side: "SELL",
    sentiment: "bullish",
    volume: 6400,
    openInterest: 4800,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 62,
    marketCap: "large",
    assetType: "stock",
    legsDetails: [
      { action: "Sell", option: "135P 1/15/27", quantity: 1000, strike: 135, optionType: "PUT", expirationDate: "2027-01-15" },
      { action: "Buy", option: "115P 10/9", quantity: 1000, strike: 115, optionType: "PUT", expirationDate: "2026-10-09" },
    ],
    totalQuantity: 2000,
    isCredit: true,
    creditOrDebitText: "CREDIT",
    fillPrice: 4.04,
    currentContractPrice: 3.9,
    spotAtFill: 107.32,
    currentSpot: 107.2,
    flowTypeCategory: "Block",
  },
  // Remaining institutional prints
  {
    id: "flow_1",
    provenance: "static",
    time: "8:09am",
    timestamp: Date.now() - 360000,
    symbol: "XSP",
    companyName: "Mini-SPX Index",
    underlyingPrice: 586.4,
    strategy: "Buy 752 Put To Open",
    expiration: "Nov 6",
    dte: 30,
    strike: 752,
    premium: 14000,
    premiumFormatted: "$14k",
    type: "SPLIT",
    side: "BUY",
    sentiment: "bearish",
    volume: 1450,
    openInterest: 820,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 18,
    marketCap: "large",
    assetType: "etf",
  },
  {
    id: "flow_spy_1",
    provenance: "static",
    time: "8:03am",
    timestamp: Date.now() - 720000,
    symbol: "SPY",
    underlyingPrice: 585.1,
    strategy: "Buy 590 Call",
    expiration: "Oct 18",
    dte: 11,
    strike: 590,
    premium: 84000,
    premiumFormatted: "$84k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bullish",
    volume: 3200,
    openInterest: 1200,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 35,
    marketCap: "large",
    assetType: "etf",
  },
  {
    id: "flow_tsla_1",
    provenance: "static",
    time: "7:59am",
    timestamp: Date.now() - 960000,
    symbol: "TSLA",
    underlyingPrice: 380.6,
    strategy: "Buy 400 Call",
    expiration: "Oct 25",
    dte: 18,
    strike: 400,
    premium: 320000,
    premiumFormatted: "$320k",
    type: "BLOCK",
    side: "BUY",
    sentiment: "bullish",
    volume: 5400,
    openInterest: 2100,
    volOverOi: true,
    isOtm: true,
    hasEarnings: true,
    chance: 28,
    marketCap: "large",
    assetType: "stock",
  },
  {
    id: "flow_nvda_1",
    provenance: "static",
    time: "7:58am",
    timestamp: Date.now() - 1020000,
    symbol: "NVDA",
    underlyingPrice: 233.9,
    strategy: "Buy 245 Call",
    expiration: "Oct 11",
    dte: 4,
    strike: 245,
    premium: 1250000,
    premiumFormatted: "$1.25m",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bullish",
    volume: 12400,
    openInterest: 3100,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 22,
    marketCap: "large",
    assetType: "stock",
  },
  {
    id: "flow_2",
    provenance: "static",
    time: "7:43am",
    timestamp: Date.now() - 1920000,
    symbol: "XSP",
    companyName: "Mini-SPX Index",
    underlyingPrice: 586.4,
    strategy: "Sell 773 Call To Open",
    expiration: "Oct 26",
    dte: 19,
    strike: 773,
    premium: 13000,
    premiumFormatted: "$13k",
    type: "SPLIT",
    side: "SELL",
    sentiment: "bearish",
    volume: 980,
    openInterest: 1100,
    volOverOi: false,
    isOtm: true,
    hasEarnings: false,
    chance: 12,
    marketCap: "large",
    assetType: "etf",
  },
  {
    id: "flow_3",
    provenance: "static",
    time: "10/6 4:12pm",
    timestamp: Date.now() - 54000000,
    symbol: "QQQ",
    companyName: "Invesco QQQ Trust",
    underlyingPrice: 494.3,
    strategy: "Buy 755 Put",
    expiration: "Oct 7",
    dte: 1,
    strike: 755,
    premium: 51000,
    premiumFormatted: "$51k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bearish",
    volume: 4800,
    openInterest: 1100,
    volOverOi: true,
    isOtm: false,
    hasEarnings: false,
    chance: 15,
    marketCap: "large",
    assetType: "etf",
  },
  {
    id: "flow_4",
    provenance: "static",
    time: "10/6 4:12pm",
    timestamp: Date.now() - 54000000,
    symbol: "QQQ",
    companyName: "Invesco QQQ Trust",
    underlyingPrice: 494.3,
    strategy: "Buy 750 Put",
    expiration: "Oct 7",
    dte: 1,
    strike: 750,
    premium: 38000,
    premiumFormatted: "$38k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bearish",
    volume: 3200,
    openInterest: 950,
    volOverOi: true,
    isOtm: false,
    hasEarnings: false,
    chance: 14,
    marketCap: "large",
    assetType: "etf",
  },
  {
    id: "flow_5",
    provenance: "static",
    time: "10/6 4:11pm",
    timestamp: Date.now() - 54060000,
    symbol: "QQQ",
    companyName: "Invesco QQQ Trust",
    underlyingPrice: 494.3,
    strategy: "Buy 750 Put",
    expiration: "Oct 7",
    dte: 1,
    strike: 750,
    premium: 95000,
    premiumFormatted: "$95k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bearish",
    volume: 7100,
    openInterest: 1200,
    volOverOi: true,
    isOtm: false,
    hasEarnings: false,
    chance: 14,
    marketCap: "large",
    assetType: "etf",
  },
  {
    id: "flow_6",
    provenance: "static",
    time: "10/6 4:08pm",
    timestamp: Date.now() - 54240000,
    symbol: "QQQ",
    companyName: "Invesco QQQ Trust",
    underlyingPrice: 494.3,
    strategy: "Buy 755 Put",
    expiration: "Oct 7",
    dte: 1,
    strike: 755,
    premium: 63000,
    premiumFormatted: "$63k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bearish",
    volume: 5100,
    openInterest: 1100,
    volOverOi: true,
    isOtm: false,
    hasEarnings: false,
    chance: 15,
    marketCap: "large",
    assetType: "etf",
  },
  {
    id: "flow_7",
    provenance: "static",
    time: "10/6 4:00pm",
    timestamp: Date.now() - 54720000,
    symbol: "QQQ",
    companyName: "Invesco QQQ Trust",
    underlyingPrice: 494.3,
    strategy: "Buy 750 Put",
    expiration: "Oct 9",
    dte: 3,
    strike: 750,
    premium: 154000,
    premiumFormatted: "$154k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bearish",
    volume: 9800,
    openInterest: 1450,
    volOverOi: true,
    isOtm: false,
    hasEarnings: false,
    chance: 16,
    marketCap: "large",
    assetType: "etf",
  },
  {
    id: "flow_8",
    provenance: "static",
    time: "10/6 3:55pm",
    timestamp: Date.now() - 55020000,
    symbol: "NVDA",
    companyName: "NVIDIA Corporation",
    underlyingPrice: 233.95,
    strategy: "Buy 232.5 Put",
    expiration: "Oct 9",
    dte: 3,
    strike: 232.5,
    premium: 55000,
    premiumFormatted: "$55k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bearish",
    volume: 4200,
    openInterest: 1800,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 19,
    marketCap: "large",
    assetType: "stock",
  },
  {
    id: "flow_9",
    provenance: "static",
    time: "10/6 3:55pm",
    timestamp: Date.now() - 55020000,
    symbol: "IWM",
    companyName: "iShares Russell 2000 ETF",
    underlyingPrice: 221.8,
    strategy: "Buy 285 Call",
    expiration: "Oct 9",
    dte: 3,
    strike: 285,
    premium: 103000,
    premiumFormatted: "$103k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bullish",
    volume: 8500,
    openInterest: 2100,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 17,
    marketCap: "large",
    assetType: "etf",
  },
  {
    id: "flow_10",
    provenance: "static",
    time: "10/6 3:53pm",
    timestamp: Date.now() - 55140000,
    symbol: "SPCH",
    companyName: "Super Micro Computer Inc",
    underlyingPrice: 28.5,
    strategy: "23/24 Bear Put Spread",
    expiration: "Oct 9",
    dte: 3,
    strike: "23/24",
    premium: 35000,
    premiumFormatted: "$35k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bearish",
    abnormalActivity: true,
    volume: 6200,
    openInterest: 1100,
    volOverOi: true,
    isOtm: true,
    hasEarnings: true,
    chance: 18,
    marketCap: "mid",
    assetType: "stock",
  },
  {
    id: "flow_11",
    provenance: "static",
    time: "10/6 3:53pm",
    timestamp: Date.now() - 55140000,
    symbol: "SOXL",
    companyName: "Direxion Daily Semiconductor Bull 3X",
    underlyingPrice: 38.2,
    strategy: "Buy 170 Call",
    expiration: "Oct 7",
    dte: 1,
    strike: 170,
    premium: 67000,
    premiumFormatted: "$67k",
    type: "SPLIT",
    side: "BUY",
    sentiment: "bullish",
    volume: 3800,
    openInterest: 1200,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 12,
    marketCap: "mid",
    assetType: "etf",
  },
  {
    id: "flow_12",
    provenance: "static",
    time: "10/6 3:52pm",
    timestamp: Date.now() - 55200000,
    symbol: "NVDA",
    companyName: "NVIDIA Corporation",
    underlyingPrice: 233.95,
    strategy: "Buy 242.5 Call",
    expiration: "Oct 7",
    dte: 1,
    strike: 242.5,
    premium: 97000,
    premiumFormatted: "$97k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bullish",
    volume: 7400,
    openInterest: 2300,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 19,
    marketCap: "large",
    assetType: "stock",
  },
  {
    id: "flow_13",
    provenance: "static",
    time: "10/6 3:49pm",
    timestamp: Date.now() - 55380000,
    symbol: "AAPL",
    companyName: "Apple Inc.",
    underlyingPrice: 232.5,
    strategy: "Buy 340 Call",
    expiration: "Oct 9",
    dte: 3,
    strike: 340,
    premium: 34000,
    premiumFormatted: "$34k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bullish",
    volume: 2900,
    openInterest: 800,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 10,
    marketCap: "large",
    assetType: "stock",
  },
  {
    id: "flow_amzn_1",
    provenance: "static",
    time: "10/6 3:48pm",
    timestamp: Date.now() - 55440000,
    symbol: "AMZN",
    underlyingPrice: 186.5,
    strategy: "Buy 190 Call",
    expiration: "Oct 18",
    dte: 12,
    strike: 190,
    premium: 450000,
    premiumFormatted: "$450k",
    type: "BLOCK",
    side: "BUY",
    sentiment: "bullish",
    volume: 5100,
    openInterest: 1800,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 38,
    marketCap: "large",
    assetType: "stock",
  },
  {
    id: "flow_amd_1",
    provenance: "static",
    time: "10/6 3:46pm",
    timestamp: Date.now() - 55560000,
    symbol: "AMD",
    underlyingPrice: 172.4,
    strategy: "Buy 160 Put",
    expiration: "Oct 25",
    dte: 19,
    strike: 160,
    premium: 210000,
    premiumFormatted: "$210k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bearish",
    volume: 3800,
    openInterest: 1100,
    volOverOi: true,
    isOtm: true,
    hasEarnings: true,
    chance: 25,
    marketCap: "large",
    assetType: "stock",
  },
  {
    id: "flow_meta_1",
    provenance: "static",
    time: "10/6 3:44pm",
    timestamp: Date.now() - 55680000,
    symbol: "META",
    underlyingPrice: 588.6,
    strategy: "Buy 600 Call",
    expiration: "Nov 1",
    dte: 26,
    strike: 600,
    premium: 1850000,
    premiumFormatted: "$1.85m",
    type: "BLOCK",
    side: "BUY",
    sentiment: "bullish",
    volume: 3200,
    openInterest: 850,
    volOverOi: true,
    isOtm: true,
    hasEarnings: true,
    chance: 42,
    marketCap: "large",
    assetType: "stock",
  },
  {
    id: "flow_14",
    provenance: "static",
    time: "10/6 3:40pm",
    timestamp: Date.now() - 55920000,
    symbol: "ASTS",
    companyName: "AST SpaceMobile, Inc.",
    underlyingPrice: 26.8,
    strategy: "Buy 30 Call",
    expiration: "Oct 11",
    dte: 5,
    strike: 30,
    premium: 78000,
    premiumFormatted: "$78k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bullish",
    volume: 9100,
    openInterest: 1600,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 24,
    marketCap: "small",
    assetType: "stock",
  },
  {
    id: "flow_15",
    provenance: "static",
    time: "10/6 3:35pm",
    timestamp: Date.now() - 56220000,
    symbol: "PLTR",
    companyName: "Palantir Technologies",
    underlyingPrice: 43.5,
    strategy: "Buy 45 Call",
    expiration: "Oct 18",
    dte: 12,
    strike: 45,
    premium: 124000,
    premiumFormatted: "$124k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bullish",
    volume: 14200,
    openInterest: 4100,
    volOverOi: true,
    isOtm: true,
    hasEarnings: false,
    chance: 31,
    marketCap: "mid",
    assetType: "stock",
  },
  {
    id: "flow_16",
    provenance: "static",
    time: "10/6 3:30pm",
    timestamp: Date.now() - 56520000,
    symbol: "SMCI",
    companyName: "Super Micro Computer",
    underlyingPrice: 47.1,
    strategy: "Buy 40 Put",
    expiration: "Oct 18",
    dte: 12,
    strike: 40,
    premium: 310000,
    premiumFormatted: "$310k",
    type: "SWEEP",
    side: "BUY",
    sentiment: "bearish",
    volume: 8700,
    openInterest: 2300,
    volOverOi: true,
    isOtm: true,
    hasEarnings: true,
    chance: 28,
    marketCap: "mid",
    assetType: "stock",
  },
];




