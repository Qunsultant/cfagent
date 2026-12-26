/**
 * #7954/#7955 — research-service seed definitions (SupraRes seed
 * home; strategies/services defined once here, screener surface
 * untouched). suprareg/catalogue/researchServices.ts and
 * serviceDefaults.ts are derived projections of these rows.
 * A service never defaults to one provider: e.g. stockscr needs
 * alpaca quotes + yahoo bars/fundamentals + nasdaq/ishares
 * universe/sectors/holdings. accountId is resolved per tenant at
 * runtime; the broker tuple (brokerId+mode+assetType+accountType)
 * defaults here so research and execution agree.
 */
export interface ResearchServiceDefinition {
  id: string;
  shortName: string;
  description: string;
  capability: string;
}
export const RESEARCH_SERVICE_DEFINITIONS: readonly ResearchServiceDefinition[] = [
  {
    id: "stockscr",
    shortName: "Stock screener",
    description: "Screens stocks by criteria.",
    capability: "screen",
  },
  {
    id: "optionsscr",
    shortName: "Options screener",
    description: "Screens option contracts.",
    capability: "screen",
  },
  {
    id: "strategy-scanner",
    shortName: "Strategy scanner",
    description: "Best strategy for a name; names fitting a strategy.",
    capability: "screen",
  },
  {
    id: "strategyscr",
    shortName: "Strategy discovery",
    description: "Discovers strategies across names.",
    capability: "discovery",
  },
  {
    id: "goalscr",
    shortName: "Goal screen",
    description: "Screens toward a stated goal.",
    capability: "screen",
  },
  {
    id: "oodares",
    shortName: "OODA research",
    description: "Nightly observe-orient-decide-act research.",
    capability: "research",
  },
  {
    id: "opphunt",
    shortName: "Opportunity Hunt",
    description: "Hunts trade opportunities.",
    capability: "research",
  },
  {
    id: "options-discovery",
    shortName: "Options Discovery",
    description: "Universe scan, characterization, thesis inference.",
    capability: "discovery",
  },
  {
    id: "fit-discovery",
    shortName: "Name-strategy fit",
    description: "Matches names to strategies.",
    capability: "discovery",
  },
  {
    id: "scenario-discovery",
    shortName: "Goal/scenario discovery",
    description: "Proposes goals from regime/event triggers.",
    capability: "discovery",
  },
  {
    id: "comparison",
    shortName: "Three-way comparison",
    description: "LLM vs quant vs hybrid comparison.",
    capability: "research",
  },
  {
    id: "market-data-research",
    shortName: "Market-data research",
    description: "Single-symbol quotes, fundamentals, bars, peers.",
    capability: "research",
  },
  {
    id: "patterns",
    shortName: "Patterns catalogue",
    description: "Stock patterns, indicators, signals.",
    capability: "pattern",
  },
  {
    id: "custom-thesis",
    shortName: "Custom thesis",
    description: "Best-trade picker and strategy compare.",
    capability: "research",
  },
  {
    id: "ai-strategy-ideas",
    shortName: "AI strategy ideas",
    description: "LLM strategy ideas and evaluation.",
    capability: "research",
  },
  {
    id: "iv-history",
    shortName: "IV history",
    description: "Implied-volatility snapshots and IV rank.",
    capability: "research",
  },
  {
    id: "options-flows",
    shortName: "Options flows",
    description: "Flow, news, congress and insider activity.",
    capability: "research",
  },
  {
    id: "screening-review",
    shortName: "Screening review",
    description: "Adaptation, outcomes and backtest.",
    capability: "research",
  },
  {
    id: "research-reports",
    shortName: "Research reports",
    description: "Reports, ideas and track record.",
    capability: "report",
  },
  {
    id: "premium-research",
    shortName: "Premium research",
    description: "Paid options scan, market research, signals.",
    capability: "research",
  },
];

export interface ServiceBrokerDefault {
  brokerId: string;
  mode: "paper" | "live";
  assetType: string;
  accountType: string;
}
export interface ServiceDefaults {
  serviceId: string;
  brokers: ServiceBrokerDefault[];
  providerIds: string[];
  universeId: string;
  channelIds: string[];
  sessionId: string;
  horizonId: string;
  reportFormatId: string;
}
const stockBroker: ServiceBrokerDefault = {
  brokerId: "alpaca",
  mode: "paper",
  assetType: "stock",
  accountType: "margin",
};
const optionsBroker: ServiceBrokerDefault = {
  brokerId: "alpaca",
  mode: "paper",
  assetType: "options",
  accountType: "margin",
};
const d = (
  serviceId: string,
  brokers: ServiceBrokerDefault[],
  providerIds: string[],
  universeId = "nasdaq100",
  channelIds = ["ui"],
  sessionId = "regular",
  horizonId = "swing",
  reportFormatId = "pdf",
): ServiceDefaults => ({
  serviceId,
  brokers,
  providerIds,
  universeId,
  channelIds,
  sessionId,
  horizonId,
  reportFormatId,
});

export const SERVICE_DEFAULT_DEFINITIONS: readonly ServiceDefaults[] = [
  d("stockscr", [stockBroker], ["alpaca", "yahoo", "nasdaq", "ishares"]),
  d("optionsscr", [optionsBroker], ["alpaca", "yahoo", "nasdaq"]),
  d("strategy-scanner", [optionsBroker], ["alpaca", "yahoo"]),
  d("strategyscr", [optionsBroker], ["alpaca", "yahoo", "nasdaq"]),
  d("goalscr", [stockBroker, optionsBroker], ["alpaca", "yahoo", "nasdaq", "ishares"]),
  d("oodares", [stockBroker], ["alpaca", "yahoo", "nasdaq", "wikipedia"], "sp500", ["ui", "email"]),
  d("opphunt", [stockBroker, optionsBroker], ["alpaca", "yahoo", "nasdaq", "ishares"]),
  d("options-discovery", [optionsBroker], ["alpaca", "yahoo", "nasdaq"]),
  d("fit-discovery", [optionsBroker], ["alpaca", "yahoo"]),
  d("scenario-discovery", [stockBroker], ["yahoo", "nasdaq"], "sp500"),
  d("comparison", [optionsBroker], ["alpaca", "yahoo"]),
  d("market-data-research", [stockBroker], ["alpaca", "yahoo"]),
  d("patterns", [stockBroker], ["yahoo", "nasdaq"]),
  d("custom-thesis", [optionsBroker], ["alpaca", "yahoo"]),
  d("ai-strategy-ideas", [optionsBroker], ["alpaca", "yahoo"]),
  d("iv-history", [optionsBroker], ["alpaca", "etrade"]),
  d("options-flows", [optionsBroker], ["alpaca", "yahoo"]),
  d("screening-review", [stockBroker], ["alpaca", "yahoo", "nasdaq"]),
  d("research-reports", [stockBroker], ["alpaca", "yahoo"], "nasdaq100", ["ui", "email"]),
  d("premium-research", [optionsBroker], ["alpaca", "yahoo"]),
];
