/**
 * E*TRADE Trading Platform Adapter
 *
 * Implements:
 * - Strategy Pattern (GoF): Concrete implementation of ITradingPlatform for E*TRADE Securities.
 * - Resilience: Real E*TRADE REST API execution with graceful fallback to live market data feeds.
 * - Human-in-the-Loop (HITL) Execution Safety with W3C Agent DID Attestations.
 */

import type {
  Env,
  ETradeQuote,
  ETradeAccount,
  ETradePosition,
  ETradePositionLot,
  ETradeOrderDraft,
  ETradeOrderExecutionResult,
  ETradeBrokerStatus,
  StockScreenerFilter,
  StockScreenResult,
  ETradeOptionChain,
  ETradeOptionExpireDate,
  BrokerCancelOrderResult,
  BrokerReplaceOrderResult,
  ReplaceOrderParams,
  BrokerActivity,
  BrokerAlert,
  BrokerAlertDetails,
  BrokerRemoteOrder,
  BrokerTransactionDetails,
  BrokerWatchlist,
  BrokerWatchlistItem,
} from "../../types";
import type { DatabaseORM } from "../../orm";
import type { ExpectedTradeTerms, ITradingPlatform, OrderPreviewParams } from "../interfaces";
import { etradeOrderKind, validateTradingOrderLegs } from "./optionOrders";
import { ETradeRestClient } from "./client";
import { isStubQuote } from "../quotePolicies";
import { DynamicMarketScreener } from "../screener";
import { nasdaqUniverseSeamFromPorts, type NasdaqUniverseSeam } from "../screenerPipeline";
import type { DataProviderPorts } from "@supra/tap";
import { buildRegisteredDataProviderPorts } from "@supra/tap";
import type { TradePort } from "../../data/tradePorts";
import { buildRegisteredTradePorts } from "../../data/tradePortsProvider";
import { resolveEnvironmentConfig } from "../../config/environment";
import {
  levelsForQuoteSwitch,
  resolveQuoteEtradeUnknownMode,
  type QuoteScopedModes,
} from "../../config/quoteModes";
import { getCuratedStockBySymbol } from "../../config/curatedStockUniverse";
import { getETradeAuthStatus, etradeIdentityFromLogin } from "@supra/sec/identity/etradeOAuth";
import { parseStrategyOrder } from "../../server/routes/handlers/orderPayloadHash";
import { AGENT_DIDS, createDidAttestationSync, getUserDid } from "../../agents/did";
import { divideMoneyUsd, multiplyMoneyUsd } from "../moneyV2";
import { isAuctionTimeInForce, type NormalizedTimeInForce } from "../timeInForce";
import { validateReplaceOrder } from "../advancedOrders";
import { computeBracketExits } from "../bracketPercent";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "trading/etrade/platform",
});

/**
 * Quote provenance (issue #118, audit F12/F13).
 *
 * A quote may only be stamped "REALTIME" when it was fetched from the live
 * E*TRADE REST API in this call. Every static fallback — the curated stock
 * universe table or a cached screener-universe entry — must say so in its
 * quoteStatus/source instead of impersonating the live feed.
 */
export const STATIC_FALLBACK_QUOTE_STATUS = "STATIC_FALLBACK";
export const STATIC_CURATED_QUOTE_SOURCE =
  "Static curated stock universe table (not live market data)";
export const CACHED_UNIVERSE_QUOTE_SOURCE =
  "E*TRADE Market Universe (cached screener universe — not a live quote)";

/** True only when the quote was fetched live from the broker in this call. */
export function isLiveQuoteStatus(quoteStatus?: string): boolean {
  return quoteStatus === "REALTIME";
}

/**
 * True when a quote carries no live price at all (static table fallback or
 * unavailable), so anything priced from it must be flagged, never presented
 * as priced from live market data.
 */
export function isNonLivePricingQuoteStatus(quoteStatus?: string): boolean {
  return quoteStatus === STATIC_FALLBACK_QUOTE_STATUS || quoteStatus === "AUTH_REQUIRED";
}

/**
 * Issue #3937: normalize a remote order row's verbatim status onto the
 * neutral BrokerRemoteOrder union. The client maps the status word verbatim
 * (`as any`), so a status the union does not model (e.g. EXPIRED) would
 * otherwise leak through untyped. An unrecognised status is UNKNOWN with
 * the broker's own word kept in rawStatus — the same contract as the
 * #3359 mapper: an unrecognised status is never mapped onto OPEN
 * or REJECTED, which would invent a fact.
 */
const KNOWN_REMOTE_ORDER_STATUSES = new Set([
  "OPEN",
  "EXECUTED",
  "CANCELLED",
  "INDIVIDUAL_FILLS",
  "REJECTED",
]);

function normalizeRemoteOrder(order: BrokerRemoteOrder): BrokerRemoteOrder {
  const rawStatus = String(order.status ?? "");
  if (KNOWN_REMOTE_ORDER_STATUSES.has(rawStatus)) {
    return { ...order, status: rawStatus as BrokerRemoteOrder["status"] };
  }
  return { ...order, status: "UNKNOWN", rawStatus: order.rawStatus ?? rawStatus };
}

/** Disclosure appended to order previews priced from a non-live quote. */
export function nonLivePricingNotice(quoteStatus?: string): string {
  return `⚠ PRICED FROM A NON-LIVE QUOTE (${quoteStatus}): live E*TRADE quote unavailable — the estimated price uses static fallback data, not live market data. Verify the price before authorizing.`;
}

interface BracketDraftNotes {
  kind: "bracket-draft-v1";
  takeProfit?: { limitPrice?: number };
  stopLoss?: { stopPrice?: number };
}

function parseBracketDraft(rawNotes: unknown): BracketDraftNotes | null {
  if (typeof rawNotes !== "string" || !rawNotes.includes("bracket-draft-v1")) return null;
  try {
    const parsed = JSON.parse(rawNotes) as Partial<BracketDraftNotes> | null;
    if (!parsed || parsed.kind !== "bracket-draft-v1") return null;
    return {
      kind: "bracket-draft-v1",
      takeProfit: parsed.takeProfit,
      stopLoss: parsed.stopLoss,
    };
  } catch {
    return null;
  }
}

export class ETradeTradingPlatform implements ITradingPlatform {
  readonly platformId = "etrade" as const;
  readonly name = "E*TRADE by Morgan Stanley Brokerage";
  private client: ETradeRestClient;
  private screener: DynamicMarketScreener;

  constructor(
    private env: Env,
    private orm: DatabaseORM | undefined,
    private userLogin: string,
    private overrideEnv?: string,
    existingClient?: ETradeRestClient,
    private storage?: import("../screenerPipeline").NasdaqUniverseRouteBundleInput["storage"],
  ) {
    // Issue #1185: per-user platform — an explicit login is required.
    if (!userLogin) {
      throw new Error(
        "ETradeTradingPlatform requires an explicit userLogin (issue #1185: no default identity).",
      );
    }
    this.client = existingClient || new ETradeRestClient(env, userLogin, overrideEnv);
    this.screener = new DynamicMarketScreener();
  }

  /**
   * #2303 (#1976 step 1): the data-provider platform ports for
   * the internally built universe seam — built lazily from env
   * (AGENT_DB) via the shared production build, memoized per
   * platform instance; unbound → the seam keeps its sql path.
   */
  private dataProviderPortsPromise?: Promise<DataProviderPorts>;

