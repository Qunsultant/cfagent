import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { apiFetch as fetch } from "./apiFetch";
import { platformApiClient } from "./v2/apiClient";
import type { GeneratedPlatformPaths } from "./v2/apiClient";
import { mapScreenErrorFromBody } from "@supra/exp";
import { getDisplayUserDid } from "../agents/did";
import { codedMessage, resolveOutcome } from "../outcomes/outcomeAspects";
import {
  Card,
  Badge,
  CardHeader,
  TextInput,
  Button,
  EmptyState,
  Select,
  Spinner,
  Table,
  Modal,
  Notice,
  PageShell,
  PageSection,
  FieldShell,
  Flex,
  Grid,
  Stack,
  useToast,
} from "./components/ui";
import { PageChromeContext } from "./components/ui/PageShell";
import { getRoute, ROUTES } from "./routes";
import { parseTabFromSearch, subscribeToRouteChanges } from "./router";
import {
  readTenantProvidersState,
  useTenantProviders,
  labelForBroker,
  currentBrokerLabel,
} from "./tenantProviders";
import {
  ETradeQuote,
  ScreenedStockItem,
  ETradeOrderDraft,
  ETradeOrderExecutionResult,
  ETradePosition,
  ETradeAccount,
  ETradeBrokerStatus,
  TradeRecord,
} from "../types";
import type { TradeAssetClass, TradeOrderContext } from "./trading/tradeOrderContext";
import type { OrderTimeInForce } from "../config/orderCapabilities";
import { buildOrderPreviewBody, orderPreviewRefusalMessage } from "./trading/orderPreviewBody";
import { PortfolioRiskPanel } from "./PortfolioRiskPanel";
import { brokerSectionNav } from "./brokerSectionNav";
import type { RiskBroker } from "./portfolioRiskApi";
import { brokerSupports, defaultBrokerId, isBrokerId } from "../trading/client";
// Issue #4649: the one live-mode rule set shared with the settings menu.
import { needsLiveModeForBroker, liveOnlyNoticeCopy } from "./trading/liveMode";
import { submitVoiceTurn } from "./voiceDeskClient";
import {
  createSurfaceVoiceBackend,
  type VoiceBackend,
  type VoiceCaptureHandle,
} from "./voiceBackend";
import { fetchVoiceSurfaceBackend, TRADING_DESK_VOICE_SURFACE } from "./copilotChannelsApi";
import { brokerModeBadge, brokerPresentation } from "../trading/client";
import {
  accountsFromPayload,
  formatMoney,
  formatSignedMoney,
  portfolioFromPayload,
  portfolioSummary,
  heroTradingType,
} from "./brokerPortfolio";
import { AccountPanels } from "./AccountPanels";
import { BrokerPanel } from "./BrokerPanel";
import { AlpacaSignInCard } from "./AlpacaSignInCard";
import {
  accountsEndpoint,
  connectStatusEndpoint,
  diagnosticsEndpoint,
  positionsEndpoint,
  quoteEndpoint,
  statusEndpoint,
  stockScreenEndpoint,
} from "./brokerEndpoints";
import { ErrorBoundary } from "./ErrorBoundary";
import { ScreenersHub } from "./ScreenersHub";
import { GoalScreenPanel } from "./GoalScreenPanel";
import { OodaResearchPage } from "./OodaResearchPage";
import { ReportsPanel } from "./ReportsPanel";
import { ScreeningReviewPanel } from "./ScreeningReviewPanel";
import { TrackRecordPanel } from "./TrackRecordPanel";
import { OrderTicketPanel } from "./OrderTicketPanel";
import { PortfolioPanel } from "./PortfolioPanel";
import { LedgerPanel } from "./LedgerPanel";
import { OmnichannelPanel } from "./OmnichannelPanel";
import { VoicePanel } from "./VoicePanel";
import { OptionsHub, type OptionsHubTab } from "./OptionsHub";
import { EquityHub } from "./EquityHub";
import { StockScreenerV2FluentSurface } from "@supra/exp";
import { BrokerDynamicMenu, type BrokerDynamicMenuProps } from "./BrokerDynamicMenu";
import {
  fetchBrokerEnvironment,
  switchBrokerEnvironment,
  useBrokerEnvironment,
  type BrokerEnvironment,
} from "./brokerEnvironment";
import { safeNumberFormat, safePriceFormat } from "@supra/exp";
import { EtapiConfigModal } from "./options/EtapiConfigModal";
import { RiskAnalysisModal } from "./options/RiskAnalysisModal";
import { TradeExecutionPreview } from "./TradeExecutionPreview";
import type { RiskSubject } from "./options/riskManagementEngine";

/**
 * C2 (consolidation #1151, issue #1246): the S8 "Screening Moved"
 * redirect notices are retired. The Trading Hub's screening subtabs
 * (options research, strategy scanner, IV history, reports)
 * render the ONE screening hub — ScreenersHub — directly on the
 * equivalent tab, so every legacy deep link lands on the live
 * surface with no interstitial. Reports is hosted by the hub as a
 * tab now; it is no longer mounted here. Schedules left the hub in
 * #3121 S2 — it renders from the shell (Chat.tsx TAB_CONTENT →
 * SchedulesHome), the one schedules surface.
 */
import { ResearchReportActions } from "./ResearchReportActions";
import { AutopilotControlCenter } from "./components/AutopilotControlCenter";
import { createClientLogger } from "./clientLogger";

const log = createClientLogger("client/TradeHub");

export interface User {
  login: string;
  name?: string;
  avatar?: string;
  /** Issue #1759: login provider id for this session; absent for legacy sessions. */
  providerId?: string;
}

export type TradingSubTab =
  | "autopilot"
  | "scanner"
  | "stock-hub"
  | "stock-screener-v2"
  | "reports"
  | "goal-screen"
  | "ooda"
  | "review"
  | "track-record"
  | "iv-history"
  | "options"
  | "assets-hub"
  | "order"
  | "portfolio"
  | "ledger"
  | "omnichannel"
  | "voice";

/** Legacy Equity Hub sub-tab id, derived from the nav registry
 * (crumb "Equity Hub") — no legacy naming literal in this surface. */
const EQUITY_HUB_SUB_TAB = ROUTES.find((route) => route.crumb === "Equity Hub")
  ?.id as TradingSubTab;

export interface TradeHubProps {
  user?: User;
  onSendPrompt?: (prompt: string, sourceTab?: string) => void;
  activeSubTab?: TradingSubTab;
  onSelectSubTab?: (tab: TradingSubTab) => void;
  onBrokerPropsChange?: (props: BrokerDynamicMenuProps) => void;
  /** Issue #69: unread broker-alert count, reported up for the nav badge. */
  onUnreadAlertsChange?: (count: number) => void;
  /**
   * Issue #3361 (#3121 S2 follow-up): the shell-level preview-trade
   * handoff — the de-hubbed schedules home hands the converted
   * candidate here via Chat's pendingOrderContext; the hub consumes it
   * through handleTradeOrder when the order sub-tab becomes active,
   * then clears it through onConsumePendingOrderContext. Absent, the
   * hub behaves exactly as before.
   */
  pendingOrderContext?: TradeOrderContext | null;
  onConsumePendingOrderContext?: () => void;
}

const NLQ_ROW_RENDER_LIMIT = 500;

function formatNlqColumn(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  return spaced
    .replace(/\bOi\b/g, "OI")
    .replace(/\bIv\b/g, "IV")
    .replace(/\bDte\b/g, "DTE")
    .toUpperCase();
}

/**
 * Issue #3197: a pre-opened authorization tab must never be left
 * blank on start failure. Close it when possible; when the close
 * does not take effect (the tab stays open), navigate it back to
 * the app with the outcome code, so the hub banner in THAT tab
 * shows the error. Only the code — never free text — travels in
 * the URL, and it is resolved against the outcome catalog on
 * mount, so no URL-supplied text is ever rendered (same principle
 * as #2402's auth_outcome handling).
 */
/**
 * Issue #3197: the pre-opened tab is ours for a few seconds while the
 * start call runs. Fill it with an honest placeholder so the user never
 * stares at a bare about:blank, even if the call hangs to its timeout.
 * Same-origin about:blank, so this write is allowed; guarded because the
 * user may already have closed the tab (or a policy may deny the access).
 */
function showConnectingPlaceholder(authTab: Window) {
  try {
    authTab.document.title = "Connecting to E*TRADE…";
    authTab.document.body.textContent =
      "Connecting to E*TRADE… You can keep this tab open; it will move on by itself. If it does not, return to the app tab for the error.";
  } catch {
    // Closed, cross-origin, or sandboxed: the in-app banner still carries the state.
  }
}

function reclaimFailedStartTab(
  authTab: { close(): void; readonly closed: boolean; location: { href: string } } | null,
  code: string,
) {
  if (!authTab) return;
  try {
    authTab.close();
  } catch {
    // A tab the user already closed throws on close; fall through
    // to the check below.
  }
  let stillOpen = false;
  try {
    stillOpen = !authTab.closed;
  } catch {
    stillOpen = true;
  }
  if (!stillOpen) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("etrade_connect_error", code);
    authTab.location.href = url.toString();
  } catch {
    // Last resort: the original tab's banner still carries the error.
  }
}

/** Issue #3197: only a catalog-resolving server code rides the reclaimed tab's URL; anything else falls back to the start-failure outcome. */
function outcomeCodeForStartFailure(code: unknown): string {
  if (typeof code === "string" && resolveOutcome(code).entry) return code;
  return "FAILURE_ETRADE_OAUTH_START_FAILED";
}

