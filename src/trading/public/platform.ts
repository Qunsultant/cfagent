/**
 * Issue #3990 Slice C — Public.com trading platform.
 *
 * The broker half of the Public integration: quotes and chains ride
 * the DATA adapter (createPublicDataProviderFromEnv — one quote
 * mapping, not two), orders ride the TRADING client
 * (PublicTradingMcpClient). The platform is the neutral seam the
 * broker routes, the draft ledger, and (Slice D) the copilot call.
 *
 * Public has NO paper trading mode (official docs, verified twice):
 * a tenant in TEST mode gets reads + preview only. Placement in
 * TEST is refused with FAILURE_PUBLIC_NO_PAPER_MODE before any MCP
 * call — the refusal is the honest interpretation of the mode
 * default staying paper, and it is enforced HERE, at the placement
 * seam, not in a comment. Live (PROD) placement is an explicit act
 * by the caller, never a default: this constructor defaults to
 * TEST when no environment is passed, exactly as the neutral
 * routes' requestedEnv resolves it.
 *
 * Placement is async on Public's side: place_order returns an
 * order ID (acceptance receipt, NOT a fill). The execution result
 * says so in its message, and callers poll get_order for the fill.
 * No idempotency key exists on the MCP surface, so a failed place
 * is never retried by this platform.
 */

import type { Env, ReplaceOrderParams, BrokerReplaceOrderResult } from "../../types";
import type { DatabaseORM } from "../../orm";
import { BROKER_CATALOG, type TradingEnvironment, type TradingType } from "../brokerCatalog";
import type { TradingMode } from "../../config/modeSwitch";
import type {
  ITradingPlatform,
  OrderPreviewParams,
  PlaceOrderParams,
  ExpectedTradeTerms,
  OptionRequestBudget,
} from "../interfaces";
import type {
  BrokerAccount,
  BrokerActivity,
  BrokerCancelOrderResult,
  BrokerOrderDraft,
  BrokerOrderExecutionResult,
  BrokerPosition,
  BrokerPositionLot,
  BrokerQuote,
  BrokerRemoteOrder,
  BrokerStatus,
  BrokerTransactionDetails,
  BrokerOptionChain,
  BrokerOptionExpireDate,
} from "../../types";
import type { DataProvider } from "@supra/tap";
import { createPublicDataProviderFromEnv } from "@supra/tap";
import { PublicTradingMcpClient } from "../../mcps/public/publicTradingMcp";
import {
  parsePublicAccounts,
  parsePublicActivity,
  parsePublicOrders,
  parsePublicPositions,
  parsePublicTaxLots,
  publicCancelReceipt,
  publicDraftFromPreflight,
  publicAuctionOrderType,
  publicMultilegArgs,
  publicReplaceArgs,
  publicNoPaperModeOutcomeExists,
  publicNoPaperModeRefusal,
  publicPlacedExecution,
  publicRefusedExecution,
  publicSingleLegArgs,
} from "../../services/publicTrading";
import { getPublicAccessToken, getPublicCredentialSource } from "@supra/sec/identity/publicOAuth";
import { AGENT_DIDS, createDidAttestationSync, getUserDid } from "../../agents/did";
import { decodeOrderPriceSource, encodeOrderPriceSource } from "../quotePolicies";
import { computeBracketExits } from "../bracketPercent";
import { publicActivityPageSize } from "../../config/publicData";
import { NeutralMarketScreener } from "../neutralMarketScreener";
import { transactionDetailsFromActivity } from "../activityDetail";
import { platformQuoteSource } from "../stockQuoteSource";
import type { StockScreenerFilter, StockScreenResult } from "../../types";

export interface PublicPlatformDeps {
  accessTokenProvider?: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
  /** Injected for tests; production builds the data adapter from env. */
  dataProvider?: DataProvider;
  sleep?: (ms: number) => Promise<void>;
}

export class PublicTradingPlatform implements ITradingPlatform {
  readonly platformId = "public" as const;
  readonly name = "Public.com";
  private readonly env: Env;
  private readonly orm: DatabaseORM | undefined;
  private readonly userLogin: string;
  private readonly overrideEnv?: TradingMode;
  private readonly trading: PublicTradingMcpClient;
  private readonly tokenProvider: () => Promise<string | null>;
  private dataProvider: DataProvider;
  private lastError: string | undefined;

