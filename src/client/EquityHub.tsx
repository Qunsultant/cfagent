import type { BrokerEnvironment } from "./brokerEnvironment";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePolling } from "./usePolling";
import { useAutoRefresh } from "./autoRefresh";
import { useUrlSyncedTabs } from "./useUrlSyncedTabs";
import { UnknownView } from "./components/UnknownView";
import { deepLinkHrefForNavNode } from "./deepLinks";
import {
  Skeleton,
  Button,
  Select,
  TextInput,
  Badge,
  Card,
  CardHeader,
  Notice,
  Checkbox,
  FieldShell,
  Flex,
  Grid,
  PageSection,
  Stack,
  Tabs,
  TabPanel,
} from "./components/ui";
import { apiFetch as fetch } from "./apiFetch";
import { platformApiClient, platformApiClientArchived } from "./v2/apiClient";
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  getScreeningProviders,
  noScreeningProviderMessage,
  variantIdToTenantProviderId,
  YAHOO_FINANCE_VARIANT_ID,
  providerSupportsFilter,
  resolveInitialScreeningProviderId,
  type ScreeningAssetClass,
} from "./screeningAdapters";
import { useTenantProviders, type TenantProvidersState } from "./tenantProviders";
import { axisOptions, universeOptions, withLegacyValue } from "./vocabularyOptions";
import { SCREENER_DATA_MODES, type ScreenerDataModeId } from "@supra/reg/client";
import { defaultUniverseId } from "../config/defaultUniverse";
import {
  buildPaidScreenBody,
  isBrokerUnavailableError,
  isCheckoutEmailRequiredError,
  isMonetizationWorkflowError,
  isPaymentStarted,
  mapScreenErrorFromBody,
  readMonetizationState,
  type MonetizationState,
} from "@supra/exp";
import { checkPayment, getOfferCompare, getPricing, isOfferPayloadView } from "./commercialApi";
import type { ScreenedStockItem } from "../types";
import {
  StockCriteriaPanel,
  defaultStockCriteria,
  stockCriteriaToFilter,
  stockFilterToCriteria,
  type StockCriteriaState,
} from "./StockCriteriaPanel";
import {
  parseAppliedPatternParams,
  patternQualificationLines,
  type AppliedPattern,
} from "../supra/supraexp/hubs/equityhub/patternApplyHandoff";
import { ScreenerPresetManager, type ScreenerPreset } from "./ScreenerPresetManager";
import { buildMarketScreenCaptureSubmission } from "./scheduledOptionsManager/payloadBuilders";
import { etToUtcCron } from "./options/cronTime";
import { CopilotTriggerButton } from "./components/CapabilityNavBar";
import { ScreenerResultsView, type ScreenerResultData } from "@supra/exp";
import { UpgradeOffer } from "./UpgradeOffer";
import { RunDetailView, type RunDetailConfirmation } from "./RunDetailView";
import { MorningDigest } from "./MorningDigest";
import { MarketDataResearchHub, type User as ResearchUser } from "./MarketDataResearchHub";
import { PatternsPanel } from "./PatternsPanel";
import { OpportunityHuntPanel } from "./OpportunityHuntPanel";
import { PresetsPanel } from "./PresetsPanel";
import { buildAppliedPatternParams } from "../supra/supraexp/hubs/equityhub/patternApplyHandoff";
import { stockPatternById } from "../workflows/stockPatternCatalog";
import { navigateToTab, subscribeToRouteChanges } from "./router";
import type { TradeOrderContext } from "./trading/tradeOrderContext";
import { EQUITYHUB_TABS_COMPOSITION } from "@supra/exp";
import "./optionsResearch.css";

/** EquityHub (#7838, ex-StockHub #2896): the equity screener surface
 *  at its distinct `?tab=stock-hub` address, composed from
 *  EQUITYHUB_TABS_COMPOSITION,
 *  composed from the shared Tabs and UI primitives. The autonomous
 *  run history, manual screen form, research, patterns, opportunity
 *  hunt, and saved presets stay within the stock-screen workflow. */
/**
 * Issue #2545: the Stocks one-shot form's delivery selection — the
 * scheduled "Stock Market Screen" job's delivery fields, named
 * exactly as the schedule payload names them (deliveryFields in
 * src/trading/screeningSchemas.ts), plus the report flag.
 */
export interface StockRunDeliverySelection {
  pushToSlack: boolean;
  slackChannel: string;
  emailTo: string;
  webhookUrl: string;
  generatePdf: boolean;
}

/**
 * Issue #2545: the one-shot run request body — the screen filters
 * plus the delivery envelope, built with the schedule payload
 * builders' conventions: slackChannel rides only when Slack push is
 * on, blank recipients are omitted (never sent as empty strings),
 * recipients are trimmed. The server splits the envelope out of the
 * engine filter (parseStockScreenRequest) and stamps it onto the
 * run's delivery outcome, so a manual run with delivery options
 * produces the same artifacts as the scheduled run.
 *
 * Issue #4431 (S5/N3): the body also carries the tenant-resolved
 * `providerId` (+ `brokerId`) when the caller knows them — the
 * server validates them against the tenant-resolved values and
 * refuses a mismatch loud and coded. The body never chooses the
 * run's provider; the tenant selection does. Absent claims are
 * omitted (never sent as empty strings): the server then runs
 * the tenant-resolved provider.
 */
export function buildStockRunRequestBody(
  filters: Record<string, unknown>,
  delivery: StockRunDeliverySelection,
  provider?: { providerId?: string; brokerId?: string; dataMode?: ScreenerDataModeId },
): Record<string, unknown> {
  return {
    ...filters,
    ...(provider?.providerId ? { providerId: provider.providerId } : {}),
    ...(provider?.brokerId ? { brokerId: provider.brokerId } : {}),
    ...(provider?.dataMode ? { dataMode: provider.dataMode } : {}),
    pushToSlack: delivery.pushToSlack,
    ...(delivery.pushToSlack && delivery.slackChannel.trim()
      ? { slackChannel: delivery.slackChannel.trim() }
      : {}),
    ...(delivery.emailTo.trim() ? { emailTo: delivery.emailTo.trim() } : {}),
    ...(delivery.webhookUrl.trim() ? { webhookUrl: delivery.webhookUrl.trim() } : {}),
    generatePdf: delivery.generatePdf,
  };
}

/**
 * Issue #4431 (S5/N3): the fell-back notice text for the run form.
 * Reads the served identity's dataProviderFellBack / brokerFellBack
 * flags (the settings route's identity block, reports.ts:583-595):
 * null when nothing fell back (or when the state is still the
 * mirror, which carries no flags); otherwise a line naming the
 * defaulted axis and the default it runs on, so a fell-back run
 * is surfaced, never silent.
 */
export function providerFellBackNotice(state: TenantProvidersState): string | null {
  const fellBack: string[] = [];
  if (state.dataProviderFellBack) {
    fellBack.push(`data provider (${state.dataProviderDisplayName ?? state.dataProviderId})`);
  }
  if (state.brokerFellBack) {
    fellBack.push(`broker (${state.brokerDisplayName ?? state.brokerId})`);
  }
  if (fellBack.length === 0) return null;
  return (
    `Your ${fellBack.join(" and ")} fell back to the platform default — no stored selection. ` +
    `This run uses the default. Choose a provider in Settings.`
  );
}

export type EquityHubTab = (typeof EQUITYHUB_TABS_COMPOSITION)[number]["id"];

export const EQUITYHUB_TABS: readonly EquityHubTab[] = EQUITYHUB_TABS_COMPOSITION.map((t) => t.id);

export function isValidEquityHubTab(tab: unknown): tab is EquityHubTab {
  return typeof tab === "string" && (EQUITYHUB_TABS as readonly string[]).includes(tab);
}

interface EquityHubProps {
  activeEnv: BrokerEnvironment;
  userLogin?: string;
  user?: ResearchUser;
  onStocksLoaded?: (rows: ScreenedStockItem[]) => void;
  /** S8: the trade-preview handoff threaded into the folded panels —
   *  the Trading Hub passes its order-ticket handler, exactly as it
   *  did when the panels were its own subtabs. */
  onPreviewTrade?: (ctx: TradeOrderContext) => void;
  onSendPrompt?: (prompt: string, sourceTab?: string) => void;
  onJobStateChange?: (state: "idle" | "running" | "ready") => void;
  /** S8: the tab to open on — the Trading Hub's screening redirects
   *  deep-link into the hub with the folded surface's tab. */
  initialTab?: EquityHubTab;
  onTabChange?: (tab: EquityHubTab) => void;
}

