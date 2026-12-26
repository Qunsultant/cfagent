/**
 * EquityHub composition (#7838) — the composed equity screener surface.
 *
 * EquityHub is the new stock screener at its own distinct
 * `?tab=stock-screener-v2` address (owner correction 2026-12-18:
 * the agreed additive page, never equity-hub; the old equity-hub
 * address redirects here). The composition is
 * data: every tab and every one of the 114 inventoried
 * section-occurrences (82 schema-generated / 32 custom, plan §9) is
 * accounted exactly once below — rows 1-78 render inside EquityHub's
 * tabs, rows 79-114 stay on their canonical ScreenersHub / Reports /
 * Docs surfaces and are composed by reference, never duplicated.
 * Nothing inventoried is dropped.
 */
export type EquityHubTabId =
  | "stocks" | "new-screen" | "run-screen" | "research"
  | "patterns" | "opportunity-hunt" | "presets";

export interface EquityHubTabComposition {
  id: EquityHubTabId;
  label: string;
  icon: string;
  badge?: string;
  /** Rendered in the tab row (run-screen is a view alias of new-screen). */
  rendered: boolean;
  audience: "consumer";
  /** Panel/component home rendering this tab. */
  panel: string;
  /** Inventory rows (1-114) this tab carries. */
  inventory: ReadonlyArray<number>;
}

export const EQUITYHUB_TABS_COMPOSITION: ReadonlyArray<EquityHubTabComposition> = [
  { id: "stocks", label: "Stocks", icon: "📈", badge: "LIVE", rendered: true, audience: "consumer", panel: "src/client/EquityHub.tsx (custom MorningDigest digest + ScreenerResultsView generated opportunities/all-symbols sections + RunDetailView)", inventory: [1,2,3,4,5,6,7,8,9,10,11,12,13] },
  { id: "new-screen", label: "Run a New Screen", icon: "⚡", badge: "New", rendered: true, audience: "consumer", panel: "src/client/EquityHub.tsx (StockCriteriaPanel + delivery/schedule capture)", inventory: [14,15,16,17,18,19,20,21,22] },
  { id: "run-screen", label: "Run a New Screen", icon: "⚡", rendered: false, audience: "consumer", panel: "src/client/EquityHub.tsx (run-screen view of the new-screen form)", inventory: [] },
  { id: "research", label: "Market Research", icon: "🔍", badge: "Feed", rendered: true, audience: "consumer", panel: "src/client/MarketDataResearchHub.tsx", inventory: [45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78] },
  { id: "patterns", label: "Patterns", icon: "🧩", rendered: true, audience: "consumer", panel: "src/client/PatternsPanel.tsx", inventory: [28,29,30,31,32,33,34] },
  { id: "opportunity-hunt", label: "Opportunity Hunt", icon: "🎯", rendered: true, audience: "consumer", panel: "src/client/OpportunityHuntPanel.tsx", inventory: [35,36,37,38,39,40,41,42,43,44] },
  { id: "presets", label: "Presets", icon: "💾", rendered: true, audience: "consumer", panel: "src/client/PresetsPanel.tsx (ScreenerPresetManager)", inventory: [23,24,25,26,27] },
];

export interface InventorySection {
  /** Plan §9 row number, 1-114. */
  row: number;
  capability: string;
  /** Where it renders: an EquityHub tab, or its canonical surface. */
  surface: "equityhub" | "screeners-hub" | "reports" | "docs";
  tab: string;
  kind: "generated" | "custom";
  audience: "consumer";
  /** Source location recorded by the inventory. */
  where: string;
}