  private dataProviderPorts(): Promise<DataProviderPorts> {
    if (!this.dataProviderPortsPromise) {
      // The ports builder is resolved through the registered
      // provider (src/data/dataProviderPortsProvider): this
      // module is reachable from the client bundle through the
      // trading barrel, and the builder's graph (D1 adapters
      // → transaction aspect → node:async_hooks) is
      // server-only, so it cannot be imported here, statically
      // or dynamically. The worker entry registers the real
      // builder; unregistered contexts resolve to null ports
      // and the seam keeps its legacy path.
      this.dataProviderPortsPromise = buildRegisteredDataProviderPorts(this.env);
    }
    return this.dataProviderPortsPromise;
  }

  /**
   * Issue #7221 (#6935 S7 pre-work): the trades port for this
   * platform instance — resolved lazily through the registered
   * provider (src/data/tradePortsProvider), exactly like
   * dataProviderPorts above and for the same reason (this
   * module is reachable from the client bundle through the
   * trading barrel; the D1 graph is server-only). Memoized per
   * instance; unregistered contexts fall back to this
   * instance's own async trades port (`orm.trades`) when
   * present (tests, which never load the worker entry — the
   * pre-move behaviour), else undefined, and the draft persist
   * / execute read keep their legacy no-persist behaviour.
   * The service never touches a D1 or DO binding directly —
   * it talks only to the TradePort interface, so this code
   * runs on any isolate.
   */
  private tradePortsPromise?: Promise<TradePort | undefined>;

  private tradePorts(): Promise<TradePort | undefined> {
    if (!this.tradePortsPromise) {
      this.tradePortsPromise = buildRegisteredTradePorts(this.env, this.orm).then(
        (ports) => ports ?? this.orm?.trades,
      );
    }
    return this.tradePortsPromise;
  }

  public getLastError(): string | undefined {
    return this.client.getLastError();
  }

  /**
   * Issue #2386: the session identity for this platform's login,
   * resolved from its alias record. The platform already trusts
   * userLogin for every token read it makes, so resolving that
   * login's alias record is the same principal, not a trust
   * expansion. No record (or a store blip) yields an empty
   * identity: the read falls back to login keys, as before.
   * Resolved fresh per call — a rename updates the alias record,
   * and a cached identity could outlive it.
   */
  private resolveTokenIdentity() {
    return etradeIdentityFromLogin(this.env, this.userLogin);
  }

  public getEnvConfig() {
    return resolveEnvironmentConfig(this.env, this.overrideEnv);
  }

  async getStatus(): Promise<ETradeBrokerStatus> {
    const envConfig = this.getEnvConfig();
    const isMcp = Boolean(this.env.ETRADE_MCP_SERVER_URL);
    const hasApiKey = Boolean(envConfig.etrade.apiKey && envConfig.etrade.apiSecret);
    const configured = isMcp || hasApiKey;

    const mode = isMcp
      ? "mcp_remote"
      : hasApiKey
        ? envConfig.isLive
          ? "live_oauth"
          : "sandbox_api"
        : "simulated_engine";

    const protocol = isMcp ? "mcp_json_rpc" : hasApiKey ? "etrade_oauth_rest" : "sandbox_simulated";
    const authStatus = await getETradeAuthStatus(
      this.env,
      this.userLogin,
      this.overrideEnv,
      await this.resolveTokenIdentity(),
    ).catch(() => ({
      authenticated: false,
      storedAt: undefined,
      renewable: false,
      environment: envConfig.name,
    }));

    return {
      broker: "etrade",
      name: this.name,
      configured,
      mode,
      protocol,
      mcpServerUrl: this.env.ETRADE_MCP_SERVER_URL,
      environment: envConfig.isLive ? "live" : "paper",
      activeEnvironment: envConfig.isLive ? "live" : "paper",
      apiUrl: envConfig.etrade.baseUrl,
      hasApiKey,
      oauthAuthenticated: authStatus.authenticated,
      oauthExpiresAtEt: authStatus.storedAt,
      oauthRenewable: authStatus.renewable,
      capabilities: [
        "Natural Language Market Screener (NLQ)",
        "Dynamic All-Exchange Stock Listings (Nasdaq, NYSE, AMEX)",
        "Listing-Based Stock Screening with Explicit Price/Cap/Change Filters",
        "Real-Time Level 1 Quotes & Order Depth",
        "Agent DID Attestation Order Stamping",
        "Human-in-the-Loop (HITL) Execution Safety Guarantee",
        "Portfolio Positions & Purchasing Power",
        "Options Data Agent: Chain Screener with Freshness-Tagged OSI Contracts",
        "Strategy & Risk Agent: Multi-Leg Builder, Risk Engine & Strategy Screener",
        "Recommendation Agent: Risk-Profile Ranking & Best-Trade Picker",
        "Dynamic Multi-Broker Capability Architecture",
      ],
    };
  }