// Issue #212: a persisted autonomous screener run.
// Issue #253: allStocks carries the full scanned set (not just standouts).
// Issue #261: trigger identifies the source for the unified UI.
// Issue #125: universe + partial mirror ScreenerRunResult so retained runs
// can be listed with their scope and status (see screenRunStatus).
interface ScreenRun {
  timestamp: string;
  pdfKey?: string;
  reportUrl?: string;
  pdfStatus?: "generated" | "failed" | "skipped";
  pdfError?: string;
  xlsxKey?: string;
  xlsxStatus?: "generated" | "failed" | "skipped";
  xlsxError?: string;
  trigger?: "manual" | "scheduled";
  universe?: string;
  sector: string;
  success: boolean;
  totalScanned: number;
  matchedCount: number;
  partial?: {
    quotedCount: number;
    requestedCount: number;
    failedSymbols: string[];
    failureReasons: Record<string, number>;
  };
  opportunities: Array<{
    symbol: string;
    companyName: string;
    signal: string;
    momentumScore: number;
    lastPrice: number;
    changePercent: number;
  }>;
  allStocks?: Array<{
    symbol: string;
    companyName: string;
    signal: string;
    momentumScore: number;
    lastPrice: number;
    changePercent: number;
    rsi14: number | null;
    source: string;
  }>;
  error?: string;
}

// Issue #125: run status, derived from the fields ScreenerRunResult
// actually carries — a failed run has success:false (+ error); a partial
// run is a success that ran on an incomplete quote set (#462 qualification);
// anything else is a clean success. Quiet runs (success, zero standouts)
// are ordinary successes — they are history, not alerts.
export type ScreenRunStatus = "success" | "partial" | "failed";

export function screenRunStatus(run: Pick<ScreenRun, "success" | "partial">): ScreenRunStatus {
  if (!run.success) return "failed";
  if (run.partial) return "partial";
  return "success";
}

export const SCREEN_RUN_STATUS_LABELS: Record<ScreenRunStatus, string> = {
  success: "Success",
  partial: "Partial",
  failed: "Failed",
};

// Issue #125: the viewed run is tracked by timestamp so a polling refresh
// that prepends a newer run never silently re-points the view at a
// different run; a selection that has aged out of the retained history
// (or no selection yet) falls back to the latest run.
export function resolveSelectedRun<T extends { timestamp: string }>(
  runs: T[],
  selectedTimestamp: string | null,
): T | undefined {
  if (selectedTimestamp) {
    const found = runs.find((run) => run.timestamp === selectedTimestamp);
    if (found) return found;
  }
  return runs[0];
}

function numberFilter(value: string): number | undefined {
  return value.trim() === "" ? undefined : Number(value);
}

