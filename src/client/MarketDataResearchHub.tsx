import React, { useState, useEffect } from "react";
import { useUrlSyncedTabs } from "@supra/exp";
import { apiFetch as fetch } from "./apiFetch";
import { platformApiClient } from "./v2/apiClient";
import { mapScreenErrorFromBody } from "@supra/exp";
import { UpgradeOffer } from "./UpgradeOffer";
import {
  Badge,
  Card,
  CardHeader,
  SmallHeader,
  EmptyState,
  Spinner,
  Button,
  Notice,
  Select,
  Table,
  TextInput,
  PageSection,
  FieldShell,
  Stack,
  Flex,
  Grid,
  type BadgeTone,
} from "./components/ui";
import { ResearchReportActions } from "./ResearchReportActions";
import { replayReport, replaySummary, type ReplayResponse } from "./replayReport";
import { TabHoverItem } from "./TabHoverItem";
import { CapabilityNavBar, CopilotTriggerButton } from "./components/CapabilityNavBar";
import type {
  MarketDataResearchQuote,
  MarketDataResearchCompanyFundamentals,
  MarketDataResearchHistoricalBar,
  MarketDataResearchProvenance,
  AlpacaMarketSnapshot,
  MarketDataResearchReport,
  MarketDataResearchProviderStatus,
} from "../types";

/**
 * Data-provenance badge (issue #117). Every market-data object now states whether
 * it was fetched live, served from the static market-data table, or generated.
 * Non-live data is badged visibly — following the repo's 🧪 demo-labelling
 * pattern — instead of being dressed as a live provider feed.
 */
export function marketDataResearchProvenanceLabel(
  provenance?: MarketDataResearchProvenance,
): string {
  switch (provenance) {
    case "live":
      return "● LIVE provider data";
    case "static":
      return "🧪 Static market-data table — not live";
    case "generated":
      return "🧪 Generated market-data estimate — not live market data";
    default:
      return "🧪 Provenance unknown — treat as not live";
  }
}

export function MarketDataResearchProvenanceBadge({
  provenance,
  note,
}: {
  provenance?: MarketDataResearchProvenance;
  note?: string;
}) {
  const isLive = provenance === "live";
  return (
    <span
      title={note || marketDataResearchProvenanceLabel(provenance)}
      style={{
        display: "inline-block",
        padding: "var(--space-0-5) var(--space-2)",
        borderRadius: "999px",
        fontSize: "var(--font-size-micro)",
        fontWeight: 700,
        letterSpacing: "0.01em",
        color: isLive ? "var(--color-success)" : "var(--color-warning)",
        background: isLive
          ? "var(--color-success-subtle, transparent)"
          : "var(--color-warning-subtle, transparent)",
        border: `1px solid ${isLive ? "var(--color-success)" : "var(--color-warning)"}`,
        whiteSpace: "nowrap",
      }}
    >
      {marketDataResearchProvenanceLabel(provenance)}
    </span>
  );
}

export interface User {
  login: string;
  name?: string;
  avatar?: string;
}

export interface MarketDataResearchHubProps {
  user?: User;
  onSendPrompt?: (prompt: string, sourceTab?: string) => void;
  onTradeSymbol?: (symbol: string) => void;
}

export type ResearchSubTab =
  "screener" | "report" | "quoting" | "fundamentals" | "bars" | "snapshot" | "compare";

export function isValidResearchSubTab(tab: unknown): tab is ResearchSubTab {
  return (
    typeof tab === "string" &&
    (
      [
        "screener",
        "report",
        "quoting",
        "fundamentals",
        "bars",
        "snapshot",
        "compare",
      ] as readonly string[]
    ).includes(tab)
  );
}