  async getQuote(
    symbol: string,
    // #1725 (M7): QUOTE_ETRADE_UNKNOWN_MODE, default "throw" (the
    // #294 fail-fast legacy). Under "zero-object" the unknown tail
    // returns the AUTH_REQUIRED zero-price object (the service sync
    // legacy shape) instead of throwing. The #922 curated-live throw
    // above precedes this tail and stands in every mode. Method opts
    // carry the run level + session/user carriers; the global env
    // level reads from this.env.
    opts?: { unknownMode?: unknown; scoped?: QuoteScopedModes },
  ): Promise<ETradeQuote> {
    const cleanSym = symbol.trim().toUpperCase();

    // 1. Direct E*TRADE REST API call
    try {
      const live = await this.client.fetchQuote(cleanSym);
      if (live && live.lastPrice > 0) {
        if (!isStubQuote(live, cleanSym)) return live;
      }
    } catch {
      // Ignore
    }

    // 2. Cached screener-universe entry. This is NOT a fresh live fetch, so in
    // the live environment it must keep the entry's own provenance (or be
    // stamped STATIC_FALLBACK) — never upgraded to REALTIME / "Live Market
    // Feed" (issue #118, audit F12).
    const found = this.screener.getUniverse().find((s) => s.symbol === cleanSym);
    if (found) {
      const envConfig = this.getEnvConfig();
      if (!envConfig.isLive) {
        return {
          ...found,
          price: found.lastPrice,
          high52: found.week52High,
          low52: found.week52Low,
          quoteStatus: "SIMULATED_LEVEL1",
          source: "E*TRADE Market Universe Feed",
        };
      }
      return {
        ...found,
        price: found.lastPrice,
        high52: found.week52High,
        low52: found.week52Low,
        quoteStatus: found.quoteStatus ?? STATIC_FALLBACK_QUOTE_STATUS,
        source: found.source ?? CACHED_UNIVERSE_QUOTE_SOURCE,
      };
    }

    // 3. Static curated-universe table price. Only the table's own price is
    // real data; bid/ask/volume/52-week range are NOT invented (zeroed), and
    // in the live environment the quote is stamped STATIC_FALLBACK with a
    // source naming the static table (issue #118, audit F12).
    const curated = getCuratedStockBySymbol(cleanSym);
    if (curated) {
      const envConfig = this.getEnvConfig();
      // Issue #922 ([#913 S4]): in the live environment a curated-table
      // hit is NOT served as a STATIC_FALLBACK quote — fail explicit
      // instead, mirroring the #294 unknown-symbol fail-fast below. No
      // curated static price, no fresh timestamp over static data, and no
      // substitute numbers are served. Non-live environments keep the
      // labeled simulated path below.
      if (envConfig.isLive) {
        throw new Error(
          `E*TRADE live quote unavailable for ${cleanSym}: no live quote was returned and the curated static price is not served in the live environment (issue #922)`,
        );
      }
      const price = curated.defaultPrice ?? 100.0;
      return {
        symbol: cleanSym,
        companyName: curated.companyName,
        lastPrice: price,
        price,
        change: 0,
        changePercent: 0,
        bid: 0,
        ask: 0,
        volume: 0,
        open: price,
        high: price,
        low: price,
        week52High: 0,
        week52Low: 0,
        marketCap: curated.marketCap,
        quoteStatus: envConfig.isLive ? STATIC_FALLBACK_QUOTE_STATUS : "SIMULATED_LEVEL1",
        source: envConfig.isLive ? STATIC_CURATED_QUOTE_SOURCE : "E*TRADE Market Universe Feed",
        timestamp: new Date().toISOString(),
      };
    }

    const envConfig = this.getEnvConfig();
    // Issue #294: Fail fast with auth error instead of returning a zero-price
    // stub. The stub masked auth failures as "api-zero-price", hiding the real
    // root cause. Throwing ensures correct categorization as "auth".
    // #1725: under QUOTE_ETRADE_UNKNOWN_MODE "zero-object", return
    // the zero-price AUTH_REQUIRED object instead (the service sync
    // legacy shape) — same fields, same stamp, no priced value.
    const unknownMode = resolveQuoteEtradeUnknownMode(
      levelsForQuoteSwitch(opts?.scoped, opts?.unknownMode, this.env?.QUOTE_ETRADE_UNKNOWN_MODE),
      "throw",
    ).mode;
    if (unknownMode === "zero-object") {
      return {
        symbol: cleanSym,
        companyName: `${cleanSym} Inc.`,
        lastPrice: 0.0,
        price: 0.0,
        change: 0,
        changePercent: 0,
        bid: 0.0,
        ask: 0.0,
        volume: 0,
        open: 0.0,
        high: 0.0,
        low: 0.0,
        week52High: 0.0,
        week52Low: 0.0,
        quoteStatus: "AUTH_REQUIRED",
        timestamp: new Date().toISOString(),
        source: "E*TRADE Market Data Feed",
      };
    }
    throw new Error(
      `E*TRADE auth required for ${cleanSym}: no valid OAuth tokens available ` +
        `(quoteStatus=AUTH_REQUIRED, env=${envConfig.name})`,
    );
  }

  /**
   * Issue #1378: threads the universe seam to screenLive (same
   * contract as ETradeService.screenMarketsAsync: a
   * caller-supplied seam wins, otherwise an outcome-only bundle
   * is built internally from the platform's ORM when present).
   */
  async screenMarkets(
    filter: StockScreenerFilter = {},
    seam?: NasdaqUniverseSeam,
  ): Promise<StockScreenResult> {
    const resolved =
      seam ??
      (await nasdaqUniverseSeamFromPorts(
        this.env,
        this.userLogin,
        this.storage,
        await this.dataProviderPorts(),
      ));
    return this.screener.screenLive(filter, resolved);
  }

  async getAccounts(): Promise<ETradeAccount[]> {
    const realAccounts = await this.client.fetchAccounts();
    return realAccounts;
  }

  async getPositionLots(accountKey: string, positionId: string): Promise<ETradePositionLot[]> {
    return this.client.fetchPositionLots(accountKey, positionId);
  }

  // Options data reads (#291 T5b): verbatim client passthroughs, matching
  // ETradeService's getOptionChains/getOptionExpireDates semantics exactly.
  async getOptionChains(
    params: {
      symbol: string;
      expiryYear?: number;
      expiryMonth?: number;
      expiryDay?: number;
      strikePrice?: number;
      noOfStrikes?: number;
      includeWeekly?: boolean;
      chainType?: "CALL" | "PUT" | "CALLPUT";
      includeRawResponse?: boolean;
    },
    requestBudget?: import("../interfaces").OptionRequestBudget,
  ): Promise<ETradeOptionChain | null> {
    return requestBudget
      ? this.client.getOptionChains(params, requestBudget)
      : this.client.getOptionChains(params);
  }

  async getOptionExpireDates(
    symbol: string,
    expiryType?: string,
    requestBudget?: import("../interfaces").OptionRequestBudget,
  ): Promise<ETradeOptionExpireDate[]> {
    return requestBudget
      ? this.client.getOptionExpireDates(symbol, expiryType, requestBudget)
      : this.client.getOptionExpireDates(symbol, expiryType);
  }

  /** Verbatim client passthrough — see ITradingPlatform.getQuoteDetailed. */
  async getQuoteDetailed(
    symbol: string,
  ): Promise<{ quote: ETradeQuote | null; error: string | null }> {
    return this.client.fetchQuoteDetailed(symbol);
  }

  async getPositions(
    accountKey?: string,
    includeBalance: boolean = false,
  ): Promise<{ account: ETradeAccount; positions: ETradePosition[] }> {
    const realPortfolio = await this.client.fetchPortfolio(accountKey, includeBalance);
    if (realPortfolio) return realPortfolio;

    const accounts = await this.getAccounts();
    const envConfig = this.getEnvConfig();
    if (accounts.length > 0) {
      const acc = accounts[0];
      const bal = includeBalance
        ? await this.client.fetchBalance(acc.accountKey || acc.accountId).catch(() => null)
        : null;
      return {
        account: {
          ...acc,
          netAccountValue: bal?.netAccountValue ?? acc.netAccountValue,
          totalAccountValue: bal?.netAccountValue ?? acc.totalAccountValue,
          cashAvailableForInvestment: bal?.cashBuyingPower ?? acc.cashAvailableForInvestment,
          marginBuyingPower: bal?.marginBuyingPower ?? acc.marginBuyingPower,
        },
        positions: [],
      };
    }

    const account = {
      accountId: "unconnected",
      accountKey: "unconnected",
      accountDesc: `E*TRADE Brokerage Account [${envConfig.label} - Unauthenticated]`,
      accountType: "CASH",
      netAccountValue: 0,
      totalAccountValue: 0,
      cashAvailableForInvestment: 0,
      dayTraderStatus: false,
    };

    return { account, positions: [] };
  }

  /**
   * Issue #3937: the broker's own order history, mapped to neutral rows.
   *
   * The list call fetches WITHOUT a server status filter (count-bounded
   * at 50, matching the orders draft limit): the list API's `status`
   * filter semantics are not trusted, so the neutral
   * "open" / "closed" / "all" split is applied client-side over the
   * normalized status. Open is OPEN + INDIVIDUAL_FILLS (a partially
   * filled order is still cancellable); closed is everything else.
   *
   * A failed read throws the client's lastError instead of returning an
   * empty list that would read as "no orders" (#243/#517 pattern: the
   * client returns [] with lastError set on failure; a genuine empty
   * list carries no lastError).
   */
  async getOrderHistory(status: "open" | "closed" | "all" = "open"): Promise<BrokerRemoteOrder[]> {
    const orders = await this.client.fetchOrders(undefined, { count: 50 });
    if (orders.length === 0) {
      const lastError = this.client.getLastError();
      if (lastError) throw new Error(lastError);
      return [];
    }
    const normalized = orders.map(normalizeRemoteOrder);
    if (status === "all") return normalized;
    if (status === "closed")
      return normalized.filter((o) => o.status !== "OPEN" && o.status !== "INDIVIDUAL_FILLS");
    return normalized.filter((o) => o.status === "OPEN" || o.status === "INDIVIDUAL_FILLS");
  }