export const EQUITY_SCREENER_INVENTORY: ReadonlyArray<InventorySection> = [
  { row: 1, capability: "Morning digest run summary + per-run cards", surface: "equityhub", tab: "stocks", kind: "custom", audience: "consumer", where: "stocks, MorningDigest.tsx" },
  { row: 2, capability: "Held-for-review list + queue link", surface: "equityhub", tab: "stocks", kind: "generated", audience: "consumer", where: "stocks, MorningDigest.tsx" },
  { row: 3, capability: "Autonomous run history selectable list, polling", surface: "equityhub", tab: "stocks", kind: "generated", audience: "consumer", where: "stocks, EquityHub.tsx" },
  { row: 4, capability: "Selected run detail outcome header", surface: "equityhub", tab: "stocks", kind: "generated", audience: "consumer", where: "stocks, EquityHub.tsx" },
  { row: 5, capability: "Export toolbar CSV/JSON/PDF/XLSX + regenerate", surface: "equityhub", tab: "stocks", kind: "generated", audience: "consumer", where: "stocks, ScreenerResultsView.tsx" },
  { row: 6, capability: "Standout opportunities sortable table", surface: "equityhub", tab: "stocks", kind: "generated", audience: "consumer", where: "stocks, ScreenerResultsView.tsx" },
  { row: 7, capability: "All screened symbols table", surface: "equityhub", tab: "stocks", kind: "generated", audience: "consumer", where: "stocks, ScreenerResultsView.tsx" },
  { row: 8, capability: "Run diagnostics partial/quoteTrace/failed banners", surface: "equityhub", tab: "stocks", kind: "custom", audience: "consumer", where: "stocks, ScreenerResultsView.tsx" },
  { row: 9, capability: "Run-detail artifacts PDF/XLSX/CSV status", surface: "equityhub", tab: "stocks", kind: "generated", audience: "consumer", where: "stocks, RunDetailView.tsx" },
  { row: 10, capability: "Run-detail patternRef + guardrail qualifications", surface: "equityhub", tab: "stocks", kind: "custom", audience: "consumer", where: "stocks, RunDetailView.tsx" },
  { row: 11, capability: "Replay persisted report", surface: "equityhub", tab: "stocks", kind: "generated", audience: "consumer", where: "stocks, RunDetailView.tsx" },
  { row: 12, capability: "Delivery status/confirmations list", surface: "equityhub", tab: "stocks", kind: "generated", audience: "consumer", where: "stocks, RunDetailView.tsx" },
  { row: 13, capability: "Navigation cards new screen / provider health", surface: "equityhub", tab: "stocks", kind: "custom", audience: "consumer", where: "stocks, EquityHub.tsx" },
  { row: 14, capability: "Context notices provider/pattern/fell-back", surface: "equityhub", tab: "new-screen", kind: "custom", audience: "consumer", where: "new-screen, EquityHub.tsx" },
  { row: 15, capability: "Universe & filters form", surface: "equityhub", tab: "new-screen", kind: "generated", audience: "consumer", where: "new-screen, EquityHub.tsx" },
  { row: 16, capability: "Stock criteria panel, 29 generated toggles (#8015)", surface: "equityhub", tab: "new-screen", kind: "generated", audience: "consumer", where: "new-screen, StockCriteriaPanel.tsx" },
  { row: 17, capability: "Last run criteria read-back grid", surface: "equityhub", tab: "new-screen", kind: "generated", audience: "consumer", where: "new-screen, StockCriteriaPanel.tsx" },
  { row: 18, capability: "Delivery & report form Slack/email/webhook/PDF", surface: "equityhub", tab: "new-screen", kind: "generated", audience: "consumer", where: "new-screen, EquityHub.tsx" },
  { row: 19, capability: "Run action + summary/error/recovery", surface: "equityhub", tab: "new-screen", kind: "generated", audience: "consumer", where: "new-screen, EquityHub.tsx" },
  { row: 20, capability: "Schedule this screen capture + cadence form", surface: "equityhub", tab: "new-screen", kind: "generated", audience: "consumer", where: "new-screen, EquityHub.tsx" },
  { row: 21, capability: "Monetization/payment/402 UpgradeOffer flow", surface: "equityhub", tab: "new-screen", kind: "custom", audience: "consumer", where: "new-screen, EquityHub.tsx" },
  { row: 22, capability: "Manual + sharded ALL-universes results", surface: "equityhub", tab: "new-screen", kind: "custom", audience: "consumer", where: "new-screen, EquityHub.tsx" },
  { row: 23, capability: "Presets-vs-patterns explainer", surface: "equityhub", tab: "presets", kind: "custom", audience: "consumer", where: "presets, PresetsPanel.tsx" },
  { row: 24, capability: "My Presets list + Load", surface: "equityhub", tab: "presets", kind: "generated", audience: "consumer", where: "presets, ScreenerPresetManager.tsx" },
  { row: 25, capability: "Save preset", surface: "equityhub", tab: "presets", kind: "generated", audience: "consumer", where: "presets, ScreenerPresetManager.tsx" },
  { row: 26, capability: "Delete preset confirmation", surface: "equityhub", tab: "presets", kind: "generated", audience: "consumer", where: "presets, ScreenerPresetManager.tsx" },
  { row: 27, capability: "Starter presets cards + Copy", surface: "equityhub", tab: "presets", kind: "generated", audience: "consumer", where: "presets, PresetsPanel.tsx" },
  { row: 28, capability: "Pattern/strategy catalog cards", surface: "equityhub", tab: "patterns", kind: "generated", audience: "consumer", where: "patterns, PatternsPanel.tsx" },
  { row: 29, capability: "Apply pattern to New Screen", surface: "equityhub", tab: "patterns", kind: "custom", audience: "consumer", where: "patterns, PatternsPanel.tsx" },
  { row: 30, capability: "Indicators & signals cards", surface: "equityhub", tab: "patterns", kind: "generated", audience: "consumer", where: "patterns, PatternsPanel.tsx" },
  { row: 31, capability: "Activate draft entry", surface: "equityhub", tab: "patterns", kind: "generated", audience: "consumer", where: "patterns, PatternsPanel.tsx" },
  { row: 32, capability: "Export catalog JSON", surface: "equityhub", tab: "patterns", kind: "custom", audience: "consumer", where: "patterns, PatternsPanel.tsx" },
  { row: 33, capability: "Create catalog entry form", surface: "equityhub", tab: "patterns", kind: "generated", audience: "consumer", where: "patterns, PatternsPanel.tsx" },
  { row: 34, capability: "Load file definitions sync", surface: "equityhub", tab: "patterns", kind: "generated", audience: "consumer", where: "patterns, PatternsPanel.tsx" },
  { row: 35, capability: "Run hunt now", surface: "equityhub", tab: "opportunity-hunt", kind: "generated", audience: "consumer", where: "opportunity-hunt, OpportunityHuntPanel.tsx" },
  { row: 36, capability: "Hunt PDF download + report/share links", surface: "equityhub", tab: "opportunity-hunt", kind: "custom", audience: "consumer", where: "opportunity-hunt" },
  { row: 37, capability: "Hunt report summary/as-of/holdings note", surface: "equityhub", tab: "opportunity-hunt", kind: "custom", audience: "consumer", where: "opportunity-hunt, ReportView" },
  { row: 38, capability: "Hunt counts heading/no-setups notice", surface: "equityhub", tab: "opportunity-hunt", kind: "generated", audience: "consumer", where: "opportunity-hunt, ReportView" },
  { row: 39, capability: "Symbols-with-patterns table + sparkline", surface: "equityhub", tab: "opportunity-hunt", kind: "generated", audience: "consumer", where: "opportunity-hunt, ReportView" },
  { row: 40, capability: "Symbols-with-no-patterns table", surface: "equityhub", tab: "opportunity-hunt", kind: "generated", audience: "consumer", where: "opportunity-hunt, ReportView" },
  { row: 41, capability: "Per-symbol recommendations modal", surface: "equityhub", tab: "opportunity-hunt", kind: "custom", audience: "consumer", where: "opportunity-hunt, ReportView" },
  { row: 42, capability: "Price chart with levels", surface: "equityhub", tab: "opportunity-hunt", kind: "custom", audience: "consumer", where: "opportunity-hunt, Chart" },
  { row: 43, capability: "Hunt methodology list", surface: "equityhub", tab: "opportunity-hunt", kind: "custom", audience: "consumer", where: "opportunity-hunt, ReportView" },
  { row: 44, capability: "Latest scheduled hunt run + ledger link", surface: "equityhub", tab: "opportunity-hunt", kind: "generated", audience: "consumer", where: "opportunity-hunt, Panel" },
  { row: 45, capability: "Provider badges + Research Agent DID card", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research shell, MarketDataResearchHub.tsx" },
  { row: 46, capability: "Active-symbol search / Analyze Ticker", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research shell" },
  { row: 47, capability: "Trade on broker handoff", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research shell" },
  { row: 48, capability: "Research screener filter form + Run Scan", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/screener" },
  { row: 49, capability: "Research results meta/filter summary", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/screener" },
  { row: 50, capability: "Research 402 UpgradeOffer", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research/screener" },
  { row: 51, capability: "Research screener results table", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/screener" },
  { row: 52, capability: "Research row actions inspect/report/ratios", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research/screener" },
  { row: 53, capability: "Active-ticker dual-feed card (provider vs broker)", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research/screener" },
  { row: 54, capability: "Deep-dive quick actions + drawer toggle", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research/screener" },
  { row: 55, capability: "Broker snapshot drawer detail", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/screener" },
  { row: 56, capability: "Export 8-sheet .xlsx workbook", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research/screener" },
  { row: 57, capability: "Email workbook form", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/screener" },
  { row: 58, capability: "Submit NLQ to Slack form", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/screener" },
  { row: 59, capability: "Ask voice agent form", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/screener" },
  { row: 60, capability: "Publish recommendations webhook", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/screener" },
  { row: 61, capability: "Replay stored research report", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/report" },
  { row: 62, capability: "Report header + key metrics", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/report" },
  { row: 63, capability: "AI research synthesis narrative", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research/report" },
  { row: 64, capability: "Technical summary cards RSI/MACD/SMA/S-R", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research/report" },
  { row: 65, capability: "DID attestation stamp", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research/report" },
  { row: 66, capability: "Wall Street consensus/profile rating", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/report" },
  { row: 67, capability: "Business overview", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/report" },
  { row: 68, capability: "Provider quote card", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/quoting" },
  { row: 69, capability: "Broker quote card", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/quoting" },
  { row: 70, capability: "Valuation multiples", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/fundamentals" },
  { row: 71, capability: "Financial performance & margins", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/fundamentals" },
  { row: 72, capability: "Bars controls feed/timeframe/limit", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/bars" },
  { row: 73, capability: "Bars provenance + OHLCV table", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/bars" },
  { row: 74, capability: "Broker snapshot detail card", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/snapshot" },
  { row: 75, capability: "Agentic tracing/provenance ledger", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/snapshot" },
  { row: 76, capability: "MCP server config guide + copy", surface: "equityhub", tab: "research", kind: "custom", audience: "consumer", where: "research/snapshot" },
  { row: 77, capability: "Peer comparison form", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/compare" },
  { row: 78, capability: "Peer comparison table", surface: "equityhub", tab: "research", kind: "generated", audience: "consumer", where: "research/compare" },
  { row: 79, capability: "Forex Screener Planned tab", surface: "screeners-hub", tab: "screeners", kind: "generated", audience: "consumer", where: "ScreenersHub.tsx" },
  { row: 80, capability: "Futures Screener Planned tab", surface: "screeners-hub", tab: "screeners", kind: "generated", audience: "consumer", where: "ScreenersHub.tsx" },
  { row: 81, capability: "Commodities Screener Planned tab", surface: "screeners-hub", tab: "screeners", kind: "generated", audience: "consumer", where: "ScreenersHub.tsx" },
  { row: 82, capability: "Bonds & Yields Planned tab", surface: "screeners-hub", tab: "screeners", kind: "generated", audience: "consumer", where: "ScreenersHub.tsx" },
  { row: 83, capability: "Ask Copilot header button", surface: "screeners-hub", tab: "screeners", kind: "custom", audience: "consumer", where: "ScreenersHub.tsx" },
  { row: 84, capability: "Pending-review queue", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports, PendingReviewQueue.tsx" },
  { row: 85, capability: "Pending approve/let-expire decision", surface: "reports", tab: "reports", kind: "custom", audience: "consumer", where: "Reports, PendingReviewQueue.tsx" },
  { row: 86, capability: "Keyword search over runs", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports, ReportsPanel.tsx" },
  { row: 87, capability: "Semantic search", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports, ReportsPanel.tsx" },
  { row: 88, capability: "Source filter pills", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports, ReportsPanel.tsx" },
  { row: 89, capability: "Run/report card list", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports, ReportsPanel.tsx" },
  { row: 90, capability: "Per-run artifact downloads/status", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports, ReportsPanel.tsx" },
  { row: 91, capability: "Regenerate failed PDF", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports, RegeneratePdfButton.tsx" },
  { row: 92, capability: "Replay persisted report + provenance notice", surface: "reports", tab: "reports", kind: "custom", audience: "consumer", where: "Reports, ReportsPanel.tsx" },
  { row: 93, capability: "Ranked ideas table + badges", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports detail, ResearchRunDetail.tsx" },
  { row: 94, capability: "Per-idea trade cards thesis/legs/evidence", surface: "reports", tab: "reports", kind: "custom", audience: "consumer", where: "Reports detail" },
  { row: 95, capability: "Filter/config snapshot list", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports detail" },
  { row: 96, capability: "Watchlist list", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports detail" },
  { row: 97, capability: "Rejected list", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports detail" },
  { row: 98, capability: "Sheets-report dynamic tables", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports detail" },
  { row: 99, capability: "Watchlist/Rejected browser filters", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports ideas, ResearchIdeasBrowser.tsx" },
  { row: 100, capability: "Ideas table", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports ideas" },
  { row: 101, capability: "Track-record KPI badges", surface: "reports", tab: "reports", kind: "custom", audience: "consumer", where: "Reports track, ResearchTrackRecord.tsx" },
  { row: 102, capability: "Track-record by-strategy table", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports track" },
  { row: 103, capability: "Track-record by-period table", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports track" },
  { row: 104, capability: "Published ideas vs outcomes table", surface: "reports", tab: "reports", kind: "generated", audience: "consumer", where: "Reports track" },
  { row: 105, capability: "Document index table", surface: "docs", tab: "docs", kind: "generated", audience: "consumer", where: "Docs, DocsAndReportsPanel.tsx" },
  { row: 106, capability: "Document index sortable columns", surface: "docs", tab: "docs", kind: "generated", audience: "consumer", where: "Docs" },
  { row: 107, capability: "Per-run artifact links (duplicate of 90)", surface: "docs", tab: "docs", kind: "generated", audience: "consumer", where: "Docs" },
  { row: 108, capability: "Run Details level filter", surface: "docs", tab: "docs", kind: "generated", audience: "consumer", where: "Docs" },
  { row: 109, capability: "Run Details request + defaults tables", surface: "docs", tab: "docs", kind: "generated", audience: "consumer", where: "Docs" },
  { row: 110, capability: "Run Details provenance table", surface: "docs", tab: "docs", kind: "generated", audience: "consumer", where: "Docs" },
  { row: 111, capability: "Run Details lineage", surface: "docs", tab: "docs", kind: "generated", audience: "consumer", where: "Docs" },
  { row: 112, capability: "Run Details stage trace table", surface: "docs", tab: "docs", kind: "generated", audience: "consumer", where: "Docs" },
  { row: 113, capability: "Why-no-data reasons", surface: "docs", tab: "docs", kind: "custom", audience: "consumer", where: "Docs" },
  { row: 114, capability: "Run Details formats table", surface: "docs", tab: "docs", kind: "generated", audience: "consumer", where: "Docs" },
];

/** Rows rendered inside EquityHub itself (1-78). */
export const EQUITYHUB_INVENTORY_ROWS: ReadonlyArray<number> =
  EQUITY_SCREENER_INVENTORY.filter((s) => s.surface === "equityhub").map((s) => s.row);