  constructor(
    env: Env,
    orm: DatabaseORM | undefined,
    userLogin: string,
    overrideEnv?: TradingMode,
    deps?: PublicPlatformDeps,
  ) {
    if (!userLogin) {
      throw new Error(
        "PublicTradingPlatform requires an explicit userLogin (issue #1185: no default identity).",
      );
    }
    this.env = env;
    this.orm = orm;
    this.userLogin = userLogin;
    this.overrideEnv = overrideEnv;
    this.tokenProvider =
      deps?.accessTokenProvider ?? (() => getPublicAccessToken(env, userLogin, deps?.fetchImpl));
    this.trading = new PublicTradingMcpClient({
      accessTokenProvider: this.tokenProvider,
      fetchImpl: deps?.fetchImpl,
      sleep: deps?.sleep,
    });
    this.dataProvider =
      deps?.dataProvider ??
      createPublicDataProviderFromEnv(env, userLogin, { fetchImpl: deps?.fetchImpl });
  }

  /** The canonical mode; absent means paper. */
  private environment(): TradingEnvironment {
    return this.overrideEnv ?? "paper";
  }

  private tradingType(): TradingType {
    return this.environment();
  }

  /**
   * Issue #4048: the deployment credential (PUBLIC_API_KEY) is a READ
   * credential, shared by every tenant on the deployment. Every mutating
   * call refuses it HERE, at the platform seam both the copilot tools and
   * the neutral broker routes resolve through — otherwise a tenant who
   * never connected a token would preview, place and cancel live orders
   * on the operator's account.
   */
  private async refuseDeploymentCredential(): Promise<void> {
    if ((await getPublicCredentialSource(this.env, this.userLogin)) === "deployment") {
      throw new Error(
        "PUBLIC_DEPLOYMENT_CREDENTIAL_READ_ONLY: the deployment PUBLIC_API_KEY serves reads only and is shared by every tenant on this deployment; paste your own Public token in Settings to preview, place or cancel orders.",
      );
    }
  }

  /**
   * The TEST-mode refusal for a mutating call, or null in PROD. One check for
   * every mutating entry point (issue #4650): placement AND cancellation read
   * the same catalogued outcome, so a cancel can never reach the live MCP tool
   * while the stored mode says paper.
   */
  private noPaperModeRefusalCode(): { code: string; message: string } | null {
    if (this.environment() !== "paper") return null;
    if (!publicNoPaperModeOutcomeExists()) {
      throw new Error(
        "FAILURE_PUBLIC_NO_PAPER_MODE is missing from the outcome catalog; refusing to proceed rather than silently calling the broker.",
      );
    }
    return publicNoPaperModeRefusal();
  }

  /** Refuse a TEST-mode placement with the named outcome, before any MCP call. Returns the refusal or null. */
  private noPaperModeRefusal(params: {
    orderId: string;
    symbol: string;
    action: string;
    quantity: number;
    authorizerDid: string;
  }): BrokerOrderExecutionResult | null {
    const refusal = this.noPaperModeRefusalCode();
    if (!refusal) return null;
    return publicRefusedExecution({ ...params, code: refusal.code, message: refusal.message });
  }