  /**
   * Issue #3937: the broker's own account activity, in its own vocabulary.
   *
   * Maps a transaction row onto BrokerActivity. The flat transaction list
   * carries no symbol / quantity / price, so none is invented — only what
   * the row actually has (id, the broker's type word, date, amount). An
   * activityType filters client-side by exact match on the broker's own
   * word (the list API takes no type filter).
   */
  async getAccountActivity(activityType?: string): Promise<BrokerActivity[]> {
    const transactions = await this.client.fetchTransactions(undefined, { count: 50 });
    if (transactions.length === 0) {
      const lastError = this.client.getLastError();
      if (lastError) throw new Error(lastError);
      return [];
    }
    const activities: BrokerActivity[] = transactions.map((t) => ({
      activityId: t.transactionId,
      activityType: t.transactionType,
      activityDate: t.transactionDate,
      netAmount: t.amount,
    }));
    return activityType ? activities.filter((a) => a.activityType === activityType) : activities;
  }

  /**
   * Issue #3937: the account's own saved lists, verbatim from the broker.
   * A business error from the client passes through (it already carries
   * its coded message); a technical failure throws the lastError rather
   * than returning an empty list that would read as "you saved nothing".
   */
  async getWatchlists(): Promise<BrokerWatchlist[]> {
    const watchlists = await this.client.getWatchlists();
    if (watchlists.length === 0) {
      const lastError = this.client.getLastError();
      if (lastError) throw new Error(lastError);
      return [];
    }
    return watchlists;
  }

  /**
   * Issue #3937: the broker's own alerts, verbatim from the broker.
   * Count-bounded at 50, matching the alerts panel read.
   */
  async getAlerts(): Promise<BrokerAlert[]> {
    const alerts = await this.client.fetchAlerts({ count: 50 });
    if (alerts.length === 0) {
      const lastError = this.client.getLastError();
      if (lastError) throw new Error(lastError);
      return [];
    }
    return alerts;
  }

  /**
   * Issue #7402 (S2): alert detail + delete, straight from the client —
   * a null detail keeps the client's lastError, so the route can tell an
   * upstream failure (502, named) from a genuine not-found (404).
   */
  async getAlertDetails(id: string | number): Promise<BrokerAlertDetails | null> {
    return this.client.fetchAlertDetails(id);
  }

  async deleteAlert(id: string | number): Promise<{ success: boolean; message?: string }> {
    return this.client.deleteAlert(id);
  }

  /**
   * Issue #7402 (S2): transaction detail from the client. The detail
   * endpoint needs an account key, resolved the same way the service
   * resolves it (first account on file); a missing key or a null
   * detail keeps the client's lastError for the route's 502/404 split.
   */
  async getTransactionDetails(id: string): Promise<BrokerTransactionDetails | null> {
    const accounts = await this.getAccounts();
    const key = accounts[0]?.accountKey || "";
    return this.client.fetchTransactionDetails(key, id);
  }

  /**
   * Issue #7402 (S2): watchlist writes, with the same durable-store
   * behavior as the service's watchlist methods (the service delegates
   * to these now, so there is one implementation): the remote call is
   * attempted first and the row is persisted locally either way, so a
   * list created while the remote call fails is still the tenant's own
   * list rather than a lost write.
   */
  async createWatchlist(params: { name: string; symbols: string[] }): Promise<BrokerWatchlist> {
    const cleanSymbols = Array.from(
      new Set(params.symbols.map((s) => s.toUpperCase().trim()).filter(Boolean)),
    );
    const cleanName = params.name.trim();
    const remoteRes = await this.client.createWatchlist({ name: cleanName, symbols: cleanSymbols });
    const source = remoteRes.success ? ("etrade_api" as const) : ("local_durable_sqlite" as const);
    const watchlistId =
      remoteRes.success && remoteRes.watchlistId
        ? remoteRes.watchlistId
        : `wl_${crypto.randomUUID().slice(0, 10)}`;
    if (this.orm) {
      await this.orm.saveWatchlist({
        id: String(watchlistId),
        name: cleanName,
        userLogin: this.userLogin,
        symbols: cleanSymbols,
        source,
      });
    }
    return { watchlistId, name: cleanName, symbols: cleanSymbols, source };
  }

  /**
   * Issue #7402 (S2): save by name, creating or merging (the legacy
   * save-screen semantic): an existing local list keeps its symbols and
   * gains the new ones; a failed remote create for an existing list
   * adds the items upstream instead. The audit event stays with the
   * service, which delegates the merge itself here.
   */
  async saveWatchlist(params: {
    name: string;
    symbols: string[];
    items?: BrokerWatchlistItem[];
  }): Promise<BrokerWatchlist> {
    const cleanSymbols = Array.from(
      new Set(params.symbols.map((s) => s.toUpperCase().trim()).filter(Boolean)),
    );
    const cleanName = params.name.trim();
    if (cleanSymbols.length === 0) {
      throw new Error("Cannot save empty watchlist: no valid symbols provided.");
    }
    const existing = this.orm ? await this.orm.getWatchlistByName(cleanName, this.userLogin) : null;
    let watchlistId = existing?.id;
    let source: "etrade_api" | "local_durable_sqlite" = "local_durable_sqlite";
    const remoteRes = await this.client.createWatchlist({ name: cleanName, symbols: cleanSymbols });
    if (remoteRes.success && remoteRes.watchlistId) {
      watchlistId = String(remoteRes.watchlistId);
      source = "etrade_api";
    } else if (existing) {
      await this.client
        .addWatchlistItems({ watchlistId: existing.id, symbols: cleanSymbols })
        .catch(() => {});
    }
    const mergedSymbols = existing
      ? Array.from(
          new Set([...(JSON.parse(existing.symbolsJson || "[]") as string[]), ...cleanSymbols]),
        )
      : cleanSymbols;
    const savedId = watchlistId || `wl_${crypto.randomUUID().slice(0, 10)}`;
    const savedRecord = this.orm
      ? await this.orm.saveWatchlist({
          id: savedId,
          name: cleanName,
          userLogin: this.userLogin,
          symbols: mergedSymbols,
          items: params.items,
          source,
        })
      : { id: savedId };
    return {
      watchlistId: savedRecord.id,
      name: cleanName,
      symbols: mergedSymbols,
      ...(params.items ? { items: params.items } : {}),
      source,
    };
  }

  async deleteWatchlist(id: string | number): Promise<{ success: boolean }> {
    await this.client.deleteWatchlist(id).catch(() => {});
    return { success: this.orm ? await this.orm.deleteWatchlist(String(id)) : true };
  }