export function TradeHub({
  user,
  onSendPrompt,
  activeSubTab,
  onSelectSubTab,
  onBrokerPropsChange,
  onUnreadAlertsChange,
  pendingOrderContext,
  onConsumePendingOrderContext,
}: TradeHubProps) {
  const toast = useToast();
  // Navigation subtabs: synchronized directly with activeSubTab prop from Chat navigation
  const [subTab, setSubTab] = useState<TradingSubTab>(activeSubTab || "autopilot");
  const effectiveSubTab: TradingSubTab = activeSubTab || subTab || "autopilot";
  // Issue #2853 (gap G2): the selected broker decides which broker surface
  // renders. Previously every panel was E*TRADE regardless of selection.
  // Issue #3411: subscribe to useTenantProviders() so broker switches reactively update.
  const [tenantProviders] = useTenantProviders();
  const selectedBroker = tenantProviders.brokerId;
  // Issue #3417: the broker's NAME is the presentation module's, not a local
  // ternary. One lookup renames every surface at once, and an unrecognised id
  // is described as a selection instead of silently becoming "E*TRADE".
  const presentation = brokerPresentation(selectedBroker);
  const brokerLabel = presentation.label;
  // Issue #3356: an unrecognised stored id is refused rather than becoming an
  // E*TRADE read by default - the same fail-closed rule the catalog applies.
  const riskBroker: RiskBroker | null = isBrokerId(selectedBroker) ? selectedBroker : null;
  // S4-D (#1991): the hub is the route outlet for every trading page, so
  // the shell title/scope follow the active subtab via the route table.
  // iv-history is an inner hub tab with no route entry.
  const shellRoute = getRoute(effectiveSubTab);
  const shellTitle =
    shellRoute?.crumb ??
    (effectiveSubTab === "iv-history"
      ? "IV History"
      : effectiveSubTab === "ooda"
        ? "OODA Research"
        : "");
  const shellScopeNote = shellRoute?.description;

  const handleNavigateSubTab = (newSubTab: TradingSubTab) => {
    setSubTab(newSubTab);
    onSelectSubTab?.(newSubTab);
  };
  // C2: every screening subtab renders the one hub on the
  // equivalent tab — the same props the hub has always received
  // here. No initialTab is passed: the hub reads the tab from the
  // URL through the shared hook (issue 4627 — a hardcoded
  // initialTab won at mount and a fresh load of
  // ?tab=stock-screener-v2&view=research landed on stocks instead); the
  // hook's defaultTab covers the bare URL.
  const renderScreenersHub = () => (
    // #6248: the hub's registry + binding panels are removed (binding
    // lives in Settings only), so no broker is threaded anymore.
    <ScreenersHub activeEnv={activeEnv} userLogin={user?.login} />
  );

  // Issue #2954: the Options copy hub — the options subtabs render it
  // on the equivalent tab, with the same trade/prompt/job props.
  const renderOptionsHub = (tab?: OptionsHubTab) => (
    <OptionsHub
      activeEnv={activeEnv}
      userLogin={user?.login}
      user={user}
      initialTab={tab}
      onPreviewTrade={handleTradeOrder}
      onSendPrompt={onSendPrompt}
      onJobStateChange={setOptionsJob}
    />
  );

  // Issue 4627: no initialTab — EquityHub reads its tab from the
  // URL through the shared hook; the hook's defaultTab ("stocks")
  // covers the bare URL.
  // #7838 owner correction: original EquityHub/StockHub untouched at
  // its own ?tab=stock-hub entry; Stock Screener v2 is its own
  // sub-menu entry + sub-tab rendering the Fluent page only.
  const renderEquityHub = () => (
    <EquityHub
      activeEnv={activeEnv}
      userLogin={user?.login}
      user={user}
      onStocksLoaded={setScreenerStocks}
      onPreviewTrade={handleTradeOrder}
      onSendPrompt={onSendPrompt}
      onJobStateChange={setOptionsJob}
    />
  );

  const renderStockScreenerV2 = () => <StockScreenerV2FluentSurface />;

  useEffect(() => {
    if (activeSubTab && activeSubTab !== subTab) {
      setSubTab(activeSubTab);
    }
    const current = activeSubTab || subTab;
    if (current === "portfolio") {
      fetchPositions();
    } else if (current === "ledger") {
      fetchOrders();
    }
  }, [activeSubTab]);

  // Broker status
  const [brokerStatus, setBrokerStatus] = useState<ETradeBrokerStatus | null>(null);
  // Issue #3669: the Alpaca connect read (`configured`/`signedIn`, the
  // same `GET /api/broker/connect/alpaca` the dynamic menu makes). The
  // neutral broker status cannot answer it — it knows deployment keys
  // only, not whether THIS login signed in with its own pair.
  const [alpacaConnectStatus, setAlpacaConnectStatus] = useState<{
    configured?: boolean;
    signedIn?: boolean;
  } | null>(null);
  const [account, setAccount] = useState<ETradeAccount | null>(null);
  const [positions, setPositions] = useState<ETradePosition[]>([]);
  /**
   * Issue #3880: the side the SERVER resolved, echoed by every neutral broker
   * read. Local `activeEnv` is a request hint the server is free to ignore in
   * favour of the persisted selection, so it must not decide the badge.
   */
  const [resolvedEnv, setResolvedEnv] = useState<string | null>(null);
  const [positionsLoading, setPositionsLoading] = useState(false);
  const [configModalOpen, setConfigModalOpen] = useState(false);

  const handleSeedDemoPortfolio = () => {
    // #913/#921: demo holdings are fabricated data — they may never be
    // seeded into a live/PROD brokerage view. The render sites are gated
    // on !isLive as well; this guard is the defense in depth.
    if (isLive) return;
    const samplePositions: ETradePosition[] = [
      {
        symbol: "NVDA",
        description: "NVIDIA Corporation - Common Stock",
        quantity: 50,
        pricePaid: 124.5,
        costBasis: 6225.0,
        currentPrice: 138.25,
        marketPrice: 138.25,
        marketValue: 6912.5,
        totalGain: 687.5,
        unrealizedGainLoss: 687.5,
        totalGainPercent: 11.04,
        unrealizedGainLossPercent: 11.04,
        daysGain: 84.5,
        daysGainPercent: 1.24,
        positionType: "LONG",
        securityType: "EQ",
      },
      {
        symbol: "AAPL",
        description: "Apple Inc. - Common Stock",
        quantity: 40,
        pricePaid: 215.0,
        costBasis: 8600.0,
        currentPrice: 231.4,
        marketPrice: 231.4,
        marketValue: 9256.0,
        totalGain: 656.0,
        unrealizedGainLoss: 656.0,
        totalGainPercent: 7.63,
        unrealizedGainLossPercent: 7.63,
        daysGain: -22.8,
        daysGainPercent: -0.25,
        positionType: "LONG",
        securityType: "EQ",
      },
      {
        symbol: "MSFT",
        description: "Microsoft Corporation - Common Stock",
        quantity: 25,
        pricePaid: 410.0,
        costBasis: 10250.0,
        currentPrice: 428.15,
        marketPrice: 428.15,
        marketValue: 10703.75,
        totalGain: 453.75,
        unrealizedGainLoss: 453.75,
        totalGainPercent: 4.43,
        unrealizedGainLossPercent: 4.43,
        daysGain: 41.25,
        daysGainPercent: 0.39,
        positionType: "LONG",
        securityType: "EQ",
      },
      {
        symbol: "SPY",
        description: "SPDR S&P 500 ETF Trust",
        quantity: 30,
        pricePaid: 560.0,
        costBasis: 16800.0,
        currentPrice: 582.6,
        marketPrice: 582.6,
        marketValue: 17478.0,
        totalGain: 678.0,
        unrealizedGainLoss: 678.0,
        totalGainPercent: 4.04,
        unrealizedGainLossPercent: 4.04,
        daysGain: 52.2,
        daysGainPercent: 0.3,
        positionType: "LONG",
        securityType: "EQ",
      },
    ];

    setPositions(samplePositions);
    setAccount({
      accountId: "paper_sandbox_demo",
      accountKey: "paper_sandbox_key",
      accountDesc: "Paper Trading Portfolio Sandbox",
      accountType: "MARGIN",
      netAccountValue: 69350.25,
      totalAccountValue: 69350.25,
      cashAvailableForInvestment: 25000.0,
      dayTraderStatus: false,
    });
  };

  // Screener state
  const [exchangeFilter, setExchangeFilter] = useState<"ALL" | "NASDAQ" | "NYSE" | "AMEX">("ALL");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [stockResultLimit, setStockResultLimit] = useState("");
  const [marketCapPreset, setMarketCapPreset] = useState<string>("all");
  const [perfFilter, setPerfFilter] = useState<"all" | "gainers" | "losers">("all");
  const [screenerSearch, setScreenerSearch] = useState("");
  const [screenerStocks, setScreenerStocks] = useState<ScreenedStockItem[]>([]);
  const [screenerLoading, setScreenerLoading] = useState(false);
  const [scannedAt, setScannedAt] = useState<string>("");

  // Order Ticket state
  const [orderSymbol, setOrderSymbol] = useState("");
  const [orderAction, setOrderAction] = useState<"BUY" | "SELL" | "BUY_TO_COVER" | "SELL_SHORT">(
    "BUY",
  );
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT" | "STOP" | "STOP_LIMIT">("LIMIT");
  // Issue #4573: time-in-force is part of the ticket and the preview body.
  // Which values are offerable comes from config/order-capabilities.json.
  const [orderTif, setOrderTif] = useState<OrderTimeInForce>("DAY");
  const [orderQuantity, setOrderQuantity] = useState(10);
  const [orderLimitPrice, setOrderLimitPrice] = useState<string>("125.50");
  const [orderQuote, setOrderQuote] = useState<ETradeQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [activeDraft, setActiveDraft] = useState<ETradeOrderDraft | null>(null);
  const [executingDraft, setExecutingDraft] = useState(false);
  const [lastExecutionResult, setLastExecutionResult] = useState<ETradeOrderExecutionResult | null>(
    null,
  );
  const [riskSubject, setRiskSubject] = useState<RiskSubject | null>(null);
  const [orderError, setOrderError] = useState("");
  const [orderContext, setOrderContext] = useState<TradeOrderContext | null>(null);
  const [orderAssetClass, setOrderAssetClass] = useState<TradeAssetClass>("equity");
  const [optionsJob, setOptionsJob] = useState<"idle" | "running" | "ready">("idle");

  // Orders Ledger state
  const [orders, setOrders] = useState<TradeRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  // Quote Inspection Modal state
  const [inspectSymbol, setInspectSymbol] = useState<string | null>(null);
  const [inspectQuote, setInspectQuote] = useState<ETradeQuote | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // In-tab NLQ state
  const [nlqQuery, setNlqQuery] = useState("");

  // DID Copy feedback
  const [copiedDid, setCopiedDid] = useState(false);

  // Trust, Reconciliation & Privacy state
  const [maskAccount, setMaskAccount] = useState(true);
  const [scanUniverseCount, setScanUniverseCount] = useState(0);
  const [scanStatus, setScanStatus] = useState<
    "not_run" | "no_universe" | "data_unavailable" | "scan_failed" | "no_matches" | "matches_found"
  >("not_run");
  const [scanMessage, setScanMessage] = useState("");

  // E*TRADE Live Diagnostics state
  const [diagnostics, setDiagnostics] = useState<any>(null);
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
  const [showDiagnosticsModal, setShowDiagnosticsModal] = useState(false);
  const [showAlpacaSignInModal, setShowAlpacaSignInModal] = useState(false);

  // E*TRADE 3-Legged OAuth 1.0a state
  const [oauthStatus, setOauthStatus] = useState<{
    authenticated: boolean;
    environment?: string;
    storedAt?: string;
    renewable?: boolean;
    expired?: boolean;
  } | null>(null);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [oauthPin, setOauthPin] = useState("");
  const [requestTokenInfo, setRequestTokenInfo] = useState<{
    requestToken: string;
    authorizeUrl: string;
  } | null>(null);
  const [oauthSubmitting, setOauthSubmitting] = useState(false);
  const [oauthMsg, setOauthMsg] = useState("");
  // #1159: fallback authorize URL when the popup itself is blocked.
  const [blockedAuthUrl, setBlockedAuthUrl] = useState<string | null>(null);

  // Omnichannel Email & Slack Simulator states
  const [emailFrom, setEmailFrom] = useState("trader@example.com");
  const [emailSubject, setEmailSubject] = useState(`${presentation.label} market update`);
  const [emailBody, setEmailBody] = useState(
    "What is the current market price and technical signal?",
  );
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailResult, setEmailResult] = useState<any>(null);

  const [slackPrompt, setSlackPrompt] = useState(
    `@${presentation.botName} preview buy <quantity> <symbol> limit <price>`,
  );
  const [slackLoading, setSlackLoading] = useState(false);
  const [slackResult, setSlackResult] = useState<any>(null);
  const [slackActionLoading, setSlackActionLoading] = useState(false);

  const handleSimulateEmail = async () => {
    setEmailLoading(true);
    setEmailResult(null);
    try {
      const { data, error, response } = await platformApiClient.POST("/api/trading/email/inbound", {
        headers: { "x-environment": activeEnv },
        body: {
          from: emailFrom,
          to: "trade@agent.openaimp.com",
          subject: emailSubject,
          text: emailBody,
        },
      });
      const body = (response.ok ? data : error) as any;
      setEmailResult(body);
      if (body.actionType === "preview" || body.actionType === "approval") {
        fetchOrders();
      }
    } catch (err: any) {
      setEmailResult({
        success: false,
        responseSubject: "Error",
        responseText: err.message,
        responseHtml: `<p style="color:red">${err.message}</p>`,
      });
    } finally {
      setEmailLoading(false);
    }
  };

  const handleSimulateSlack = async (customPrompt?: string) => {
    const textToRun = customPrompt || slackPrompt;
    setSlackLoading(true);
    setSlackResult(null);
    try {
      const { data, error, response } = await platformApiClient.POST("/api/trading/slack/test", {
        headers: { "x-environment": activeEnv },
        body: {
          type: "event_callback",
          event: {
            type: "app_mention",
            text: textToRun,
            channel: "C_TRADING_FLOOR",
            user: "U_TRADER_DEV",
            ts: `${Date.now() / 1000}`,
          },
        },
      });
      const body = (response.ok ? data : error) as any;
      setSlackResult(body);
      if (body.actionType === "preview") {
        fetchOrders();
      }
    } catch (err: any) {
      setSlackResult({ handled: false, error: err.message });
    } finally {
      setSlackLoading(false);
    }
  };

  const handleSlackActionButton = async (actionId: string, orderId: string) => {
    setSlackActionLoading(true);
    try {
      const resp = await fetch("/slack/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "x-environment": activeEnv,
        },
        body: new URLSearchParams({
          payload: JSON.stringify({
            type: "block_actions",
            user: { id: "U_TRADER_DEV", username: "trader_openaimp" },
            actions: [{ action_id: actionId, value: orderId }],
          }),
        }),
      });
      const data = (await resp.json()) as any;
      if (slackResult?.response) {
        setSlackResult({
          ...slackResult,
          response: {
            ...slackResult.response,
            blocks: data.replacementBlocks || slackResult.response.blocks,
          },
        });
      }
      fetchOrders();
      fetchPositions();
    } catch (err: any) {
      log.warn("tradeHub.slack_button_action_failed", {
        message: "Slack button action failed",
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSlackActionLoading(false);
    }
  };

  // Voice Trading Desk state
  const [voiceStatus, setVoiceStatus] = useState<"idle" | "listening" | "thinking" | "speaking">(
    "idle",
  );
  const [voiceTranscript, setVoiceTranscript] = useState<
    Array<{
      role: "user" | "assistant";
      text: string;
      actionType?: string;
      orderId?: string;
      orderDraft?: any;
      brokerOrderRef?: string;
      marketQuote?: any;
      screenedStocks?: any[];
      timestamp: string;
    }>
  >([
    {
      role: "assistant",
      text: `Welcome to the ${presentation.deskName}. You can ask for real-time market quotes, technical screening, portfolio status, or draft order tickets. How can I assist your portfolio today?`,
      timestamp: new Date().toLocaleTimeString(),
    },
  ]);
  const [voiceInterim, setVoiceInterim] = useState<string | null>(null);
  const [voiceInputText, setVoiceInputText] = useState("");
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceIsMuted, setVoiceIsMuted] = useState(false);
  const [speechRecognitionActive, setSpeechRecognitionActive] = useState(false);
  const [voiceFailureCode, setVoiceFailureCode] = useState<string | null>(null);

  // Issue #3796: the desk surface's ONE voice backend — the
  // shared seam (voiceBackend.ts), built for the surface the
  // server switch resolves (stored > env > code default). It
  // starts at the code default (webspeech — the desk's voice as
  // originally built) and is replaced when the surface
  // projection read lands. Capture and playback run through the
  // seam; turn submission stays the desk's (submitVoiceTurn to
  // the desk route, with the desk's own gates server-side).
  const [voiceBackend, setVoiceBackend] = useState<VoiceBackend>(() =>
    createSurfaceVoiceBackend("webspeech", {
      surface: TRADING_DESK_VOICE_SURFACE,
    }),
  );
  const voiceCaptureRef = useRef<VoiceCaptureHandle | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchVoiceSurfaceBackend(TRADING_DESK_VOICE_SURFACE)
      .then((projection) => {
        if (cancelled) return;
        setVoiceBackend(
          createSurfaceVoiceBackend(projection.voiceBackend.backend, {
            surface: TRADING_DESK_VOICE_SURFACE,
          }),
        );
      })
      .catch(() => {
        // The read failed: the surface keeps the code-default
        // adapter (webspeech) — the switch's own default layer.
        // The server still gates the model endpoints by name, so
        // a stale default can never reach them silently.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const speakText = (text: string) => {
    // Issue #3796: playback runs through the desk surface's ONE
    // voice backend (the shared seam) — the switch chooses the
    // machinery (browser synthesis or the server TTS model); the
    // desk supplies only its mute state and status callbacks. A
    // named playback failure surfaces its code, like the
    // composer's; muted or unavailable playback returns to idle.
    void voiceBackend
      .speak(text, {
        muted: voiceIsMuted,
        onEnd: () => setVoiceStatus("idle"),
        onError: (code) => {
          setVoiceFailureCode(code);
          setVoiceStatus("idle");
        },
      })
      .then((spoke) => {
        if (!spoke) setVoiceStatus("idle");
      });
  };

  const handleVoiceTurn = async (textToSubmit?: string) => {
    const prompt = (textToSubmit || voiceInputText).trim();
    if (!prompt) return;

    setVoiceLoading(true);
    setVoiceStatus("thinking");
    setVoiceInputText("");
    setVoiceInterim(null);

    const userMessageTime = new Date().toLocaleTimeString();
    setVoiceTranscript((prev) => [
      ...prev,
      { role: "user", text: prompt, timestamp: userMessageTime },
    ]);

    try {
      // #3738: the shared voice-desk client (voiceDeskClient.ts)
      // submits the turn — the same call the Stock Copilot panel's
      // voice control makes, with its copilot context stamped.
      const data = await submitVoiceTurn(prompt, { environment: activeEnv });

      const assistantMsg = {
        role: "assistant" as const,
        text: data.spokenText || data.displayMarkdown || "Request processed.",
        actionType: data.actionType,
        orderId: data.orderId,
        orderDraft: data.orderDraft,
        brokerOrderRef: data.brokerOrderRef,
        marketQuote: data.marketQuote,
        screenedStocks: data.screenedStocks,
        timestamp: new Date().toLocaleTimeString(),
      };

      setVoiceTranscript((prev) => [...prev, assistantMsg]);
      setVoiceStatus("speaking");
      speakText(data.spokenText || "");

      if (data.actionType === "preview" || data.actionType === "approval") {
        fetchOrders();
        fetchPositions();
      }
    } catch (err: any) {
      setVoiceTranscript((prev) => [
        ...prev,
        {
          role: "assistant",
          text: `Voice Agent Error: ${err.message || "Could not process voice turn."}`,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
      setVoiceStatus("idle");
    } finally {
      setVoiceLoading(false);
    }
  };

  const handleToggleVoiceRecording = () => {
    if (typeof window === "undefined") return;

    if (speechRecognitionActive) {
      // Issue #3796: the seam's capture handle makes the stop
      // real — the capture actually ends (the desk's pre-seam
      // wiring reset the state but never stopped the pass).
      voiceCaptureRef.current?.stop();
      voiceCaptureRef.current = null;
      setSpeechRecognitionActive(false);
      setVoiceStatus("idle");
      return;
    }

    if (!voiceBackend.isSupported()) {
      toast.warning(
        "Web Speech API is not supported in this browser. You can type in the prompt box or use the quick chips.",
      );
      return;
    }

    // Issue #3796: capture runs through the desk surface's ONE
    // voice backend (the shared seam — the same adapters the
    // chat composer consumes); the hub wires its state to the
    // capture callbacks, and the final transcript submits as a
    // DESK turn (handleVoiceTurn → the desk route), never a
    // chat turn: reuse is at the voice layer only.
    setVoiceFailureCode(null);
    const handle = voiceBackend.startCapture({
      onStart: () => {
        setSpeechRecognitionActive(true);
        setVoiceStatus("listening");
      },
      onInterim: (text) => setVoiceInterim(text),
      onProcessing: () => setVoiceStatus("thinking"),
      onFinal: (text) => {
        voiceCaptureRef.current = null;
        setVoiceInterim(null);
        setSpeechRecognitionActive(false);
        void handleVoiceTurn(text);
      },
      onError: (code) => {
        voiceCaptureRef.current = null;
        setSpeechRecognitionActive(false);
        setVoiceStatus("idle");
        // A NAMED failure (a voice endpoint's code) is a visible
        // state and submits nothing; a codeless browser
        // recognition error returns quietly to idle (the desk's
        // long-standing treatment).
        if (code) setVoiceFailureCode(code);
      },
      onEnd: () => {
        voiceCaptureRef.current = null;
        setSpeechRecognitionActive(false);
      },
    });
    if (!handle) {
      setSpeechRecognitionActive(false);
      setVoiceStatus("idle");
    } else {
      voiceCaptureRef.current = handle;
    }
  };

  const handleVoiceOrderAction = async (action: "approve" | "cancel", orderId: string) => {
    const textPrompt =
      action === "approve" ? `Confirm order ${orderId}` : `Cancel order ${orderId}`;
    await handleVoiceTurn(textPrompt);
  };

  // Active environment (Sandbox TEST vs Live PROD) — Issue #2482: the
  // single client value, mirroring the server-persisted selection.
  // It is the prop root for every hub-embedded surface; no component
  // reads a localStorage environment key anymore.
  const activeEnv = useBrokerEnvironment();

  // Issue #2482: true while this hub's own switch is in flight, so the
  // etrade-env-changed listener below skips the event its own switch
  // broadcast and does not re-POST or double-refetch.
  const switchingRef = useRef(false);

  const handleSwitchEnvironment = async (target: BrokerEnvironment) => {
    // Writes through to the server source of truth; adopt the echoed
    // value so the UI never displays a switch the server did not store.
    switchingRef.current = true;
    try {
      const adopted = await switchBrokerEnvironment(target);
      setActiveDraft(null);
      setLastExecutionResult(null);
      setOauthMsg(`Switched to ${adopted === "live" ? "Live" : "Paper"} mode.`);
      await Promise.all([
        // Issue #3669: E*TRADE OAuth status is E*TRADE's — refetch it
        // only for an E*TRADE tenant.
        ...(selectedBroker === "etrade" ? [fetchOAuthStatus(adopted)] : []),
        fetchBrokerStatus(adopted),
        fetchPositions(adopted),
      ]);
      fetchSymbolQuote(orderSymbol, adopted);
    } finally {
      switchingRef.current = false;
    }
  };

  // Issue #2482: load the server-persisted selection at boot. The
  // [activeEnv] effect below then fetches with the selection.
  useEffect(() => {
    void fetchBrokerEnvironment();
  }, []);

  // Fetch initial broker status, OAuth status, positions, and screener
  useEffect(() => {
    // Issue #3669: E*TRADE OAuth status is E*TRADE's — it is fetched only
    // for an E*TRADE tenant. An Alpaca tenant never completes E*TRADE
    // OAuth, so the call could only ever return "unauthenticated", which
    // the order page used to render as a permanent E*TRADE prompt.
    if (selectedBroker === "etrade") fetchOAuthStatus(activeEnv);
    fetchBrokerStatus(activeEnv);
    fetchPositions(activeEnv);
    fetchOrders();
    fetchSymbolQuote(orderSymbol);

    // Check if redirected back from E*TRADE OAuth
    const params = new URLSearchParams(window.location.search);
    if (selectedBroker === "etrade" && params.get("etrade_auth") === "success") {
      setOauthMsg("E*TRADE OAuth 1.0a connection established! Real broker access enabled.");
      fetchOAuthStatus(activeEnv);
      fetchBrokerStatus(activeEnv);
      fetchPositions(activeEnv);
    }
    // Issue #3197: a start failure reclaims the pre-opened tab by
    // navigating it here with an outcome code. Resolve the code
    // against the catalog (never render URL-supplied text), show
    // the business message, and strip the param so a refresh does
    // not re-show it.
    const connectError = params.get("etrade_connect_error");
    if (connectError && resolveOutcome(connectError).entry) {
      setOauthMsg(codedMessage(connectError));
      params.delete("etrade_connect_error");
      const next = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", next);
    }
  }, [activeEnv]);

  // Issue #3669: the order page's Alpaca connection signal. Same read the
  // dynamic menu makes, same definition of connected (`configured` OR
  // `signedIn`): a usable pair exists for this trading type, whether it
  // is the deployment's or the user's own. No connect read exists for
  // any other non-E*TRADE broker yet, so the endpoint helper returns
  // null and nothing is fetched for them.
  useEffect(() => {
    if (selectedBroker !== "alpaca") {
      setAlpacaConnectStatus(null);
      return;
    }
    const endpoint = connectStatusEndpoint(selectedBroker);
    if (!endpoint) return;
    let cancelled = false;
    const url = `${endpoint}?environment=${encodeURIComponent(activeEnv)}`;
    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data === "object") {
          const body = data as Record<string, unknown>;
          setAlpacaConnectStatus({
            configured: Boolean(body.configured),
            signedIn: Boolean(body.signedIn),
          });
        }
      })
      .catch(() => {
        if (!cancelled) setAlpacaConnectStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedBroker, activeEnv]);

  // Listen for open-etapi-tuning and etrade-env-changed events from SettingsMenu
  useEffect(() => {
    const handleOpenTuning = () => setConfigModalOpen(true);
    const handleEnvChange = (e: any) => {
      // Issue #2482: the hub's own switch already refetched above; this
      // listener serves menu-initiated switches only (same value, so
      // the module needs no second POST — reset drafts and refetch).
      if (switchingRef.current) return;
      const target = e.detail?.env;
      if (target === "paper" || target === "live") {
        setActiveDraft(null);
        setLastExecutionResult(null);
        void Promise.all([
          // Issue #3669: E*TRADE OAuth status is E*TRADE's (see mount effect).
          ...(selectedBroker === "etrade" ? [fetchOAuthStatus(target)] : []),
          fetchBrokerStatus(target),
          fetchPositions(target),
        ]);
        fetchSymbolQuote(orderSymbol, target);
      }
    };
    window.addEventListener("open-etapi-tuning", handleOpenTuning);
    window.addEventListener("etrade-env-changed", handleEnvChange);
    return () => {
      window.removeEventListener("open-etapi-tuning", handleOpenTuning);
      window.removeEventListener("etrade-env-changed", handleEnvChange);
    };
  }, [activeEnv]);

  const fetchOAuthStatus = async (override?: string) => {
    const envToUse = override || activeEnv;
    setOauthLoading(true);
    try {
      const { data, response } = await platformApiClient.GET("/api/v2/sec/etrade/oauth/status", {
        headers: { "x-environment": envToUse },
      });
      if (response.ok) {
        setOauthStatus(data as unknown as NonNullable<Parameters<typeof setOauthStatus>[0]>);
      }
    } catch {
      // Ignore
    } finally {
      setOauthLoading(false);
    }
  };

  const handleStartOAuth = async (override?: unknown) => {
    const envToUse = override === "paper" || override === "live" ? override : activeEnv;
    setOauthLoading(true);
    setOauthMsg("");
    setBlockedAuthUrl(null);
    // Open the tab synchronously, while this is still the user's gesture:
    // a window.open issued after the await below is blocked by browsers
    // as a popup (#1159). #3197: the features string must NOT request
    // noopener/noreferrer — the HTML spec makes window.open return null
    // in that case, so this tab could never be navigated (always
    // about:blank) and the failure reclaim was dead code. Severing the
    // opener reference ourselves keeps the handle we need.
    const authTab = typeof window !== "undefined" ? window.open("about:blank", "_blank") : null;
    if (authTab) {
      try {
        authTab.opener = null;
      } catch {
        // Already closed or not same-origin: nothing to sever.
      }
      showConnectingPlaceholder(authTab);
    }
    // Issue #3197: the start fetch must not hang forever — a hung
    // fetch used to leave the pre-opened tab blank with no branch
    // ever running. The timeout forces the failure branch, which
    // reclaims the tab instead of stranding it.
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller ? window.setTimeout(() => controller.abort(), 30000) : undefined;
    try {
      const { data, error, response } = await platformApiClient.GET(
        "/api/v2/sec/etrade/oauth/start",
        {
          headers: { "x-environment": envToUse },
          signal: controller?.signal,
        },
      );
      const body = (response.ok ? data : error) as { code?: unknown; error?: unknown } | undefined;
      if (response.ok && data?.authorizeUrl) {
        setRequestTokenInfo(
          data as unknown as NonNullable<Parameters<typeof setRequestTokenInfo>[0]>,
        );
        setShowPinModal(true);
        if (authTab) {
          authTab.location.href = data.authorizeUrl;
        } else {
          setBlockedAuthUrl(data.authorizeUrl);
        }
      } else {
        // Issue #3197: never strand the pre-opened tab on failure.
        // The server's outcome code (when it resolves in the
        // catalog) rides the reclaimed tab's URL so the error is
        // visible where the user is looking, not only on the
        // original tab's banner.
        reclaimFailedStartTab(authTab, outcomeCodeForStartFailure(body?.code));
        setOauthMsg(
          (typeof body?.error === "string" && body.error) ||
            codedMessage("FAILURE_ETRADE_OAUTH_START_FAILED"),
        );
      }
    } catch (err: any) {
      reclaimFailedStartTab(authTab, "FAILURE_ETRADE_OAUTH_START_FAILED");
      setOauthMsg(codedMessage("FAILURE_ETRADE_OAUTH_START_FAILED"));
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      setOauthLoading(false);
    }
  };

  const handleSwitchAndConnect = async (target: BrokerEnvironment) => {
    await handleSwitchEnvironment(target);
    await handleStartOAuth(target);
  };

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oauthPin.trim()) return;
    setOauthSubmitting(true);
    setOauthMsg("");
    try {
      const { data, error, response } = await platformApiClient.POST(
        "/api/v2/sec/etrade/oauth/verifier",
        {
          headers: { "x-environment": activeEnv },
          body: {
            verifier: oauthPin.trim(),
            requestToken: requestTokenInfo?.requestToken,
            requestTokenSecret: (
              requestTokenInfo as unknown as { requestTokenSecret?: string } | null
            )?.requestTokenSecret,
          },
        },
      );
      const body = (response.ok ? data : error) as
        { success?: unknown; error?: unknown } | undefined;
      if (response.ok && body?.success) {
        setShowPinModal(false);
        setOauthPin("");
        await fetchOAuthStatus(activeEnv);
        await fetchBrokerStatus(activeEnv);
        await fetchPositions(activeEnv);
        await fetchSymbolQuote(orderSymbol);
        setOauthMsg("E*TRADE Account Connected! Access token active until midnight Eastern Time.");
      } else {
        setOauthMsg(
          (typeof body?.error === "string" && body.error) ||
            "Failed to exchange verification code with E*TRADE",
        );
      }
    } catch (err: any) {
      setOauthMsg(err.message || "Failed to submit verification code");
    } finally {
      setOauthSubmitting(false);
    }
  };

  const handleRenewOAuth = async () => {
    setOauthLoading(true);
    setOauthMsg("");
    try {
      const { data, error, response } = await platformApiClient.POST(
        "/api/v2/sec/etrade/oauth/renew",
        {
          headers: { "x-environment": activeEnv },
        },
      );
      const body = (response.ok ? data : error) as
        { success?: unknown; error?: unknown } | undefined;
      if (response.ok && body?.success) {
        await fetchOAuthStatus(activeEnv);
        setOauthMsg("Token renewed successfully for today!");
      } else {
        setOauthMsg(
          (typeof body?.error === "string" && body.error) ||
            "Failed to renew token. Please re-authenticate.",
        );
      }
    } catch (err: any) {
      setOauthMsg(err.message || "Failed to renew token");
    } finally {
      setOauthLoading(false);
    }
  };

  const [disconnectConfirmOpen, setDisconnectConfirmOpen] = useState(false);

  const handleRevokeOAuth = async () => {
    setDisconnectConfirmOpen(true);
  };

  const doRevokeOAuth = async () => {
    setOauthLoading(true);
    try {
      // Issue #2386: the panel flips to disconnected ONLY on a
      // confirmed revoke. A failed revoke leaves the panel exactly
      // as the server reports it — no optimistic flip, no blind
      // refetch snap-back.
      const { data, error, response } = await platformApiClient.POST(
        "/api/v2/sec/etrade/oauth/revoke",
        {
          headers: { "x-environment": activeEnv },
        },
      );
      const body = (response.ok ? data : error) as
        { success?: unknown; error?: unknown; message?: unknown } | undefined;
      if (!response.ok || body?.success !== true) {
        setOauthMsg(
          (typeof body?.error === "string" && body.error) ||
            (typeof body?.message === "string" && body.message) ||
            "Failed to disconnect E*TRADE account. Your connection is unchanged.",
        );
        return;
      }
      setOauthStatus({
        authenticated: false,
        environment: activeEnv,
        storedAt: undefined,
        renewable: false,
      });
      setBrokerStatus((prev) => (prev ? { ...prev, oauthAuthenticated: false } : prev));
      setAccount(null);
      setPositions([]);
      setOauthMsg("E*TRADE account disconnected.");
      await fetchOAuthStatus(activeEnv);
      await fetchBrokerStatus(activeEnv);
    } catch {
      setOauthMsg("Failed to disconnect E*TRADE account. Your connection is unchanged.");
    } finally {
      setOauthLoading(false);
    }
  };

  const fetchBrokerStatus = async (override?: string) => {
    const envToUse = override || activeEnv;
    try {
      // Issue #3294: the hub read follows the selection.
      const resp = await fetch(statusEndpoint(), {
        headers: { "x-environment": envToUse },
      });
      if (resp.ok) {
        const data = (await resp.json()) as any;
        setBrokerStatus(data.status || data);
        const acct = portfolioFromPayload(data).account;
        if (acct) setAccount(acct);
        // Issue #2386: oauth/status is the SOLE writer of
        // oauthStatus. This broker read used to overwrite it from
        // its own oauthAuthenticated flag, so the two reads raced
        // (and, before the identity-aware seam, could disagree);
        // the broker flag still lands in brokerStatus for display.
      }
    } catch {
      // Ignore
    }
  };

  const fetchPositions = async (override?: string) => {
    const envToUse = override || activeEnv;
    setPositionsLoading(true);
    try {
      const resp = await fetch(positionsEndpoint(), {
        headers: { "x-environment": envToUse },
      });
      if (resp.ok) {
        const body = (await resp.json()) as unknown;
        // Issue #3880: the payload's `environment` is the authoritative side.
        const echoed = (body as { environment?: unknown })?.environment;
        if (typeof echoed === "string" && echoed) setResolvedEnv(echoed);
        const read = portfolioFromPayload(body);
        let acct = read.account;
        // A payload without a positions array did not answer the question, so it
        // must not clear the table; an empty array is a real "you hold nothing".
        if (read.reported) setPositions(read.positions);
        if (!acct) {
          // The neutral positions route nests the platform result, and a broker
          // that omits the account leaves the hero at zero. The accounts read is
          // the fallback; a failure keeps the account unknown rather than zero.
          try {
            const acctResp = await fetch(accountsEndpoint(), {
              headers: { "x-environment": envToUse },
            });
            if (acctResp.ok) {
              const accounts = accountsFromPayload(await acctResp.json());
              if (accounts.length > 0) acct = accounts[0];
            }
          } catch {
            // Ignore
          }
        }
        if (acct) setAccount(acct);
        const errorText = (body as { error?: unknown })?.error;
        if (
          typeof errorText === "string" &&
          errorText &&
          (!acct || acct.accountId === "unconnected")
        ) {
          setOauthMsg(errorText);
        }
      }
    } catch {
      // Ignore
    } finally {
      setPositionsLoading(false);
    }
  };

  const runDiagnostics = async (brokerIdOverride?: string, override?: string) => {
    // Issue #3937: the default is the platform default, not the legacy
    // fallback — diagnostics run against the selected broker.
    const brokerToUse = brokerIdOverride || selectedBroker || defaultBrokerId();
    const envToUse = override || activeEnv;
    setDiagnosticsLoading(true);
    try {
      if (brokerToUse === "alpaca") {
        const startedAt = Date.now();
        const [connectResult, accountResp] = await Promise.allSettled([
          platformApiClient.GET("/api/broker/connect/{broker}", {
            params: { path: { broker: "alpaca" }, query: { environment: envToUse } },
          }),
          fetch(`/api/market-data/alpaca/account`, { headers: { "x-environment": envToUse } }),
        ]);
        const latency = Date.now() - startedAt;
        const connectData =
          connectResult.status === "fulfilled" && connectResult.value.response.ok
            ? (connectResult.value.data ?? {})
            : {};
        const accountData =
          accountResp.status === "fulfilled" && accountResp.value.ok
            ? ((await accountResp.value.json().catch(() => ({}))) as Record<string, any>)
            : null;
        const isConfigured = Boolean(
          (connectData as any)?.configured || (connectData as any)?.signedIn,
        );
        setDiagnostics({
          broker: "alpaca",
          environment: envToUse,
          status: isConfigured ? "healthy" : "not_configured",
          apiUrl:
            envToUse === "live" ? "https://api.alpaca.markets" : "https://paper-api.alpaca.markets",
          ping: `${latency}ms`,
          roundTripMs: latency,
          authenticated: isConfigured,
          credentials: {
            apiKeyConfigured: isConfigured,
            apiSecretConfigured: isConfigured,
          },
          oauthToken: {
            present: isConfigured,
          },
          upstreamAccounts: {
            count: accountData ? 1 : 0,
            accounts: accountData
              ? [
                  {
                    accountId: accountData.account_number || accountData.id || "Alpaca-Account",
                    accountKey: accountData.status || "ACTIVE",
                    accountType: `${envToUse === "live" ? "Live" : "Paper"} (${accountData.currency || "USD"})`,
                    cash: accountData.cash,
                    buyingPower: accountData.buying_power,
                  },
                ]
              : [],
          },
          lastError: !isConfigured
            ? "Alpaca API keys not yet configured or connected for this mode."
            : undefined,
        });
        setShowDiagnosticsModal(true);
        void Promise.allSettled([fetchBrokerStatus(envToUse), fetchPositions(envToUse)]);
        return;
      }
      const diagnosticsUrl =
        brokerToUse && brokerToUse !== selectedBroker
          ? diagnosticsEndpoint(brokerToUse)
          : diagnosticsEndpoint();
      if (!diagnosticsUrl) {
        setDiagnostics({
          broker: brokerToUse,
          unavailable: true,
          message: `Broker diagnostics are not available for the selected broker (${brokerPresentation(brokerToUse).label}).`,
        });
        setShowDiagnosticsModal(true);
        return;
      }
      const resp = await fetch(diagnosticsUrl, {
        headers: { "x-environment": envToUse },
      });
      const data = (await resp.json()) as any;
      setDiagnostics({
        broker: brokerToUse,
        ...data,
      });
      setShowDiagnosticsModal(true);
      // Unconditionally sync broker status, positions, and OAuth state on diagnostics run
      void Promise.allSettled([
        fetchBrokerStatus(envToUse),
        fetchPositions(envToUse),
        fetchOAuthStatus(envToUse),
      ]);
    } catch (err: any) {
      setDiagnostics({ broker: brokerToUse, error: err.message || "Failed to run diagnostics" });
      setShowDiagnosticsModal(true);
    } finally {
      setDiagnosticsLoading(false);
    }
  };

  useEffect(() => {
    const handleOpenDiag = () => {
      runDiagnostics();
    };
    const handleSync = () => {
      runDiagnostics();
    };
    const handleStartOAuthEvt = () => {
      handleStartOAuth();
    };
    const handleRenewOAuthEvt = () => {
      handleRenewOAuth();
    };
    const handleRevokeOAuthEvt = () => {
      handleRevokeOAuth();
    };

    if (typeof window !== "undefined") {
      window.addEventListener("open-etrade-diagnostics", handleOpenDiag);
      window.addEventListener("sync-etrade-api", handleSync);
      window.addEventListener("start-etrade-oauth", handleStartOAuthEvt);
      window.addEventListener("renew-etrade-oauth", handleRenewOAuthEvt);
      window.addEventListener("revoke-etrade-oauth", handleRevokeOAuthEvt);
      return () => {
        window.removeEventListener("open-etrade-diagnostics", handleOpenDiag);
        window.removeEventListener("sync-etrade-api", handleSync);
        window.removeEventListener("start-etrade-oauth", handleStartOAuthEvt);
        window.removeEventListener("renew-etrade-oauth", handleRenewOAuthEvt);
        window.removeEventListener("revoke-etrade-oauth", handleRevokeOAuthEvt);
      };
    }
  }, [activeEnv]);

  const fetchOrders = async () => {
    setOrdersLoading(true);
    try {
      const { data, response } = await platformApiClient.GET("/api/broker/orders");
      if (response.ok) {
        // Issue #3089: the broker route lists stored drafts as `trades`
        // (the legacy route's shape); the old `orders` shape is kept as
        // a fallback so either listing populates the table.
        const rows = data?.trades ?? data?.orders;
        if (rows) setOrders(rows as unknown as TradeRecord[]);
      }
    } catch {
      // Ignore
    } finally {
      setOrdersLoading(false);
    }
  };

  const runScreener = async (envOverride?: unknown) => {
    const envToUse = typeof envOverride === "string" ? envOverride : activeEnv;
    setScreenerLoading(true);
    setScanMessage("");
    try {
      const body: Record<string, any> = {};
      if (stockResultLimit.trim()) body.limit = Number(stockResultLimit);
      body.exchange = exchangeFilter;
      if (minPrice.trim()) body.minPrice = Number(minPrice);
      if (maxPrice.trim()) body.maxPrice = Number(maxPrice);
      if (marketCapPreset === "mega") body.minMarketCap = 200;
      if (marketCapPreset === "large") body.minMarketCap = 50;
      if (perfFilter === "gainers") body.gainersOnly = true;
      if (perfFilter === "losers") body.losersOnly = true;
      if (screenerSearch.trim()) body.search = screenerSearch.trim();

      // Issue #3272: the selected broker decides which stock screen serves.
      const resp = await fetch(stockScreenEndpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-environment": envToUse },
        body: JSON.stringify(body),
      });

      if (resp.ok) {
        const data = (await resp.json()) as any;
        const list = Array.isArray(data.stocks)
          ? data.stocks
          : Array.isArray(data.results)
            ? data.results
            : [];
        setScreenerStocks(list);
        const total = typeof data.totalScreened === "number" ? data.totalScreened : list.length;
        const candidateCount =
          typeof data.discovery?.candidateCount === "number"
            ? data.discovery.candidateCount
            : total;
        const listingCount =
          typeof data.discovery?.listingCount === "number" ? data.discovery.listingCount : total;
        setScanUniverseCount(candidateCount);
        setScanMessage(data.validationError || data.discovery?.message || "");
        if (data.validationError) {
          setScanStatus("data_unavailable");
        } else if (candidateCount === 0) {
          setScanStatus("no_universe");
        } else if (listingCount === 0) {
          setScanStatus("data_unavailable");
        } else if (list.length === 0) {
          setScanStatus("no_matches");
        } else {
          setScanStatus("matches_found");
        }
        setScannedAt(data.scannedAt || new Date().toLocaleTimeString());
      } else {
        const data = (await resp.json().catch(() => ({}))) as any;
        // Issue #3239: a 402 (and any screen error) surfaces as an
        // outcome-encoded message with remediation, never the raw
        // server code. Full paid-path wiring for this hub is a
        // named follow-up in the #3239 PR body. Issue #4430: the
        // body is mapped whole, so a `message`-only body is read too.
        setScanMessage(mapScreenErrorFromBody(resp.status, data));
        setScanStatus("scan_failed");
      }
    } catch (error) {
      setScanMessage(
        error instanceof Error
          ? error.message
          : `Unable to reach the ${presentation.label} screening API.`,
      );
      setScanStatus("scan_failed");
    } finally {
      setScreenerLoading(false);
    }
  };

  const fetchSymbolQuote = async (sym: string, envOverride?: unknown) => {
    if (!sym) return;
    const envToUse = typeof envOverride === "string" ? envOverride : activeEnv;
    setQuoteLoading(true);
    try {
      const resp = await fetch(`${quoteEndpoint()}?symbol=${encodeURIComponent(sym)}`, {
        headers: { "x-environment": envToUse },
      });
      if (resp.ok) {
        const data = (await resp.json()) as ETradeQuote;
        if (data && data.symbol === sym) {
          setOrderQuote(data);
          if (orderType === "LIMIT") {
            // Align limit price with order direction: Buy -> Ask; Sell -> Bid
            if ((orderAction === "BUY" || orderAction === "BUY_TO_COVER") && data.ask > 0) {
              setOrderLimitPrice(safeNumberFormat(data.ask));
            } else if ((orderAction === "SELL" || orderAction === "SELL_SHORT") && data.bid > 0) {
              setOrderLimitPrice(safeNumberFormat(data.bid));
            } else if (data.lastPrice > 0) {
              setOrderLimitPrice(safeNumberFormat(data.lastPrice));
            }
          }
        }
      }
    } catch {
      // Ignore
    } finally {
      setQuoteLoading(false);
    }
  };

  const handleOpenInspectQuote = async (sym: string, existingStock?: ScreenedStockItem) => {
    setInspectSymbol(sym);
    setInspectLoading(true);
    const initialStock = existingStock || screenerStocks.find((s) => s.symbol === sym);
    if (initialStock) {
      setInspectQuote(initialStock as any);
    } else {
      setInspectQuote(null);
    }
    try {
      const resp = await fetch(`${quoteEndpoint()}?symbol=${encodeURIComponent(sym)}`, {
        headers: { "x-environment": activeEnv },
      });
      if (resp.ok) {
        const data = (await resp.json()) as ETradeQuote;
        if (data && data.symbol === sym) {
          setInspectQuote(data);
        }
      }
    } catch {
      // Ignore
    } finally {
      setInspectLoading(false);
    }
  };

  const handleTradeOrder = (ctx: TradeOrderContext) => {
    const seededOptionLegs =
      ctx.assetClass === "options" && !ctx.optionLegs?.length
        ? [
            {
              securityType: "OPTN" as const,
              side:
                ctx.action === "SELL" || ctx.action === "SELL_SHORT"
                  ? ("SELL" as const)
                  : ("BUY" as const),
              quantity: 1,
              optionType: "CALL" as const,
            },
          ]
        : ctx.optionLegs;
    const preparedContext: TradeOrderContext = {
      ...ctx,
      optionLegs: seededOptionLegs,
      strategyNetDebit:
        ctx.strategyNetDebit ??
        (ctx.assetClass === "options"
          ? ctx.action === "SELL" || ctx.action === "SELL_SHORT"
            ? -1
            : 1
          : undefined),
    };
    setOrderContext(preparedContext);
    setOrderAssetClass(ctx.assetClass);
    setOrderSymbol(preparedContext.symbol);
    // Multi-leg order direction is defined by each leg. Keep the ticket's
    // generic header action neutral for option strategies; never label a long
    // put structure as a stock short order.
    setOrderAction(preparedContext.assetClass === "options" ? "BUY" : preparedContext.action);
    setOrderType(
      preparedContext.assetClass === "options" ||
        preparedContext.optionLegs?.length ||
        preparedContext.underlyingPrice
        ? "LIMIT"
        : "MARKET",
    );
    setOrderQuantity(preparedContext.quantity);
    if (
      preparedContext.assetClass === "options" &&
      preparedContext.strategyNetDebit !== undefined
    ) {
      const unitMultiplier = preparedContext.optionLegs?.some((leg) => leg.securityType === "OPTN")
        ? 100
        : preparedContext.optionLegs?.reduce((total, leg) => total + leg.quantity, 0) || 1;
      setOrderLimitPrice(
        safeNumberFormat(Math.abs(preparedContext.strategyNetDebit) / unitMultiplier),
      );
    } else if (preparedContext.assetClass === "options") setOrderLimitPrice("0.01");
    else if (preparedContext.underlyingPrice)
      setOrderLimitPrice(safeNumberFormat(preparedContext.underlyingPrice));
    setActiveDraft(null);
    setLastExecutionResult(null);
    setOrderError("");
    setSubTab("order");
    onSelectSubTab?.("order");
  };

  // Issue #3088: the order page's tab switch seeds a manual options
  // ticket through the same no-legs path as the #3038 sub-menu (one
  // blank BUY CALL leg, editable underlying, symbol preserved).
  const seedManualOptions = (symbol: string) => {
    handleTradeOrder({
      assetClass: "options",
      symbol,
      action: "BUY",
      quantity: 1,
      label: "Options Order Ticket",
      legs: [],
    });
  };

  // Issue #3038: the Options order sub-menu lands on
  // ?tab=order&assetClass=options. Seed a manual options ticket
  // through the existing no-legs path (one blank BUY CALL leg),
  // then consume the param (replaceState, no event) so it acts as
  // a one-shot trigger: every sub-menu click opens a fresh manual
  // ticket, while the parent Fast Order Ticket entry (no param)
  // never touches the ticket — a strategy or in-progress ticket
  // survives it, and the param cannot linger into later tab
  // navigations. Seeding changes no tab, so it cannot loop.
  useEffect(() => {
    const seedManualOptionsOrder = () => {
      if (typeof window === "undefined") return;
      if (parseTabFromSearch(window.location.search) !== "order") return;
      if (new URLSearchParams(window.location.search).get("assetClass") !== "options") return;
      handleTradeOrder({
        assetClass: "options",
        symbol: "",
        action: "BUY",
        quantity: 1,
        label: "Options Order Ticket",
        legs: [],
      });
      const params = new URLSearchParams(window.location.search);
      params.delete("assetClass");
      // Issue #3088: the panel's tab follows orderTab, so the one-shot
      // also writes the tab (replaceState notifies no subscribers; the
      // panel picks the change up through the seeded asset class).
      params.set("orderTab", "options");
      const s = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${s ? `?${s}` : ""}${window.location.hash}`,
      );
    };
    seedManualOptionsOrder();
    return subscribeToRouteChanges(seedManualOptionsOrder);
  }, [effectiveSubTab]);

  // Issue #3361 (#3121 S2 follow-up): consume the shell's pending
  // order context once the order sub-tab is active — the schedules
  // home's preview hands the converted candidate to Chat, Chat sets
  // pendingOrderContext and navigates here, and this effect seeds the
  // ticket through the same handleTradeOrder every other preview
  // uses, then clears the handoff. The active-sub-tab guard keeps a
  // context set while another tab is active from seeding early; the
  // consume-then-null makes the effect idempotent across re-renders.
  useEffect(() => {
    if (!pendingOrderContext) return;
    if (effectiveSubTab !== "order") return;
    handleTradeOrder(pendingOrderContext);
    onConsumePendingOrderContext?.();
  }, [pendingOrderContext, effectiveSubTab]);

  const updateOptionLeg = (
    index: number,
    patch: Partial<NonNullable<TradeOrderContext["optionLegs"]>[number]>,
  ) => {
    setOrderContext((current) => {
      if (!current?.optionLegs) return current;
      const optionLegs = current.optionLegs.map((leg, legIndex) =>
        legIndex === index ? { ...leg, ...patch } : leg,
      );
      return { ...current, optionLegs };
    });
    setActiveDraft(null);
    setLastExecutionResult(null);
    setOrderError("");
  };

  const addOptionLeg = () => {
    setOrderContext((current) => {
      if (!current?.optionLegs || current.optionLegs.length >= 4) return current;
      const firstOption = current.optionLegs.find((leg) => leg.securityType === "OPTN");
      return {
        ...current,
        optionLegs: [
          ...current.optionLegs,
          {
            securityType: "OPTN",
            side: "BUY",
            quantity: 1,
            optionType: firstOption?.optionType || "CALL",
            strike: firstOption?.strike,
            expirationDate: firstOption?.expirationDate,
          },
        ],
      };
    });
    setActiveDraft(null);
    setLastExecutionResult(null);
    setOrderError("");
  };

  const removeOptionLeg = (index: number) => {
    setOrderContext((current) =>
      current?.optionLegs
        ? { ...current, optionLegs: current.optionLegs.filter((_, legIndex) => legIndex !== index) }
        : current,
    );
    setActiveDraft(null);
    setLastExecutionResult(null);
    setOrderError("");
  };

  // Issue #3090: a built strategy REPLACES the ticket's legs wholesale
  // (a strategy is a whole structure, not an addition). The label and
  // legs text move with the legs so the context block never shows a
  // stale strategy name; strategyNetDebit clears so the broker preview
  // re-establishes pricing from live quotes instead of inheriting the
  // replaced structure's net. Same draft/result/error invalidation as
  // the other leg editors.
  const setOptionLegs = (
    legs: NonNullable<TradeOrderContext["optionLegs"]>,
    label: string,
    legsText: string[],
  ) => {
    setOrderContext((current) =>
      current
        ? { ...current, optionLegs: legs, label, legs: legsText, strategyNetDebit: undefined }
        : current,
    );
    setActiveDraft(null);
    setLastExecutionResult(null);
    setOrderError("");
  };

  const setOptionNetOrderDirection = (credit: boolean) => {
    setOrderContext((current) =>
      current
        ? {
            ...current,
            strategyNetDebit:
              (credit ? -1 : 1) * Math.abs(Number.parseFloat(orderLimitPrice) || 0) * 100,
          }
        : current,
    );
    setActiveDraft(null);
    setLastExecutionResult(null);
    setOrderError("");
  };

  const handleQuickTrade = (
    stock: ScreenedStockItem | ETradePosition | ETradeQuote,
    defaultAction: "BUY" | "SELL" = "BUY",
  ) => {
    setOrderContext(null);
    setOrderAssetClass("equity");
    setOrderSymbol(stock.symbol);
    setOrderAction(defaultAction);
    const quoteBid = (stock as any).bid;
    const quoteAsk = (stock as any).ask;
    let p = (stock as any).lastPrice || (stock as any).currentPrice || (stock as any).price || 100;
    if (defaultAction === "SELL" && quoteBid > 0) {
      p = quoteBid;
    } else if (defaultAction === "BUY" && quoteAsk > 0) {
      p = quoteAsk;
    }
    setOrderLimitPrice(safeNumberFormat(p));
    setOrderQuote(stock as any);
    setActiveDraft(null); // Invalidate any previous approval
    setLastExecutionResult(null);
    setSubTab("order");
    onSelectSubTab?.("order");
  };

  const handleCloseOptionPosition = (position: ETradePosition) => {
    if (!position.optionType || !position.strikePrice || !position.expirationDate) return;
    const closingSide = position.positionType === "SHORT" ? "BUY" : "SELL";
    const contractPrice = Number(
      position.currentPrice || position.marketPrice || position.pricePaid || 0,
    );
    handleTradeOrder({
      assetClass: "options",
      symbol: position.symbol,
      action: closingSide === "BUY" ? "BUY_TO_COVER" : "SELL",
      quantity: Math.max(1, Math.floor(Math.abs(position.quantity))),
      label: `Close ${position.positionType === "SHORT" ? "short" : "long"} ${position.optionType.toLowerCase()} position · ${position.expirationDate} $${position.strikePrice}`,
      legs: [
        `${closingSide} ${Math.abs(position.quantity)} ${position.optionType} ${position.symbol} $${position.strikePrice} exp ${position.expirationDate}`,
      ],
      optionLegs: [
        {
          securityType: "OPTN",
          side: closingSide,
          quantity: 1,
          optionType: position.optionType,
          strike: position.strikePrice,
          expirationDate: position.expirationDate,
        },
      ],
      // Option positions are quoted per share; strategy prices are per contract.
      strategyNetDebit: (closingSide === "BUY" ? 1 : -1) * contractPrice * 100,
    });
  };

  const handlePreviewOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderError("");
    setPreviewLoading(true);
    setActiveDraft(null);
    setLastExecutionResult(null);

    if (orderAssetClass === "options") {
      const optionLegs =
        orderContext?.optionLegs?.filter((leg) => leg.securityType === "OPTN") || [];
      const hasIncompleteLeg = optionLegs.some(
        (leg) =>
          !leg.optionType ||
          !Number.isFinite(leg.strike) ||
          Number(leg.strike) <= 0 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(leg.expirationDate || ""),
      );
      if (!optionLegs.length || hasIncompleteLeg) {
        setOrderError(
          "Complete each option leg with a call or put, positive strike, expiration date, and contract count before requesting broker preview.",
        );
        setPreviewLoading(false);
        return;
      }
    }

    const price = parseFloat(orderLimitPrice);
    // Issue #4654 (matrix gap 4): every type except MARKET is priced from the
    // ticket's field — LIMIT as the limit, STOP/STOP_LIMIT as the trigger. A
    // missing price used to pass validation for stop types and reached the
    // broker as NaN, which is why a STOP ticket could not be placed.
    if (orderType !== "MARKET" && (isNaN(price) || price <= 0)) {
      setOrderError(
        orderType === "LIMIT"
          ? "Please specify a valid limit price"
          : "Please specify a valid stop price",
      );
      setPreviewLoading(false);
      return;
    }

    try {
      // Issue #3089: preview routes through the selected broker, not
      // the hardwired E*TRADE route.
      const brokerId = readTenantProvidersState().brokerId;
      const brokerLabel = labelForBroker(readTenantProvidersState(), brokerId);
      // Issue #4573: the body is built (and an unsupported combination is
      // refused) in one place — see orderPreviewBody.
      const built = buildOrderPreviewBody({
        brokerId,
        mode: orderTradingType,
        assetClass: orderAssetClass,
        symbol: orderSymbol,
        orderAction,
        quantity: Number(orderQuantity),
        orderType,
        timeInForce: orderTif,
        limitPrice: orderType === "LIMIT" ? String(price) : undefined,
        // Issue #4654: the stop price the ticket typed, for a stop type only.
        stopPrice: orderType === "STOP" || orderType === "STOP_LIMIT" ? String(price) : undefined,
        optionLegs: orderContext?.optionLegs,
        strategyNetDebit: orderContext?.strategyNetDebit,
      });
      if (!built.ok) {
        setOrderError(orderPreviewRefusalMessage(built.reason, brokerLabel));
        setPreviewLoading(false);
        return;
      }
      const { data, error, response } = await platformApiClient.POST("/api/broker/order/preview", {
        headers: { "x-environment": activeEnv },
        // The preview body is built (and refused) in one place — see
        // orderPreviewBody. It is a free-form record there; the cast
        // types it against the generated spec body.
        body: built.body as NonNullable<
          GeneratedPlatformPaths["/api/broker/order/preview"]["post"]["requestBody"]
        >["content"]["application/json"],
      });

      const body = (response.ok ? data : error) as any;
      if (response.ok && body.orderId) {
        setActiveDraft(body);
        fetchOrders();
      } else {
        setOrderError(body.error || `Failed to preview order on ${brokerLabel}`);
      }
    } catch (err: any) {
      setOrderError(err.message || "Failed to preview order");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleExecuteDraft = async (
    draftId: string,
    decision: "approved" | "rejected",
    draftOverride?: any,
  ) => {
    const draft = draftOverride || activeDraft;
    setExecutingDraft(true);
    setOrderError("");
    try {
      const { data, error, response } = await platformApiClient.POST("/api/broker/order/execute", {
        headers: { "x-environment": activeEnv },
        body: {
          orderId: draftId,
          draftId,
          decision,
          symbol: draft?.symbol,
          action: draft?.orderAction || draft?.action,
          quantity: draft?.quantity,
          orderType: draft?.orderType,
          limitPrice: draft?.limitPrice,
          previewId: draft?.previewId ? String(draft.previewId) : undefined,
        },
      });

      const body = (response.ok ? data : error) as ETradeOrderExecutionResult;
      setLastExecutionResult(body);
      if (body.success || decision === "rejected") {
        setActiveDraft(null);
        setOrderError("");
        fetchOrders();
        fetchPositions();
      } else {
        setOrderError(body.message || "Order execution failed");
      }
    } catch (err: any) {
      setOrderError(err.message || "Execution request failed");
    } finally {
      setExecutingDraft(false);
    }
  };

  // Issue #1773 (OWASP ASI-02): re-preview is preview ONLY. The old
  // handler re-previewed and then executed the fresh draft in the
  // same click, so the user approved a payload they never saw. The
  // fresh draft now becomes the active draft and its execution
  // preview renders above the approve button; execution happens
  // only on an explicit approve of that fresh preview.
  const handleRefreshPreview = async () => {
    if (!activeDraft) return;
    setExecutingDraft(true);
    setOrderError("");
    try {
      const { data, error, response } = await platformApiClient.POST("/api/broker/order/preview", {
        headers: { "x-environment": activeEnv },
        body: {
          broker: readTenantProvidersState().brokerId,
          assetClass: activeDraft.optionLegs?.some((leg) => leg.securityType === "OPTN")
            ? "options"
            : "equity",
          symbol: activeDraft.symbol,
          orderAction: activeDraft.action,
          action: activeDraft.action,
          quantity: activeDraft.quantity,
          orderType: activeDraft.orderType,
          timeInForce: (activeDraft as { timeInForce?: OrderTimeInForce }).timeInForce ?? orderTif,
          limitPrice: activeDraft.limitPrice,
          // Issue #4654: a refreshed stop draft keeps its trigger price.
          stopPrice:
            (activeDraft as { stopPrice?: number }).stopPrice !== undefined
              ? String((activeDraft as { stopPrice?: number }).stopPrice)
              : undefined,
          optionLegs: activeDraft.optionLegs,
          strategyNetDebit: activeDraft.strategyNetDebit,
        },
      });
      const freshDraft = (response.ok ? data : error) as any;
      if (response.ok && freshDraft.orderId) {
        setActiveDraft(freshDraft);
        setLastExecutionResult(null);
        setOrderError(
          "Fresh preview ready — review the updated execution preview above, then approve to submit. Nothing has been executed.",
        );
      } else {
        const previewBrokerLabel = currentBrokerLabel(readTenantProvidersState().brokerId);
        setOrderError(
          freshDraft.error || `Failed to generate fresh preview on ${previewBrokerLabel}`,
        );
      }
    } catch (err: any) {
      setOrderError(err.message || "Failed to refresh preview");
    } finally {
      setExecutingDraft(false);
    }
  };

  const copyDidToClipboard = (did: string) => {
    navigator.clipboard.writeText(did);
    setCopiedDid(true);
    setTimeout(() => setCopiedDid(false), 2000);
  };

  const tradingAgentDid = "did:agent:openaimp:trading";
  // Issue #1759: provider-neutral display DID; no-login fallback is
  // unknown (not another provider's prefix), legacy no-provider
  // sessions fall back to the GitHub derivation inside the helper.
  const userDid = user?.login
    ? getDisplayUserDid(user.login, user.providerId)
    : "did:user:unknown:authorized_trader";

  const getRsiBadgeClass = (rsi?: number) => {
    if (rsi === undefined) return "rsi-neutral";
    if (rsi <= 35) return "rsi-oversold";
    if (rsi >= 70) return "rsi-overbought";
    return "rsi-neutral";
  };

  const getRsiLabel = (rsi?: number) => {
    if (rsi === undefined) return "Unavailable";
    if (rsi <= 35) return "Oversold";
    if (rsi >= 70) return "Overbought";
    return "Neutral";
  };

  const sendNlqToChat = (prompt = nlqQuery) => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) return;
    const tabLabels: Record<typeof effectiveSubTab, string> = {
      autopilot: "Autopilot Control Center",
      scanner: "Strategy/Symbol Scanner",
      "stock-hub": "Equity Hub",
      "stock-screener-v2": "Stock Screener v2",
      reports: "Reports",
      "goal-screen": "Goal Screen",
      ooda: "OODA Research",
      review: "Proposal Review",
      "track-record": "Track Record",
      "iv-history": "IV History",
      options: "Auto Options Research",
      "assets-hub": "Assets Hub",
      order: "Order Ticket",
      portfolio: "Portfolio",
      ledger: "Order History",
      omnichannel: "Email & Slack Agents",
      voice: "Voice Trading Desk",
    };
    onSendPrompt?.(cleanPrompt, `${presentation.label} · ${tabLabels[effectiveSubTab]}`);
  };

  const accountValue = account?.netAccountValue;
  // Issue #3880: prefer the server's answer; local state is the fallback for a
  // surface that has not read yet.
  const isLive = heroTradingType(resolvedEnv, activeEnv) === "live";

  // Issue #3669: what the ORDER page shows as connected, per selected
  // broker — E*TRADE's OAuth object, Alpaca's connect read, and for any
  // other broker the neutral status's `configured` flag (no connect
  // surface of its own yet; never another broker's answer).
  const orderBrokerConnected =
    selectedBroker === "etrade"
      ? Boolean(oauthStatus?.authenticated)
      : selectedBroker === "alpaca"
        ? Boolean(alpacaConnectStatus?.configured || alpacaConnectStatus?.signedIn)
        : Boolean((brokerStatus as { configured?: boolean } | null)?.configured);
  // Issue #3669: the displayed mode comes from the TEST/PROD selection
  // alone. The order page keeps its own derivation so the badge never
  // depends on the hub's shared live flag: before #3668 landed
  // (9112193f), hub `isLive` ORed the broker status in, so once a status
  // read reported live it stuck true even after the user clicked Paper.
  // #3668 fixed `isLive` to the same selection, so the two now agree —
  // the separate derivation stays as the badge's own contract.
  const orderTradingType: "paper" | "live" = activeEnv;

  useEffect(() => {
    onBrokerPropsChange?.({
      activeEnv,
      oauthStatus,
      account,
      brokerStatus,
      maskAccount,
      setMaskAccount,
      diagnosticsLoading,
      oauthLoading,
      oauthMsg,
      setOauthMsg,
      handleSwitchEnvironment,
      handleSwitchAndConnect,
      runDiagnostics,
      handleRenewOAuth,
      handleRevokeOAuth,
      handleStartOAuth,
      onOpenEtapiTuning: () => setConfigModalOpen(true),
      userLogin: user?.login,
      userName: user?.name,
      userAvatar: user?.avatar,
    });
  }, [
    activeEnv,
    oauthStatus,
    account,
    brokerStatus,
    maskAccount,
    diagnosticsLoading,
    oauthLoading,
    oauthMsg,
    user?.login,
  ]);

  const orderLegs = orderContext?.optionLegs ?? [];

  return (
    <PageSection>
      {/* #1159: OAuth feedback used to live only inside the PIN modal,
          which opens only on success — a failed start showed nothing on
          the hub. This persistent banner surfaces it here (hidden while
          the modal is open, where the message already renders). Tone:
          known confirmations read success/info; anything else —
          including arbitrary upstream errors — defaults to danger. */}
      {oauthMsg && !showPinModal && (
        <Notice
          tone={
            oauthMsg.startsWith("Switched to") || oauthMsg.includes("disconnected.")
              ? "info"
              : oauthMsg.includes("established") ||
                  oauthMsg.includes("Connected!") ||
                  oauthMsg.includes("renewed successfully")
                ? "success"
                : "danger"
          }
          variant="strip"
          title={`${presentation.label} connection`}
          onDismiss={() => {
            setOauthMsg("");
            setBlockedAuthUrl(null);
          }}
        >
          {oauthMsg}
          {(oauthMsg.includes("SANDBOX") || oauthMsg.includes("switch environment to TEST")) && (
            <div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void handleSwitchAndConnect("paper")}
              >
                Switch to Paper &amp; Connect
              </Button>
            </div>
          )}
        </Notice>
      )}
      {/* Blocked-popup fallback after the PIN modal is dismissed (#3197):
          the button re-opens the PIN modal bound to the ORIGINAL
          request token — it does NOT start a fresh Connect. A fresh
          Connect would mint a new token and invalidate the PIN the
          user obtained from this banner's link (comment 6635403540):
          the modal itself links the authorize URL while open, so
          re-opening the modal keeps both the link and the token. */}
      {!showPinModal && !oauthMsg && blockedAuthUrl && (
        <Notice
          tone="warning"
          variant="strip"
          title="E*TRADE connection"
          onDismiss={() => setBlockedAuthUrl(null)}
        >
          Your browser blocked the E*TRADE authorization tab. Reopen the PIN form to open it from
          there:
          <div>
            <Button type="button" variant="primary" size="sm" onClick={() => setShowPinModal(true)}>
              Reopen PIN form →
            </Button>
          </div>
        </Notice>
      )}
      <Modal
        open={disconnectConfirmOpen}
        onClose={() => setDisconnectConfirmOpen(false)}
        title="Disconnect E*TRADE account?"
        footer={
          <>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                setDisconnectConfirmOpen(false);
                void doRevokeOAuth();
              }}
            >
              Disconnect
            </Button>{" "}
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDisconnectConfirmOpen(false)}
            >
              Cancel
            </Button>
          </>
        }
      >
        <p>Disconnect your E*TRADE account? You can reconnect at any time.</p>
      </Modal>
      {/* OAuth PIN Verification Modal */}
      {showPinModal && (
        <Modal
          open
          size="none"
          panelClassName="trade-pin-modal"
          title="Authorize E*TRADE Application"
          onClose={() => setShowPinModal(false)}
        >
          <p className="ui-meta">
            An E*TRADE authorization window has opened in a new tab. Log in, authorize application
            access, and enter the verification PIN provided by E*TRADE.
          </p>
          <Flex gap="2" align="center">
            <Badge tone="neutral">1</Badge>
            <span>If the tab did not open, click the button below:</span>
          </Flex>
          {requestTokenInfo?.authorizeUrl && (
            <Button
              href={requestTokenInfo.authorizeUrl}
              target="_blank"
              rel="noreferrer"
              variant="secondary"
            >
              ↗ Open E*TRADE Login &amp; Authorization
            </Button>
          )}
          <Flex gap="2" align="center">
            <Badge tone="neutral">2</Badge>
            <span>Copy the verification code (PIN) displayed by E*TRADE and paste it here:</span>
          </Flex>
          <form onSubmit={handleSubmitPin}>
            <TextInput
              type="text"
              placeholder="Enter E*TRADE Verification Code (e.g. ABC1234)"
              value={oauthPin}
              onChange={(e) => setOauthPin(e.target.value)}
              autoFocus
            />
            {oauthMsg && <Notice tone="danger">⚠️ {oauthMsg}</Notice>}
            <Flex gap="2" align="center">
              <Button
                type="submit"
                variant="primary"
                disabled={oauthSubmitting || !oauthPin.trim()}
                loading={oauthSubmitting}
              >
                {"✓ Complete Authorization & Store Token"}
              </Button>
              <Button variant="secondary" onClick={() => setShowPinModal(false)}>
                Cancel
              </Button>
            </Flex>
          </form>
        </Modal>
      )}

      {/* Active HITL Safety Preview Banner (Always visible when a draft is active) */}
      {activeDraft && (
        <Card>
          <Flex gap="2" align="center" justify="between">
            <Flex gap="2" align="center">
              <span aria-hidden="true">🛡️</span>
              <CardHeader title="HUMAN-IN-THE-LOOP ORDER PREVIEW AWAITING APPROVAL" />
            </Flex>
            <span className="ui-meta-sm">
              ID: <code className="ui-warning">{activeDraft.orderId}</code>
            </span>
          </Flex>

          <Stack gap="2">
            <Grid autoFit minColumnWidth="xs" gap="2">
              <Stack gap="1">
                <span className="ui-meta-sm">Action</span>
                <Badge
                  tone={
                    activeDraft.optionLegs?.length
                      ? "accent"
                      : activeDraft.action.toLowerCase() === "buy"
                        ? "success"
                        : activeDraft.action.toLowerCase() === "sell"
                          ? "danger"
                          : "neutral"
                  }
                >
                  {activeDraft.optionLegs?.length ? "STRATEGY" : activeDraft.action}
                </Badge>
              </Stack>
              <Stack gap="1">
                <span className="ui-meta-sm">Symbol</span>
                <strong>{activeDraft.symbol}</strong>
              </Stack>
              <Stack gap="1">
                <span className="ui-meta-sm">Quantity</span>
                <strong>
                  {activeDraft.quantity}{" "}
                  {activeDraft.optionLegs?.length ? "strategy units" : "shares"}
                </strong>
              </Stack>
              <Stack gap="1">
                <span className="ui-meta-sm">Order Type</span>
                <strong>
                  {activeDraft.brokerOrderType && activeDraft.brokerOrderType !== "EQ"
                    ? `${activeDraft.brokerOrderType} · ${activeDraft.orderType}`
                    : activeDraft.orderType}
                </strong>
              </Stack>
              <Stack gap="1">
                <span className="ui-meta-sm">
                  {activeDraft.optionLegs?.length ? "Net limit / unit" : "Limit / Est Price"}
                </span>
                <strong>
                  {safePriceFormat(
                    activeDraft.limitPrice || activeDraft.estimatedPrice,
                    2,
                    "Market price",
                  )}
                </strong>
              </Stack>
              <Stack gap="1">
                <span className="ui-meta-sm">
                  {activeDraft.strategyNetDebit !== undefined && activeDraft.strategyNetDebit < 0
                    ? "Estimated Credit"
                    : "Estimated Total"}
                </span>
                <strong className="ui-success">
                  {activeDraft.estimatedTotal != null &&
                  Number.isFinite(Number(activeDraft.estimatedTotal))
                    ? `$${Number(activeDraft.estimatedTotal).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
                    : "—"}
                </strong>
              </Stack>
            </Grid>

            {activeDraft.optionLegs?.length ? (
              <Stack gap="1" aria-label="Exact broker order legs">
                <strong>Legs sent to {presentation.label}</strong>
                <ul>
                  {activeDraft.optionLegs.map((leg, index) => (
                    <li
                      key={`${leg.securityType}-${leg.optionType || "stock"}-${leg.strike || 0}-${leg.expirationDate || "equity"}-${index}`}
                    >
                      {leg.side} {leg.quantity}{" "}
                      {leg.securityType === "EQ"
                        ? `${leg.underlyingSymbol} shares`
                        : `${leg.underlyingSymbol} ${leg.optionType} $${leg.strike} ${leg.expirationDate}`}
                    </li>
                  ))}
                </ul>
              </Stack>
            ) : null}

            <Flex gap="4" align="center" wrap>
              {activeDraft.previewId && (
                <Flex gap="1" align="center" wrap>
                  <span className="ui-meta-sm">{presentation.label} Upstream Session:</span>
                  <strong className="ui-success">
                    Preview #{activeDraft.previewId} (Verified)
                  </strong>
                </Flex>
              )}
              {activeDraft.previewNotes && (
                <Notice tone="warning">
                  <strong>⚠️ Broker Notice:</strong> {activeDraft.previewNotes}
                </Notice>
              )}
              <Flex gap="1" align="center" wrap>
                <span className="ui-meta-sm">Proposer DID:</span>
                <code>{activeDraft.proposerDid}</code>
              </Flex>
              <Flex gap="1" align="center" wrap>
                <span className="ui-meta-sm">Cryptographic Stamp:</span>
                <code>{activeDraft.proofSignature.slice(0, 32)}…</code>
              </Flex>
              <Flex gap="1" align="center" wrap>
                <span className="ui-meta-sm">Commission:</span>
                <span>
                  {activeDraft.estimatedCommission != null &&
                  Number(activeDraft.estimatedCommission) > 0
                    ? `${safePriceFormat(activeDraft.estimatedCommission)} broker estimate`
                    : activeDraft.optionLegs?.length
                      ? `See ${presentation.label} account disclosure`
                      : `$0.00 (${presentation.label} online)`}
                </span>
              </Flex>
            </Flex>

            <Notice tone="warning">
              🛡️ <strong>Safety Guarantee:</strong> No trade will be executed without your explicit
              authorization. Funds remain untouched until you approve.
            </Notice>

            {/* Issue #4649 (matrix gap 1): the same standing disclosure as the
                settings menu, above the Approve button — the combination cannot
                place (the server refuses in TEST), so saying it here stops the
                user approving a payload that will be refused. Preview stays
                fully available; nothing is disabled. */}
            {needsLiveModeForBroker(selectedBroker, activeEnv) && (
              <Notice
                tone="warning"
                variant="box"
                density="compact"
                icon="⚠️"
                title={liveOnlyNoticeCopy({ brokerLabel: presentation.label }).title}
              >
                {liveOnlyNoticeCopy({ brokerLabel: presentation.label }).body}
              </Notice>
            )}

            {/* Issue #1773 (OWASP ASI-02): the exact execution
                payload, fees, and slippage limits, shown BEFORE the
                approve button — approval is over this preview. */}
            <TradeExecutionPreview draft={activeDraft} />

            <Flex gap="2" align="center" wrap>
              {orderError.includes("timed out") ||
              orderError.includes("resubmit") ||
              lastExecutionResult?.message?.includes("timed out") ||
              lastExecutionResult?.message?.includes("resubmit") ? (
                <Button
                  variant="primary"
                  style={{
                    background: "var(--color-accent)",
                    borderColor: "var(--color-border-focus)",
                  }}
                  disabled={executingDraft}
                  onClick={handleRefreshPreview}
                  loading={executingDraft}
                >
                  {"↻ Re-preview order (no execution)"}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={executingDraft}
                  onClick={() => handleExecuteDraft(activeDraft.orderId, "approved")}
                  loading={executingDraft}
                >
                  {`✅ Approve & Submit Trade to ${presentation.label}`}
                </Button>
              )}
              <Button
                variant="primary"
                type="button"
                style={{
                  padding: "var(--space-2-5) var(--space-4)",
                  fontSize: "var(--font-size-body)",
                }}
                onClick={() => {
                  const price = activeDraft.limitPrice || activeDraft.estimatedPrice || 100;
                  setRiskSubject({
                    title: `${activeDraft.action} ${activeDraft.quantity}x ${activeDraft.symbol}`,
                    underlyingSymbol: activeDraft.symbol,
                    underlyingPrice: price,
                    strategyType: `${activeDraft.action} ${activeDraft.orderType} Order`,
                    sentiment: activeDraft.action.toLowerCase().includes("buy")
                      ? "bullish"
                      : "bearish",
                    quantity: activeDraft.quantity,
                    maxLoss: activeDraft.estimatedTotal,
                    breakevens: [price],
                    breakevenText: `Order Price: ${safePriceFormat(price)}`,
                  });
                }}
                title="Risk Analysis — Analyze pre-trade risk profile and defense playbook"
                aria-label="Risk Analysis"
              >
                <span aria-hidden="true">🛡️</span>
                <span>Risk Analysis</span>
              </Button>
              <Button
                variant="danger"
                tone="subtle"
                disabled={executingDraft}
                onClick={() => handleExecuteDraft(activeDraft.orderId, "rejected")}
              >
                ❌ Cancel Draft
              </Button>
            </Flex>
          </Stack>
        </Card>
      )}

      {/* Execution Confirmation Alert */}
      {lastExecutionResult && (
        <Notice
          tone={lastExecutionResult.success ? "success" : "danger"}
          onDismiss={() => setLastExecutionResult(null)}
        >
          <Stack gap="1">
            <div>
              {lastExecutionResult.success ? "🎉 " : "🚫 "}
              <strong>{lastExecutionResult.message}</strong>
            </div>
            <div className="ui-meta-sm">
              Ref: <code>{lastExecutionResult.brokerOrderRef}</code> • Status:{" "}
              <strong>{lastExecutionResult.status.toUpperCase()}</strong> • Authorizer:{" "}
              <code>{lastExecutionResult.authorizerDid || userDid}</code>
            </div>
            {!lastExecutionResult.success &&
              (lastExecutionResult.message?.includes("timed out") ||
                lastExecutionResult.message?.includes("resubmit")) &&
              activeDraft && (
                <div>
                  <Button
                    variant="secondary"
                    type="button"
                    disabled={executingDraft}
                    onClick={handleRefreshPreview}
                    loading={executingDraft}
                  >
                    {"↻ Re-preview order (no execution)"}
                  </Button>
                </div>
              )}
          </Stack>
        </Notice>
      )}

      {/* SUBTAB 0: AUTOPILOT CONTROL CENTER */}
      <PageShell title={shellTitle} scopeNote={shellScopeNote}>
        {/* Issue #4167: the hub host applies "tab" chrome to every
          sub-tab branch, so each inner PageShell renders body-only
          and the page carries exactly one h1 — the hub shell's route
          crumb. Without this, every panel with its own PageShell
          (autopilot, portfolio, reports, ledger, goal-screen,
          review, track-record, omnichannel, voice, order) rendered
          a second h1 inside the hub's shell. The provider sits
          INSIDE the hub's own PageShell so the hub chrome stays in
          "page" mode; panels rendered outside the hub are untouched,
          and OrderTicketPanel's own nested "tab" provider (its risk
          tab) keeps working unchanged. */}
        <PageChromeContext.Provider value="tab">
          {effectiveSubTab === "autopilot" && (
            <AutopilotControlCenter
              user={user}
              isLiveAccount={isLive}
              onSendPrompt={onSendPrompt}
              onNavigateOrder={(sym) => {
                setOrderSymbol(sym);
                handleNavigateSubTab("order");
              }}
            />
          )}

          {/* C2: the screening subtabs render the one hub directly on
          the equivalent tab — no redirect notices. */}
          {effectiveSubTab === "iv-history" && renderOptionsHub("iv-history")}

          {effectiveSubTab === "assets-hub" && renderScreenersHub()}
          {effectiveSubTab === EQUITY_HUB_SUB_TAB && renderEquityHub()}
          {effectiveSubTab === "stock-screener-v2" && renderStockScreenerV2()}

          {/* Issue #2970: reports, schedules, goal-screen, review, and
          track-record render their panels directly — the same props
          the hub passed them. Issue #2971 removed them from the hub,
          so these branches are now the only home for those panels. */}
          {effectiveSubTab === "reports" && <ReportsPanel />}

          {/* Issue #3121 S2: the schedules branch is gone — the
          consolidated home renders from the shell (Chat.tsx
          TAB_CONTENT), not through this hub. */}

          {effectiveSubTab === "goal-screen" && (
            <GoalScreenPanel activeEnv={activeEnv} userLogin={user?.login} />
          )}

          {effectiveSubTab === "ooda" && (
            <OodaResearchPage activeEnv={activeEnv} userLogin={user?.login} />
          )}

          {effectiveSubTab === "review" && <ScreeningReviewPanel userLogin={user?.login} />}

          {effectiveSubTab === "track-record" && <TrackRecordPanel userLogin={user?.login} />}

          {/* SUBTAB 1: MARKET SCREENER & SCANNER — folded into the hub. */}
          {effectiveSubTab === "scanner" && renderOptionsHub("strategy-scanner")}

          {effectiveSubTab === "options" && renderOptionsHub()}

          {/* SUBTAB 2: ORDER TICKET & HITL PREVIEW */}
          {effectiveSubTab === "order" && (
            <OrderTicketPanel
              ticket={{
                orderSymbol,
                orderAction,
                orderType,
                orderTif,
                orderQuantity,
                orderLimitPrice,
                orderQuote,
                quoteLoading,
                previewLoading,
                orderError,
                orderContext,
                orderAssetClass,
                orderLegs,
                activeDraft,
                // Issue #3669: the order branch receives the broker-neutral
                // connection model, not the raw E*TRADE OAuth object — the
                // panel never sees another broker's connect flow.
                brokerId: selectedBroker,
                tradingType: orderTradingType,
                brokerConnected: orderBrokerConnected,
                activeEnv,
                onConnectBroker: handleStartOAuth,
                setOrderSymbol,
                setOrderAction,
                setOrderType,
                setOrderTif,
                setOrderQuantity,
                setOrderLimitPrice,
                setOrderContext,
                setActiveDraft,
                setLastExecutionResult,
                setOrderError,
                setOrderAssetClass,
                fetchSymbolQuote,
                updateOptionLeg,
                addOptionLeg,
                removeOptionLeg,
                setOptionLegs,
                setOptionNetOrderDirection,
                handlePreviewOrder,
                sendNlqToChat,
                setRiskSubject,
                seedManualOptions,
              }}
            />
          )}

          {/* SUBTAB 3: PORTFOLIO & POSITIONS */}
          {effectiveSubTab === "portfolio" && (
            <PortfolioPanel
              activeEnv={activeEnv}
              account={account}
              positions={positions}
              positionsLoading={positionsLoading}
              fetchPositions={fetchPositions}
              presentation={presentation}
              brokerLabel={brokerLabel}
              selectedBroker={selectedBroker}
              isLive={isLive}
              onUnreadAlertsChange={onUnreadAlertsChange}
              riskBroker={riskBroker}
              onTradeOrder={handleTradeOrder}
              onNavigateOrder={() => handleNavigateSubTab("order")}
              handleSeedDemoPortfolio={handleSeedDemoPortfolio}
              handleQuickTrade={handleQuickTrade}
              handleCloseOptionPosition={handleCloseOptionPosition}
              setRiskSubject={setRiskSubject}
            />
          )}

          {/* SUBTAB 4: ORDER HISTORY LEDGER */}
          {effectiveSubTab === "ledger" && (
            <LedgerPanel
              orders={orders}
              ordersLoading={ordersLoading}
              fetchOrders={fetchOrders}
              setRiskSubject={setRiskSubject}
            />
          )}

          {/* Omnichannel Trading Desks (Autonomous Email & Slack Desks) */}
          {effectiveSubTab === "omnichannel" && (
            <OmnichannelPanel
              presentation={presentation}
              selectedBroker={selectedBroker}
              isLive={isLive}
              emailFrom={emailFrom}
              setEmailFrom={setEmailFrom}
              emailSubject={emailSubject}
              setEmailSubject={setEmailSubject}
              emailBody={emailBody}
              setEmailBody={setEmailBody}
              emailLoading={emailLoading}
              emailResult={emailResult}
              handleSimulateEmail={handleSimulateEmail}
              activeDraft={activeDraft}
              slackPrompt={slackPrompt}
              setSlackPrompt={setSlackPrompt}
              slackLoading={slackLoading}
              slackResult={slackResult}
              handleSimulateSlack={handleSimulateSlack}
              handleSlackActionButton={handleSlackActionButton}
              slackActionLoading={slackActionLoading}
            />
          )}

          {/* Autonomous Voice Trading Desk */}
          {effectiveSubTab === "voice" && (
            <VoicePanel
              presentation={presentation}
              selectedBroker={selectedBroker}
              voiceStatus={voiceStatus}
              speechRecognitionActive={speechRecognitionActive}
              handleToggleVoiceRecording={handleToggleVoiceRecording}
              voiceIsMuted={voiceIsMuted}
              setVoiceIsMuted={setVoiceIsMuted}
              voiceFailureCode={voiceFailureCode}
              voiceInterim={voiceInterim}
              handleVoiceTurn={handleVoiceTurn}
              activeDraft={activeDraft}
              voiceInputText={voiceInputText}
              setVoiceInputText={setVoiceInputText}
              voiceLoading={voiceLoading}
              voiceTranscript={voiceTranscript}
              handleVoiceOrderAction={handleVoiceOrderAction}
            />
          )}
        </PageChromeContext.Provider>
      </PageShell>

      {/* Quote Inspection Modal */}
      {inspectSymbol && (
        <Modal
          open
          size="none"
          panelClassName="quote-modal-content"
          onClose={() => setInspectSymbol(null)}
          title={
            <Flex gap="2" align="center">
              <strong>{inspectSymbol}</strong>
              <span className="ui-meta-sm">{inspectQuote?.companyName || "Loading…"}</span>
            </Flex>
          }
        >
          {inspectLoading ? (
            <Flex gap="2" align="center">
              <Spinner />
              Fetching real-time Level 1 Quote…
            </Flex>
          ) : inspectQuote ? (
            <>
              <Flex gap="2" align="center">
                <strong style={{ fontSize: "var(--font-size-display)", fontWeight: 800 }}>
                  {safePriceFormat(inspectQuote.lastPrice)}
                </strong>
                {inspectQuote.change !== undefined && inspectQuote.change !== null ? (
                  <strong className={Number(inspectQuote.change) >= 0 ? "ui-success" : "ui-danger"}>
                    {Number(inspectQuote.change) >= 0 ? "+" : ""}
                    {safeNumberFormat(inspectQuote.change)} (
                    {safeNumberFormat(inspectQuote.changePercent)}%)
                  </strong>
                ) : (
                  <span className="ui-meta-sm">—</span>
                )}
              </Flex>

              <Grid columns={3} gap="2">
                <Stack gap="1">
                  <span className="ui-meta-sm">Bid</span>
                  <strong>{safePriceFormat(inspectQuote.bid)}</strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">Ask</span>
                  <strong>{safePriceFormat(inspectQuote.ask)}</strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">Spread</span>
                  <strong>
                    {inspectQuote.ask != null && inspectQuote.bid != null
                      ? safePriceFormat(Number(inspectQuote.ask) - Number(inspectQuote.bid))
                      : "—"}
                  </strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">Open</span>
                  <strong>{safePriceFormat(inspectQuote.open)}</strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">Day High</span>
                  <strong>{safePriceFormat(inspectQuote.high)}</strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">Day Low</span>
                  <strong>{safePriceFormat(inspectQuote.low)}</strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">52-Week High</span>
                  <strong>
                    {inspectQuote.week52High !== undefined
                      ? safePriceFormat(inspectQuote.week52High)
                      : "—"}
                  </strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">52-Week Low</span>
                  <strong>
                    {inspectQuote.week52Low !== undefined
                      ? safePriceFormat(inspectQuote.week52Low)
                      : "—"}
                  </strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">Volume</span>
                  <strong>
                    {inspectQuote.volume != null
                      ? `${safeNumberFormat(Number(inspectQuote.volume) / 1e6)}M`
                      : "—"}
                  </strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">P/E Ratio</span>
                  <strong>{inspectQuote.peRatio || "N/A"}</strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">Market Cap</span>
                  <strong>
                    {inspectQuote.marketCap
                      ? `$${safeNumberFormat(Number(inspectQuote.marketCap) / 1e9, 1)}B`
                      : "N/A"}
                  </strong>
                </Stack>
                <Stack gap="1">
                  <span className="ui-meta-sm">RSI (14)</span>
                  <Badge
                    tone={
                      inspectQuote.rsi === undefined
                        ? "neutral"
                        : inspectQuote.rsi <= 35
                          ? "success"
                          : inspectQuote.rsi >= 70
                            ? "danger"
                            : "neutral"
                    }
                  >
                    {safeNumberFormat(inspectQuote.rsi, 1, "N/A")}
                  </Badge>
                </Stack>
              </Grid>

              <Flex gap="2" align="center">
                <Button
                  variant="primary"
                  onClick={() => {
                    handleQuickTrade(inspectQuote, "BUY");
                    setInspectSymbol(null);
                  }}
                >
                  ⚡ Trade {inspectQuote.symbol}
                </Button>
                <Button variant="secondary" onClick={() => setInspectSymbol(null)}>
                  Close
                </Button>
              </Flex>
            </>
          ) : (
            <Notice tone="danger">Could not retrieve quote details.</Notice>
          )}
        </Modal>
      )}
      {/* Live REST Diagnostics Modal */}
      {showDiagnosticsModal && (
        <Modal
          open
          size="none"
          panelClassName="trade-pin-modal diagnostics-modal"
          title={
            (diagnostics?.broker || selectedBroker) === "alpaca"
              ? `🦙 Alpaca Diagnostics [${diagnostics?.environment || activeEnv}]`
              : `⚡ E*TRADE Live REST Diagnostics [${diagnostics?.environment || activeEnv}]`
          }
          onClose={() => setShowDiagnosticsModal(false)}
        >
          {diagnostics ? (
            <>
              <Flex gap="2" align="center" justify="between" wrap>
                <Badge
                  tone={
                    diagnostics.status === "healthy"
                      ? "success"
                      : diagnostics.status === "auth_required" ||
                          diagnostics.status === "not_configured"
                        ? "warning"
                        : "danger"
                  }
                >
                  {diagnostics.status === "healthy"
                    ? "🟢 Live REST Upstream Connected & Verified"
                    : diagnostics.status === "auth_required"
                      ? "🟡 Authentication / Session Required"
                      : diagnostics.status === "not_configured"
                        ? "🟡 Unconfigured / Sign-in Required"
                        : "🔴 Upstream Gateway Error"}
                </Badge>
                <span className="ui-meta-sm">
                  Gateway:{" "}
                  <code>
                    {diagnostics.apiUrl ||
                      (diagnostics.broker === "alpaca"
                        ? diagnostics.environment === "live"
                          ? "https://api.alpaca.markets"
                          : "https://paper-api.alpaca.markets"
                        : "Unknown")}
                  </code>
                </span>
              </Flex>

              {diagnostics.lastError && (
                <Notice tone="danger">
                  <strong>Upstream Message / Error:</strong>
                  <div>{diagnostics.lastError}</div>
                  {diagnostics.lastError.includes("only in SANDBOX environment") && (
                    <Flex gap="2" align="center" wrap>
                      <span className="ui-meta-sm">
                        💡 This Consumer Key belongs to E*TRADE Sandbox (apisb.etrade.com). Switch
                        to TEST to test with this key!
                      </span>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={async () => {
                          setShowDiagnosticsModal(false);
                          await handleSwitchEnvironment("paper");
                          await runDiagnostics(diagnostics?.broker, "paper");
                        }}
                      >
                        🧪 Switch to TEST &amp; Re-run
                      </Button>
                    </Flex>
                  )}
                </Notice>
              )}

              <Grid autoFit minColumnWidth="xs" gap="2">
                <Card padding="sm">
                  <div className="ui-meta-sm">
                    {diagnostics.broker === "alpaca" ? "API Key ID" : "Consumer Key"}
                  </div>
                  <div>
                    {diagnostics.credentials?.apiKeyMasked ||
                      (diagnostics.credentials?.apiKeyConfigured ? "✓ Configured" : "MISSING")}
                  </div>
                </Card>
                <Card padding="sm">
                  <div className="ui-meta-sm">
                    {diagnostics.broker === "alpaca" ? "API Secret Key" : "Consumer Secret"}
                  </div>
                  <div>
                    {diagnostics.credentials?.apiSecretConfigured
                      ? "✓ Securely Configured"
                      : "MISSING"}
                  </div>
                </Card>
                <Card padding="sm">
                  <div className="ui-meta-sm">
                    {diagnostics.broker === "alpaca"
                      ? "Key Source / Session"
                      : "Session Token Vault"}
                  </div>
                  <div className={diagnostics.oauthToken?.present ? "ui-success" : "ui-danger"}>
                    {diagnostics.broker === "alpaca"
                      ? diagnostics.oauthToken?.present
                        ? "✓ Configured & Active"
                        : "No Active Key"
                      : diagnostics.oauthToken?.present
                        ? "✓ Present & Active"
                        : "No Active Token"}
                  </div>
                </Card>
                <Card padding="sm">
                  <div className="ui-meta-sm">Upstream Accounts</div>
                  <div>{diagnostics.upstreamAccounts?.count ?? 0} account(s) detected</div>
                </Card>
              </Grid>

              {diagnostics.upstreamAccounts?.accounts &&
                diagnostics.upstreamAccounts.accounts.length > 0 && (
                  <Stack gap="1">
                    <strong>Live Account Details:</strong>
                    {diagnostics.upstreamAccounts.accounts.map((acct: any, idx: number) => (
                      <div key={idx}>
                        • ID: <code>{acct.accountId}</code> | Key: <code>{acct.accountKey}</code> |
                        Type: <strong>{acct.accountType || acct.accountDesc}</strong>
                      </div>
                    ))}
                    {diagnostics.upstreamBalance && (
                      <div>
                        • Live Balance Fetched: Net Value:{" "}
                        <strong>
                          {safePriceFormat(
                            diagnostics.upstreamBalance.netAccountValue ||
                              diagnostics.upstreamBalance.computed?.realTimeValues
                                ?.totalAccountValue,
                            2,
                            "$0.00",
                          )}
                        </strong>{" "}
                        | Cash:{" "}
                        <strong>
                          {safePriceFormat(
                            diagnostics.upstreamBalance.cashAvailableForInvestment ||
                              diagnostics.upstreamBalance.computed?.cashAvailableForInvestment,
                            2,
                            "$0.00",
                          )}
                        </strong>
                      </div>
                    )}
                  </Stack>
                )}

              <details>
                <summary>🔍 View Raw Upstream Diagnostic Payload (JSON)</summary>
                <pre>{JSON.stringify(diagnostics, null, 2)}</pre>
              </details>

              <details>
                <summary>
                  ⚙️ Technical Diagnostics &amp; Audit Metadata (Agent DID &amp; Microservice
                  Provenance)
                </summary>
                <Stack gap="1">
                  <div>
                    <strong>Trading Agent DID:</strong> <code>{tradingAgentDid}</code>
                  </div>
                  <div>
                    <strong>Microservice Architecture:</strong> Model Context Protocol (MCP) &amp;
                    OAuth 1.0a REST Client
                  </div>
                  <div>
                    <strong>Attestation Mechanism:</strong> Internal W3C DID cryptographic stamping
                    for microservice audit logs (not a third-party brokerage guarantee)
                  </div>
                  <div>
                    <strong>Transactional Ledger:</strong> Institutional Execution Ledger (Audited
                    Trades &amp; System Events)
                  </div>
                </Stack>
              </details>

              <Flex gap="2" align="center">
                {(!diagnostics.oauthToken?.present ||
                  diagnostics.status === "auth_required" ||
                  diagnostics.status === "not_configured") && (
                  <Button
                    variant="primary"
                    onClick={() => {
                      setShowDiagnosticsModal(false);
                      if (diagnostics.broker === "alpaca") {
                        setShowAlpacaSignInModal(true);
                      } else {
                        handleStartOAuth();
                      }
                    }}
                  >
                    {diagnostics.broker === "alpaca"
                      ? "🦙 Connect / Configure Alpaca Account"
                      : "⚡ Connect E*TRADE Account"}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  disabled={diagnosticsLoading}
                  onClick={() =>
                    runDiagnostics(diagnostics?.broker, diagnostics?.environment || activeEnv)
                  }
                >
                  {diagnosticsLoading ? "⏳ Testing..." : "🔄 Re-run Diagnostics"}
                </Button>
                <Button variant="secondary" onClick={() => setShowDiagnosticsModal(false)}>
                  Close
                </Button>
              </Flex>
            </>
          ) : (
            <p className="ui-meta">Running diagnostics against E*TRADE upstream API...</p>
          )}
        </Modal>
      )}

      {showAlpacaSignInModal && (
        <Modal
          open
          size="md"
          title="🦙 Alpaca Broker Connection &amp; API Keys"
          onClose={() => setShowAlpacaSignInModal(false)}
        >
          <AlpacaSignInCard activeEnv={activeEnv} collapsedWhenConfigured={false} />
        </Modal>
      )}

      {/* Dynamic ETAPI Engine Tuning & Configuration Modal */}
      <EtapiConfigModal
        isOpen={configModalOpen}
        onClose={() => setConfigModalOpen(false)}
        activeEnv={activeEnv}
        userLogin={user?.login}
      />

      {/* Institutional Risk Analysis & Defense Playbook Modal */}
      <RiskAnalysisModal
        isOpen={Boolean(riskSubject)}
        onClose={() => setRiskSubject(null)}
        subject={riskSubject}
        onSendPrompt={onSendPrompt}
      />
    </PageSection>
  );
}
