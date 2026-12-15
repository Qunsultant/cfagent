/** Issue #7743 — catalogue: researchService picker. */
import { picker, type PickerEntry } from "./types";

export const RESEARCH_SERVICES: readonly PickerEntry[] = [
  picker("researchService", "stockscr", "Stock screener", "Screens stocks by criteria.", "screen", 1),
  picker("researchService", "optionsscr", "Options screener", "Screens option contracts.", "screen", 2),
  picker("researchService", "strategy-scanner", "Strategy scanner", "Best strategy for a name; names fitting a strategy.", "screen", 3),
  picker("researchService", "strategyscr", "Strategy discovery", "Discovers strategies across names.", "discovery", 4),
  picker("researchService", "goalscr", "Goal screen", "Screens toward a stated goal.", "screen", 5),
  picker("researchService", "oodares", "OODA research", "Nightly observe-orient-decide-act research.", "research", 6),
  picker("researchService", "opphunt", "Opportunity Hunt", "Hunts trade opportunities.", "research", 7),
  picker("researchService", "options-discovery", "Options Discovery", "Universe scan, characterization, thesis inference.", "discovery", 8),
  picker("researchService", "fit-discovery", "Name-strategy fit", "Matches names to strategies.", "discovery", 9),
  picker("researchService", "scenario-discovery", "Goal/scenario discovery", "Proposes goals from regime/event triggers.", "discovery", 10),
  picker("researchService", "comparison", "Three-way comparison", "LLM vs quant vs hybrid comparison.", "research", 11),
  picker("researchService", "market-data-research", "Market-data research", "Single-symbol quotes, fundamentals, bars, peers.", "research", 12),
  picker("researchService", "patterns", "Patterns catalogue", "Stock patterns, indicators, signals.", "pattern", 13),
  picker("researchService", "custom-thesis", "Custom thesis", "Best-trade picker and strategy compare.", "research", 14),
  picker("researchService", "ai-strategy-ideas", "AI strategy ideas", "LLM strategy ideas and evaluation.", "research", 15),
  picker("researchService", "iv-history", "IV history", "Implied-volatility snapshots and IV rank.", "research", 16),
  picker("researchService", "options-flows", "Options flows", "Flow, news, congress and insider activity.", "research", 17),
  picker("researchService", "screening-review", "Screening review", "Adaptation, outcomes and backtest.", "research", 18),
  picker("researchService", "research-reports", "Research reports", "Reports, ideas and track record.", "report", 19),
  picker("researchService", "premium-research", "Premium research", "Paid options scan, market research, signals.", "research", 20),
];