  async previewOrder(params: OrderPreviewParams): Promise<ETradeOrderDraft> {
    const symbol = params.symbol.trim().toUpperCase();
    const action = (params.action || params.orderAction || "BUY") as
      "BUY" | "SELL" | "BUY_TO_COVER" | "SELL_SHORT";
    const optionLegs = params.optionLegs || [];
    const isOptionsOrder =
      params.assetClass === "options" || optionLegs.some((leg) => leg.securityType === "OPTN");
    const assetClass = params.assetClass || (isOptionsOrder ? "options" : "equity");
    if (params.assetClass === "options" && !optionLegs.some((leg) => leg.securityType === "OPTN")) {
      throw new Error("Options orders require at least one option contract leg.");
    }
    if (params.assetClass === "equity" && optionLegs.some((leg) => leg.securityType === "OPTN")) {
      throw new Error("Option contract legs cannot be previewed as an equity order.");
    }
    // A complex options preview is priced from its net limit and option legs;
    // requiring an underlying equity quote here could block valid option orders.
    const quote = isOptionsOrder || optionLegs.length ? undefined : await this.getQuote(symbol);
    const legsError = validateTradingOrderLegs(optionLegs, symbol);
    if (legsError) throw new Error(legsError);
    if (
      isOptionsOrder &&
      (!Number.isFinite(params.strategyNetDebit) ||
        params.orderType !== "LIMIT" ||
        !Number.isFinite(params.limitPrice) ||
        Number(params.limitPrice) <= 0)
    ) {
      throw new Error(
        "Options strategies require a finite net debit/credit and a positive limit price for broker preview.",
      );
    }
    const orderId = `ord_${crypto.randomUUID().slice(0, 8)}`;
    const sessionId = params.sessionId || this.userLogin;
    const userDid = getUserDid(sessionId);
    const orderType = params.orderType || "MARKET";
    // Issue #4957 (matrix gap 17): this broker expresses auction participation as
    // a PRICE TYPE, so the pair (order type, time-in-force) maps onto one. A pair
    // with no documented value — a stop, or an option order — is refused by name
    // before any broker call rather than previewed as something it is not.
    const auctionRefusal = auctionOrderRefusal(orderType, params.timeInForce, isOptionsOrder);
    if (auctionRefusal) throw new Error(auctionRefusal);
    const auctionPriceType = etradeAuctionPriceType(orderType, params.timeInForce);

    let executionPrice =
      orderType === "LIMIT" && params.limitPrice ? params.limitPrice : (quote?.lastPrice ?? 0);
    let estimatedTotal = Number(multiplyMoneyUsd(executionPrice, params.quantity));
    if (optionLegs.length) {
      const hasOptions = optionLegs.some((leg) => leg.securityType === "OPTN");
      const shareQuantity = optionLegs
        .filter((leg) => leg.securityType === "EQ")
        .reduce((total, leg) => total + leg.quantity, 0);
      executionPrice =
        params.limitPrice ??
        Math.abs(params.strategyNetDebit || 0) / (hasOptions ? 100 : Math.max(shareQuantity, 1));
      estimatedTotal = Number(
        multiplyMoneyUsd(executionPrice, hasOptions ? params.quantity * 100 : shareQuantity),
      );
    }
    // Issue #3839: percent bracket exits. E*TRADE has no native bracket
    // placement in this client, so the preview carries the computed legs;
    // executeOrder refuses a bracket draft rather than placing a parent
    // with unprotected children. Options brackets are not a supported shape.
    const percentRequested =
      params.takeProfitPercent !== undefined || params.stopLossPercent !== undefined;
    if (percentRequested && optionLegs.length > 0) {
      throw new Error(
        "Percent bracket exits are supported for equity orders only; option strategies price their own legs.",
      );
    }
    if (
      percentRequested &&
      (params.takeProfitPercent === undefined || params.stopLossPercent === undefined)
    ) {
      throw new Error(
        "Bracket percent exits need both takeProfitPercent and stopLossPercent (both or neither).",
      );
    }
    const percentExits = percentRequested
      ? computeBracketExits({
          side: action,
          entryPrice: executionPrice,
          takeProfitPercent: params.takeProfitPercent as number,
          stopLossPercent: params.stopLossPercent as number,
        })
      : null;
    const takeProfit = params.takeProfit ?? percentExits?.takeProfit;
    const stopLoss = params.stopLoss ?? percentExits?.stopLoss;
    const orderClass = params.orderClass || (takeProfit || stopLoss ? "bracket" : undefined);

    let estimatedCommission = 0.0;
    let upstreamPreviewId: string | undefined;
    let brokerNotice: string | undefined;
    const brokerOrderType = optionLegs.length ? etradeOrderKind(optionLegs) : "EQ";

    // Check if authentic E*TRADE REST credentials exist and user is authenticated
    // Issue #2386: same identity-aware seam as the broker flag, so the
    // preview gate and the panel label cannot disagree for one session.
    const envConfig = this.getEnvConfig();
    const hasKeys = Boolean(envConfig.etrade.apiKey && envConfig.etrade.apiSecret);
    const authStatus = await getETradeAuthStatus(
      this.env,
      this.userLogin,
      this.overrideEnv,
      await this.resolveTokenIdentity(),
    ).catch(() => ({ authenticated: false }));

    // Never create a local/simulated options draft from modeled client prices.
    // A strategy order must be previewed by the connected broker using its
    // current market data before it can enter the human-approval flow.
    if (isOptionsOrder && (!hasKeys || !authStatus.authenticated)) {
      throw new Error(
        "Connect and authorize E*TRADE to preview option strategies with current broker market data. No simulated option preview is available.",
      );
    }

    if (hasKeys && authStatus.authenticated) {
      try {
        const upstreamPreview = await this.client.previewOrder(undefined, {
          orderId,
          symbol,
          action,
          quantity: params.quantity,
          orderType: auctionPriceType ?? orderType,
          limitPrice: params.limitPrice,
          stopPrice: params.stopPrice,
          // Issue #4656 (matrix gap 5): this broker's own term for the approved
          // time-in-force (FOK never reaches here — no verified value).
          orderTerm: etradeOrderTerm(params.timeInForce),
          optionLegs,
          strategyNetDebit: params.strategyNetDebit,
        });

        if (upstreamPreview) {
          if (optionLegs.length && !upstreamPreview.previewId) {
            throw new Error(
              upstreamPreview.message ||
                "E*TRADE did not provide a valid complex-order preview identifier. Nothing was submitted.",
            );
          }
          if (upstreamPreview.previewId) {
            upstreamPreviewId = String(upstreamPreview.previewId);
          }
          if (upstreamPreview.estimatedCommission !== undefined) {
            estimatedCommission = upstreamPreview.estimatedCommission;
          }
          if (upstreamPreview.estimatedTotal !== undefined && upstreamPreview.estimatedTotal > 0) {
            estimatedTotal = upstreamPreview.estimatedTotal;
            executionPrice = Number(divideMoneyUsd(estimatedTotal, params.quantity || 1));
          }
          if (upstreamPreview.message) {
            brokerNotice = upstreamPreview.message;
          }
        } else {
          brokerNotice = this.client.getLastError() || undefined;
          if (optionLegs.length)
            throw new Error(
              `E*TRADE did not return a valid preview for this strategy: ${brokerNotice || "preview unavailable"}`,
            );
        }
      } catch (err: any) {
        if (optionLegs.length) throw err;
        structuredLog.warn("etradePlatform.upstream_preview_order_notice", {
          message: "[ETradePlatform] upstream previewOrder notice",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const didProof = createDidAttestationSync({
      draftId: orderId,
      action: action.toLowerCase(),
      amount: estimatedTotal,
      currency: "USD",
      customer: `E*TRADE:${symbol}`,
      gateway: envConfig.isLive ? "etrade_live" : "sandbox",
      proposerDid: AGENT_DIDS.TRADING,
      authorizerDid: userDid,
    });

    // Issue #118: an equity preview priced from a static fallback (or
    // unavailable) quote must disclose that in the message itself — it must
    // never read as priced from live market data.
    const pricingQuoteStatus = quote?.quoteStatus;
    const previewMessage = optionLegs.length
      ? `E*TRADE ${brokerOrderType} Preview: ${params.quantity} strategy unit(s) of ${symbol} @ ${params.limitPrice ? `$${params.limitPrice.toFixed(2)} net` : "market"}. Estimated total: $${estimatedTotal.toLocaleString()} USD. No order has been placed; human approval is required.`
      : `E*TRADE Order Preview: ${action} ${params.quantity} ${symbol} @ ${orderType === "MARKET" ? "MKT (~$" + quote!.lastPrice.toFixed(2) + ")" : "$" + executionPrice.toFixed(2)}. Estimated Total: $${estimatedTotal.toLocaleString()} USD.${orderClass === "bracket" ? ` Bracket draft: take-profit $${takeProfit?.limitPrice?.toFixed(2) ?? "-"} / stop-loss $${stopLoss?.stopPrice?.toFixed(2) ?? "-"} (E*TRADE preview only; place exits separately).` : ""} NO SHARES HAVE BEEN BOUGHT. Awaiting explicit Human-in-the-Loop authorization.${isNonLivePricingQuoteStatus(pricingQuoteStatus) ? ` ${nonLivePricingNotice(pricingQuoteStatus)}` : ""}`;
    const storedPreviewNotes = optionLegs.length
      ? JSON.stringify({
          kind: "strategy-order-v1",
          assetClass,
          brokerOrderType,
          optionLegs,
          strategyNetDebit: params.strategyNetDebit,
          note: brokerNotice,
        })
      : orderClass === "bracket"
        ? JSON.stringify({
            kind: "bracket-draft-v1",
            orderClass,
            takeProfit,
            stopLoss,
            takeProfitPercent: percentExits?.takeProfitPercent,
            stopLossPercent: percentExits?.stopLossPercent,
            note: brokerNotice,
          })
        : brokerNotice;

    const draft: ETradeOrderDraft = {
      orderId,
      previewId: upstreamPreviewId || `pv_${orderId}`,
      symbol,
      action,
      orderAction: action,
      orderType,
      brokerOrderType,
      optionLegs: optionLegs.length ? optionLegs : undefined,
      strategyNetDebit: params.strategyNetDebit,
      quantity: params.quantity,
      estimatedPrice: executionPrice,
      limitPrice: params.limitPrice,
      stopPrice: params.stopPrice,
      term: "GOOD_FOR_DAY",
      estimatedCommission,
      estimatedTotal,
      pricingQuoteStatus,
      orderClass,
      takeProfit,
      stopLoss,
      ...(percentExits
        ? {
            takeProfitPercent: percentExits.takeProfitPercent,
            stopLossPercent: percentExits.stopLossPercent,
          }
        : {}),
      status: "previewed",
      proposerDid: didProof.proposerDid,
      authorizerDid: userDid,
      proofSignature: didProof.signature.startsWith("sig_0x")
        ? didProof.signature
        : `sig_0x${didProof.signature}`,
      previewMessage,
      previewNotes: brokerNotice,
      safetyNotice:
        "SAFETY GUARANTEE: NO CAPITAL HAS BEEN MOVED. HUMAN APPROVAL REQUIRED BEFORE BROKER EXECUTION.",
      placedAt: new Date().toISOString(),
    };

    const trades = await this.tradePorts();
    if (trades) {
      try {
        await trades.create({
          id: orderId,
          sessionId,
          symbol,
          action,
          orderType,
          quantity: params.quantity,
          price: executionPrice,
          totalValue: estimatedTotal,
          status: "previewed",
          orderRef: upstreamPreviewId,
          proposerDid: didProof.proposerDid,
          authorizerDid: userDid,
          proofSignature: draft.proofSignature,
          previewNotes: storedPreviewNotes || previewMessage,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        structuredLog.warn("etradePlatform.trade_draft_persist_failed", {
          message: "Failed to persist trade draft to ORM",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return draft;
  }

  async executeOrder(
    orderId: string,
    authorizerDid: string,
    decision: "approved" | "rejected",
    expectedTerms?: ExpectedTradeTerms,
  ): Promise<ETradeOrderExecutionResult> {
    const now = new Date().toISOString();

    // 1. Strict HITL Gate: authorizer must be a verified human user DID
    if (!authorizerDid || authorizerDid.startsWith("did:agent:")) {
      throw new Error(
        `HITL Enforcement: Autonomous execution blocked. Authorizer DID must be a verified human user (received '${authorizerDid || "none"}').`,
      );
    }

    // 2. Draft record must exist in the trades home (D1)
    const trades = await this.tradePorts();
    const record = await trades?.findById(orderId);
    if (!record) {
      throw new Error(
        `Order draft '${orderId}' not found. All orders must be previewed and drafted before execution.`,
      );
    }

    if (record.status !== "previewed") {
      throw new Error(
        `Order draft '${orderId}' cannot be executed. Current status is '${record.status}'. Only 'previewed' drafts may be executed.`,
      );
    }

    // 2b. Issue #1393 (invariant 5): when the caller carries the
    // approval's frozen terms, the CURRENT draft must still match
    // them before any execution. A proposal edited after approval
    // is refused here — before any status mutation and before any
    // broker reference is minted — so the old approval can never
    // settle the edited terms. Rejections are exempt: rejecting an
    // edited draft moves no funds and needs no snapshot.
    if (decision === "approved" && expectedTerms) {
      const mismatch =
        expectedTerms.symbol.toUpperCase() !== record.symbol.toUpperCase() ||
        expectedTerms.action !== record.action ||
        expectedTerms.quantity !== record.quantity ||
        expectedTerms.price !== record.price ||
        expectedTerms.totalValue !== record.totalValue;
      if (mismatch) {
        throw new Error(
          `Order draft '${orderId}' terms changed since approval (expected ${expectedTerms.quantity} ${expectedTerms.symbol} @ ${expectedTerms.price}, current ${record.quantity} ${record.symbol} @ ${record.price}). Settlement refused: a fresh approval of the edited proposal is required.`,
        );
      }
    }

    const symbol = record.symbol;
    const action = record.action;
    const quantity = record.quantity;
    const proposerDid = record.proposerDid;
    const proofSignature = record.proofSignature;

    // Issue #4667 (matrix gap 13): a bracket preview carries computed
    // exit legs (`bracket-draft-v1`); placement submits the entry order first
    // and then places separate take-profit / stop-loss exit orders via
    // `placeBracketExits` (the catalog's stated model).
    const bracketDraft = parseBracketDraft(record.previewNotes);

    if (decision === "rejected") {
      if (trades) {
        await trades.update(orderId, {
          status: "rejected",
          authorizerDid,
          updatedAt: now,
        });
      }
      return {
        success: false,
        orderId,
        executionId: "",
        brokerOrderRef: "",
        authorizerDid,
        status: "rejected",
        symbol,
        action,
        quantity,
        executionPrice: 0,
        totalSettled: 0,
        didAttestation: {
          proposerDid,
          authorizerDid,
          signature: proofSignature,
        },
        message: `Order draft ${orderId} was rejected by human authorizer (${authorizerDid}).`,
        timestamp: now,
      };
    }

    if (decision !== "approved") {
      throw new Error(
        `Invalid decision '${decision}'. Order execution requires explicit 'approved' decision.`,
      );
    }

    // #2389: an approved draft is placed through the real broker
    // client and the record takes the client's outcome — `executed`
    // is persisted only when the client returns broker-confirmed
    // success carrying a reference from an actual placement response.
    // This method used to invent an et_ref_ reference, derive a price
    // from the preview estimate, and stamp the record executed with
    // zero broker calls; that fabrication is what filled the
    // autopilot feed with executions no broker performed. On any
    // non-executed client result the draft is left untouched (still
    // "previewed"), so the approval can be retried once the broker
    // path works — the same posture the broker-orders route takes.
    const strategyOrder = parseStrategyOrder(record.previewNotes);
    const result = await this.client.placeOrder({
      orderId,
      symbol,
      action,
      quantity,
      orderType: record.orderType,
      limitPrice:
        record.orderType === "LIMIT" || record.orderType === "STOP_LIMIT"
          ? record.price
          : undefined,
      // Issue #4659 (matrix gap 7): the trigger the draft carries (#4654) rides
      // the place body, so an approved stop order states its price instead of
      // depending on the preview session alone.
      stopPrice: (record as { stopPrice?: number }).stopPrice,
      previewId:
        record.orderRef && String(record.orderRef).trim() !== ""
          ? String(record.orderRef).trim()
          : undefined,
      optionLegs:
        strategyOrder.optionLegs.length > 0 ? (strategyOrder.optionLegs as any) : undefined,
      strategyNetDebit: strategyOrder.strategyNetDebit ?? undefined,
      userLogin: authorizerDid,
    });

    if (
      result.success &&
      trades &&
      (result.status === "executed" || result.status === "submitted")
    ) {
      await trades.update(orderId, {
        status: result.status,
        orderRef: result.brokerOrderRef || result.executionId,
        authorizerDid,
        updatedAt: now,
      });
    }

    if (
      bracketDraft &&
      result.success &&
      (result.status === "executed" || result.status === "submitted")
    ) {
      const exits = await this.client.placeBracketExits({
        orderId,
        symbol,
        entryAction: action,
        quantity,
        takeProfitLimitPrice: bracketDraft.takeProfit?.limitPrice,
        stopLossStopPrice: bracketDraft.stopLoss?.stopPrice,
        userLogin: authorizerDid,
      });
      const exitNotes: string[] = [];
      if (exits.takeProfitResult) {
        exitNotes.push(
          exits.takeProfitResult.success
            ? `TP exit placed (${exits.takeProfitResult.brokerOrderRef || exits.takeProfitResult.executionId || "ok"})`
            : `TP exit failed (${exits.takeProfitResult.message})`,
        );
      }
      if (exits.stopLossResult) {
        exitNotes.push(
          exits.stopLossResult.success
            ? `SL exit placed (${exits.stopLossResult.brokerOrderRef || exits.stopLossResult.executionId || "ok"})`
            : `SL exit failed (${exits.stopLossResult.message})`,
        );
      }
      if (exitNotes.length > 0) {
        return {
          ...result,
          message: `${result.message} Bracket exits: ${exitNotes.join("; ")}.`,
        };
      }
    }

    return result;
  }

  /**
   * Issue #5001 (matrix gap 16) — E*TRADE's change order.
   *
   * The broker's model is a two-step replace: a change PREVIEW, then a change
   * PLACE that carries the preview id. The broker cancels the original and
   * assigns a NEW order id, so the receipt names the new id and says so — it
   * never pretends the same order changed in place.
   *
   * The order is read first: a status that is no longer open is refused by
   * name, and the registry's replace gate runs before any broker call.
   */
  async replaceOrderRemote(params: ReplaceOrderParams): Promise<BrokerReplaceOrderResult> {
    const orderId = String(params?.orderId ?? "").trim();
    if (!orderId) {
      return {
        success: false,
        orderId: "",
        message: "A replace needs the order id. Nothing was replaced.",
      };
    }

    const current: any = await this.client.fetchOrderDetails(undefined, orderId).catch(() => null);
    if (!current) {
      const lastError =
        typeof this.client.getLastError === "function" ? this.client.getLastError() : undefined;
      return {
        success: false,
        orderId,
        message: `${lastError ?? `E*TRADE did not return order ${orderId}.`} Nothing was replaced.`,
      };
    }
    const status = String(current.status ?? "").toUpperCase();
    if (status !== "OPEN" && status !== "INDIVIDUAL_FILLS") {
      return {
        success: false,
        orderId,
        status,
        message: `E*TRADE order ${orderId} is '${status}', so it can no longer be replaced. Nothing was replaced.`,
      };
    }
    // E*TRADE has no native compound parent (brackets are emulated; gap 13), so
    // the gate runs on 'simple' — kept here anyway so the rule has one home.
    const verdict = validateReplaceOrder({ broker: "etrade", orderClass: "simple" });
    if (!verdict.ok) {
      return {
        success: false,
        orderId,
        code: verdict.code,
        message: `${verdict.message} Nothing was replaced.`,
      };
    }

    // A change order states the WHOLE order, so unstated fields keep the values
    // the broker already has.
    const priceType = String(current.priceType ?? "MARKET").toUpperCase();
    const isLimit = priceType === "LIMIT" || priceType === "STOP_LIMIT";
    const isStop = priceType === "STOP" || priceType === "STOP_LIMIT";
    const quantity =
      Number.isFinite(params.quantity) && Number(params.quantity) > 0
        ? Number(params.quantity)
        : Number(current.quantity);
    const limitPrice = Number.isFinite(params.limitPrice)
      ? Number(params.limitPrice)
      : isLimit && Number(current.limitPrice) > 0
        ? Number(current.limitPrice)
        : undefined;
    const stopPrice = Number.isFinite(params.stopPrice) ? Number(params.stopPrice) : undefined;
    if (isStop && !(Number(stopPrice) > 0)) {
      return {
        success: false,
        orderId,
        message: `E*TRADE order ${orderId} is a ${priceType} order and its trigger is not readable here; state stopPrice. Nothing was replaced.`,
      };
    }
    if (isLimit && !(Number(limitPrice) > 0)) {
      return {
        success: false,
        orderId,
        message: `E*TRADE order ${orderId} is a ${priceType} order and its limit price is not readable here; state limitPrice. Nothing was replaced.`,
      };
    }
    const orderTerm = etradeOrderTerm(params.timeInForce);
    const change = {
      orderId,
      symbol: String(current.symbol ?? "").toUpperCase(),
      action: String(current.orderAction ?? "BUY"),
      quantity,
      orderType: priceType,
      ...(limitPrice !== undefined ? { limitPrice } : {}),
      ...(stopPrice !== undefined ? { stopPrice } : {}),
      ...(orderTerm !== undefined ? { orderTerm } : {}),
    };

    const preview = await this.client.changeOrderPreview(undefined, change).catch(() => null);
    const previewId =
      preview?.PreviewOrderResponse?.PreviewIds?.previewId ??
      preview?.PreviewOrderResponse?.PreviewIds?.[0]?.previewId ??
      preview?.PreviewIds?.previewId;
    const previewError =
      preview?.Error?.message ??
      preview?.PreviewOrderResponse?.messageList?.Message?.[0]?.description;
    if (!previewId) {
      return {
        success: false,
        orderId,
        message: `E*TRADE did not preview the change: ${String(previewError ?? "no preview id returned")}. Nothing was replaced.`,
      };
    }

    const placed = await this.client
      .changeOrderPlace(undefined, { ...change, previewId })
      .catch(() => null);
    const newOrderId =
      placed?.PlaceOrderResponse?.OrderIds?.[0]?.orderId ??
      placed?.PlaceOrderResponse?.OrderIds?.orderId ??
      placed?.PlaceOrderResponse?.orderId;
    const placeError =
      placed?.Error?.message ?? placed?.PlaceOrderResponse?.messageList?.Message?.[0]?.description;
    if (!newOrderId) {
      return {
        success: false,
        orderId,
        message: `E*TRADE did not place the change: ${String(placeError ?? "no order id returned")}. Nothing was replaced.`,
      };
    }
    return {
      success: true,
      orderId: String(newOrderId),
      status: "replaced",
      message: `E*TRADE order ${orderId} was replaced by order ${String(newOrderId)}; the broker cancelled the original.`,
    };
  }

  /**
   * Issue #3390: cancel through the client the other order calls already use.
   * The broker's result is returned as-is — no invented success.
   */
  async cancelOrderRemote(
    orderId: string | number,
    accountKey?: string,
  ): Promise<BrokerCancelOrderResult> {
    return this.client.cancelOrder(accountKey, orderId);
  }

  async placeOrderRemote(params: any): Promise<ETradeOrderExecutionResult> {
    // Issue #4671 (matrix gap 17): an auction time-in-force (MOO/MOC/LOO/LOC) is
    // a capability this broker does not declare, so it is refused BY NAME here —
    // the last stop before the wire — instead of mapping to no orderTerm and
    // placing a day order that only looked session-timed.
    const auctionRefusal = auctionOrderRefusal(
      params?.orderType,
      params?.timeInForce,
      (params?.optionLegs?.length ?? 0) > 0,
    );
    if (auctionRefusal) {
      return {
        success: false,
        orderId: params?.orderId,
        executionId: "",
        brokerOrderRef: "",
        authorizerDid: getUserDid(params?.userLogin),
        status: "failed",
        symbol: String(params?.symbol ?? "").toUpperCase(),
        action: params?.action,
        quantity: params?.quantity,
        executionPrice: 0,
        totalSettled: 0,
        message: auctionRefusal,
        timestamp: new Date().toISOString(),
      } as ETradeOrderExecutionResult;
    }
    // Issue #4656 (matrix gap 5): map the approved time-in-force onto the broker's
    // own orderTerm. The route has already refused a value this broker cannot
    // carry, so this is the last, cheapest place to keep the wire honest.
    const auctionPriceType = etradeAuctionPriceType(params?.orderType, params?.timeInForce);
    return this.client.placeOrder({
      ...params,
      ...(auctionPriceType ? { orderType: auctionPriceType } : {}),
      orderTerm: etradeOrderTerm(params.timeInForce),
    });
  }
}

/**
 * Issue #4957 (matrix gap 17): E*TRADE expresses auction participation as a
 * PRICE TYPE, not an order term — `MARKET_ON_OPEN`, `MARKET_ON_CLOSE`,
 * `LIMIT_ON_OPEN` and `LIMIT_ON_CLOSE` are documented values of the order's
 * `priceType` (E*TRADE Order API, place/preview order). The pair (order type,
 * time-in-force) therefore maps onto exactly one of them; nothing new is sent.
 *
 * Returns null when the request is not an auction order at all. The registry's
 * `session_timed` entry remains the capability declaration this mapping backs.
 */
export type ETradeAuctionPriceType =
  "MARKET_ON_OPEN" | "MARKET_ON_CLOSE" | "LIMIT_ON_OPEN" | "LIMIT_ON_CLOSE";

/** The four documented price types, indexed by the pair that selects them. */
const AUCTION_PRICE_TYPES: Record<
  "market" | "limit",
  Record<"opg" | "cls", ETradeAuctionPriceType>
> = {
  market: { opg: "MARKET_ON_OPEN", cls: "MARKET_ON_CLOSE" },
  limit: { opg: "LIMIT_ON_OPEN", cls: "LIMIT_ON_CLOSE" },
};

export function etradeAuctionPriceType(
  orderType: string | undefined,
  timeInForce: NormalizedTimeInForce | undefined,
): ETradeAuctionPriceType | null {
  if (!isAuctionTimeInForce(timeInForce)) return null;
  const base = String(orderType ?? "MARKET")
    .trim()
    .toLowerCase();
  if (base !== "market" && base !== "limit") {
    // A stop cannot participate in an auction: E*TRADE documents no such price type.
    return null;
  }
  return AUCTION_PRICE_TYPES[base][timeInForce];
}

/**
 * The named refusal for an auction request this broker cannot express, or null
 * when it can. Refusing here keeps "no silent downgrade": an auction order never
 * lands as a plain day order that only looked session-timed.
 */
export function auctionOrderRefusal(
  orderType: string | undefined,
  timeInForce: NormalizedTimeInForce | undefined,
  hasOptionLegs: boolean,
): string | null {
  if (!isAuctionTimeInForce(timeInForce)) return null;
  const priceType = etradeAuctionPriceType(orderType, timeInForce);
  if (!priceType) {
    return `E*TRADE has no auction price type for a ${String(orderType ?? "MARKET").toUpperCase()} order — only MARKET and LIMIT participate in the opening or closing auction. Nothing was sent.`;
  }
  if (hasOptionLegs) {
    return "E*TRADE's auction price types are documented for equity orders; an option order cannot state one here. Nothing was sent.";
  }
  return null;
}

/**
 * Issue #4656 (matrix gap 5): the canonical time-in-force → this broker's orderTerm.
 * The client's type has three values; `fok` has none, so it maps to undefined
 * and the caller's pre-#4656 default (GOOD_FOR_DAY) is never reached for it
 * because the route refuses FOK against the capability matrix first.
 */
export function etradeOrderTerm(
  timeInForce: NormalizedTimeInForce | undefined,
): "GOOD_FOR_DAY" | "GOOD_UNTIL_CANCEL" | "IMMEDIATE_OR_CANCEL" | undefined {
  switch (timeInForce) {
    case "gtc":
      return "GOOD_UNTIL_CANCEL";
    case "ioc":
      return "IMMEDIATE_OR_CANCEL";
    case "day":
      return "GOOD_FOR_DAY";
    // Issue #4671: E*TRADE declares no auction term, so the auction values have
    // none. `auctionTimeInForceRefusal` stops such a request before this
    // mapping, so this branch is the defensive half of that refusal.
    case "opg":
    case "cls":
      return undefined;
    default:
      return undefined;
  }
}