  /**
   * Issue #4650 (matrix gap 2): the cancel counterpart of the placement
   * refusal. A TEST-mode cancel never reaches Public's live `cancel_order`
   * tool — it would cancel a real PROD-placed order — and the receipt says so
   * instead of reporting a cancellation.
   */
  private cancelNoPaperModeRefusal(orderId: string): BrokerCancelOrderResult | null {
    const refusal = this.noPaperModeRefusalCode();
    if (!refusal) return null;
    return {
      success: false,
      orderId,
      message: `${refusal.code}: ${refusal.message}`,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Issue #4656 (matrix gap 5): Public's hosted MCP schema has no verified
   * time-in-force argument (matrix §2.2 marks Public ❓). A request for anything
   * but the broker default is refused by name — never silently placed as a day
   * order, which is what the pre-#4656 seam did by sending nothing at all.
   */
  // Issue #4958 (matrix gap 17, Public): an auction term (opg/cls) has nothing to ride
  // either — the same missing field, so the same named refusal. The live schema check
  // that could lift it is gap 14 (#4668); until then the decision is unsupported.
  private refuseUnverifiedTimeInForce(timeInForce: string | undefined): void {
    if (timeInForce === undefined || timeInForce === "day") return;
    // Issue #4958 (matrix gap 17): `cls` IS expressible — Public documents the
    // on-close order types (MARKET_ON_CLOSE / LIMIT_ON_CLOSE) — so it is carried
    // to the broker's own enum instead of being refused.
    if (timeInForce === "cls") return;
    if (timeInForce === "opg") {
      throw new Error(
        `PUBLIC_AUCTION_ON_OPEN_UNSUPPORTED: Public.com documents the on-close order types (MARKET_ON_CLOSE, LIMIT_ON_CLOSE) and no on-open type, so an OPG (MOO/LOO) order cannot be placed. Choose "At the close" or a plain day order; nothing was sent.`,
      );
    }
    // Issue #4668 (matrix gap 14): live tools/list on the hosted MCP server verified
    // `time_in_force` on both `preflight_order` and `place_order`. GTD requires
    // `expiration_time` which this path does not carry yet.
    if (timeInForce === "gtc" || timeInForce === "ioc" || timeInForce === "fok") return;
    throw new Error(
      `PUBLIC_TIME_IN_FORCE_UNVERIFIED: Public.com ${String(timeInForce).toUpperCase()} requires an expiration_time or unverified term this path does not carry. Choose DAY, GTC, IOC, or FOK; nothing was sent.`,
    );
  }

  async getStatus(): Promise<BrokerStatus> {
    const token = await this.tokenProvider().catch(() => null);
    const configured = Boolean(token);
    const tradingType = this.tradingType();
    const vocabulary = BROKER_CATALOG.public.statusVocabulary;
    return {
      broker: "public",
      name: this.name,
      configured,
      mode: vocabulary.mode[tradingType],
      protocol: vocabulary.protocol,
      environment: vocabulary.environment[tradingType],
      activeEnvironment: this.environment(),
      apiUrl: "https://mcp.public.com/mcp",
      mcpServerUrl: "https://mcp.public.com/mcp",
      hasApiKey: configured,
      oauthAuthenticated: configured,
      capabilities: [
        "US Equity & ETF Trading",
        "Options Trading (single-leg and multi-leg)",
        "Native Bracket Orders (TP/SL at the broker)",
        "Market Data via hosted MCP",
      ],
    };
  }

  async getQuote(symbol: string): Promise<BrokerQuote> {
    const envelope = await this.dataProvider.getQuote!(symbol);
    const result = envelope.result as {
      symbol?: string;
      companyName?: string;
      lastPrice?: number;
      price?: number;
      change?: number;
      changePercent?: number;
      bid?: number;
      ask?: number;
      volume?: number;
      open?: number;
      high?: number;
      low?: number;
      previousClose?: number;
      timestamp?: string;
    };
    const lastPrice = result.lastPrice ?? result.price ?? 0;
    return {
      symbol: result.symbol ?? symbol,
      companyName: result.companyName ?? result.symbol ?? symbol,
      lastPrice,
      price: result.price ?? lastPrice,
      change: result.change ?? 0,
      changePercent: result.changePercent ?? 0,
      bid: result.bid ?? 0,
      ask: result.ask ?? 0,
      volume: result.volume ?? 0,
      open: result.open ?? 0,
      high: result.high ?? 0,
      low: result.low ?? 0,
      previousClose: result.previousClose ?? 0,
      timestamp: result.timestamp ?? new Date().toISOString(),
    };
  }

  async getQuoteDetailed(
    symbol: string,
  ): Promise<{ quote: BrokerQuote | null; error: string | null }> {
    try {
      return { quote: await this.getQuote(symbol), error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = message;
      return { quote: null, error: message };
    }
  }

  getLastError(): string | undefined {
    return this.lastError;
  }

  async getAccounts(): Promise<BrokerAccount[]> {
    const text = await this.trading.callTradingTool("get_accounts", {});
    return parsePublicAccounts(this.trading.parseResult(text));
  }

  /**
   * Issue #3990 Slice D: screening is the platform's math on the
   * broker's own quotes (the same `NeutralMarketScreener` #3272
   * built), fed by Public's quotes — never another broker's. The
   * catalog declares marketScreening true for public now that this
   * method exists.
   */
  async screenMarkets(filter: StockScreenerFilter = {}): Promise<StockScreenResult> {
    return new NeutralMarketScreener({ quoteSource: platformQuoteSource(this) }).screenMarkets(
      filter,
    );
  }

  /**
   * The first account id this credential can see. The account-scoped
   * tools (get_portfolio, get_history, get_tax_lots*) declare
   * account_id as REQUIRED in the live schema, so every one of them is
   * fed from here rather than called bare (issue #4673 fixed the bare
   * get_portfolio call this method replaced).
   */
  private async resolveAccount(): Promise<{ account: BrokerAccount; accountId: string }> {
    const accounts = await this.getAccounts();
    const account = accounts[0];
    if (!account) {
      throw new Error(
        "no Public account was found for this token; connect Public in Settings first.",
      );
    }
    return { account, accountId: account.accountId };
  }

  async getPositions(): Promise<{ account: BrokerAccount; positions: BrokerPosition[] }> {
    const { account, accountId } = await this.resolveAccount();
    const portfolio = this.trading.parseResult(
      await this.trading.callTradingTool("get_portfolio", {
        accountId: { names: ["account_id", "accountId"], value: accountId },
      }),
    );
    const { positions, buyingPower } = parsePublicPositions(portfolio);
    if (buyingPower !== undefined) account.cashAvailableForInvestment = buyingPower;
    return { account, positions };
  }

  /**
   * Issue #4673 (matrix gap 19): the broker's own account activity
   * (get_history on the verified surface) — trades, money movements
   * (deposit / withdrawal / dividend) and position adjustments (split /
   * merger). The type word is carried verbatim; a caller's filter is an
   * exact match on that word, never a translated enum.
   */
  async getAccountActivity(activityType?: string): Promise<BrokerActivity[]> {
    const { accountId } = await this.resolveAccount();
    const text = await this.trading.callTradingTool("get_history", {
      accountId: { names: ["account_id", "accountId"], value: accountId },
      pageSize: { names: ["page_size", "pageSize"], value: publicActivityPageSize() },
    });
    const activities = parsePublicActivity(this.trading.parseResult(text));
    return activityType ? activities.filter((a) => a.activityType === activityType) : activities;
  }

  /**
   * Issue #7402 (S2): transaction detail. The verified tool surface
   * has no single-activity tool — the history rows ARE the detail —
   * so the detail is the matching history row, mapped the same way
   * the client maps its rows. A missing id is null (a genuine
   * not-found), never a synthesised row.
   */
  async getTransactionDetails(id: string): Promise<BrokerTransactionDetails | null> {
    const activities = await this.getAccountActivity();
    const found = activities.find((activity) => activity.activityId === id);
    return found ? transactionDetailsFromActivity(found) : null;
  }

  /**
   * Issue #4673 (matrix gap 19): one row per open tax lot, from
   * get_tax_lots_for_symbol. Public's position rows carry no numeric
   * position id, so the neutral positionId argument is the symbol — the
   * only identifier the broker's own lot tool accepts.
   */
  async getPositionLots(accountKey: string, positionId: string): Promise<BrokerPositionLot[]> {
    const symbol = String(positionId ?? "")
      .trim()
      .toUpperCase();
    if (!symbol) {
      throw new Error(
        "a Public tax-lot read needs the position's symbol (this broker's positions carry no numeric id).",
      );
    }
    const accountId = accountKey || (await this.resolveAccount()).accountId;
    const text = await this.trading.callTradingTool("get_tax_lots_for_symbol", {
      symbol: { names: ["symbol", "ticker"], value: symbol },
      accountId: { names: ["account_id", "accountId"], value: accountId },
    });
    return parsePublicTaxLots(this.trading.parseResult(text));
  }

  async previewOrder(params: OrderPreviewParams): Promise<BrokerOrderDraft> {
    await this.refuseDeploymentCredential();
    // Issue #4656 (matrix gap 5): the hosted MCP schema carries no verified
    // time-in-force field, so a requested TIF other than the broker default is
    // refused by name instead of previewed as if it would be honoured.
    this.refuseUnverifiedTimeInForce(params.timeInForce);
    const action = params.action ?? params.orderAction ?? "BUY";
    const userDid = getUserDid(params.sessionId || this.userLogin);
    const orderType = params.orderType ?? "MARKET";
    // Issue #3812: percent exits are converted here, against the SAME
    // entry price the draft is priced from (a user limit, or the live
    // quote). An absolute takeProfit/stopLoss wins when also present.
    const hasUserLimit = Number.isFinite(params.limitPrice) && Number(params.limitPrice) > 0;
    const entryPrice =
      (orderType === "LIMIT" || orderType === "STOP_LIMIT") && hasUserLimit
        ? Number(params.limitPrice)
        : (await this.getQuote(params.symbol)).lastPrice;
    const percentRequested =
      params.takeProfitPercent !== undefined || params.stopLossPercent !== undefined;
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
          entryPrice,
          takeProfitPercent: params.takeProfitPercent as number,
          stopLossPercent: params.stopLossPercent as number,
        })
      : null;
    const takeProfit = params.takeProfit ?? percentExits?.takeProfit;
    const stopLoss = params.stopLoss ?? percentExits?.stopLoss;
    const orderClass = params.orderClass || (takeProfit || stopLoss ? "bracket" : undefined);
    const isMultileg = (params.optionLegs?.length ?? 0) > 1;
    const tool = isMultileg ? "preflight_multileg_order" : "preflight_order";
    const args = isMultileg
      ? publicMultilegArgs({
          legs: params.optionLegs!,
          quantity: params.quantity,
          limitPrice: params.limitPrice,
        })
      : publicSingleLegArgs({
          symbol: params.symbol,
          assetClass: params.assetClass,
          action,
          quantity: params.quantity,
          // Issue #4958: `cls` rides as the broker's own on-close order type.
          orderType: publicAuctionOrderType(orderType, params.timeInForce) ?? orderType,
          limitPrice: params.limitPrice,
          stopPrice: params.stopPrice,
          timeInForce: params.timeInForce,
          orderClass,
          takeProfit,
          stopLoss,
        });
    const text = await this.trading.callTradingTool(tool, args);
    const payload = this.trading.parseResult(text);
    const draft = publicDraftFromPreflight(
      { ...params, orderType, orderClass, takeProfit, stopLoss },
      payload,
      {
        proposerDid: AGENT_DIDS.TRADING,
        authorizerDid: userDid,
        proofSignature: "",
      },
    );
    // A preflight that carries no price leaves the draft priced from
    // the entry price above, never zero.
    if (!draft.estimatedPrice) {
      draft.estimatedPrice = entryPrice;
      draft.estimatedTotal = Number((entryPrice * params.quantity).toFixed(2));
    }
    // The DID proof signs the preview's own terms (amount = the
    // preflight's estimated total), mirroring the Alpaca preview.
    const didProof = createDidAttestationSync({
      draftId: draft.orderId,
      action: params.assetClass === "options" ? "options" : "equity",
      amount: draft.estimatedTotal,
      currency: "USD",
      customer: `Public:${params.symbol}`,
      gateway: "public-mcp",
      proposerDid: AGENT_DIDS.TRADING,
      authorizerDid: userDid,
    });
    draft.proofSignature = didProof.signature;
    const priceSource = decodeOrderPriceSource(
      (params as { priceSourceJson?: unknown }).priceSourceJson,
    );
    draft.previewNotes = JSON.stringify({
      kind: "public-order-v1",
      orderClass: params.orderClass,
      takeProfit: params.takeProfit,
      stopLoss: params.stopLoss,
      priceSource,
    });
    if (this.orm?.trades) {
      try {
        await this.orm.trades.create({
          id: draft.orderId,
          sessionId: params.sessionId || this.userLogin,
          symbol: draft.symbol,
          action,
          orderType: draft.orderType,
          quantity: params.quantity,
          price: draft.estimatedPrice,
          totalValue: draft.estimatedTotal,
          status: "previewed",
          orderRef: draft.orderId,
          proposerDid: didProof.proposerDid,
          authorizerDid: userDid,
          proofSignature: didProof.signature,
          priceSourceJson: encodeOrderPriceSource(priceSource),
          previewNotes: draft.previewNotes,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      } catch {
        // A store failure must not fabricate an execution; the draft
        // still returns, and executeOrder will refuse an unknown id.
      }
    }
    return draft;
  }

  async executeOrder(
    orderId: string,
    authorizerDid: string,
    decision: "approved" | "rejected",
    expectedTerms?: ExpectedTradeTerms,
  ): Promise<BrokerOrderExecutionResult> {
    await this.refuseDeploymentCredential();
    const now = new Date().toISOString();
    const record = (await this.orm?.trades?.findById(orderId)) as
      | {
          symbol?: string;
          action?: string;
          quantity?: number;
          orderType?: string;
          price?: number;
          proofSignature?: string;
          status?: string;
          previewNotes?: string;
          priceSourceJson?: unknown;
        }
      | undefined;
    const symbol = record?.symbol ?? "";
    const action = record?.action ?? "BUY";
    const quantity = record?.quantity ?? 0;
    const proofSignature = record?.proofSignature ?? "";

    if (decision === "rejected") {
      if (record && this.orm?.trades) {
        await this.orm.trades.update(orderId, {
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
          proposerDid: AGENT_DIDS.TRADING,
          authorizerDid,
          signature: proofSignature,
        },
        message: `Public.com order ${orderId} rejected by human authorizer (${authorizerDid}).`,
        timestamp: now,
      };
    }

    if (!record) {
      return this.failedExecution(
        orderId,
        authorizerDid,
        symbol,
        action,
        quantity,
        proofSignature,
        now,
        `Public.com order draft '${orderId}' was not found. Nothing was executed; preview the order first.`,
      );
    }
    if (record.status !== "previewed") {
      return this.failedExecution(
        orderId,
        authorizerDid,
        symbol,
        action,
        quantity,
        proofSignature,
        now,
        `Public.com order draft '${orderId}' is '${record.status}', not 'previewed'. Only a previewed draft may execute.`,
      );
    }
    if (expectedTerms) {
      const mismatch =
        expectedTerms.symbol !== symbol ||
        expectedTerms.action !== action ||
        expectedTerms.quantity !== quantity;
      if (mismatch) {
        return this.failedExecution(
          orderId,
          authorizerDid,
          symbol,
          action,
          quantity,
          proofSignature,
          now,
          `Public.com order draft '${orderId}' terms changed after approval; refusing to execute under the old approval.`,
        );
      }
    }

    // The TEST-mode refusal happens before any MCP call, and the
    // draft stays previewed so the user can retry it in live mode.
    const refusal = this.noPaperModeRefusal({ orderId, symbol, action, quantity, authorizerDid });
    if (refusal) return refusal;

    let notes: Record<string, unknown> = {};
    try {
      notes = typeof record.previewNotes === "string" ? JSON.parse(record.previewNotes) : {};
    } catch {
      notes = {};
    }
    const priceSource = decodeOrderPriceSource(record.priceSourceJson);
    const execution = await this.placeOrderRemote({
      orderId,
      symbol,
      action: action as PlaceOrderParams["action"],
      quantity,
      // The DRAFT's terms, not a fresh market order: the approval
      // settled this preview (orderType + limit price from the row),
      // mirroring the Alpaca execute path.
      orderType: (record.orderType as PlaceOrderParams["orderType"]) ?? "MARKET",
      limitPrice: record.price,
      priceSource,
      userLogin: this.userLogin,
      // Issue #4654: the trigger price the draft carried, so a STOP /
      // STOP_LIMIT approval settles the price the user saw, not the quote.
      stopPrice: (record as { stopPrice?: number }).stopPrice,
      orderClass: (notes.orderClass as PlaceOrderParams["orderClass"]) ?? undefined,
      takeProfit: notes.takeProfit as PlaceOrderParams["takeProfit"],
      stopLoss: notes.stopLoss as PlaceOrderParams["stopLoss"],
    });
    if (this.orm?.trades && execution.success) {
      await this.orm.trades.update(orderId, {
        status: "submitted",
        authorizerDid,
        orderRef: execution.brokerOrderRef || orderId,
        updatedAt: now,
      });
    }
    return execution;
  }

  private failedExecution(
    orderId: string,
    authorizerDid: string,
    symbol: string,
    action: string,
    quantity: number,
    proofSignature: string,
    now: string,
    message: string,
  ): BrokerOrderExecutionResult {
    return {
      success: false,
      orderId,
      executionId: "",
      brokerOrderRef: "",
      authorizerDid,
      status: "failed",
      symbol,
      action,
      quantity,
      executionPrice: 0,
      totalSettled: 0,
      didAttestation: { proposerDid: AGENT_DIDS.TRADING, authorizerDid, signature: proofSignature },
      message,
      timestamp: now,
    };
  }

  async placeOrderRemote(params: PlaceOrderParams): Promise<BrokerOrderExecutionResult> {
    await this.refuseDeploymentCredential();
    // Issue #4656 (matrix gap 5): same refusal at the placement seam — a GTC or
    // IOC request must not be placed as a silent day order.
    try {
      this.refuseUnverifiedTimeInForce(params.timeInForce);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = message;
      return publicRefusedExecution({
        orderId: params.orderId,
        symbol: params.symbol,
        action: params.action,
        quantity: params.quantity,
        authorizerDid: getUserDid(this.userLogin),
        code: "FAILURE_BROKER_UNAVAILABLE",
        message,
      });
    }
    const refusal = this.noPaperModeRefusal({
      orderId: params.orderId,
      symbol: params.symbol,
      action: params.action,
      quantity: params.quantity,
      authorizerDid: getUserDid(this.userLogin),
    });
    if (refusal) return refusal;

    const auctionOrderType = publicAuctionOrderType(params.orderType, params.timeInForce);
    if (auctionOrderType === "LIMIT_ON_CLOSE" && !(Number(params.limitPrice) > 0)) {
      const message =
        "PUBLIC_AUCTION_MISSING_LIMIT: a LIMIT_ON_CLOSE order needs a positive limit price, and the request carried none. Nothing was sent.";
      this.lastError = message;
      return publicRefusedExecution({
        orderId: params.orderId,
        symbol: params.symbol,
        action: params.action,
        quantity: params.quantity,
        authorizerDid: getUserDid(this.userLogin),
        code: "FAILURE_BROKER_UNAVAILABLE",
        message,
      });
    }

    const isMultileg = (params.optionLegs?.length ?? 0) > 1;
    const tool = isMultileg ? "place_multileg_order" : "place_order";
    const args = isMultileg
      ? publicMultilegArgs({
          legs: params.optionLegs!,
          quantity: params.quantity,
          limitPrice: params.limitPrice,
        })
      : publicSingleLegArgs({
          symbol: params.symbol,
          assetClass: params.optionLegs?.[0]?.securityType === "OPTN" ? "options" : "equity",
          action: params.action,
          quantity: params.quantity,
          // Issue #4958: same derivation at the placement seam.
          orderType:
            publicAuctionOrderType(params.orderType, params.timeInForce) ?? params.orderType,
          limitPrice: params.limitPrice,
          // Issue #4654 (matrix gap 4): the stop price travels to the wire for
          // a stop type; it was accepted by the arg builder but never passed.
          stopPrice: params.stopPrice,
          timeInForce: params.timeInForce,
          orderClass: params.orderClass,
          takeProfit: params.takeProfit,
          stopLoss: params.stopLoss,
        });
    try {
      const text = await this.trading.callTradingTool(tool, args);
      return publicPlacedExecution({
        orderId: params.orderId,
        symbol: params.symbol,
        action: params.action,
        quantity: params.quantity,
        authorizerDid: getUserDid(this.userLogin),
        payload: this.trading.parseResult(text),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = message;
      return publicRefusedExecution({
        orderId: params.orderId,
        symbol: params.symbol,
        action: params.action,
        quantity: params.quantity,
        authorizerDid: getUserDid(this.userLogin),
        code: "FAILURE_BROKER_UNAVAILABLE",
        message: `Public.com placement failed: ${message}`,
      });
    }
  }

  async cancelOrderRemote(orderId: string | number): Promise<BrokerCancelOrderResult> {
    await this.refuseDeploymentCredential();
    const requestedOrderId = String(orderId);
    // Issue #4650 (matrix gap 2): the paper gate placement already had. A
    // TEST-mode cancel would reach Public's one live endpoint and cancel a
    // real order, so it is refused here, before any MCP call.
    const refusal = this.cancelNoPaperModeRefusal(requestedOrderId);
    if (refusal) return refusal;
    try {
      const text = await this.trading.callTradingTool("cancel_order", {
        order_id: { names: ["order_id", "orderId", "id"], value: requestedOrderId },
      });
      // Issue #4650: the broker's own answer decides the receipt — a refused
      // or unconfirmed cancel is reported as such, never as cancelled.
      return publicCancelReceipt({
        requestedOrderId,
        payload: this.trading.parseResult(text),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = message;
      return {
        success: false,
        orderId: requestedOrderId,
        message: `Public.com cancellation failed: ${message}`,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Issue #5002 (matrix gap 16) — Public's replace, through the tool its own
   * server exposes and our client already allow-lists: `cancel_and_replace_order`.
   *
   * The order is READ first, because Public's rules depend on what it is: a
   * bracket's ENTRY cannot be replaced (its exits would be orphaned), a bracket
   * LEG may change price only, and only an order still open is replaceable at
   * all. Placement is asynchronous on this broker, so the receipt says
   * "accepted" — never that the change has already happened.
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
    const paperRefusal = this.noPaperModeRefusalCode();
    if (paperRefusal) {
      return { success: false, orderId, code: paperRefusal.code, message: paperRefusal.message };
    }

    const changed =
      params.quantity !== undefined ||
      params.limitPrice !== undefined ||
      params.stopPrice !== undefined ||
      params.timeInForce !== undefined;
    if (!changed) {
      return {
        success: false,
        orderId,
        message:
          "A replace needs at least one change (quantity, limit price, stop price or time-in-force). Nothing was replaced.",
      };
    }

    let order: any = null;
    try {
      const text = await this.trading.callTradingTool("get_order", {
        order_id: { names: ["order_id", "orderId", "id"], value: orderId },
      });
      const parsed = this.trading.parseResult(text) as any;
      order = parsed?.order ?? parsed;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        orderId,
        message: `The order could not be read: ${message}. Nothing was replaced.`,
      };
    }
    if (!order) {
      return {
        success: false,
        orderId,
        message: `Public.com did not return order ${orderId}. Nothing was replaced.`,
      };
    }

    const status = String(order.status ?? "").toUpperCase();
    const openStatuses = new Set(["NEW", "PARTIALLY_FILLED", "PENDING_REPLACE"]);
    if (!openStatuses.has(status)) {
      return {
        success: false,
        orderId,
        status,
        message: `Public.com order ${orderId} is '${status}', so it can no longer be replaced. Nothing was replaced.`,
      };
    }
    const bracketId = order.bracketId ?? order.bracket_id;
    if (bracketId !== undefined && bracketId !== null && String(bracketId) === orderId) {
      return {
        success: false,
        orderId,
        code: "replace_parent_unsupported",
        message:
          "replace_parent_unsupported: this order is a bracket ENTRY. Public.com cannot replace an entry without orphaning its exits — cancel the bracket and place a fresh one. Nothing was replaced.",
      };
    }
    if (
      bracketId !== undefined &&
      bracketId !== null &&
      String(bracketId) !== orderId &&
      params.quantity !== undefined
    ) {
      return {
        success: false,
        orderId,
        code: "replace_parent_unsupported",
        message:
          "A bracket leg may change its price only; quantity changes belong to the entry. Nothing was replaced.",
      };
    }

    try {
      const text = await this.trading.callTradingTool(
        "cancel_and_replace_order",
        publicReplaceArgs({
          orderId,
          requestId: crypto.randomUUID(),
          orderType: String(order.orderType ?? order.type ?? "MARKET").toUpperCase(),
          timeInForce: params.timeInForce,
          quantity: params.quantity,
          limitPrice: params.limitPrice,
          stopPrice: params.stopPrice,
        }),
      );
      const payload = this.trading.parseResult(text) as any;
      const errorMessage = payload?.error ?? payload?.message ?? payload?.detail;
      const acceptedId =
        payload?.orderId ?? payload?.order_id ?? payload?.requestId ?? payload?.request_id;
      if (errorMessage && !acceptedId) {
        return {
          success: false,
          orderId,
          message: `Public.com did not accept the replacement: ${String(errorMessage)}`,
        };
      }
      return {
        success: true,
        orderId: String(acceptedId ?? orderId),
        status: "replace_accepted",
        message:
          "Public.com accepted the replacement; it is applied asynchronously, so confirm it with the order read before telling anyone the order has changed.",
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = message;
      return { success: false, orderId, message: `Public.com replacement failed: ${message}` };
    }
  }

  async getOrderHistory(status: "open" | "closed" | "all"): Promise<BrokerRemoteOrder[]> {
    const text = await this.trading.callTradingTool("get_orders", {});
    const orders = parsePublicOrders(this.trading.parseResult(text));
    if (status === "all") return orders;
    if (status === "open") return orders.filter((o) => o.status === "OPEN");
    return orders.filter((o) => o.status !== "OPEN");
  }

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
    requestBudget?: OptionRequestBudget,
  ): Promise<BrokerOptionChain | null> {
    const envelope = await this.dataProvider.getOptionsChain!(
      {
        symbol: params.symbol,
        expiryYear: params.expiryYear,
        expiryMonth: params.expiryMonth,
        expiryDay: params.expiryDay,
        strikePrice: params.strikePrice,
        noOfStrikes: params.noOfStrikes,
        includeWeekly: params.includeWeekly,
        chainType: params.chainType,
      },
      undefined,
      requestBudget,
    );
    return envelope.result as BrokerOptionChain;
  }

  async getOptionExpireDates(
    symbol: string,
    expiryType?: string,
    requestBudget?: OptionRequestBudget,
  ): Promise<BrokerOptionExpireDate[]> {
    const envelope = await this.dataProvider.getOptionExpiryDates!(
      symbol,
      undefined,
      requestBudget,
    );
    return envelope.result as BrokerOptionExpireDate[];
  }
}