export function MarketDataResearchHub({
  user,
  onSendPrompt,
  onTradeSymbol,
}: MarketDataResearchHubProps) {
  // Navigation subtabs via the shared hook (S2, #2027): inner tabs live
  // in `?researchTab=` (no legacy param — research never had one). Panels stay
  // conditional (no retention change). The lazy-load side effects run on
  // every tab change, including back/forward.
  // Issue #4576: the param is distinct from the Stock hub's `view`, which
  // nests this panel under `view=research` — sharing `view` made the inner
  // tab overwrite the hub tab, so a reload landed on the scanner.
  const { activeTab: subTab, handleTabChange } = useUrlSyncedTabs<ResearchSubTab>({
    param: "researchTab",
    isValid: isValidResearchSubTab,
    defaultTab: "screener",
    onTabChange: (targetTab) => {
      if (targetTab === "screener" && screenerStocks.length === 0) fetchScreener();
      if (targetTab === "compare" && comparisonResults.length === 0)
        runComparison(compareSymbolsInput);
    },
  });

  // Active Symbol State
  const [activeSymbol, setActiveSymbol] = useState("NVDA");
  const [symbolInput, setSymbolInput] = useState("NVDA");

  // Providers Status
  const [providers, setProviders] = useState<MarketDataResearchProviderStatus[]>([]);

  // Research Report State
  const [report, setReport] = useState<MarketDataResearchReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  // Issue #2863: replay of the newest STORED research report for
  // the active symbol — persisted data only, never a live call.
  // No stored report for the symbol -> a loud 404 notice, never
  // a fabricated report. (The live panel above stays live; this
  // button is the subtab's replay surface, not a re-run.)
  const [reportReplayLoading, setReportReplayLoading] = useState(false);
  const [reportReplay, setReportReplay] = useState<ReplayResponse | null>(null);
  const onReplayStoredReport = async () => {
    if (!activeSymbol || reportReplayLoading) return;
    setReportReplayLoading(true);
    try {
      setReportReplay(await replayReport({ symbol: activeSymbol }));
    } finally {
      setReportReplayLoading(false);
    }
  };

  // Quoting State
  const [quoteProvider, setQuoteProvider] = useState<"yfinance" | "alpaca" | "hybrid">("hybrid");
  const [activeQuote, setActiveQuote] = useState<MarketDataResearchQuote | null>(null);
  const [yfinanceQuote, setYfinanceQuote] = useState<MarketDataResearchQuote | null>(null);
  const [alpacaQuote, setAlpacaQuote] = useState<MarketDataResearchQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  // Fundamentals State
  const [fundamentals, setFundamentals] = useState<MarketDataResearchCompanyFundamentals | null>(
    null,
  );
  const [fundamentalsLoading, setFundamentalsLoading] = useState(false);

  // Historical Bars State
  const [bars, setBars] = useState<MarketDataResearchHistoricalBar[]>([]);
  const [barTimeframe, setBarTimeframe] = useState("1D");
  const [barLimit, setBarLimit] = useState(30);
  const [barProvider, setBarProvider] = useState<"yfinance" | "alpaca">("yfinance");
  const [barsMeta, setBarsMeta] = useState<{
    source?: string;
    timestamp?: string;
    provider?: string;
    provenance?: MarketDataResearchProvenance;
  } | null>(null);
  const [barsLoading, setBarsLoading] = useState(false);

  // Alpaca Snapshot & Tracing State
  const [snapshot, setSnapshot] = useState<AlpacaMarketSnapshot | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [alpacaTraces, setAlpacaTraces] = useState<any[]>([]);
  const [tracesLoading, setTracesLoading] = useState(false);
  const [copiedMcpConfig, setCopiedMcpConfig] = useState(false);
  const [alpacaAccount, setAlpacaAccount] = useState<any>(null);
  const [alpacaPositions, setAlpacaPositions] = useState<any[]>([]);
  const [alpacaAccountLoading, setAlpacaAccountLoading] = useState(false);

  // Multi-Stock Comparison State
  const [compareSymbolsInput, setCompareSymbolsInput] = useState("NVDA, AMD, INTC, MSFT");
  const [comparisonResults, setComparisonResults] = useState<
    Array<{
      symbol: string;
      quote: MarketDataResearchQuote;
      fundamentals: MarketDataResearchCompanyFundamentals;
    }>
  >([]);
  const [compareLoading, setCompareLoading] = useState(false);

  // NLQ Prompt Bar State
  const [nlqQuery, setNlqQuery] = useState("");

  // Copy feedback
  const [copiedDid, setCopiedDid] = useState(false);

  // Yahoo Finance Screener State
  const [screenerStocks, setScreenerStocks] = useState<any[]>([]);
  const [screenerLoading, setScreenerLoading] = useState(false);
  const [screenerSearch, setScreenerSearch] = useState("");
  const [screenerSector, setScreenerSector] = useState("all");
  const [screenerGainersOnly, setScreenerGainersOnly] = useState(false);
  const [screenerLosersOnly, setScreenerLosersOnly] = useState(false);
  const [screenerMinRsi, setScreenerMinRsi] = useState<number | undefined>(undefined);
  const [screenerMaxRsi, setScreenerMaxRsi] = useState<number | undefined>(undefined);
  const [screenerSummary, setScreenerSummary] = useState("All Equities (Yahoo Finance Feed)");
  const [screenerLastScanned, setScreenerLastScanned] = useState<string>("");
  const [screenerError, setScreenerError] = useState("");
  // Issue #3246: the at-limit offer, set only when the screener
  // answers 402. The offer component fetches the server-computed
  // offer (a read, never a paid submission — this hub auto-fires
  // on mount and must never auto-send a paid submission) and
  // renders the fixed error string as its fallback.
  const [screenerOffer402, setScreenerOffer402] = useState<{ runRequestId?: string } | null>(null);
  const [showAlpacaDrawerOnScreener, setShowAlpacaDrawerOnScreener] = useState(false);

  const researchAgentDid = "did:agent:openaimp:research";

  // Initial load
  useEffect(() => {
    fetchProviders();
    loadAllSymbolData("NVDA");
    fetchScreener();
  }, []);

  const fetchScreener = async (override?: {
    search?: string;
    sector?: string;
    gainersOnly?: boolean;
    losersOnly?: boolean;
    minRsi?: number;
    maxRsi?: number;
  }) => {
    setScreenerLoading(true);
    setScreenerError("");
    setScreenerOffer402(null);
    try {
      const search = override?.search !== undefined ? override.search : screenerSearch;
      const sector = override?.sector !== undefined ? override.sector : screenerSector;
      const gainers =
        override?.gainersOnly !== undefined ? override.gainersOnly : screenerGainersOnly;
      const losers = override?.losersOnly !== undefined ? override.losersOnly : screenerLosersOnly;
      const minRsi = override?.minRsi !== undefined ? override.minRsi : screenerMinRsi;
      const maxRsi = override?.maxRsi !== undefined ? override.maxRsi : screenerMaxRsi;

      const { data, error, response } = await platformApiClient.GET("/api/v2/screener/screens", {
        params: {
          query: {
            ...(search ? { search } : {}),
            ...(sector && sector !== "all" ? { sector } : {}),
            ...(gainers ? { gainersOnly: "true" } : {}),
            ...(losers ? { losersOnly: "true" } : {}),
            ...(minRsi !== undefined ? { minRsi: String(minRsi) } : {}),
            ...(maxRsi !== undefined ? { maxRsi: String(maxRsi) } : {}),
          },
        },
      });
      // Issue #3239: parse-safe (a non-JSON error body must not become
      // a parser message) and outcome-encoded: a 402 (and any screen
      // error) surfaces with remediation, never the raw server code.
      // Full paid-path wiring for this hub (which auto-fires on mount,
      // so it must never auto-send a paid submission) is a named
      // follow-up in the #3239 PR body.
      const body = (response.ok ? data : error) as Record<string, unknown>;
      if (!response.ok) {
        // Issue #3246: a 402 surfaces the upgrade offer (with the
        // run request id when the body carries one) instead of the
        // bare fixed string; every other error keeps the string.
        if (response.status === 402) {
          setScreenerOffer402({
            runRequestId: typeof body.runRequestId === "string" ? body.runRequestId : undefined,
          });
        }
        // Issue #4430: the body is mapped whole, so a `message`-only
        // body is read too.
        throw new Error(mapScreenErrorFromBody(response.status, body));
      }
      setScreenerStocks(data?.stocks || data?.results || []);
      if (data?.filterSummary) setScreenerSummary(data.filterSummary);
      setScreenerLastScanned(new Date().toLocaleTimeString());
    } catch (cause) {
      setScreenerStocks([]);
      setScreenerError(
        cause instanceof Error ? cause.message : "Unable to reach the stock screening API.",
      );
    } finally {
      setScreenerLoading(false);
    }
  };

  const fetchProviders = async () => {
    try {
      const resp = await fetch("/api/market-data/providers");
      if (resp.ok) {
        const data = (await resp.json()) as { providers?: MarketDataResearchProviderStatus[] };
        if (data.providers) setProviders(data.providers);
      }
    } catch {
      // Ignore
    }
  };

  const loadAllSymbolData = async (sym: string) => {
    const cleanSym = sym.toUpperCase().trim();
    setActiveSymbol(cleanSym);
    loadResearchReport(cleanSym);
    loadQuotes(cleanSym);
    loadFundamentals(cleanSym);
    loadHistoricalBars(cleanSym, barTimeframe, barLimit, barProvider);
    loadAlpacaSnapshot(cleanSym);
  };

  const handleAnalyzeTicker = (sym: string) => {
    const cleanSym = sym.toUpperCase().trim();
    if (!cleanSym) return;
    loadAllSymbolData(cleanSym);
    if (subTab === "screener") {
      setScreenerSearch(cleanSym);
      fetchScreener({ search: cleanSym });
    }
  };

  const loadResearchReport = async (sym: string) => {
    setReportLoading(true);
    try {
      const resp = await fetch(`/api/market-data/research?symbol=${encodeURIComponent(sym)}`);
      if (resp.ok) {
        const data = (await resp.json()) as MarketDataResearchReport;
        setReport(data);
      }
    } catch {
      // Ignore
    } finally {
      setReportLoading(false);
    }
  };

  const loadQuotes = async (sym: string) => {
    setQuoteLoading(true);
    try {
      const [respYf, respAlpaca] = await Promise.all([
        fetch(`/api/market-data/quote?symbol=${encodeURIComponent(sym)}&provider=yfinance`),
        fetch(`/api/market-data/quote?symbol=${encodeURIComponent(sym)}&provider=alpaca`),
      ]);
      if (respYf.ok) {
        const dataYf = (await respYf.json()) as MarketDataResearchQuote;
        setYfinanceQuote(dataYf);
        setActiveQuote(dataYf);
      }
      if (respAlpaca.ok) {
        const dataAlpaca = (await respAlpaca.json()) as MarketDataResearchQuote;
        setAlpacaQuote(dataAlpaca);
      }
    } catch {
      // Ignore
    } finally {
      setQuoteLoading(false);
    }
  };

  const loadFundamentals = async (sym: string) => {
    setFundamentalsLoading(true);
    try {
      const resp = await fetch(`/api/market-data/fundamentals?symbol=${encodeURIComponent(sym)}`);
      if (resp.ok) {
        const data = (await resp.json()) as MarketDataResearchCompanyFundamentals;
        setFundamentals(data);
      }
    } catch {
      // Ignore
    } finally {
      setFundamentalsLoading(false);
    }
  };

  const loadHistoricalBars = async (
    sym: string,
    timeframe: string,
    limit: number,
    provider: "yfinance" | "alpaca" = barProvider,
  ) => {
    setBarsLoading(true);
    try {
      const resp = await fetch(
        `/api/market-data/bars?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(timeframe)}&limit=${limit}&provider=${provider}`,
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          count: number;
          bars: MarketDataResearchHistoricalBar[];
          source?: string;
          timestamp?: string;
          provider?: string;
          provenance?: MarketDataResearchProvenance;
        };
        setBars(data.bars || []);
        setBarsMeta({
          source: data.source,
          timestamp: data.timestamp,
          provider: data.provider,
          provenance: data.provenance ?? data.bars?.[0]?.provenance,
        });
      }
    } catch {
      // Ignore
    } finally {
      setBarsLoading(false);
    }
  };

  const loadAlpacaTraces = async () => {
    setTracesLoading(true);
    try {
      const resp = await fetch("/api/audit?limit=50");
      if (resp.ok) {
        const data = (await resp.json()) as any;
        const events = Array.isArray(data?.events) ? data.events : [];
        const alpacaEvents = events.filter(
          (e: any) =>
            e.type?.startsWith("alpaca") || e.agent === "trading" || e.agent === "research",
        );
        setAlpacaTraces(alpacaEvents);
      }
    } catch {
      // Ignore
    } finally {
      setTracesLoading(false);
    }
  };

  const loadAlpacaAccountAndPositions = async () => {
    setAlpacaAccountLoading(true);
    try {
      const [accRes, posRes] = await Promise.all([
        fetch("/api/market-data/alpaca/account").catch(() => null),
        fetch("/api/market-data/alpaca/positions").catch(() => null),
      ]);
      if (accRes && accRes.ok) {
        const accData = (await accRes.json()) as any;
        setAlpacaAccount(accData.account || accData);
      }
      if (posRes && posRes.ok) {
        const posData = (await posRes.json()) as any;
        setAlpacaPositions(posData.positions || []);
      }
      await loadAlpacaTraces();
    } catch {
      // Ignore
    } finally {
      setAlpacaAccountLoading(false);
    }
  };

  const loadAlpacaSnapshot = async (sym: string) => {
    setSnapshotLoading(true);
    try {
      const resp = await fetch(`/api/market-data/snapshot?symbol=${encodeURIComponent(sym)}`);
      if (resp.ok) {
        const data = (await resp.json()) as AlpacaMarketSnapshot;
        setSnapshot(data);
      }
      await loadAlpacaTraces();
    } catch {
      // Ignore
    } finally {
      setSnapshotLoading(false);
    }
  };

  const runComparison = async (symbolsStr: string) => {
    setCompareLoading(true);
    const syms = symbolsStr
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    try {
      const resp = await fetch("/api/market-data/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbols: syms }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          count: number;
          comparison: Array<{
            symbol: string;
            quote: MarketDataResearchQuote;
            fundamentals: MarketDataResearchCompanyFundamentals;
          }>;
        };
        setComparisonResults(data.comparison || []);
      }
    } catch {
      // Ignore
    } finally {
      setCompareLoading(false);
    }
  };

  const askInChat = (prompt = nlqQuery) => {
    const query = prompt.trim();
    if (query) onSendPrompt?.(query, `Market Data Research · ${subTab}`);
  };

  const copyDidToClipboard = (did: string) => {
    navigator.clipboard.writeText(did);
    setCopiedDid(true);
    setTimeout(() => setCopiedDid(false), 2000);
  };

  const recommendationToneFor = (rec?: string): BadgeTone => {
    if (!rec) return "neutral";
    const lower = rec.toLowerCase();
    if (lower.includes("strong_buy") || lower.includes("strong buy")) return "success";
    if (lower.includes("buy")) return "success";
    if (lower.includes("underperform") || lower.includes("sell")) return "danger";
    return "neutral";
  };

  return (
    <>
      <div>
        <Flex gap="2" wrap>
          <Badge tone="info" dot>
            Yahoo Finance Engine
          </Badge>
          <Badge tone="success" dot>
            Alpaca Data v2 (Paper &amp; Live)
          </Badge>
        </Flex>

        {/* Research Agent DID Box */}

        <Card>
          <span className="ui-meta-sm">Research Agent DID</span>
          <Flex gap="2" align="center">
            <code title={researchAgentDid}>did:agent:…:research</code>
            <Button
              type="button"
              onClick={() => copyDidToClipboard(researchAgentDid)}
              title="Copy W3C Agent DID"
            >
              {copiedDid ? "✓" : "📋"}
            </Button>
          </Flex>
          <Badge tone="success">🛡️ Cryptographic Research Attestation</Badge>
        </Card>
      </div>

      <PageSection>
        {/* Symbol Search & Selector Bar */}
        <Flex justify="between" align="center" gap="2" wrap>
          <Flex gap="2" align="center">
            <span className="ui-meta-sm">Active Symbol:</span>
            <Badge tone="accent">{activeSymbol}</Badge>
            <span className="ui-meta">{activeQuote?.companyName || "Loading…"}</span>
          </Flex>

          <Flex gap="2" align="center">
            <TextInput
              type="text"
              placeholder="Search ticker (e.g. AAPL, MSFT, BTC/USD)"
              value={symbolInput}
              onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter" && symbolInput.trim()) {
                  handleAnalyzeTicker(symbolInput.trim());
                }
              }}
            />
            <Button
              type="button"
              onClick={() => {
                if (symbolInput.trim()) handleAnalyzeTicker(symbolInput.trim());
              }}
            >
              🔍 Analyze Ticker
            </Button>
            {onTradeSymbol && (
              <Button
                type="button"
                title="Trade this symbol via E*TRADE"
                onClick={() => onTradeSymbol(activeSymbol)}
              >
                ⚡ Trade on E*TRADE →
              </Button>
            )}
          </Flex>
        </Flex>

        {/* Universal Capability Navigation Bar */}
        <CapabilityNavBar
          ariaLabel="Research &amp; Due Diligence Modes"
          activeTabId={subTab}
          onTabChange={handleTabChange}
          tabs={[
            {
              id: "screener",
              label: "Yahoo Screener",
              icon: "🔍",
              tooltip: {
                eyebrow: "MARKET DATA SCREENER",
                title: "Yahoo Finance Screener",
                description:
                  "Filter active stocks, top gainers, and top losers without requiring broker credentials.",
              },
            },
            {
              id: "report",
              label: "Research Report",
              icon: "🔬",
              badge: "AI",
              badgeType: "cyan",
              tooltip: {
                eyebrow: "AI RESEARCH ENGINE",
                title: "Autonomous Research Report",
                description:
                  "Deep AI-generated equity research synthesizing fundamentals, news, valuations, and risk factors.",
              },
            },
            {
              id: "quoting",
              label: "Multi-Provider Quotes",
              icon: "📊",
              tooltip: {
                eyebrow: "REAL-TIME QUOTE AGGREGATION",
                title: "Multi-Provider Quoting",
                description:
                  "Compare bid/ask spreads, volume, and Level 1 quotes across Yahoo Finance and Alpaca.",
              },
            },
            {
              id: "fundamentals",
              label: "Fundamentals & Valuations",
              icon: "⚖️",
              tooltip: {
                eyebrow: "FINANCIAL METRICS",
                title: "Fundamentals & Valuations",
                description:
                  "Analyze balance sheets, P/E ratios, EBITDA, cash flow, and valuation multiples.",
              },
            },
            {
              id: "bars",
              label: "Historical Price Bars",
              icon: "📈",
              badge: bars.length > 0 ? String(bars.length) : undefined,
              badgeType: "default",
              tooltip: {
                eyebrow: "PRICE TIME-SERIES",
                title: "Historical OHLCV Bars",
                description:
                  "Interactive historical candlesticks, moving averages, and volume across multiple timeframes.",
              },
            },
            {
              id: "snapshot",
              label: "Alpaca Snapshot",
              icon: "⚡",
              tooltip: {
                eyebrow: "MARKET SNAPSHOT API",
                title: "Alpaca Market Snapshot",
                description:
                  "Live minute-by-minute bar snapshots and latest trades via Alpaca Market Data v2.",
              },
            },
            {
              id: "compare",
              label: "Peer Comparison",
              icon: "🔄",
              tooltip: {
                eyebrow: "PEER GROUP BENCHMARKING",
                title: "Multi-Stock Valuation Comparison",
                description:
                  "Side-by-side comparison of valuation metrics, margins, and performance for multiple tickers.",
              },
            },
          ]}
          rightContent={<CopilotTriggerButton label="✨ Ask Copilot" />}
        />

        {/* SUBTAB 0: YAHOO FINANCE LIVE MARKET SCREENER */}
        {subTab === "screener" && (
          <Stack gap="4">
            <Card>
              <Flex justify="between" align="start" gap="2">
                <div>
                  <CardHeader title="📊 Yahoo Finance Live Market Screener" />
                  <p className="ui-meta">
                    Real-time Level 1 quotes, daily changes, dynamic RSI-14 momentum, and
                    institutional P/E valuations powered 100% by Yahoo Finance API.
                  </p>
                </div>
                <Flex gap="2">
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => fetchScreener()}
                    disabled={screenerLoading}
                    loading={screenerLoading}
                  >
                    <span>🔄</span>
                    {"Refresh Screener"}
                  </Button>
                </Flex>
              </Flex>
            </Card>

            {/* Active Ticker Dual-Feed & Alpaca Real-Time Intelligence Card (On-Page Screener Integration) */}
            <Card>
              <Flex justify="between" align="center" gap="2" wrap>
                <Flex gap="2" align="center">
                  <strong>{activeSymbol}</strong>
                  <span className="ui-meta">
                    {activeQuote?.companyName ||
                      activeQuote?.name ||
                      yfinanceQuote?.companyName ||
                      yfinanceQuote?.name ||
                      `${activeSymbol} Equity`}
                  </span>
                  <Badge tone="neutral">Active Analyzed Security</Badge>
                </Flex>
                <Flex gap="2" align="center">
                  <Badge tone={yfinanceQuote?.provenance === "live" ? "success" : "warning"} dot>
                    {yfinanceQuote?.provenance === "live"
                      ? "Yahoo Finance Live"
                      : "Yahoo Finance — non-live market data"}
                  </Badge>
                  <Badge tone="warning" dot>
                    Alpaca Market Data v2 (On-Page)
                  </Badge>
                  <Button
                    variant="secondary"
                    tone="subtle"
                    size="sm"
                    type="button"
                    onClick={() => loadAllSymbolData(activeSymbol)}
                    disabled={quoteLoading || snapshotLoading}
                    loading={quoteLoading || snapshotLoading}
                  >
                    {"🔄 Refresh Dual Feeds"}
                  </Button>
                </Flex>
              </Flex>

              {/* Same-profile disclosure (issue 117): when neither feed is live,
                both cards show the SAME market-data profile — say so plainly
                instead of presenting two independent live sources. */}
              {yfinanceQuote &&
                alpacaQuote &&
                yfinanceQuote.provenance !== "live" &&
                alpacaQuote.provenance !== "live" && (
                  <div
                    role="note"
                    style={{
                      margin: "0.25rem 0 0.5rem",
                      padding: "var(--space-2) var(--space-2-5)",
                      borderRadius: "8px",
                      border: "1px solid var(--color-warning)",
                      color: "var(--color-warning)",
                      fontSize: "var(--font-size-caption)",
                      fontWeight: 600,
                    }}
                  >
                    ⚠ Both feeds are currently serving the same non-live market-data profile for{" "}
                    {activeSymbol} — they are not two independent live sources.
                  </div>
                )}

              {/* Dual Feed Columns: Yahoo Finance & Alpaca side-by-side */}
              <Grid autoFit minColumnWidth="md" gap="2">
                {/* Yahoo Finance Card */}
                <Card>
                  <Flex justify="between" align="center" gap="2">
                    <strong>📊 Yahoo Finance Feed</strong>
                    <Flex as="span" inline gap="1-5" align="center">
                      <MarketDataResearchProvenanceBadge
                        provenance={yfinanceQuote?.provenance}
                        note={yfinanceQuote?.note}
                      />
                      <span className="ui-meta-sm">{yfinanceQuote?.marketState || "REGULAR"}</span>
                    </Flex>
                  </Flex>
                  <Flex justify="between" align="center" gap="2">
                    <strong>
                      ${Number(yfinanceQuote?.price || activeQuote?.price || 0).toFixed(2)}
                    </strong>
                    <Badge tone={(yfinanceQuote?.change || 0) >= 0 ? "success" : "danger"}>
                      {(yfinanceQuote?.change || 0) >= 0 ? "+" : ""}
                      {Number(yfinanceQuote?.change || 0).toFixed(2)} (
                      {Number(yfinanceQuote?.changePercent || 0).toFixed(2)}%)
                    </Badge>
                  </Flex>
                  <Grid columns={2} gap="2">
                    <div>
                      <span className="ui-meta-sm">Bid / Ask: </span>
                      <strong>
                        ${Number(yfinanceQuote?.bid || 0).toFixed(2)} / $
                        {Number(yfinanceQuote?.ask || 0).toFixed(2)}
                      </strong>
                    </div>
                    <div>
                      <span className="ui-meta-sm">Day Range: </span>
                      <strong>
                        ${Number(yfinanceQuote?.low ?? yfinanceQuote?.dayLow ?? 0).toFixed(2)} - $
                        {Number(yfinanceQuote?.high ?? yfinanceQuote?.dayHigh ?? 0).toFixed(2)}
                      </strong>
                    </div>
                    <div>
                      <span className="ui-meta-sm">Volume: </span>
                      <strong>{Number(yfinanceQuote?.volume || 0).toLocaleString()}</strong>
                    </div>
                    <div>
                      <span className="ui-meta-sm">P/E Ratio: </span>
                      <strong>
                        {yfinanceQuote?.trailingPE || yfinanceQuote?.peRatio
                          ? Number(yfinanceQuote?.trailingPE || yfinanceQuote?.peRatio).toFixed(1)
                          : "N/A"}
                      </strong>
                    </div>
                  </Grid>
                </Card>

                {/* Alpaca Market Data v2 Card */}
                <Card>
                  <Flex justify="between" align="center" gap="2">
                    <strong>🦙 Alpaca Market Data v2</strong>
                    <Flex as="span" inline gap="1-5" align="center">
                      <MarketDataResearchProvenanceBadge
                        provenance={alpacaQuote?.provenance ?? snapshot?.provenance}
                        note={alpacaQuote?.note ?? snapshot?.note}
                      />
                      <Badge tone="neutral">
                        {snapshot
                          ? snapshot.provenance === "live"
                            ? "Live Snapshot"
                            : "Market Data Profile Snapshot"
                          : "Alpaca Feed"}
                      </Badge>
                    </Flex>
                  </Flex>
                  <Flex justify="between" align="center" gap="2">
                    <strong>
                      $
                      {Number(
                        alpacaQuote?.price ||
                          snapshot?.latestTrade?.price ||
                          yfinanceQuote?.price ||
                          0,
                      ).toFixed(2)}
                    </strong>
                    <span className="ui-meta-sm">
                      NBBO Spread:{" "}
                      <strong>
                        {alpacaQuote?.ask && alpacaQuote?.bid
                          ? `$${(alpacaQuote.ask - alpacaQuote.bid).toFixed(3)}`
                          : "—"}
                      </strong>
                    </span>
                  </Flex>
                  <Grid columns={2} gap="2">
                    <div>
                      <span className="ui-meta-sm">NBBO Bid/Ask: </span>
                      <strong>
                        $
                        {Number(alpacaQuote?.bid || snapshot?.latestQuote?.bidPrice || 0).toFixed(
                          2,
                        )}{" "}
                        / $
                        {Number(alpacaQuote?.ask || snapshot?.latestQuote?.askPrice || 0).toFixed(
                          2,
                        )}
                      </strong>
                    </div>
                    <div>
                      <span className="ui-meta-sm">Latest Trade: </span>
                      <strong>
                        {snapshot?.latestTrade
                          ? `$${snapshot.latestTrade.price} (${snapshot.latestTrade.size} shs)`
                          : "Awaiting trade data"}
                      </strong>
                    </div>
                    <div>
                      <span className="ui-meta-sm">Minute Bar: </span>
                      <strong>
                        {snapshot?.minuteBar
                          ? `H: $${snapshot.minuteBar.high} L: $${snapshot.minuteBar.low}`
                          : "Aggregating…"}
                      </strong>
                    </div>
                    <div>
                      <span className="ui-meta-sm">Daily VWAP: </span>
                      <strong>
                        {snapshot?.dailyBar?.vwap
                          ? `$${Number(snapshot.dailyBar.vwap).toFixed(2)}`
                          : "—"}
                      </strong>
                    </div>
                  </Grid>
                </Card>
              </Grid>

              {/* Quick Action Navigation & Drawer Toggle */}
              <div
                style={{
                  display: "flex",
                  gap: "var(--space-2)",
                  flexWrap: "wrap",
                  alignItems: "center",
                  paddingTop: "var(--space-1)",
                }}
              >
                <span
                  style={{
                    fontSize: "var(--font-size-caption)",
                    color: "var(--color-text-muted)",
                    fontWeight: 600,
                  }}
                >
                  Deep-Dive Analysis:
                </span>
                <Button
                  variant="secondary"
                  tone="subtle"
                  size="sm"
                  type="button"
                  onClick={() => handleTabChange("report")}
                >
                  🔬 In-Depth AI Research Report →
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  tone={showAlpacaDrawerOnScreener ? "solid" : "subtle"}
                  aria-pressed={showAlpacaDrawerOnScreener}
                  type="button"
                  onClick={() => setShowAlpacaDrawerOnScreener(!showAlpacaDrawerOnScreener)}
                >
                  {showAlpacaDrawerOnScreener
                    ? "▲ Hide Alpaca Snapshot Drawer"
                    : "▼ Expand Alpaca Snapshot Drawer (On-Page)"}
                </Button>
                <Button
                  variant="secondary"
                  tone="subtle"
                  size="sm"
                  type="button"
                  onClick={() => handleTabChange("fundamentals")}
                >
                  ⚖️ Fundamentals &amp; Multiples →
                </Button>
                <Button
                  variant="secondary"
                  tone="subtle"
                  size="sm"
                  type="button"
                  onClick={() => handleTabChange("bars")}
                >
                  📈 Candlestick Bars →
                </Button>
                {onTradeSymbol && (
                  <Button
                    variant="primary"
                    type="button"
                    onClick={() => onTradeSymbol(activeSymbol)}
                    style={{ marginLeft: "auto" }}
                  >
                    ⚡ Trade {activeSymbol} on E*TRADE
                  </Button>
                )}
              </div>

              {/* Expandable Alpaca Snapshot Drawer right inside the Screener page */}
              {showAlpacaDrawerOnScreener && snapshot && (
                <div
                  style={{
                    background: "var(--color-surface-sunken)",
                    border: "1px dashed var(--color-warning)",
                    borderRadius: "10px",
                    padding: "var(--space-4)",
                    marginTop: "0.5rem",
                  }}
                >
                  <CardHeader
                    title={
                      <>
                        🦙 Alpaca Market Snapshot{" "}
                        {snapshot.provenance === "live" ? "Live" : "Market Data Profile"} Inspection
                        — {activeSymbol}
                      </>
                    }
                  />
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                      gap: "var(--space-3)",
                      fontSize: "var(--font-size-body-sm)",
                    }}
                  >
                    <div
                      style={{
                        background: "var(--color-card)",
                        border: "1px solid var(--color-border-subtle)",
                        padding: "var(--space-2-5)",
                        borderRadius: "6px",
                      }}
                    >
                      <div style={{ color: "var(--color-text-muted)" }}>Latest Execution Trade</div>
                      <div
                        style={{
                          fontWeight: 700,
                          color: "var(--color-text-primary)",
                          fontSize: "1rem",
                        }}
                      >
                        ${snapshot.latestTrade?.price || "N/A"}
                      </div>
                      <div
                        style={{
                          fontSize: "var(--font-size-caption)",
                          color: "var(--color-text-dim)",
                        }}
                      >
                        Size: {snapshot.latestTrade?.size || 0} •{" "}
                        {snapshot.latestTrade?.timestamp || "live"}
                      </div>
                    </div>
                    <div
                      style={{
                        background: "var(--color-card)",
                        border: "1px solid var(--color-border-subtle)",
                        padding: "var(--space-2-5)",
                        borderRadius: "6px",
                      }}
                    >
                      <div style={{ color: "var(--color-text-muted)" }}>Minute Bar Snapshot</div>
                      <div style={{ fontWeight: 700, color: "var(--color-text-primary)" }}>
                        Close: ${snapshot.minuteBar?.close || "N/A"}
                      </div>
                      <div
                        style={{
                          fontSize: "var(--font-size-caption)",
                          color: "var(--color-text-dim)",
                        }}
                      >
                        O: {snapshot.minuteBar?.open} H: {snapshot.minuteBar?.high} L:{" "}
                        {snapshot.minuteBar?.low}
                      </div>
                    </div>
                    <div
                      style={{
                        background: "var(--color-card)",
                        border: "1px solid var(--color-border-subtle)",
                        padding: "var(--space-2-5)",
                        borderRadius: "6px",
                      }}
                    >
                      <div style={{ color: "var(--color-text-muted)" }}>Daily Bar &amp; VWAP</div>
                      <div style={{ fontWeight: 700, color: "var(--color-text-primary)" }}>
                        VWAP: $
                        {snapshot.dailyBar?.vwap
                          ? Number(snapshot.dailyBar.vwap).toFixed(2)
                          : "N/A"}
                      </div>
                      <div
                        style={{
                          fontSize: "var(--font-size-caption)",
                          color: "var(--color-text-dim)",
                        }}
                      >
                        Volume: {snapshot.dailyBar?.volume?.toLocaleString() || 0}
                      </div>
                    </div>
                    <div
                      style={{
                        background: "var(--color-card)",
                        border: "1px solid var(--color-border-subtle)",
                        padding: "var(--space-2-5)",
                        borderRadius: "6px",
                      }}
                    >
                      <div style={{ color: "var(--color-text-muted)" }}>Prev Daily Bar</div>
                      <div style={{ fontWeight: 700, color: "var(--color-text-primary)" }}>
                        Close: ${snapshot.prevDailyBar?.close || "N/A"}
                      </div>
                      <div
                        style={{
                          fontSize: "var(--font-size-caption)",
                          color: "var(--color-text-dim)",
                        }}
                      >
                        H: {snapshot.prevDailyBar?.high} L: {snapshot.prevDailyBar?.low}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </Card>

            {/* Screener Controls Bar */}
            <Flex gap="2" wrap align="end">
              <TextInput
                label="Search Ticker / Company"
                type="text"
                placeholder="e.g. NVDA, Apple, Semiconductors…"
                value={screenerSearch}
                onChange={(e) => setScreenerSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") fetchScreener();
                }}
              />

              <Select
                label="Sector"
                value={screenerSector}
                onChange={(e) => {
                  setScreenerSector(e.target.value);
                  fetchScreener({ sector: e.target.value });
                }}
              >
                <option value="all">All Sectors</option>
                <option value="Semiconductors">Semiconductors</option>
                <option value="Technology">Technology</option>
                <option value="Communication Services">Communication Services</option>
                <option value="Consumer Discretionary">Consumer Discretionary</option>
              </Select>

              <FieldShell id="marketdata-quick-presets" label="Quick Presets">
                <Flex gap="1-5">
                  <Button
                    type="button"
                    variant="secondary"
                    tone={screenerGainersOnly ? "solid" : "subtle"}
                    onClick={() => {
                      const next = !screenerGainersOnly;
                      setScreenerGainersOnly(next);
                      if (next) setScreenerLosersOnly(false);
                      fetchScreener({ gainersOnly: next, losersOnly: false });
                    }}
                  >
                    🚀 Gainers
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    tone={screenerLosersOnly ? "solid" : "subtle"}
                    onClick={() => {
                      const next = !screenerLosersOnly;
                      setScreenerLosersOnly(next);
                      if (next) setScreenerGainersOnly(false);
                      fetchScreener({ losersOnly: next, gainersOnly: false });
                    }}
                  >
                    📉 Losers
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    tone="subtle"
                    onClick={() => {
                      setScreenerSearch("");
                      setScreenerSector("all");
                      setScreenerGainersOnly(false);
                      setScreenerLosersOnly(false);
                      setScreenerMinRsi(undefined);
                      setScreenerMaxRsi(undefined);
                      fetchScreener({
                        search: "",
                        sector: "all",
                        gainersOnly: false,
                        losersOnly: false,
                        minRsi: undefined,
                        maxRsi: undefined,
                      });
                    }}
                  >
                    Reset
                  </Button>
                </Flex>
              </FieldShell>

              <Button
                type="button"
                variant="primary"
                onClick={() => fetchScreener()}
                disabled={screenerLoading}
                loading={screenerLoading}
              >
                {"🔍 Run Scan"}
              </Button>
            </Flex>

            {/* Screener Results Meta */}
            <Flex justify="between" align="center" gap="2" wrap>
              <span>
                <strong>Filtered:</strong> {screenerSummary} • <strong>Matches:</strong>{" "}
                {screenerStocks.length} equities
              </span>
              <span>
                Data Source: <strong>Yahoo Finance Engine</strong>{" "}
                {screenerLastScanned ? `• ${screenerLastScanned}` : ""}
              </span>
            </Flex>
            {screenerError && !screenerOffer402 && <Notice tone="danger">{screenerError}</Notice>}
            {screenerError && screenerOffer402 && (
              <UpgradeOffer
                trigger="manual_402"
                family="stock"
                runRequestId={screenerOffer402.runRequestId}
                fallback={screenerError}
              />
            )}

            {/* Table */}
            {screenerLoading ? (
              <Spinner size="lg" label="Scanning equities universe via Yahoo Finance API…" />
            ) : (
              <Table
                containerClassName="trading-table-container"
                columns={[
                  {
                    key: "security",
                    header: "Security",
                    render: (stock) => (
                      <Stack>
                        <span style={{ fontWeight: 700, color: "var(--color-accent)" }}>
                          {stock.symbol}
                        </span>
                        <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                          {stock.companyName}
                        </span>
                      </Stack>
                    ),
                  },
                  {
                    key: "sector",
                    header: "Sector",
                    render: (stock) => (
                      <span
                        style={{
                          fontSize: "var(--font-size-body-sm)",
                          color: "var(--color-text-secondary)",
                        }}
                      >
                        {stock.sector}
                      </span>
                    ),
                  },
                  {
                    key: "price",
                    header: "Price (YF)",
                    align: "right",
                    render: (stock) => (
                      <span style={{ fontWeight: 700 }}>
                        ${Number(stock.lastPrice || stock.price || 0).toFixed(2)}
                      </span>
                    ),
                  },
                  {
                    key: "change",
                    header: "Change (1D)",
                    align: "right",
                    render: (stock) => (
                      <Badge tone={stock.change >= 0 ? "success" : "danger"}>
                        {stock.change >= 0 ? "+" : ""}
                        {Number(stock.change || 0).toFixed(2)} (
                        {Number(stock.changePercent || 0).toFixed(2)}%)
                      </Badge>
                    ),
                  },
                  {
                    key: "pe",
                    header: "P/E Ratio",
                    align: "right",
                    render: (stock) => (
                      <span style={{ color: "var(--color-text-muted)" }}>
                        {stock.peRatio ? Number(stock.peRatio).toFixed(1) : "N/A"}
                      </span>
                    ),
                  },
                  {
                    key: "marketCap",
                    header: "Market Cap",
                    align: "right",
                    render: (stock) => (
                      <span style={{ color: "var(--color-text-muted)" }}>
                        {stock.marketCap ? `$${Number(stock.marketCap).toFixed(1)}B` : "N/A"}
                      </span>
                    ),
                  },
                  {
                    key: "rsi",
                    header: "RSI (14)",
                    align: "center",
                    render: (stock) => (
                      <Badge
                        tone={
                          stock.rsi14 > 70 ? "danger" : stock.rsi14 < 35 ? "success" : "neutral"
                        }
                      >
                        {stock.rsi14 ? stock.rsi14.toFixed(1) : "50.0"}
                      </Badge>
                    ),
                  },
                  {
                    key: "momentum",
                    header: "Momentum Signal",
                    render: (stock) => (
                      <Stack>
                        <span
                          style={{
                            fontSize: "var(--font-size-caption)",
                            fontWeight: 600,
                            color:
                              stock.changePercent > 0
                                ? "var(--color-success)"
                                : "var(--color-warning)",
                          }}
                        >
                          {stock.signal || "RANGE_BOUND"}
                        </span>
                        <span
                          style={{
                            fontSize: "var(--font-size-caption)",
                            color: "var(--color-text-dim)",
                          }}
                        >
                          Score: {stock.momentumScore || 50}/100
                        </span>
                      </Stack>
                    ),
                  },
                  {
                    key: "alpaca",
                    header: "Alpaca Feed",
                    align: "center",
                    render: (stock) => (
                      <Button
                        variant="secondary"
                        size="sm"
                        tone={activeSymbol === stock.symbol ? "solid" : "subtle"}
                        aria-pressed={activeSymbol === stock.symbol}
                        type="button"
                        title={`Inspect live Alpaca quote & snapshot for ${stock.symbol}`}
                        onClick={() => {
                          setSymbolInput(stock.symbol);
                          handleAnalyzeTicker(stock.symbol);
                        }}
                      >
                        {activeSymbol === stock.symbol &&
                        (alpacaQuote?.price || snapshot?.latestTrade?.price)
                          ? `🦙 $${Number(alpacaQuote?.price || snapshot?.latestTrade?.price || 0).toFixed(2)}`
                          : "🦙 Alpaca Quote"}
                      </Button>
                    ),
                  },
                  {
                    key: "actions",
                    header: "Actions",
                    align: "center",
                    render: (stock) => (
                      <Flex gap="1-5" justify="center">
                        <Button
                          variant="secondary"
                          tone="subtle"
                          size="sm"
                          type="button"
                          title="Generate AI Research Report with Yahoo Finance & Alpaca"
                          onClick={() => {
                            setActiveSymbol(stock.symbol);
                            loadAllSymbolData(stock.symbol);
                            handleTabChange("report");
                          }}
                        >
                          🔬 Report
                        </Button>
                        <Button
                          variant="secondary"
                          tone="subtle"
                          size="sm"
                          type="button"
                          title="Inspect Fundamentals & Valuations via Yahoo Finance"
                          onClick={() => {
                            setActiveSymbol(stock.symbol);
                            loadFundamentals(stock.symbol);
                            handleTabChange("fundamentals");
                          }}
                        >
                          ⚖️ Ratios
                        </Button>
                        {onTradeSymbol && (
                          <Button
                            variant="primary"
                            tone="subtle"
                            size="sm"
                            type="button"
                            title="Send to E*TRADE Order Ticket for Execution"
                            onClick={() => onTradeSymbol(stock.symbol)}
                          >
                            ⚡ Trade on E*TRADE
                          </Button>
                        )}
                      </Flex>
                    ),
                  },
                ]}
                rows={screenerStocks}
                rowKey={(stock) => stock.symbol}
              />
            )}
            <ResearchReportActions
              title={`${activeSymbol} stock research`}
              query={
                nlqQuery ||
                `Run full market-data research on ${activeSymbol} using connected market-data providers`
              }
              userLogin={user?.login}
              sheets={[
                {
                  name: "Stock screen data",
                  rows: screenerStocks as Array<Record<string, unknown>>,
                },
                {
                  name: "Screen evaluation",
                  rows: [
                    {
                      scannedAt: screenerLastScanned,
                      summary: screenerSummary,
                      matchedCount: screenerStocks.length,
                      search: screenerSearch,
                      sector: screenerSector,
                      gainersOnly: screenerGainersOnly,
                      losersOnly: screenerLosersOnly,
                      minRsi: screenerMinRsi,
                      maxRsi: screenerMaxRsi,
                    },
                  ],
                },
                {
                  name: "Research report",
                  rows: report ? [report as unknown as Record<string, unknown>] : [],
                },
                {
                  name: "Quotes",
                  rows: [activeQuote, yfinanceQuote, alpacaQuote].filter(
                    Boolean,
                  ) as unknown as Array<Record<string, unknown>>,
                },
                {
                  name: "Fundamentals",
                  rows: fundamentals ? [fundamentals as unknown as Record<string, unknown>] : [],
                },
                {
                  name: "Historical bars",
                  rows: bars as unknown as Array<Record<string, unknown>>,
                },
                {
                  name: "Market snapshot",
                  rows: snapshot ? [snapshot as unknown as Record<string, unknown>] : [],
                },
                {
                  name: "Stock comparison",
                  rows: comparisonResults as unknown as Array<Record<string, unknown>>,
                },
              ]}
            />
          </Stack>
        )}

        {/* SUBTAB 1: AUTONOMOUS RESEARCH REPORT */}
        {subTab === "report" && (
          <Stack gap="4">
            <div
              style={{
                display: "flex",
                gap: "var(--space-2)",
                alignItems: "center",
                flexWrap: "wrap",
                marginBottom: "0.75rem",
              }}
            >
              <Button
                variant="secondary"
                size="sm"
                onClick={onReplayStoredReport}
                loading={reportReplayLoading}
                disabled={!activeSymbol}
              >
                Replay stored report
              </Button>
              <span
                style={{ fontSize: "var(--font-size-body-sm)", color: "var(--color-text-muted)" }}
              >
                Replays the newest stored research report for {activeSymbol} — persisted data only,
                no live re-fetch, no re-charge.
              </span>
            </div>
            {reportReplay && !reportReplay.ok && (
              <div
                role="alert"
                style={{
                  marginBottom: "0.75rem",
                  padding: "var(--space-2)",
                  border: "1px solid var(--color-danger)",
                  borderRadius: "8px",
                  fontSize: "var(--font-size-body-sm)",
                }}
              >
                Replay failed — {reportReplay.error}
              </div>
            )}
            {reportReplay?.ok && reportReplay.replay && (
              <div
                role="status"
                style={{
                  marginBottom: "0.75rem",
                  padding: "var(--space-2)",
                  border: "1px solid var(--color-border-subtle)",
                  borderRadius: "8px",
                  fontSize: "var(--font-size-body-sm)",
                }}
              >
                {replaySummary(reportReplay.replay)} (run {reportReplay.replay.originalRunId})
              </div>
            )}
            {reportLoading ? (
              <Spinner
                size="lg"
                label={`Synthesizing Yahoo Finance fundamentals, Alpaca pricing, and AI technical summary for ${activeSymbol}…`}
              />
            ) : report ? (
              <Grid autoFit minColumnWidth="md" gap="3">
                {/* Report Header Card */}
                <Card>
                  <Flex justify="between" align="start" gap="2">
                    <Flex gap="2" align="center">
                      <strong>{report.symbol}</strong>
                      <Stack gap="0">
                        <CardHeader title={report.fundamentals.companyName} />
                        <span className="ui-meta-sm">
                          {report.fundamentals.sector} • {report.fundamentals.industry}
                        </span>
                      </Stack>
                    </Flex>

                    <Stack gap="1" align="end">
                      <strong>${report.quote.price.toFixed(2)}</strong>
                      <Badge tone={report.quote.change >= 0 ? "success" : "danger"}>
                        {report.quote.change >= 0 ? "+" : ""}
                        {report.quote.change.toFixed(2)} (
                        {report.quote.changePercent >= 0 ? "+" : ""}
                        {report.quote.changePercent.toFixed(2)}%)
                      </Badge>
                      <span className="ui-meta-sm">
                        Source: {report.quote.provider.toUpperCase()} Market Data
                      </span>
                      <MarketDataResearchProvenanceBadge provenance={report.provenance} />
                    </Stack>
                  </Flex>

                  {/* Non-live banner (issue 117): a report built on static/generated
                    inputs must not read as live research. */}
                  {report.provenance !== "live" && (
                    <div
                      role="note"
                      style={{
                        margin: "0.5rem 0",
                        padding: "var(--space-2) var(--space-2-5)",
                        borderRadius: "8px",
                        border: "1px solid var(--color-warning)",
                        color: "var(--color-warning)",
                        fontSize: "var(--font-size-body-sm)",
                        fontWeight: 600,
                      }}
                    >
                      🧪 This report is built from {report.provenance} market data — not live market
                      data. Its target is a profile estimate, not analyst consensus, and its
                      technical levels are heuristic formulas.
                    </div>
                  )}

                  {/* AI Research Synthesis Narrative */}
                  <Stack gap="2">
                    <Badge tone="accent">🤖 Autonomous AI Research Synthesis</Badge>
                    <p>{report.aiAnalysis}</p>
                  </Stack>

                  {/* Quick Key Metrics Grid */}
                  <Grid autoFit minColumnWidth="xs" gap="2">
                    <Stack gap="0">
                      <span className="ui-meta-sm">Trailing P/E</span>
                      <strong>{report.fundamentals.peTrailing || "N/A"}</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Forward P/E</span>
                      <strong>{report.fundamentals.peForward || "N/A"}</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">PEG Ratio</span>
                      <strong>{report.fundamentals.pegRatio || "N/A"}</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Beta</span>
                      <strong>{report.fundamentals.beta || "1.00"}</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Market Cap</span>
                      <strong>${(report.fundamentals.marketCap / 1e9).toFixed(1)}B</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">
                        {report.fundamentals.provenance === "live"
                          ? "Consensus Target"
                          : "Profile Target Estimate"}
                      </span>
                      <strong>
                        $
                        {report.fundamentals.targetMeanPrice
                          ? report.fundamentals.targetMeanPrice.toFixed(2)
                          : "N/A"}
                      </strong>
                    </Stack>
                  </Grid>

                  {/* Technical Overview Cards */}
                  <Grid autoFit minColumnWidth="xs" gap="2">
                    <Card>
                      <span className="ui-meta-sm">14-Day RSI</span>
                      <strong>{report.technicalSummary.rsi14}</strong>
                      <meter
                        min={0}
                        max={100}
                        value={report.technicalSummary.rsi14}
                        aria-label="14-day RSI"
                      />
                    </Card>
                    <Card>
                      <span className="ui-meta-sm">MACD Signal</span>
                      <Badge tone="neutral">{report.technicalSummary.macd}</Badge>
                    </Card>
                    <Card>
                      <span className="ui-meta-sm">50 vs 200 SMA Trend</span>
                      <Badge tone="neutral">{report.technicalSummary.trend50vs200SMA}</Badge>
                    </Card>
                    <Card>
                      <span className="ui-meta-sm">Support / Resistance</span>
                      <strong>
                        ${report.technicalSummary.support} / ${report.technicalSummary.resistance}
                      </strong>
                    </Card>
                  </Grid>

                  {/* W3C Agent DID Attestation Stamp */}
                  <Grid autoFit minColumnWidth="sm" gap="2">
                    <Stack gap="0">
                      <span className="ui-meta-sm">Attesting Research Agent:</span>
                      <code>{report.agentAttestation.did}</code>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Cryptographic Signature:</span>
                      <code>{report.agentAttestation.signature.slice(0, 32)}…</code>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Certified Timestamp:</span>
                      <span>{new Date(report.agentAttestation.timestamp).toLocaleString()}</span>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Attested Data Provenance:</span>
                      <span>{report.agentAttestation.provenance}</span>
                    </Stack>
                  </Grid>
                </Card>

                {/* Right Side: Analyst Rating & Action Card */}
                <Stack gap="3">
                  <Card>
                    <SmallHeader
                      title={
                        report.fundamentals.provenance === "live"
                          ? "Wall Street Consensus"
                          : "Market Data Profile Rating — not live consensus"
                      }
                    />
                    <Badge tone={recommendationToneFor(report.analystRating)}>
                      {report.analystRating}
                    </Badge>
                    <Stack gap="1">
                      <Flex justify="between" gap="2">
                        <span>Low Target:</span>
                        <span>${report.fundamentals.targetLowPrice?.toFixed(2) || "N/A"}</span>
                      </Flex>
                      <Flex justify="between" gap="2">
                        <span>Mean Target:</span>
                        <strong>${report.fundamentals.targetMeanPrice?.toFixed(2) || "N/A"}</strong>
                      </Flex>
                      <Flex justify="between" gap="2">
                        <span>High Target:</span>
                        <span>${report.fundamentals.targetHighPrice?.toFixed(2) || "N/A"}</span>
                      </Flex>
                      <p className="ui-meta-sm">
                        {report.fundamentals.provenance === "live"
                          ? `Based on ${report.fundamentals.numberOfAnalystOpinions || 30} Wall Street analyst ratings`
                          : `Targets and the analyst count come from the ${report.fundamentals.provenance} market-data profile — not live Wall Street data.`}
                      </p>
                    </Stack>
                  </Card>

                  <Card>
                    <SmallHeader title="Business Overview" />
                    <p>{report.fundamentals.description}</p>
                  </Card>

                  {onTradeSymbol && (
                    <Button type="button" onClick={() => onTradeSymbol(report.symbol)}>
                      ⚡ Trade {report.symbol} on E*TRADE
                    </Button>
                  )}
                </Stack>
              </Grid>
            ) : (
              <EmptyState title="No research report available." />
            )}
          </Stack>
        )}

        {/* SUBTAB 2: MULTI-PROVIDER QUOTING */}
        {subTab === "quoting" && (
          <Stack gap="4">
            <Grid autoFit minColumnWidth="md" gap="2">
              {/* Yahoo Finance Quote Card */}
              <Card>
                <Flex justify="between" align="center" gap="2">
                  <Flex gap="2" align="center">
                    <CardHeader title="Yahoo Finance Engine" />
                  </Flex>
                  <Flex as="span" inline gap="1-5" align="center">
                    <MarketDataResearchProvenanceBadge
                      provenance={yfinanceQuote?.provenance}
                      note={yfinanceQuote?.note}
                    />
                    <Badge tone="neutral">yfinance API</Badge>
                  </Flex>
                </Flex>

                {yfinanceQuote ? (
                  <Stack gap="3">
                    <Flex justify="between" align="center" gap="2">
                      <strong>${yfinanceQuote.price.toFixed(2)}</strong>
                      <Badge tone={yfinanceQuote.change >= 0 ? "success" : "danger"}>
                        {yfinanceQuote.change >= 0 ? "+" : ""}
                        {yfinanceQuote.change.toFixed(2)} (
                        {yfinanceQuote.changePercent >= 0 ? "+" : ""}
                        {yfinanceQuote.changePercent.toFixed(2)}%)
                      </Badge>
                    </Flex>

                    <Grid columns={4} gap="2">
                      <Stack gap="0">
                        <span className="ui-meta-sm">Bid</span>
                        <strong>
                          {yfinanceQuote.bid !== undefined
                            ? `$${yfinanceQuote.bid.toFixed(2)}`
                            : "—"}
                        </strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Ask</span>
                        <strong>
                          {yfinanceQuote.ask !== undefined
                            ? `$${yfinanceQuote.ask.toFixed(2)}`
                            : "—"}
                        </strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Spread</span>
                        <strong>
                          {yfinanceQuote.ask !== undefined && yfinanceQuote.bid !== undefined
                            ? `$${(yfinanceQuote.ask - yfinanceQuote.bid).toFixed(2)}`
                            : "—"}
                        </strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Open</span>
                        <strong>${yfinanceQuote.open.toFixed(2)}</strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">High</span>
                        <strong>${yfinanceQuote.high.toFixed(2)}</strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Low</span>
                        <strong>${yfinanceQuote.low.toFixed(2)}</strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Volume</span>
                        <strong>{(yfinanceQuote.volume / 1e6).toFixed(2)}M</strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Prev Close</span>
                        <strong>${yfinanceQuote.previousClose.toFixed(2)}</strong>
                      </Stack>
                    </Grid>

                    <Flex justify="between" align="center" gap="2">
                      <span>Protocol: Market Data Query Endpoint</span>
                      <span>Updated: {new Date(yfinanceQuote.timestamp).toLocaleTimeString()}</span>
                    </Flex>
                  </Stack>
                ) : quoteLoading ? (
                  <Spinner size="lg" label="Loading Yahoo Finance quote" />
                ) : (
                  <EmptyState title="No Yahoo Finance quote available" />
                )}
              </Card>

              {/* Alpaca Market Data v2 Quote Card */}
              <Card>
                <Flex justify="between" align="center" gap="2">
                  <Flex gap="2" align="center">
                    <CardHeader title="Alpaca Market Data v2" />
                  </Flex>
                  <Flex as="span" inline gap="1-5" align="center">
                    <MarketDataResearchProvenanceBadge
                      provenance={alpacaQuote?.provenance}
                      note={alpacaQuote?.note}
                    />
                    <Badge tone="neutral">Level 1/2 REST &amp; Paper</Badge>
                  </Flex>
                </Flex>

                {alpacaQuote ? (
                  <Stack gap="3">
                    <Flex justify="between" align="center" gap="2">
                      <strong>${alpacaQuote.price.toFixed(2)}</strong>
                      <Badge tone={alpacaQuote.change >= 0 ? "success" : "danger"}>
                        {alpacaQuote.change >= 0 ? "+" : ""}
                        {alpacaQuote.change.toFixed(2)} ({alpacaQuote.changePercent >= 0 ? "+" : ""}
                        {alpacaQuote.changePercent.toFixed(2)}%)
                      </Badge>
                    </Flex>

                    <Grid columns={4} gap="2">
                      <Stack gap="0">
                        <span className="ui-meta-sm">NBBO Bid</span>
                        <strong>
                          {alpacaQuote.bid !== undefined ? `$${alpacaQuote.bid.toFixed(2)}` : "—"} (
                          {alpacaQuote.bidSize} shs)
                        </strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">NBBO Ask</span>
                        <strong>
                          {alpacaQuote.ask !== undefined ? `$${alpacaQuote.ask.toFixed(2)}` : "—"} (
                          {alpacaQuote.askSize} shs)
                        </strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Spread</span>
                        <strong>
                          {alpacaQuote.ask !== undefined && alpacaQuote.bid !== undefined
                            ? `$${(alpacaQuote.ask - alpacaQuote.bid).toFixed(2)}`
                            : "—"}
                        </strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">VWAP</span>
                        <strong>
                          $
                          {alpacaQuote.vwap
                            ? alpacaQuote.vwap.toFixed(2)
                            : alpacaQuote.price.toFixed(2)}
                        </strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Day High</span>
                        <strong>${alpacaQuote.high.toFixed(2)}</strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Day Low</span>
                        <strong>${alpacaQuote.low.toFixed(2)}</strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Volume</span>
                        <strong>{(alpacaQuote.volume / 1e6).toFixed(2)}M</strong>
                      </Stack>
                      <Stack gap="0">
                        <span className="ui-meta-sm">Prev Close</span>
                        <strong>${alpacaQuote.previousClose.toFixed(2)}</strong>
                      </Stack>
                    </Grid>

                    <Flex justify="between" align="center" gap="2">
                      <span>Protocol: Alpaca v2 Data Gateway</span>
                      <span>Updated: {new Date(alpacaQuote.timestamp).toLocaleTimeString()}</span>
                    </Flex>
                  </Stack>
                ) : quoteLoading ? (
                  <Spinner size="lg" label="Loading Alpaca quote" />
                ) : (
                  <EmptyState title="No Alpaca quote available" />
                )}
              </Card>
            </Grid>
          </Stack>
        )}

        {/* SUBTAB 3: FUNDAMENTALS & VALUATIONS */}
        {subTab === "fundamentals" && (
          <Stack gap="4">
            {fundamentalsLoading ? (
              <Spinner
                size="lg"
                label="Extracting financial ratios and balance sheet metrics from Yahoo Finance…"
              />
            ) : fundamentals ? (
              <Stack gap="4">
                <div
                  style={{
                    display: "flex",
                    gap: "var(--space-2)",
                    alignItems: "center",
                    marginBottom: "0.5rem",
                  }}
                >
                  <MarketDataResearchProvenanceBadge
                    provenance={fundamentals.provenance}
                    note={fundamentals.note}
                  />
                  {fundamentals.provenance !== "live" && (
                    <span
                      style={{
                        fontSize: "var(--font-size-body-sm)",
                        color: "var(--color-text-muted)",
                      }}
                    >
                      {fundamentals.note || "Fundamentals below are not live provider data."}
                    </span>
                  )}
                </div>
                {/* Valuation Multiples */}
                <Card>
                  <SmallHeader title="📊 Valuation Multiples (yfinance)" />
                  <Grid autoFit minColumnWidth="sm" gap="2">
                    <Stack gap="0">
                      <span className="ui-meta-sm">Market Capitalization</span>
                      <strong>${(fundamentals.marketCap / 1e9).toFixed(1)}B</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Enterprise Value</span>
                      <strong>
                        {fundamentals.enterpriseValue
                          ? `$${(fundamentals.enterpriseValue / 1e9).toFixed(1)}B`
                          : "N/A"}
                      </strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Trailing P/E</span>
                      <strong>{fundamentals.peTrailing || "N/A"}</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Forward P/E</span>
                      <strong>{fundamentals.peForward || "N/A"}</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">PEG Ratio (5-yr expected)</span>
                      <strong>{fundamentals.pegRatio || "N/A"}</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Price to Book (MRQ)</span>
                      <strong>{fundamentals.priceToBook || "N/A"}</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Beta (5-yr monthly)</span>
                      <strong>{fundamentals.beta || "1.00"}</strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Dividend Yield</span>
                      <strong>
                        {fundamentals.dividendYield ? `${fundamentals.dividendYield}%` : "0.00%"}
                      </strong>
                    </Stack>
                  </Grid>
                </Card>

                {/* Financial Performance & Margins */}
                <Card>
                  <SmallHeader title="💰 Financial Performance &amp; Margins" />
                  <Grid autoFit minColumnWidth="sm" gap="2">
                    <Stack gap="0">
                      <span className="ui-meta-sm">Total Revenue (TTM)</span>
                      <strong>
                        {fundamentals.revenue
                          ? `$${(fundamentals.revenue / 1e9).toFixed(1)}B`
                          : "N/A"}
                      </strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Gross Profit (TTM)</span>
                      <strong>
                        {fundamentals.grossProfits
                          ? `$${(fundamentals.grossProfits / 1e9).toFixed(1)}B`
                          : "N/A"}
                      </strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">EBITDA</span>
                      <strong>
                        {fundamentals.ebitda
                          ? `$${(fundamentals.ebitda / 1e9).toFixed(1)}B`
                          : "N/A"}
                      </strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Free Cash Flow</span>
                      <strong>
                        {fundamentals.freeCashflow
                          ? `$${(fundamentals.freeCashflow / 1e9).toFixed(1)}B`
                          : "N/A"}
                      </strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Profit Margin</span>
                      <strong>
                        {fundamentals.profitMargins
                          ? `${(fundamentals.profitMargins * 100).toFixed(1)}%`
                          : "N/A"}
                      </strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Operating Margin</span>
                      <strong>
                        {fundamentals.operatingMargins
                          ? `${(fundamentals.operatingMargins * 100).toFixed(1)}%`
                          : "N/A"}
                      </strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">Return on Equity</span>
                      <strong>
                        {fundamentals.returnOnEquity
                          ? `${(fundamentals.returnOnEquity * 100).toFixed(1)}%`
                          : "N/A"}
                      </strong>
                    </Stack>
                    <Stack gap="0">
                      <span className="ui-meta-sm">52-Week Range</span>
                      <strong>
                        ${fundamentals.fiftyTwoWeekLow.toFixed(2)} - $
                        {fundamentals.fiftyTwoWeekHigh.toFixed(2)}
                      </strong>
                    </Stack>
                  </Grid>
                </Card>
              </Stack>
            ) : (
              <EmptyState title="No fundamentals data available." />
            )}
          </Stack>
        )}

        {/* SUBTAB 4: HISTORICAL OHLCV BARS */}
        {subTab === "bars" && (
          <Stack gap="4">
            <Flex justify="between" align="center" gap="2" wrap>
              <span>
                Historical OHLCV Bars for <strong>{activeSymbol}</strong>
              </span>
              <Flex gap="2" align="end">
                <Select
                  label="Feed:"
                  value={barProvider}
                  onChange={(e) => {
                    const p = e.target.value as "yfinance" | "alpaca";
                    setBarProvider(p);
                    loadHistoricalBars(activeSymbol, barTimeframe, barLimit, p);
                  }}
                >
                  <option value="yfinance">Yahoo Finance</option>
                  <option value="alpaca">Alpaca Data v2</option>
                </Select>
                <Select
                  label="Timeframe:"
                  value={barTimeframe}
                  onChange={(e) => {
                    const tf = e.target.value;
                    setBarTimeframe(tf);
                    loadHistoricalBars(activeSymbol, tf, barLimit, barProvider);
                  }}
                >
                  <option value="1D">Daily (1D)</option>
                  <option value="1W">Weekly (1W)</option>
                  <option value="1M">Monthly (1M)</option>
                  <option value="1H">Hourly (1H)</option>
                </Select>
                <Select
                  label="Limit:"
                  value={barLimit}
                  onChange={(e) => {
                    const l = Number(e.target.value);
                    setBarLimit(l);
                    loadHistoricalBars(activeSymbol, barTimeframe, l, barProvider);
                  }}
                >
                  <option value={15}>15 Bars</option>
                  <option value={30}>30 Bars</option>
                  <option value={60}>60 Bars</option>
                  <option value={90}>90 Bars</option>
                </Select>
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  disabled={barsLoading}
                  onClick={() =>
                    loadHistoricalBars(activeSymbol, barTimeframe, barLimit, barProvider)
                  }
                  title="Refresh live market bars"
                  style={{ marginLeft: "0.25rem" }}
                  loading={barsLoading}
                >
                  {"↻ Refresh"}
                </Button>
              </Flex>
            </Flex>

            {barsMeta && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  margin: "0.5rem 0.25rem 0.75rem 0.25rem",
                  fontSize: "var(--font-size-body-sm)",
                  color: "var(--color-text-muted)",
                }}
              >
                <Flex as="span" inline gap="2" align="center">
                  <span>
                    📡 Source:{" "}
                    <strong style={{ color: "var(--color-accent)" }}>
                      {barsMeta.source ||
                        (barProvider === "alpaca"
                          ? "Alpaca Market Data v2"
                          : "Yahoo Finance Chart API")}
                    </strong>
                  </span>
                  <MarketDataResearchProvenanceBadge provenance={barsMeta.provenance} />
                </Flex>
                <span>
                  {barsMeta.provenance === "live" ? "Live Synced" : "Retrieved"}:{" "}
                  {barsMeta.timestamp
                    ? new Date(barsMeta.timestamp).toLocaleTimeString()
                    : new Date().toLocaleTimeString()}
                </span>
              </div>
            )}
            <Table
              containerClassName="bars-table-wrap"
              columns={[
                { key: "date", header: "Date", render: (bar) => <code>{bar.timestamp}</code> },
                { key: "open", header: "Open", render: (bar) => `$${bar.open.toFixed(2)}` },
                { key: "high", header: "High", render: (bar) => `$${bar.high.toFixed(2)}` },
                { key: "low", header: "Low", render: (bar) => `$${bar.low.toFixed(2)}` },
                {
                  key: "close",
                  header: "Close",
                  render: (bar) => (
                    <strong className={bar.close >= bar.open ? "ui-success" : "ui-danger"}>
                      ${bar.close.toFixed(2)}
                    </strong>
                  ),
                },
                {
                  key: "vwap",
                  header: "VWAP",
                  render: (bar) => `$${bar.vwap ? bar.vwap.toFixed(2) : bar.close.toFixed(2)}`,
                },
                {
                  key: "volume",
                  header: "Volume",
                  render: (bar) => `${(bar.volume / 1e6).toFixed(2)}M`,
                },
                {
                  key: "trades",
                  header: "Trades",
                  render: (bar) => (bar.tradeCount ? bar.tradeCount.toLocaleString() : "N/A"),
                },
              ]}
              rows={bars}
              rowKey={(bar, i) => bar.timestamp || String(i)}
              empty={
                barsLoading ? (
                  <Spinner label="Loading historical bars" />
                ) : (
                  <EmptyState title="No bars returned." />
                )
              }
            />
          </Stack>
        )}

        {/* SUBTAB 5: ALPACA MARKET SNAPSHOT */}
        {subTab === "snapshot" && (
          <Stack gap="4">
            {snapshotLoading ? (
              <Spinner
                size="lg"
                label="Querying real-time Level 1/2 snapshot from Alpaca Market Data v2…"
              />
            ) : snapshot ? (
              <Card>
                <Flex justify="between" align="center" gap="2">
                  <Flex gap="2" align="center">
                    <CardHeader title={<>Alpaca Market Data v2 Snapshot: {snapshot.symbol}</>} />
                  </Flex>
                  <Flex as="span" inline gap="1-5" align="center">
                    <MarketDataResearchProvenanceBadge
                      provenance={snapshot.provenance}
                      note={snapshot.note}
                    />
                    <Badge tone="neutral">{snapshot.assetClass.toUpperCase()}</Badge>
                  </Flex>
                </Flex>

                <Grid autoFit minColumnWidth="sm" gap="2">
                  <Stack gap="0">
                    <span className="ui-meta-sm">Latest Executed Trade</span>
                    <strong>${snapshot.latestTrade.price.toFixed(2)}</strong>
                    <span className="ui-meta-sm">
                      Size: {snapshot.latestTrade.size} shares •{" "}
                      {new Date(snapshot.latestTrade.timestamp).toLocaleTimeString()}
                    </span>
                  </Stack>

                  <Stack gap="0">
                    <span className="ui-meta-sm">NBBO Best Bid / Ask</span>
                    <strong>
                      ${snapshot.latestQuote.bidPrice.toFixed(2)} / $
                      {snapshot.latestQuote.askPrice.toFixed(2)}
                    </strong>
                    <span className="ui-meta-sm">
                      Sizes: {snapshot.latestQuote.bidSize} x {snapshot.latestQuote.askSize}
                    </span>
                  </Stack>

                  <Stack gap="0">
                    <span className="ui-meta-sm">Daily Bar (Today)</span>
                    <strong>
                      ${snapshot.dailyBar.low.toFixed(2)} - ${snapshot.dailyBar.high.toFixed(2)}
                    </strong>
                    <span className="ui-meta-sm">
                      Vol: {(snapshot.dailyBar.volume / 1e6).toFixed(2)}M • VWAP: $
                      {snapshot.dailyBar.vwap ? snapshot.dailyBar.vwap.toFixed(2) : "N/A"}
                    </span>
                  </Stack>

                  <Stack gap="0">
                    <span className="ui-meta-sm">Previous Daily Bar</span>
                    <strong>${snapshot.prevDailyBar.close.toFixed(2)} Close</strong>
                    <span className="ui-meta-sm">
                      Range: ${snapshot.prevDailyBar.low.toFixed(2)} - $
                      {snapshot.prevDailyBar.high.toFixed(2)}
                    </span>
                  </Stack>
                </Grid>
              </Card>
            ) : (
              <EmptyState
                title="No snapshot data loaded."
                description="Enter a ticker above and click Search Market Data."
              />
            )}

            <Card>
              <Flex justify="between" align="start" gap="2">
                <Flex align="center" gap="2">
                  <span style={{ fontSize: "1.25rem" }}>🛡️</span>
                  <CardHeader title="Alpaca Agentic Tracing Stream &amp; Provenance Ledger" />
                  <Badge tone="success">W3C DID ATTESTED</Badge>
                </Flex>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={loadAlpacaTraces}
                  disabled={tracesLoading}
                  loading={tracesLoading}
                >
                  {"🔄 Refresh Audit Traces"}
                </Button>
              </Flex>

              <p className="ui-meta" style={{ marginBottom: "1rem" }}>
                Every market inquiry, snapshot lookup, and order routed through Alpaca is
                cryptographically stamped with Agent DID (<code>did:agent:openaimp:trading</code>)
                and recorded in the persistent event ledger (<code>mas_events</code>) for end-to-end
                provenance.
              </p>

              {alpacaTraces.length === 0 ? (
                <div
                  style={{
                    textAlign: "center",
                    padding: "var(--space-4)",
                    color: "var(--color-text-dim)",
                    fontSize: "var(--font-size-body)",
                    background: "var(--color-surface-sunken)",
                    borderRadius: "8px",
                  }}
                >
                  {tracesLoading
                    ? "Querying audit ledger…"
                    : "No Alpaca traces recorded in this session yet. Run a snapshot or quote query above to generate trace telemetry."}
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "var(--space-2-5)",
                    maxHeight: "320px",
                    overflowY: "auto",
                  }}
                >
                  {alpacaTraces.map((tr, idx) => (
                    <div
                      key={tr.id || idx}
                      style={{
                        background: "var(--color-card)",
                        border: "1px solid var(--color-border-subtle)",
                        borderRadius: "8px",
                        padding: "var(--space-3)",
                        fontSize: "var(--font-size-body)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: "4px",
                          flexWrap: "wrap",
                          gap: "var(--space-1)",
                        }}
                      >
                        <Badge tone="accent">{tr.type}</Badge>
                        <span style={{ color: "var(--color-text-dim)", fontSize: "0.75rem" }}>
                          {new Date(tr.created_at).toLocaleTimeString()} (
                          {new Date(tr.created_at).toLocaleDateString()})
                        </span>
                      </div>
                      <div
                        style={{
                          color: "var(--color-text-secondary)",
                          fontSize: "var(--font-size-body-sm)",
                          wordBreak: "break-all",
                          background: "var(--color-surface)",
                          padding: "var(--space-1-5)",
                          borderRadius: "4px",
                        }}
                      >
                        {typeof tr.payload === "string" ? tr.payload : JSON.stringify(tr.payload)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Antigravity MCP Integration Guide */}
              <div
                style={{
                  marginTop: "1.25rem",
                  borderTop: "1px solid var(--color-border-subtle)",
                  paddingTop: "var(--space-4)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "0.5rem",
                  }}
                >
                  <span
                    style={{
                      fontSize: "var(--font-size-body)",
                      fontWeight: 700,
                      color: "var(--color-text-primary)",
                    }}
                  >
                    ⚡ Antigravity &amp; Agent MCP Server Config (Alpaca)
                  </span>
                  <Button
                    variant="primary"
                    type="button"
                    onClick={() => {
                      const cfg = JSON.stringify(
                        {
                          mcpServers: {
                            alpaca: {
                              command: "uvx",
                              args: ["alpaca-mcp-server"],
                              env: {
                                ALPACA_API_KEY: "your_alpaca_api_key",
                                ALPACA_SECRET_KEY: "your_alpaca_secret_key",
                              },
                            },
                          },
                        },
                        null,
                        2,
                      );
                      navigator.clipboard.writeText(cfg);
                      setCopiedMcpConfig(true);
                      setTimeout(() => setCopiedMcpConfig(false), 2000);
                    }}
                  >
                    {copiedMcpConfig ? "✓ Copied Config!" : "📋 Copy MCP Config"}
                  </Button>
                </div>
                <pre
                  style={{
                    margin: 0,
                    background: "var(--color-surface-sunken)",
                    border: "1px solid var(--color-border-subtle)",
                    borderRadius: "6px",
                    padding: "var(--space-3)",
                    fontSize: "var(--font-size-caption)",
                    color: "var(--color-text-primary)",
                    overflowX: "auto",
                  }}
                >
                  {`{
  "mcpServers": {
    "alpaca": {
      "command": "uvx",
      "args": ["alpaca-mcp-server"],
      "env": {
        "ALPACA_API_KEY": "your_alpaca_api_key",
        "ALPACA_SECRET_KEY": "your_alpaca_secret_key"
      }
    }
  }
}`}
                </pre>
              </div>
            </Card>
          </Stack>
        )}

        {/* SUBTAB 6: MULTI-STOCK VALUATION COMPARISON */}
        {subTab === "compare" && (
          <Stack gap="4">
            <Flex gap="2" align="end">
              <TextInput
                label="Compare Tickers:"
                type="text"
                value={compareSymbolsInput}
                onChange={(e) => setCompareSymbolsInput(e.target.value.toUpperCase())}
              />
              <Button
                type="button"
                variant="primary"
                disabled={compareLoading}
                onClick={() => runComparison(compareSymbolsInput)}
                loading={compareLoading}
              >
                {"⚡ Run Valuation Comparison"}
              </Button>
            </Flex>
            <Table
              containerClassName="compare-table-wrap"
              columns={[
                {
                  key: "symbol",
                  header: "Symbol & Company",
                  render: ({ symbol, quote, fundamentals: f }) => (
                    <Flex gap="2" align="center">
                      <Badge tone="accent">{symbol}</Badge>
                      <strong>{f.companyName}</strong>
                      <MarketDataResearchProvenanceBadge
                        provenance={
                          quote.provenance === "live" && f.provenance === "live"
                            ? "live"
                            : quote.provenance === "generated" || f.provenance === "generated"
                              ? "generated"
                              : "static"
                        }
                      />
                    </Flex>
                  ),
                },
                {
                  key: "price",
                  header: "Price",
                  render: ({ quote }) => <strong>${quote.price.toFixed(2)}</strong>,
                },
                {
                  key: "change",
                  header: "24h Change",
                  render: ({ quote }) => (
                    <Badge tone={quote.change >= 0 ? "success" : "danger"}>
                      {quote.change >= 0 ? "+" : ""}
                      {quote.change.toFixed(2)} ({quote.change >= 0 ? "+" : ""}
                      {quote.changePercent.toFixed(2)}%)
                    </Badge>
                  ),
                },
                {
                  key: "marketCap",
                  header: "Market Cap",
                  render: ({ fundamentals: f }) => `$${(f.marketCap / 1e9).toFixed(1)}B`,
                },
                {
                  key: "peTrailing",
                  header: "Trailing P/E",
                  render: ({ fundamentals: f }) => f.peTrailing || "N/A",
                },
                {
                  key: "peForward",
                  header: "Forward P/E",
                  render: ({ fundamentals: f }) => f.peForward || "N/A",
                },
                {
                  key: "peg",
                  header: "PEG Ratio",
                  render: ({ fundamentals: f }) => f.pegRatio || "N/A",
                },
                {
                  key: "pb",
                  header: "Price/Book",
                  render: ({ fundamentals: f }) => f.priceToBook || "N/A",
                },
                { key: "beta", header: "Beta", render: ({ fundamentals: f }) => f.beta || "1.00" },
                {
                  key: "target",
                  header: "Target (Mean)",
                  render: ({ fundamentals: f }) => (
                    <strong>${f.targetMeanPrice?.toFixed(2) || "N/A"}</strong>
                  ),
                },
                {
                  key: "rating",
                  header: "Analyst Rating",
                  render: ({ fundamentals: f }) => (
                    <Badge tone={recommendationToneFor(f.recommendationKey)}>
                      {f.recommendationKey?.toUpperCase() || "BUY"}
                    </Badge>
                  ),
                },
              ]}
              rows={comparisonResults}
              rowKey={({ symbol }) => symbol}
              empty={
                compareLoading ? (
                  <Spinner label="Gathering multi-stock metrics" />
                ) : (
                  <EmptyState title="No stocks to compare." />
                )
              }
            />
          </Stack>
        )}
      </PageSection>
    </>
  );
}