export function EquityHub({
  activeEnv,
  userLogin,
  user,
  onStocksLoaded,
  onPreviewTrade,
  onSendPrompt,
  onJobStateChange,
  initialTab,
  onTabChange,
}: EquityHubProps) {
  // Tabbed browsing via the shared hook (S2, #2027): canonical param is
  // `view`; `screenerTab` (and `tab`) stay as read-only legacy aliases so
  // existing bookmarks and hash links keep resolving.
  const {
    activeTab: hubTab,
    unknownView,
    visitedTabs,
    handleTabChange,
  } = useUrlSyncedTabs<EquityHubTab>({
    param: "view",
    aliases: ["screenerTab", "tab"],
    isValid: isValidEquityHubTab,
    registryTab: "stock-hub",
    initialTab: initialTab ?? null,
    onTabChange,
  });

  // Equity Hub serves stocks only; every tab here screens stocks.
  const assetClass: ScreeningAssetClass = "stocks";
  const providers = useMemo(() => getScreeningProviders(assetClass), [assetClass]);
  // Issue #3525 S3 + #4430 (S1a): the initial selection follows the
  // tenant's configured data provider (registry id -> hub variant)
  // rather than assuming one brand. The selection is tenant-resolved
  // only — no broker or variant is ever substituted as a default. A
  // tenant provider with no hub variant resolves to no selection, and
  // the correction effect below must NOT repair that to the first
  // variant — the run stays blocked with the coded
  // NO_SCREENING_PROVIDER_FOR_TENANT message.
  // Issue #4431 (S5/N3): the served tenant-provider state, loaded
  // from the server (useTenantProviders) so the fell-back flags
  // ride it — a fell-back run is surfaced on this form, never
  // silent. Before the server load completes the state is the
  // last-known mirror, exactly as readTenantProvidersState gave.
  const [tenantProvidersState] = useTenantProviders();
  const [providerId, setProviderId] = useState(() =>
    resolveInitialScreeningProviderId(tenantProvidersState.dataProviderId, providers),
  );
  // #7838: Yahoo data modes — broker+Yahoo keeps broker execution
  // context; Yahoo only involves no broker in the run.
  const [dataMode, setDataMode] = useState<ScreenerDataModeId>("broker-yahoo");
  const [symbolSearch, setSymbolSearch] = useState("");
  const [stockLimit, setStockLimit] = useState("100");
  const [exchange, setExchange] = useState("ALL");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [trend, setTrend] = useState("all");
  // Issue #1496 (#940-B): stock criteria panel state. All toggles default
  // off, so existing run behavior is unchanged until the user opts in.
  const [stockCriteria, setStockCriteria] = useState<StockCriteriaState>(defaultStockCriteria);
  // Issue #2909 (G2): the pattern most recently applied from the
  // Patterns tab, when its criteria are still intact. Any manual
  // criteria edit (or a preset application) clears it, so a run
  // is only ever a "pattern run" while its criteria are exactly
  // the pattern's — an edited run is a hand-built run, and its
  // spec carries no patternRef.
  const [appliedPattern, setAppliedPattern] = useState<AppliedPattern | null>(null);
  // Issue #4432 (S4c): the preset most recently applied to this form,
  // when its criteria are still intact. Any manual criteria edit clears
  // it (same rule as appliedPattern, #2909 G2), so a schedule armed
  // from this form rides presetId only while its criteria are exactly
  // the preset's — an edited form schedules its own criteria instead.
  const [appliedPreset, setAppliedPreset] = useState<{ id: string; name: string } | null>(null);
  const appliedSearchRef = useRef<string | null>(null);
  const handleCriteriaChange = useCallback((next: StockCriteriaState) => {
    setStockCriteria(next);
    setAppliedPattern(null);
    setAppliedPreset(null);
  }, []);
  // Issue #4432 (S4c): a preset application sets the criteria WITHOUT
  // clearing the arming — the identity callback arms it right after
  // (ScreenerPresetManager invokes onApplyPresetIdentity after
  // onApplyPreset). Panel edits go through handleCriteriaChange above,
  // which clears.
  const handlePresetApply = useCallback((next: StockCriteriaState) => {
    setStockCriteria(next);
    setAppliedPattern(null);
  }, []);
  const handlePresetIdentity = useCallback((preset: ScreenerPreset) => {
    setAppliedPreset({ id: preset.id, name: preset.name });
  }, []);
  // Issue #4432 (S4c): the "Schedule this screen" capture — mirrors the
  // StrategyDiscoveryPanel "schedule this view" capture (S8). The cadence
  // is chosen here, at capture time; the screen is snapshotted when the
  // confirm strip opens and its summary is shown before anything is
  // created, so nobody schedules a screen they cannot see.
  const [scheduleCaptureOpen, setScheduleCaptureOpen] = useState(false);
  const [capturedScreen, setCapturedScreen] = useState<{
    universe: string;
    sector: string;
    maxItems?: number;
    filters: Record<string, unknown>;
    presetId?: string;
    presetName?: string;
  } | null>(null);
  const [captureScheduleType, setCaptureScheduleType] = useState<
    "interval" | "cron" | "delayed" | "scheduled"
  >("interval");
  const [captureIntervalSeconds, setCaptureIntervalSeconds] = useState(3600);
  const [captureCron, setCaptureCron] = useState(() =>
    etToUtcCron({ hour: 9, minute: 30, daysOfWeek: "1-5" }),
  );
  const [captureDelaySeconds, setCaptureDelaySeconds] = useState(1800);
  const [captureDate, setCaptureDate] = useState("");
  const [captureSubmitting, setCaptureSubmitting] = useState(false);
  const [captureError, setCaptureError] = useState("");
  const [captureSuccess, setCaptureSuccess] = useState("");
  // Issue #2909 (G2): consume the Apply handoff on every route
  // change (the hub is retained across tab switches, so a
  // mount-only effect would miss a later Apply). A search string
  // already consumed is never re-applied, so user edits after
  // Apply are never overwritten by a stale handoff.
  useEffect(() => {
    const applyFromSearch = () => {
      if (typeof window === "undefined") return;
      const search = window.location.search;
      if (appliedSearchRef.current === search) return;
      const parsed = parseAppliedPatternParams(search);
      if (!parsed) return;
      appliedSearchRef.current = search;
      setStockCriteria(stockFilterToCriteria(parsed.filter));
      setAppliedPattern(parsed);
    };
    // The navigation that carries the handoff may predate this
    // mount (the Patterns hub navigates before EquityHub mounts),
    // so consume once on mount as well as on later changes.
    applyFromSearch();
    return subscribeToRouteChanges(applyFromSearch);
  }, []);
  // Issue #2545: delivery/report selection for the one-shot run — the
  // scheduled stock screen's delivery defaults (Slack push on, PDF
  // report attached), so the form opens at scheduled-run parity.
  const [deliveryPushToSlack, setDeliveryPushToSlack] = useState(true);
  const [deliverySlackChannel, setDeliverySlackChannel] = useState("");
  const [deliveryEmailTo, setDeliveryEmailTo] = useState("");
  const [deliveryWebhookUrl, setDeliveryWebhookUrl] = useState("");
  const [deliveryGeneratePdf, setDeliveryGeneratePdf] = useState(true);
  // Run request object sent with the last stock run, for the panel's view.
  // (The request body, not just the filter: it also carries universe and
  // minScore, and exchange as a plain string — hence Record, not
  // StockScreenerFilter. The panel reads only its seven managed keys.)
  const [lastSentStockFilters, setLastSentStockFilters] = useState<Record<string, unknown> | null>(
    null,
  );
  // Issue #261: manual run result for the unified ScreenerResultsView.
  // Issue #6683: the default is the vocabulary default (nasdaq100), not
  // TECH — TECH is a sector, not a universe (#5515).
  const [universe, setUniverse] = useState<string>(defaultUniverseId());
  const [sector, setSector] = useState("ALL");
  const [minScore, setMinScore] = useState("");
  const [shardedResults, setShardedResults] = useState<any[]>([]);
  const [manualResult, setManualResult] = useState<ScreenerResultData | null>(null);
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Issue #3246: the at-limit offer, set only when a screen
  // submission answers 402. The offer component fetches the
  // server-computed offer (a read, never a paid submission) and
  // renders the fixed error string as its fallback.
  const [offer402, setOffer402] = useState<{ runRequestId?: string } | null>(null);
  // Issue #3239: paid-seam state for the manual run — the monetization
  // flag decides whether the run rides the payment workflow, and a
  // 202 payment_started parks here until the payment is verified.
  const [monetization, setMonetization] = useState<MonetizationState>("unknown");
  const [checkoutEmail, setCheckoutEmail] = useState("");
  // Issue #2373 (S1b): the remaining automatic free runs
  // (10/product/UTC-month) — the only balance surface before this
  // slice was the post-402 UpgradeOffer. Null = unknown/unread.
  const [freeRunsRemaining, setFreeRunsRemaining] = useState<number | null>(null);
  const [paymentStarted, setPaymentStarted] = useState<{
    runRequestId: string;
    workflowId?: string;
  } | null>(null);
  const [paymentCheck, setPaymentCheck] = useState("");
  const [paymentLink, setPaymentLink] = useState<string | null>(null);
  const [paymentChallenge, setPaymentChallenge] = useState<{
    network: string | null;
    amountUSD?: number;
    recipient?: string;
  } | null>(null);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [retryPaid, setRetryPaid] = useState(false);
  // Issue #4430 (S1a): the switch-to-workflow-variant action after a broker-gate
  // 409 — the workflow-backed variant runs the screen without the gate.
  const [offerSwitchToYahoo, setOfferSwitchToYahoo] = useState(false);
  // Issue #212: latest screener runs (retained history; each run carries
  // its own trigger — manual runs are not scheduled runs).
  const [autoRuns, setAutoRuns] = useState<ScreenRun[]>([]);
  const [autoHistoryLimit, setAutoHistoryLimit] = useState<number | null>(null);
  const [autoLoading, setAutoLoading] = useState(true);
  // Issue #7131: a failed load is an error state, never an empty state.
  const [autoError, setAutoError] = useState<string | null>(null);
  // Issue #125: which retained run the results view shows (null = latest).
  const [selectedAutoTs, setSelectedAutoTs] = useState<string | null>(null);
  const selectedAutoRun = resolveSelectedRun(autoRuns, selectedAutoTs) ?? autoRuns[0];

  // Issue #1326: delivery confirmations for the selected run, joined
  // exactly server-side via its canonical row (run_id =
  // `screener:<timestamp>`). Re-fetched whenever the selection changes.
  const [runConfirmations, setRunConfirmations] = useState<RunDetailConfirmation[]>([]);
  const [runConfirmationsLoading, setRunConfirmationsLoading] = useState(false);
  useEffect(() => {
    const ts = selectedAutoRun?.timestamp;
    if (!ts) {
      setRunConfirmations([]);
      return;
    }
    let cancelled = false;
    setRunConfirmationsLoading(true);
    fetch(`/api/trading/reports/confirmations?runId=${encodeURIComponent(`screener:${ts}`)}`)
      .then((res) => (res.ok ? res.json() : { confirmations: [] }))
      .then((data: unknown) => {
        const list = (data as { confirmations?: unknown } | null)?.confirmations;
        if (!cancelled)
          setRunConfirmations(Array.isArray(list) ? (list as RunDetailConfirmation[]) : []);
      })
      .catch(() => {
        if (!cancelled) setRunConfirmations([]);
      })
      .finally(() => {
        if (!cancelled) setRunConfirmationsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedAutoRun?.timestamp]);

  // Issue #7131: a failed load is an error state, never an empty state —
  // the panel used to swallow failures and show "No screener runs
  // recorded yet." for a load that never succeeded. The error is sticky
  // until a load succeeds (or the user retries / dismisses it), so a
  // background refresh never flashes the empty text mid-flight.
  const loadAuto = useCallback(async () => {
    try {
      // #7838: history answers the one {ok:true,result} envelope
      // (the #7146 collation); latest is its head.
      const res = await fetch("/api/v2/screener/runs");
      if (!res.ok) {
        setAutoError(`Latest screener runs could not be loaded (HTTP ${res.status}).`);
        return;
      }
      const data = (await res.json()) as { ok?: unknown; result?: unknown };
      if (data.ok === true && Array.isArray(data.result)) {
        setAutoRuns(data.result as ScreenRun[]);
        setAutoHistoryLimit(data.result.length > 0 ? data.result.length : null);
      }
      setAutoError(null);
    } catch (err) {
      setAutoError(
        err instanceof Error && err.message
          ? `Latest screener runs could not be loaded: ${err.message}`
          : "Latest screener runs could not be loaded.",
      );
    } finally {
      setAutoLoading(false);
    }
  }, []);

  // Issue #7131: retry re-runs loadAuto; the loading state shows the
  // skeleton while retrying so the empty text never flashes mid-retry.
  const retryAuto = useCallback(() => {
    setAutoError(null);
    setAutoLoading(true);
    void loadAuto();
  }, [loadAuto]);

  useEffect(() => {
    void loadAuto();
  }, [loadAuto]);

  // Issue #3239: the monetization flag decides whether the run below
  // rides the paid seam. A failed read stays "unknown": the run keeps
  // today's sync request and a 402 maps to the payment message with a
  // retry action, instead of the client guessing the flag.
  useEffect(() => {
    let cancelled = false;
    void readMonetizationState(getPricing).then((state) => {
      if (!cancelled) setMonetization(state);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Issue #2373 (S1b): the free-run balance, read from the same
  // offer-compare endpoint the UpgradeOffer uses (a read, never a
  // paid submission). A failed or ineligible read degrades
  // silently: the balance line simply stays hidden, exactly as
  // the UpgradeOffer's additive fetch behaves. Refreshed on
  // mount while monetization is on, and after a run completes.
  const loadFreeRunsRemaining = useCallback(async () => {
    try {
      const res = await getOfferCompare("stock");
      if (!isOfferPayloadView(res)) return;
      const remaining = res.current?.freeRunsRemaining;
      setFreeRunsRemaining(typeof remaining === "number" ? remaining : null);
    } catch {
      // Degrade silently: no balance line, no error state.
    }
  }, []);

  useEffect(() => {
    if (monetization !== "on") {
      setFreeRunsRemaining(null);
      return;
    }
    void loadFreeRunsRemaining();
  }, [monetization, loadFreeRunsRemaining]);

  // Issue #329 (P1): 30 s -> 60 s, and paused entirely while the tab is hidden.
  // Issue #2481 — screener auto-load polling is gated by the
  // global auto-refresh switch; the initial load above is unaffected.
  const [autoRefresh] = useAutoRefresh();
  usePolling(loadAuto, { fastMs: 60_000, idleMs: 60_000, enabled: autoRefresh.enabled });

  // Issue #4430 (S1a): an invalid selection is cleared to no selection,
  // never repaired to the first variant — that silent substitution
  // resolved to an endpoint the tenant's configured broker does not
  // implement, and the broker gate refused the run with 409. No selection
  // blocks the run with the coded NO_SCREENING_PROVIDER_FOR_TENANT
  // message (rendered below).
  useEffect(() => {
    if (
      providerId !== "" &&
      providers.length > 0 &&
      !providers.some((provider) => provider.id === providerId)
    ) {
      setProviderId("");
    }
  }, [providers, providerId]);

  const activeProvider = providers.find((provider) => provider.id === providerId);
  const endpoint = activeProvider?.endpointByAssetClass[assetClass];
  // Issue #4430 (S1a): true when the tenant's configured provider has
  // no hub variant — the run is blocked before any fetch, with the
  // coded message, instead of posting to a substituted endpoint.
  const noScreeningProvider = providers.length > 0 && !activeProvider;
  // Issue #4431 (S5/N3): the fell-back notice for the run form — the
  // served identity's *FellBack flags (reports.ts:583-595) read on
  // the screen path. A fell-back run is surfaced, never silent: the
  // notice names the defaulted axis and the default it runs on.
  const fellBackNotice = providerFellBackNotice(tenantProvidersState);
  const switchToYahoo = () => {
    setProviderId(YAHOO_FINANCE_VARIANT_ID);
    setOfferSwitchToYahoo(false);
    setError("");
  };

  // Issue #4432 (S4c): the one builder for this form's merged screen
  // filter — the manual run and the schedule capture both build from it,
  // so a scheduled screen carries exactly the criteria on screen. The
  // capture strips only minScore + limit from its result (see
  // openScheduleCapture): minScore is a manual-path ranking threshold,
  // not a schedule criterion, and limit is represented by top-level
  // maxItems.
  const buildHubScreenFilters = () => ({
    // Criteria first — the form's own visible fields (universe,
    // sector, price range, trend, limit, search) are spread after
    // this and win on a clash with the generated panel's rows for
    // the same keys (#8015: the panel now exposes all 29 fields;
    // on this page the form fields remain the visible authority
    // for the keys they own).
    ...stockCriteriaToFilter(stockCriteria),
    universe,
    ...(sector && sector !== "ALL" ? { sector } : {}),
    ...(minScore.trim() !== "" ? { minScore: Number(minScore) } : {}),
    // Issue #6682 — a comma/space-separated ticker list in the Ticker
    // field is an explicit symbols run input (the feed fetches exactly
    // these); a single token stays the substring search it always was.
    ...(() => {
      const tokens = symbolSearch
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const isTickerList = tokens.length > 1 && tokens.every((t) => /^[A-Z0-9./-]{1,16}$/i.test(t));
      if (isTickerList) return { symbols: tokens.map((t) => t.toUpperCase()) };
      return providerSupportsFilter(activeProvider, assetClass, "search")
        ? { search: symbolSearch.trim() || undefined }
        : {};
    })(),
    ...(providerSupportsFilter(activeProvider, assetClass, "limit")
      ? { limit: numberFilter(stockLimit) }
      : {}),
    ...(providerSupportsFilter(activeProvider, assetClass, "exchange") ? { exchange } : {}),
    ...(providerSupportsFilter(activeProvider, assetClass, "price-range")
      ? {
          minPrice: numberFilter(minPrice),
          maxPrice: numberFilter(maxPrice),
        }
      : {}),
    ...(providerSupportsFilter(activeProvider, assetClass, "trend")
      ? {
          gainersOnly: trend === "gainers" || undefined,
          losersOnly: trend === "losers" || undefined,
        }
      : {}),
    // Issue #1496 (#940-B): enabled panel criteria only; a toggled-off
    // criterion is absent, never sent as a null/zero the engine would
    // misread. (The criteria spread itself sits at the top of this
    // literal.)
  });

  const runScreen = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await executeScreen(false);
  };

  // Issue #3239: the retry action after a 402 re-runs the same screen
  // through the payment workflow instead of re-sending a sync request
  // the seam will refuse again.
  const retryPaidScreen = async () => {
    await executeScreen(true);
  };

  // Issue #4432 (S4c): open the "Schedule this screen" capture. The
  // screen is snapshotted here — universe, sector, maxItems, the merged
  // filter minus minScore/limit, the armed preset when one is armed —
  // and the confirm strip shows that snapshot, never a live re-read, so
  // edits made while the strip is open do not change what gets
  // scheduled. Undefined-valued keys are dropped from the snapshot, the
  // same way JSON drops them on the wire, so the criteria count in the
  // summary names only real criteria.
  const openScheduleCapture = () => {
    setCaptureError("");
    setCaptureSuccess("");
    const merged = buildHubScreenFilters();
    const {
      minScore: _minScore,
      limit: _limit,
      universe: _universe,
      sector: _sector,
      ...rest
    } = merged as Record<string, unknown>;
    const captureFilters: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rest)) {
      if (value !== undefined) captureFilters[key] = value;
    }
    setCapturedScreen({
      universe,
      sector,
      maxItems: typeof merged.limit === "number" ? merged.limit : undefined,
      filters: captureFilters,
      ...(appliedPreset ? { presetId: appliedPreset.id, presetName: appliedPreset.name } : {}),
    });
    setScheduleCaptureOpen(true);
  };

  // Issue #4432 (S4c): create the schedule from the snapshot. The body
  // is built by the one payload-builder module (the S7 rule), never
  // hand-assembled here; broker/mode/provider are NOT sent — the create
  // route strips caller identity and stamps the server-resolved tenant
  // selections, and the live environment rides the x-environment header
  // exactly as the manual run sends it.
  const handleCreateScreenSchedule = async () => {
    if (!capturedScreen) return;
    setCaptureError("");
    const built = buildMarketScreenCaptureSubmission({
      universe: capturedScreen.universe,
      sector: capturedScreen.sector,
      maxItems: capturedScreen.maxItems,
      filters: capturedScreen.filters,
      ...(capturedScreen.presetId ? { presetId: capturedScreen.presetId } : {}),
      pushToSlack: deliveryPushToSlack,
      slackChannel: deliverySlackChannel,
      emailTo: deliveryEmailTo,
      webhookUrl: deliveryWebhookUrl,
      scheduleType: captureScheduleType,
      intervalSeconds: captureIntervalSeconds,
      cronExpression: captureCron,
      delaySeconds: captureDelaySeconds,
      scheduledDate: captureDate,
    });
    if ("error" in built) {
      setCaptureError(built.error);
      return;
    }
    setCaptureSubmitting(true);
    try {
      const { data, error, response } = await platformApiClientArchived(
        "POST",
        "/api/schedules/create",
        {
          headers: {
            "Content-Type": "application/json",
            "x-environment": activeEnv,
            ...(userLogin ? { "x-user-login": userLogin } : {}),
          },
          body: built.requestBody,
        },
      );
      if (response.ok && data?.success) {
        setScheduleCaptureOpen(false);
        setCapturedScreen(null);
        setCaptureSuccess(
          `🗓 Scheduled this screen (${capturedScreen.universe} · ${
            capturedScreen.sector === "ALL" ? "all sectors" : capturedScreen.sector
          } · max ${capturedScreen.maxItems ?? "universe default"} · ${
            capturedScreen.presetName ? `preset ${capturedScreen.presetName}` : "custom thresholds"
          }) — created paused; resume it under Schedules to start it.`,
        );
      } else {
        setCaptureError(
          (error as { error?: string } | undefined)?.error ||
            `Failed to create schedule (${response.status})`,
        );
      }
    } catch (err: unknown) {
      setCaptureError(err instanceof Error ? err.message : "Failed to create schedule");
    } finally {
      setCaptureSubmitting(false);
    }
  };

  const executeScreen = async (forcePaid: boolean) => {
    if (!endpoint || loading) return;
    setLoading(true);
    setError("");
    setOffer402(null);
    setRetryPaid(false);
    setOfferSwitchToYahoo(false);
    setPaymentStarted(null);
    setPaymentCheck("");
    setPaymentLink(null);
    setPaymentChallenge(null);
    setManualResult(null);
    setSummary("");
    try {
      // Issue #4432 (S4c): the merged filter comes from the one builder
      // the schedule capture shares, so the run and the capture can
      // never drift apart.
      const filters = buildHubScreenFilters();
      setLastSentStockFilters(filters);

      // Issue #2545: the delivery envelope rides the same request —
      // the server splits it out of the engine filter and delivers
      // through the scheduled run's follow-up path.
      // Issue #4431 (S5/N3): the tenant-resolved providerId (+
      // brokerId) ride the body too — the variant id maps back to
      // the registry id, and the broker is the tenant's stored
      // broker. The server refuses a mismatch loud and coded.
      const requestBody = buildStockRunRequestBody(
        filters,
        {
          pushToSlack: deliveryPushToSlack,
          slackChannel: deliverySlackChannel,
          emailTo: deliveryEmailTo,
          webhookUrl: deliveryWebhookUrl,
          generatePdf: deliveryGeneratePdf,
        },
        dataMode === "yahoo-only"
          ? { providerId: "yahoo", dataMode }
          : {
              providerId: variantIdToTenantProviderId(providerId) ?? "yahoo",
              brokerId: tenantProvidersState.brokerId,
              ...(variantIdToTenantProviderId(providerId) === "yahoo" ? { dataMode } : {}),
            },
      );
      // Issue #2909 (G2): a run with intact applied-pattern
      // criteria pins the pattern at run creation — the server
      // stamps patternRef onto the spec and the canonical body,
      // and replay shows it. Unmapped guardrails ride as a run
      // qualification, never as filter fields they are not.
      // An edited criteria set clears appliedPattern above, so
      // no patternRef is sent for a hand-built run.
      if (appliedPattern) {
        requestBody.patternRef = {
          patternId: appliedPattern.patternId,
          version: appliedPattern.version,
        };
        if (appliedPattern.unmappedGuardrails.length > 0) {
          requestBody.patternQualifications = patternQualificationLines(
            appliedPattern.unmappedGuardrails,
          );
        }
      }

      // Issue #3239: monetization ON rides the paid seam (async);
      // every other state sends today's sync body unchanged. A
      // forced-paid retry always rides the seam. Issue #2373
      // (S1b, gate-before-email): the checkout email is NOT
      // demanded here — the server gate decides coverage first,
      // and a covered run starts with no email at all. Only when
      // the gate says payment is actually needed does the seam
      // answer 400 checkout_email_required, and the error branch
      // below then shows the email prompt (retryPaid).
      const paidMode = forcePaid || monetization === "on";
      const checkout = checkoutEmail.trim();
      const paidBody = paidMode
        ? buildPaidScreenBody(requestBody, { monetization: "on", checkoutEmail: checkout })
        : requestBody;

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-environment": activeEnv,
          ...(userLogin ? { "x-user-login": userLogin } : {}),
        },
        body: JSON.stringify(paidBody),
      });

      // Issue #3239: parse-safe — a non-JSON error body (the #3197
      // raw-HTML class) must not become a parser message.
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        code?: string;
        status?: string;
        runRequestId?: string;
        workflowId?: string;
        stocks?: ScreenedStockItem[];
        opportunities?: Array<{
          symbol: string;
          companyName: string;
          signal: string;
          momentumScore: number;
          lastPrice: number;
          changePercent: number;
        }>;
        filterSummary?: string;
        discoveryMessage?: string;
        validationError?: string;
        totalScanned?: number;
        matchedCount?: number;
        discovery?: {
          mode?: string;
          candidateCount?: number;
          listingCount?: number;
          sourceCounts?: Record<string, number>;
          message?: string;
        };
        scannedAt?: string;
        pdfKey?: string;
        reportUrl?: string;
      };

      // Issue #3239: the seam's 202 answers payment state, not rows —
      // park it for the payment notice below instead of rendering
      // an empty result.
      if (isPaymentStarted(data)) {
        setPaymentStarted({ runRequestId: data.runRequestId, workflowId: data.workflowId });
        setShardedResults([]);
        setSummary(
          `Payment started — run request ${data.runRequestId}. Complete the payment to start the run.`,
        );
        return;
      }
      if (!response.ok) {
        if (isMonetizationWorkflowError(response.status, data.error)) setRetryPaid(true);
        // Issue #2373 (S1b): the gate said payment is needed and
        // no checkout contact was supplied — show the email
        // prompt (retryPaid) instead of the bare 400 text.
        if (isCheckoutEmailRequiredError(response.status, data.error, data.code))
          setRetryPaid(true);
        // Issue #4430 (S1a): a broker-gate 409 offers the switch to
        // the workflow-backed variant instead of the generic 409 text.
        // mapScreenErrorFromBody reads `error` or `message`, so the
        // coded reason survives whichever field the body carries.
        if (isBrokerUnavailableError(response.status, data.error, data.code))
          setOfferSwitchToYahoo(true);
        // Issue #3246: a 402 surfaces the upgrade offer (with the
        // run request id when the body carries one) instead of the
        // bare fixed string; every other error keeps the string.
        if (response.status === 402) setOffer402({ runRequestId: data.runRequestId });
        throw new BusinessError(mapScreenErrorFromBody(response.status, data));
      }
      if (data.validationError) throw new BusinessError(data.validationError);

      // Issue #261: manual results feed the unified ScreenerResultsView.
      // Issue #270: sharded ALL results render per-universe sections.
      const mapRow = (s: any) => ({
        symbol: s.symbol,
        companyName: s.companyName || s.symbol,
        signal: s.signal || "unknown",
        momentumScore: s.momentumScore ?? 0,
        lastPrice: s.lastPrice ?? 0,
        changePercent: s.changePercent ?? 0,
        rsi14: s.rsi14 ?? null,
        source: s.source ?? "unknown",
        indicators: s.indicators,
        factorGrades: s.factorGrades,
        technicals: s.technicals,
      });
      if ((data as any).sharded) {
        const shards = (data as any).universes || [];
        setShardedResults(
          shards.map((u: any) => ({
            universe: u.universe,
            timestamp: u.scannedAt || new Date().toISOString(),
            pdfKey: u.pdfKey,
            reportUrl: u.reportUrl,
            trigger: "manual" as const,
            sector: "Technology",
            success: u.success,
            totalScanned: u.totalScanned ?? 0,
            matchedCount: u.matchedCount ?? 0,
            opportunities: (u.opportunities ?? []).map(mapRow),
            allStocks: (u.stocks ?? []).map(mapRow),
            discoveryMessage: u.discoveryMessage,
          })),
        );
        setManualResult(null);
        setSummary(`${shards.length} universes screened in parallel`);
        return;
      }
      setShardedResults([]);
      const stockResults = data.stocks || [];
      setManualResult({
        timestamp: data.scannedAt || new Date().toISOString(),
        pdfKey: data.pdfKey,
        pdfStatus: (data as any).pdfStatus,
        pdfError: (data as any).pdfError,
        reportUrl: data.reportUrl,
        xlsxKey: (data as any).xlsxKey,
        xlsxStatus: (data as any).xlsxStatus,
        xlsxUrl: (data as any).xlsxUrl,
        quoteTrace: (data as any).quoteTrace,
        trigger: "manual",
        sector: "Technology",
        success: true,
        totalScanned: data.totalScanned ?? stockResults.length,
        matchedCount: data.matchedCount ?? stockResults.length,
        opportunities: (data.opportunities ?? []).map(mapRow),
        allStocks: stockResults.map(mapRow),
        discoveryMessage: data.discoveryMessage,
      });
      setSummary(
        data.filterSummary ||
          `${data.totalScanned ?? 0} scanned · ${data.matchedCount ?? stockResults.length} matched`,
      );
      onStocksLoaded?.(stockResults);
      void loadAuto();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Screening request failed.");
    } finally {
      setLoading(false);
      // Issue #2373 (S1b): the run spent a free run or covered
      // itself another way — refresh the balance line.
      if (monetization === "on") void loadFreeRunsRemaining();
    }
  };

  // Issue #3239: manual re-read of the payment state, mirroring the
  // checkout panel's verify button — no auto-poller over status
  // values this panel does not own.
  const handleCheckPayment = async () => {
    if (!paymentStarted) return;
    setCheckingPayment(true);
    setPaymentCheck("");
    setPaymentLink(null);
    setPaymentChallenge(null);
    try {
      const res = await checkPayment(paymentStarted.runRequestId);
      if (res.paid && res.delivered) {
        setPaymentCheck(
          "Payment verified — the run is starting. Results will appear in Stocks history and your delivery targets.",
        );
      } else if (res.paid && !res.delivered) {
        setPaymentCheck(
          "Payment verified, but the run could not be woken yet. Tap Check payment status again to retry.",
        );
      } else {
        setPaymentCheck(
          `Not paid yet (checkout state: ${res.state ?? "unknown"}).${res.paymentUrl ? " Use the payment link below, then check again." : " Complete the payment for this request, then check again."}`,
        );
      }
      setPaymentLink(res.paymentUrl ?? null);
      setPaymentChallenge(
        res.challengeFlow
          ? {
              network: res.challengeFlow.network,
              amountUSD: res.challengeFlow.amountUSD,
              recipient: res.challengeFlow.recipient,
            }
          : null,
      );
    } catch {
      setPaymentCheck("Could not read the payment status. Try again.");
    } finally {
      setCheckingPayment(false);
    }
  };

  // #7838: tabs are composed, not hand-listed — the composition
  // (supraexp/composition/equityHubComposition.ts) is the one home
  // for tab id/label/icon/badge and the 114-row inventory accounting.
  const screenerTabs: { id: EquityHubTab; label: string; icon: string; badge?: string }[] =
    EQUITYHUB_TABS_COMPOSITION.filter((t) => t.rendered).map((t) => ({
      id: t.id,
      label: t.label,
      icon: t.icon,
      ...(t.badge ? { badge: t.badge } : {}),
    }));

  return (
    <PageSection description="Zero-credential dual market-data feed, fundamental peer comparison.">
      <Flex justify="between" align="center" gap="3" wrap>
        <Tabs
          ariaLabel="Equity Hub capabilities"
          tabs={screenerTabs}
          value={hubTab === "run-screen" ? "new-screen" : hubTab}
          onChange={handleTabChange}
          idBase="cap"
        />
        <CopilotTriggerButton label="Ask Copilot" />
      </Flex>

      {unknownView !== null && (
        <UnknownView
          routeId="stock-hub"
          view={unknownView}
          defaultView={hubTab}
          defaultViewLabel={screenerTabs.find((t) => t.id === hubTab)?.label}
        />
      )}
      {unknownView === null && (
        <>
          {/* Tabbed Browsing Panels — reference multi-tab state retention:
          Panels mount on first visit and stay preserved in the DOM with role="tabpanel",
          id, and aria-labelledby linking back to their corresponding tab button. */}

          {/* 1. Stocks Screener Panel */}
          {visitedTabs.has("stocks") && (
            <TabPanel idBase="cap" tabId="stocks" active={hubTab === "stocks"} retain>
              <Stack gap="3">
                {/* Issue #1328: morning digest above the runs panel — one briefing
              of last night's runs, linking each entry to its run detail
              (child 3) and held items to the pending-review queue (child 1).
              Issue #2438: the detail card's back-to-digest control scrolls
              back here. */}
                <div id="morning-digest">
                  <MorningDigest
                    runs={autoRuns}
                    onSelectRun={(timestamp) => {
                      setSelectedAutoTs(timestamp);
                      if (typeof document !== "undefined") {
                        document
                          .getElementById("selected-run-detail")
                          ?.scrollIntoView?.({ block: "start" });
                      }
                    }}
                    onViewQueue={() => navigateToTab("reports")}
                  />
                </div>
                {/* Issue #212: autonomous screener panel — retained run history. */}
                <Card>
                  <CardHeader
                    title="Autonomous screen"
                    subtitle={`${autoHistoryLimit === null ? "" : `Retained history shows up to ${autoHistoryLimit} runs. `}Newest first. Each run is labeled with its trigger; this panel refreshes every 60 seconds.`}
                  />
                  {autoLoading ? (
                    <Stack role="status" aria-label="Loading latest autonomous run" gap="2">
                      <p className="ui-meta">Loading latest autonomous run…</p>
                      <Skeleton lines={3} />
                    </Stack>
                  ) : autoError ? (
                    <Stack gap="2">
                      <Notice tone="danger" density="compact" onDismiss={() => setAutoError(null)}>
                        {autoError}
                      </Notice>
                      <Button variant="secondary" size="sm" onClick={() => void retryAuto()}>
                        Retry
                      </Button>
                    </Stack>
                  ) : autoRuns.length === 0 ? (
                    <p className="ui-meta">
                      No screener runs recorded yet. Runs appear here when a manual or scheduled
                      screen completes.
                    </p>
                  ) : (
                    <Stack gap="3">
                      {/* Issue #2075: what the counts mean — scanned is symbols
                    evaluated, matched is passed the screen's filters,
                    standout is flagged opportunities. */}
                      <p className="ui-meta">
                        Scanned = symbols evaluated · Matched = passed the screen's filters ·
                        Standout = flagged opportunities
                      </p>
                      {/* Issue #125: per-run history — every retained run is
                    selectable (newest first), across universes. Selecting a
                    run swaps the results view + PDF + exports below to that
                    run. Issue #2438: this compact list IS the history —
                    the #830 grouped universe cards duplicated it and are
                    gone. */}
                      <Stack aria-label="Screener run history" gap="2">
                        {autoRuns.map((run) => {
                          const status = screenRunStatus(run);
                          const isSelected = selectedAutoRun?.timestamp === run.timestamp;
                          const oppCount = run.opportunities?.length ?? 0;
                          return (
                            <Card key={run.timestamp} padding="sm">
                              <Button
                                type="button"
                                variant={isSelected ? "primary" : "secondary"}
                                size="sm"
                                aria-pressed={isSelected}
                                onClick={() => setSelectedAutoTs(run.timestamp)}
                              >
                                <Flex justify="between" align="center" gap="2" wrap>
                                  <Stack gap="1">
                                    <strong>
                                      {new Date(run.timestamp).toLocaleString()} ·{" "}
                                      {(run.universe || "nasdaq100").toUpperCase()}
                                    </strong>
                                    <span className="ui-meta">
                                      {run.sector && run.sector !== "ALL"
                                        ? `${run.sector} sector · `
                                        : ""}
                                      {run.trigger === "manual" ? "Manual" : "Scheduled"} ·{" "}
                                      {run.totalScanned ?? 0} scanned · {run.matchedCount ?? 0}{" "}
                                      matched · {oppCount} standout
                                    </span>
                                  </Stack>
                                  <Flex align="center" gap="2">
                                    <Badge
                                      tone={
                                        status === "success"
                                          ? "success"
                                          : status === "partial"
                                            ? "warning"
                                            : "danger"
                                      }
                                    >
                                      {SCREEN_RUN_STATUS_LABELS[status]}
                                    </Badge>
                                    <span>{isSelected ? "Viewing" : "View"}</span>
                                  </Flex>
                                </Flex>
                              </Button>
                            </Card>
                          );
                        })}
                      </Stack>
                      {/* Issue #2438: ONE detail card with a single heading
                    hierarchy — outcome Badge, trigger, counts, tables,
                    artifacts, delivery — instead of two competing
                    cards. RunDetailView renders bare (artifacts +
                    delivery only); this card carries the heading and
                    the outcome row. */}
                      {selectedAutoRun && (
                        <div id="selected-run-detail" aria-label="Selected job run data">
                          <Card>
                            <Stack gap="3">
                              <CardHeader title="Run detail" />
                              <Flex align="center" gap="2" wrap>
                                <Badge
                                  tone={
                                    screenRunStatus(selectedAutoRun) === "success"
                                      ? "success"
                                      : screenRunStatus(selectedAutoRun) === "partial"
                                        ? "warning"
                                        : "danger"
                                  }
                                >
                                  {SCREEN_RUN_STATUS_LABELS[screenRunStatus(selectedAutoRun)]}
                                </Badge>
                                <span>
                                  {selectedAutoRun.matchedCount} matched of{" "}
                                  {selectedAutoRun.totalScanned} scanned
                                </span>
                                <span className="ui-meta">
                                  {(selectedAutoRun.universe || "nasdaq100").toUpperCase()}
                                  {selectedAutoRun.sector && selectedAutoRun.sector !== "ALL"
                                    ? ` · ${selectedAutoRun.sector}`
                                    : ""}
                                  {" · "}
                                  {selectedAutoRun.trigger === "manual"
                                    ? "Manual"
                                    : "Scheduled"} ·{" "}
                                  {new Date(selectedAutoRun.timestamp).toLocaleString()}
                                </span>
                              </Flex>
                              <ScreenerResultsView
                                result={{
                                  ...selectedAutoRun,
                                  trigger: selectedAutoRun.trigger ?? "scheduled",
                                }}
                              />
                              <RunDetailView
                                run={selectedAutoRun}
                                confirmations={runConfirmations}
                                confirmationsLoading={runConfirmationsLoading}
                                chrome="bare"
                                replayRunId={`screener:${selectedAutoRun.timestamp}`}
                              />
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  if (typeof document !== "undefined") {
                                    document
                                      .getElementById("morning-digest")
                                      ?.scrollIntoView?.({ block: "start" });
                                  }
                                }}
                              >
                                Back to digest
                              </Button>
                            </Stack>
                          </Card>
                        </div>
                      )}
                    </Stack>
                  )}
                </Card>
                {/* Issue #2746: One-shot manual screen moved to its own page / view (?tab=stock-hub&view=new-screen). */}
                <Stack gap="2">
                  <Card>
                    <CardHeader
                      title="Run a new screen"
                      subtitle="Execute a manual stock screen with custom filters, presets, and delivery targets."
                      meta={
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleTabChange("new-screen")}
                        >
                          Run a new screen &rarr;
                        </Button>
                      }
                    />
                  </Card>
                  {/* Issue #2723: Provider connectivity consolidated into Platform Admin -> Data Providers. */}
                  <Card id="provider-dashboard">
                    <CardHeader
                      title="Provider connectivity & health"
                      subtitle="Live provisioning lifecycle, capture health, and route metrics are consolidated in Data Hub."
                      meta={
                        <Button
                          href={deepLinkHrefForNavNode("data-hub", "data-providers")}
                          variant="secondary"
                          size="sm"
                        >
                          View Data Providers &rarr;
                        </Button>
                      }
                    />
                  </Card>
                </Stack>
              </Stack>
            </TabPanel>
          )}

          {/* 1b. Run a New Screen Panel (Issue #2746) */}
          {(visitedTabs.has("new-screen") || visitedTabs.has("run-screen")) && (
            <TabPanel
              idBase="cap"
              tabId="new-screen"
              active={hubTab === "new-screen" || hubTab === "run-screen"}
              retain
            >
              <PageSection
                title="Run a new screen"
                description="Choose a universe, refine the criteria, then run it once or schedule it."
              >
                <Stack gap="4">
                  <p className="ui-footnote">
                    Provider health: see the{" "}
                    <a href={deepLinkHrefForNavNode("data-hub", "data-providers")}>
                      provider dashboard
                    </a>{" "}
                    in Data Hub.
                  </p>
                  {appliedPattern && (
                    <Notice
                      tone={appliedPattern.unmappedGuardrails.length > 0 ? "warning" : "success"}
                      density="compact"
                    >
                      Pattern {appliedPattern.patternId} (v{appliedPattern.version}) applied — the
                      criteria below carry its filter.
                      {appliedPattern.unmappedGuardrails.length > 0 && (
                        <>
                          {" "}
                          Qualified run: this pattern's guardrails below are NOT enforced by this
                          screen and will be recorded as a run qualification, never silently
                          dropped:
                          <ul>
                            {patternQualificationLines(appliedPattern.unmappedGuardrails).map(
                              (line) => (
                                <li key={line}>{line}</li>
                              ),
                            )}
                          </ul>
                        </>
                      )}
                    </Notice>
                  )}
                  {noScreeningProvider && (
                    <Notice tone="warning" density="compact">
                      {noScreeningProviderMessage(tenantProvidersState.dataProviderId)}
                    </Notice>
                  )}
                  {fellBackNotice !== null && (
                    <Notice tone="warning" density="compact">
                      {fellBackNotice}
                    </Notice>
                  )}
                  <form onSubmit={(event) => void runScreen(event)}>
                    <Stack gap="4">
                      <Card>
                        <CardHeader
                          title="Universe & filters"
                          subtitle="Choose the market universe, provider, and screening limits."
                        />
                        <Grid autoFit minColumnWidth="sm" gap="2">
                          <Select
                            label="Data provider / API"
                            value={providerId}
                            onChange={(event) => setProviderId(event.target.value)}
                          >
                            {providers.map((provider) => (
                              <option key={provider.id} value={provider.id}>
                                {provider.label}
                              </option>
                            ))}
                          </Select>
                          <Select
                            label="Yahoo data mode"
                            value={dataMode}
                            onChange={(event) =>
                              setDataMode(event.target.value as ScreenerDataModeId)
                            }
                          >
                            {SCREENER_DATA_MODES.map((mode) => (
                              <option key={mode.id} value={mode.id}>
                                {mode.label}
                              </option>
                            ))}
                          </Select>

                          <TextInput
                            label="Ticker or company search"
                            value={symbolSearch}
                            onChange={(event) => setSymbolSearch(event.target.value)}
                            placeholder="Optional; e.g. NVDA, AAPL"
                            disabled={!providerSupportsFilter(activeProvider, assetClass, "search")}
                            hint={
                              providerSupportsFilter(activeProvider, assetClass, "search")
                                ? undefined
                                : `Not supported by ${activeProvider?.label ?? "this provider"}`
                            }
                          />
                          <Select
                            label="Exchange"
                            value={exchange}
                            onChange={(event) => setExchange(event.target.value)}
                            disabled={
                              !providerSupportsFilter(activeProvider, assetClass, "exchange")
                            }
                            hint={
                              providerSupportsFilter(activeProvider, assetClass, "exchange")
                                ? undefined
                                : `Not supported by ${activeProvider?.label ?? "this provider"}`
                            }
                          >
                            <option value="ALL">All U.S. listings</option>
                            <option value="NASDAQ">Nasdaq</option>
                            <option value="NYSE">NYSE</option>
                            <option value="AMEX">AMEX</option>
                          </Select>
                          <TextInput
                            label="Min price"
                            type="number"
                            min="0"
                            step="0.01"
                            value={minPrice}
                            onChange={(event) => setMinPrice(event.target.value)}
                            disabled={
                              !providerSupportsFilter(activeProvider, assetClass, "price-range")
                            }
                            hint={
                              providerSupportsFilter(activeProvider, assetClass, "price-range")
                                ? undefined
                                : `Not supported by ${activeProvider?.label ?? "this provider"}`
                            }
                          />
                          <TextInput
                            label="Max price"
                            type="number"
                            min="0"
                            step="0.01"
                            value={maxPrice}
                            onChange={(event) => setMaxPrice(event.target.value)}
                            disabled={
                              !providerSupportsFilter(activeProvider, assetClass, "price-range")
                            }
                            hint={
                              providerSupportsFilter(activeProvider, assetClass, "price-range")
                                ? undefined
                                : `Not supported by ${activeProvider?.label ?? "this provider"}`
                            }
                          />
                          <Select
                            label="Universe"
                            value={universe}
                            onChange={(event) => setUniverse(event.target.value)}
                            title="Index/ETF universe to screen"
                          >
                            {/* Issue #6683: the options come from the whole-set vocabulary
                    (#5515) via the standard picker (#5965) — TECH is a sector,
                    not a universe, so it is never offered. A stored TECH value
                    stays visible as a legacy row, never silently blanked. */}
                            {withLegacyValue(universeOptions("screener"), universe).map(
                              (option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ),
                            )}
                          </Select>
                          <Select
                            label="Sector"
                            value={sector}
                            onChange={(event) => setSector(event.target.value)}
                            title="Industry sector filter"
                          >
                            {/* Issue #6683: the sectors come from the whole-set vocabulary
                    (#5515) via the standard picker (#5965) — the 11 GICS
                    sector-* ids. "ALL" is the wildcard, not a registry value,
                    so it stays an explicit option and is not passed to the
                    picker (which would otherwise list it as a legacy row). */}
                            <option value="ALL">All Sectors</option>
                            {axisOptions("sector", sector === "ALL" ? undefined : sector).map(
                              (option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ),
                            )}
                          </Select>
                          <TextInput
                            label="Min Score (0–100)"
                            type="number"
                            min="0"
                            max="100"
                            value={minScore}
                            onChange={(event) => setMinScore(event.target.value)}
                            placeholder="Optional; e.g. 50"
                          />
                          <Select
                            label="Daily trend"
                            value={trend}
                            onChange={(event) => setTrend(event.target.value)}
                            disabled={!providerSupportsFilter(activeProvider, assetClass, "trend")}
                            hint={
                              providerSupportsFilter(activeProvider, assetClass, "trend")
                                ? undefined
                                : `Not supported by ${activeProvider?.label ?? "this provider"}`
                            }
                          >
                            <option value="all">All</option>
                            <option value="gainers">Gainers</option>
                            <option value="losers">Losers</option>
                          </Select>
                          <TextInput
                            label="Max results"
                            type="number"
                            min="1"
                            value={stockLimit}
                            onChange={(event) => setStockLimit(event.target.value)}
                            disabled={!providerSupportsFilter(activeProvider, assetClass, "limit")}
                            hint={
                              providerSupportsFilter(activeProvider, assetClass, "limit")
                                ? undefined
                                : `Not supported by ${activeProvider?.label ?? "this provider"}`
                            }
                          />
                        </Grid>
                      </Card>
                      <Grid autoFit minColumnWidth="lg" gap="2">
                        <ScreenerPresetManager
                          assetClass="stocks"
                          userLogin={userLogin}
                          currentFilter={stockCriteriaToFilter(stockCriteria)}
                          onApplyPreset={handlePresetApply}
                          onApplyPresetIdentity={handlePresetIdentity}
                        />
                        <StockCriteriaPanel
                          criteria={stockCriteria}
                          onChange={handleCriteriaChange}
                          lastSentFilters={lastSentStockFilters}
                        />
                      </Grid>
                      <Card>
                        <CardHeader
                          title="Delivery & report"
                          subtitle="Optional destinations and a PDF report for this run."
                        />
                        <Grid autoFit minColumnWidth="lg" gap="2">
                          <Stack gap="2">
                            <FieldShell id="stock-delivery-slack-push" label="Slack push">
                              <Checkbox
                                id="stock-delivery-slack-push"
                                checked={deliveryPushToSlack}
                                onChange={(event) => setDeliveryPushToSlack(event.target.checked)}
                              />
                            </FieldShell>
                            {deliveryPushToSlack && (
                              <TextInput
                                label="Slack channel"
                                value={deliverySlackChannel}
                                onChange={(event) => setDeliverySlackChannel(event.target.value)}
                                placeholder="Optional; e.g. #trading-desk (blank = the configured channel)"
                              />
                            )}
                          </Stack>
                          <Stack gap="2">
                            <TextInput
                              label="Email recipients"
                              type="email"
                              value={deliveryEmailTo}
                              onChange={(event) => setDeliveryEmailTo(event.target.value)}
                              placeholder="Optional; e.g. trader@firm.com"
                            />
                            <TextInput
                              label="Webhook URL"
                              type="url"
                              value={deliveryWebhookUrl}
                              onChange={(event) => setDeliveryWebhookUrl(event.target.value)}
                              placeholder="Optional; https://…"
                            />
                            <FieldShell
                              id="stock-delivery-pdf"
                              label="PDF report"
                              hint="Attach the run's generated PDF report to deliveries"
                            >
                              <Checkbox
                                id="stock-delivery-pdf"
                                checked={deliveryGeneratePdf}
                                onChange={(event) => setDeliveryGeneratePdf(event.target.checked)}
                              />
                            </FieldShell>
                          </Stack>
                        </Grid>
                      </Card>
                      {monetization === "on" && freeRunsRemaining !== null && (
                        <span className="ui-meta">
                          {freeRunsRemaining} free runs remaining this month
                        </span>
                      )}
                      {retryPaid && (
                        <TextInput
                          label="Checkout email"
                          type="email"
                          value={checkoutEmail}
                          onChange={(event) => setCheckoutEmail(event.target.value)}
                          placeholder="Payment contact email"
                          hint="Needed only when the run needs payment — a covered run starts without it."
                        />
                      )}
                      <Flex gap="2">
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={loading || !endpoint}
                          loading={loading}
                        >
                          {"Run stock screen"}
                        </Button>
                      </Flex>
                    </Stack>
                  </form>

                  {/* Issue #4432 (S4c): "Schedule this screen" — the hub →
                schedule bridge. Mirrors the StrategyDiscoveryPanel
                "schedule this view" capture (S8): the cadence is chosen
                in the confirm strip, the screen is snapshotted when the
                strip opens, and the create body is built by the one
                payload-builder module. A scheduled screen needs one
                specific universe, so the button is disabled while the
                form is on All — the builder refuses ALL loudly too. */}
                  {!scheduleCaptureOpen ? (
                    <Flex gap="2" align="center" wrap>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={openScheduleCapture}
                        disabled={universe === "ALL"}
                        title="Create a durable schedule that re-runs this screen's criteria"
                      >
                        🗓 Schedule this screen
                      </Button>
                      <span className="ui-meta">
                        {universe === "ALL"
                          ? "Pick a specific universe to schedule — scheduled screens cannot run over All."
                          : "Re-runs the criteria above on a schedule; results land in Schedules."}
                      </span>
                    </Flex>
                  ) : capturedScreen ? (
                    <div role="group" aria-label="Confirm scheduled screen">
                      <p className="ui-meta">
                        Schedule THIS screen: <strong>{capturedScreen.universe}</strong> ·{" "}
                        {capturedScreen.sector === "ALL" ? "all sectors" : capturedScreen.sector} ·{" "}
                        max {capturedScreen.maxItems ?? "universe default"} ·{" "}
                        {capturedScreen.presetName ? (
                          <>
                            preset <strong>{capturedScreen.presetName}</strong>
                          </>
                        ) : (
                          "custom thresholds"
                        )}{" "}
                        · {Object.keys(capturedScreen.filters).length} criteria ·{" "}
                        {activeProvider?.label ?? "provider"}
                      </p>
                      <Flex gap="2" wrap>
                        <Select
                          label="Cadence"
                          value={captureScheduleType}
                          onChange={(event) =>
                            setCaptureScheduleType(event.target.value as typeof captureScheduleType)
                          }
                          aria-label="Schedule cadence type"
                        >
                          <option value="interval">Interval</option>
                          <option value="cron">Cron (UTC)</option>
                          <option value="delayed">Delayed (once)</option>
                          <option value="scheduled">One-shot date</option>
                        </Select>
                        {captureScheduleType === "interval" && (
                          <TextInput
                            label="Every (seconds)"
                            type="number"
                            min={60}
                            step={60}
                            value={captureIntervalSeconds}
                            onChange={(event) =>
                              setCaptureIntervalSeconds(Number(event.target.value))
                            }
                            aria-label="Interval seconds"
                          />
                        )}
                        {captureScheduleType === "cron" && (
                          <TextInput
                            label="Cron (UTC)"
                            type="text"
                            value={captureCron}
                            onChange={(event) => setCaptureCron(event.target.value)}
                            aria-label="Cron expression"
                          />
                        )}
                        {captureScheduleType === "delayed" && (
                          <TextInput
                            label="Delay (seconds)"
                            type="number"
                            min={1}
                            step={60}
                            value={captureDelaySeconds}
                            onChange={(event) => setCaptureDelaySeconds(Number(event.target.value))}
                            aria-label="Delay seconds"
                          />
                        )}
                        {captureScheduleType === "scheduled" && (
                          <TextInput
                            label="Run at"
                            type="datetime-local"
                            value={captureDate}
                            onChange={(event) => setCaptureDate(event.target.value)}
                            aria-label="One-shot date and time"
                          />
                        )}
                      </Flex>
                      {captureError && (
                        <Notice
                          tone="danger"
                          density="compact"
                          onDismiss={() => setCaptureError("")}
                        >
                          {captureError}
                        </Notice>
                      )}
                      <Flex gap="2">
                        <Button
                          type="button"
                          variant="primary"
                          onClick={() => void handleCreateScreenSchedule()}
                          disabled={captureSubmitting}
                          loading={captureSubmitting}
                        >
                          Create schedule
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => {
                            setScheduleCaptureOpen(false);
                            setCapturedScreen(null);
                            setCaptureError("");
                          }}
                        >
                          Cancel
                        </Button>
                      </Flex>
                    </div>
                  ) : null}
                  {captureSuccess && (
                    <Notice
                      tone="success"
                      density="compact"
                      onDismiss={() => setCaptureSuccess("")}
                    >
                      {captureSuccess}
                      <Button variant="secondary" onClick={() => navigateToTab("schedules")}>
                        View in Schedules
                      </Button>
                    </Notice>
                  )}

                  {paymentStarted && (
                    <Notice tone="info" density="compact" onDismiss={() => setPaymentStarted(null)}>
                      Payment started — run request {paymentStarted.runRequestId}. Complete the
                      payment to start the run.
                      <Button loading={checkingPayment} onClick={() => void handleCheckPayment()}>
                        Check payment status
                      </Button>
                      {paymentCheck && <p>{paymentCheck}</p>}
                      {paymentLink && (
                        <p>
                          <a href={paymentLink} target="_blank" rel="noreferrer">
                            Complete payment
                          </a>
                        </p>
                      )}
                      {paymentChallenge && (
                        <p>
                          Pay {paymentChallenge.amountUSD ?? "?"} USDC on{" "}
                          {paymentChallenge.network ?? "the configured network"}
                          {paymentChallenge.recipient ? ` to ${paymentChallenge.recipient}` : ""}.
                        </p>
                      )}
                    </Notice>
                  )}
                  {error && !offer402 && (
                    <Notice tone="danger" density="compact" onDismiss={() => setError("")}>
                      {error}
                    </Notice>
                  )}
                  {error && offer402 && (
                    <UpgradeOffer
                      trigger="manual_402"
                      family="stock"
                      runRequestId={offer402.runRequestId}
                      fallback={error}
                    />
                  )}
                  {retryPaid && (
                    <Button onClick={() => void retryPaidScreen()} disabled={loading}>
                      Start payment workflow
                    </Button>
                  )}
                  {offerSwitchToYahoo && (
                    <Button onClick={() => switchToYahoo()} disabled={loading}>
                      Switch to Yahoo Finance
                    </Button>
                  )}
                  {manualResult && <ScreenerResultsView result={manualResult} />}
                  {shardedResults.length > 0 &&
                    shardedResults.map((r) => (
                      <Stack key={r.universe} gap="2">
                        <CardHeader title={<>🌐 {r.universe}</>} />
                        <ScreenerResultsView result={r} />
                      </Stack>
                    ))}
                  {!manualResult && summary && (
                    <Flex gap="2" justify="between" align="center" wrap>
                      <span className="ui-meta">{summary}</span>
                      <span className="ui-meta">
                        {activeProvider?.label} · {activeEnv}
                      </span>
                    </Flex>
                  )}
                </Stack>
              </PageSection>
            </TabPanel>
          )}

          {/* 3. Market Research Panel */}
          {visitedTabs.has("research") && (
            <TabPanel idBase="cap" tabId="research" active={hubTab === "research"} retain>
              <MarketDataResearchHub
                user={user}
                onSendPrompt={onSendPrompt}
                onTradeSymbol={() => navigateToTab("order")}
              />
            </TabPanel>
          )}

          {/* 4. Patterns Panel (Issue #2954: moved here from ScreenersHub). */}
          {visitedTabs.has("patterns") && (
            <TabPanel idBase="cap" tabId="patterns" active={hubTab === "patterns"} retain>
              <PatternsPanel
                onApplyPattern={(filter, patternId, pattern) => {
                  // Issue #2954 (moved here from ScreenersHub) + #2909 (G2):
                  // Apply fully determines the New Screen panel — the
                  // pattern rides as URL params the EquityHub decodes into
                  // its criteria. Unknown ids fall back to the bare tab
                  // switch, never an invented pattern.
                  // Issue #6604 (P0): the panel now hands over the pattern
                  // it rendered from the D1 catalog; the code read model
                  // stays only as the fallback for an id the panel did
                  // not pass (it never re-resolves a catalog id from code).
                  const resolved = pattern ?? stockPatternById(patternId);
                  if (resolved) {
                    navigateToTab("stock-hub", "new-screen", buildAppliedPatternParams(resolved));
                  } else {
                    handleTabChange("new-screen");
                  }
                }}
              />
            </TabPanel>
          )}

          {/* 5. Opportunity Hunt Panel (Issue 6273). */}
          {visitedTabs.has("opportunity-hunt") && (
            <TabPanel
              idBase="cap"
              tabId="opportunity-hunt"
              active={hubTab === "opportunity-hunt"}
              retain
            >
              <OpportunityHuntPanel />
            </TabPanel>
          )}

          {/* 5. Presets Panel (Issue #2954: moved here from ScreenersHub). */}
          {visitedTabs.has("presets") && (
            <TabPanel idBase="cap" tabId="presets" active={hubTab === "presets"} retain>
              <PresetsPanel
                userLogin={userLogin}
                // Issue #2886 (S2): the Presets tab saves the LIVE criteria
                // (same expression as the new-screen form) — the
                // literal {} here used to save every Presets-tab preset as
                // an empty filter, which then loaded as "(0 criteria)".
                currentFilter={stockCriteriaToFilter(stockCriteria)}
                // Issue #2860 (audit F3): the presets tab Apply
                // was navigate-only — the criteria the panel
                // passes up were dropped and New Screen opened
                // with whatever draft was there. Apply through
                // handleCriteriaChange first (sets the criteria
                // and clears any applied pattern), then navigate
                // — the same order PresetsPanel already uses
                // internally (apply, then navigate).
                onApplyPreset={(criteria) => {
                  handlePresetApply(criteria);
                  handleTabChange("new-screen");
                }}
                onApplyPresetIdentity={handlePresetIdentity}
                onNavigateNewScreen={() => handleTabChange("new-screen")}
              />
            </TabPanel>
          )}

          <p className="ui-footnote">
            Provider adapters declare the instrument classes and screening endpoint they support.
            Add a broker, market-data API, or MCP connector by registering its capabilities and
            mapping its response to the common result table; unsupported instrument classes are not
            silently routed to an unrelated feed.
          </p>
        </>
      )}
    </PageSection>
  );
}
