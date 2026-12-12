/**
 * Issue #2853 (programme #3216, gap G2): broker-neutral account and position reads.
 *
 * The panel contract (`src/trading/brokerPanels.ts`) says which surfaces a
 * broker may render. A surface is only useful with data behind it, and until
 * this slice the only reads were `/etrade/*`: an Alpaca panel had a contract
 * and nothing to put in it.
 *
 *   GET /broker/accounts
 *   GET /broker/positions
 *   GET /broker/status
 *   GET /broker/quote?symbol=…
 *   GET /broker/orders/history?status=open|closed|all (#3359)
 *   GET /broker/activities?type=… (#3359)
 *   GET /broker/watchlists (#3434)
 *   GET /broker/alerts (#3937)
 *
 * Same shape as the options reads (#3233): the SELECTED broker serves the
 * call, the persisted trading environment is echoed, and a capability the
 * broker does not implement is a coded 501 naming that broker — never an
 * empty list, never another broker's data.
 *
 * Gated by the `broker_panel_contract` flag (#2853): OFF wins, absent
 * inherits its parent (`options_screener`), resolved by the flag adapters.
 * A disabled surface answers `FEATURE_DISABLED` rather than silently
 * rendering an empty panel.
 */
import type { Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import { TradingPlatformRegistry, brokerSupports } from "../../../trading";
import { resolveTenantBroker } from "../../../services/tenantProviders";
import { isFeatureEnabled } from "../../../config/featureFlags";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  readBrokerEnvironmentStored,
  resolveBrokerEnvironmentFromSettings,
} from "./brokerEnvironment";
import type { SettingsReader } from "../../../data/settingsReadPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "../../../security/executionContext";

/** The flag that owns this surface (#2853). */
export const BROKER_PANEL_CONTRACT_FLAG = "broker_panel_contract";

export interface BrokerReadsRouteDeps {
  env: Env;
  getOrm: () => DatabaseORM | undefined;
  readSettingRaw: (key: string) => string | null | undefined;
  /** #7577 (f) — the D1 reader for the broker-environment key, supplied by the host. */
  readSettingRawD1?: SettingsReader;
}

const UNSUPPORTED_CODE = "provider_unsupported";
const NOT_IMPLEMENTED_CODE = "BROKER_CAPABILITY_NOT_IMPLEMENTED";
const ACCOUNTS_FAILED_CODE = "BROKER_ACCOUNTS_FAILED";
const POSITIONS_FAILED_CODE = "BROKER_POSITIONS_FAILED";
const STATUS_FAILED_CODE = "BROKER_STATUS_FAILED";
const QUOTE_FAILED_CODE = "BROKER_QUOTE_FAILED";
const HISTORY_FAILED_CODE = "BROKER_ORDER_HISTORY_FAILED";
const ACTIVITY_FAILED_CODE = "BROKER_ACTIVITY_FAILED";
const WATCHLISTS_FAILED_CODE = "BROKER_WATCHLISTS_FAILED";
const ALERTS_FAILED_CODE = "BROKER_ALERTS_FAILED";
const FEATURE_DISABLED_CODE = "FEATURE_DISABLED";

/**
 * Issue #7402 (S2): the coded 501s are shared with the write seam
 * (`brokerWrites.ts`) — one refusal vocabulary for reads and writes,
 * naming the selected broker in both.
 */
export function unsupportedResponse(broker: string, capability: string): Response {
  return Response.json(
    {
      code: UNSUPPORTED_CODE,
      broker,
      message: `${capability} are not available for the selected broker (${broker}); no other broker's data is used in its place.`,
      retryable: false,
    },
    { status: 501 },
  );
}

/**
 * Issue #3937: a capability the catalog declares but the platform does not
 * implement is a DISTINCT 501 from provider_unsupported. The two are
 * different facts — "declared but unimplemented" is a bug to fix, "genuinely
 * unsupported" is a contract decision — and the panel, the operator, and
 * the issue tracker must be able to tell them apart.
 */
export function notImplementedResponse(broker: string, capability: string): Response {
  return Response.json(
    {
      code: NOT_IMPLEMENTED_CODE,
      broker,
      message: `${capability} are declared for the selected broker (${broker}) but the platform does not implement them yet; no other broker's data is used in its place.`,
      retryable: false,
    },
    { status: 501 },
  );
}

/**
 * Issue #3866 — a failed account or position read is a coded failure, like the
 * three reads beside it. These two used to escape as a raw 500 carrying a
 * Worker stack trace, so the panel could show only "the broker read did not
 * succeed" with no code, no broker, and no reason.
 */
/**
 * Issue #3866: reasons already end with a full stop when they come from the
 * adapter, so appending another produced the `..` visible in every panel
 * message. One helper, used by all five reads.
 */
export function sentence(reason: string): string {
  return reason.replace(/\.+$/, "");
}

function readFailedResponse(code: string, broker: string, what: string, reason: string): Response {
  return Response.json(
    {
      code,
      broker,
      message: `The selected broker (${broker}) could not read ${what}: ${sentence(reason)}.`,
      retryable: true,
    },
    { status: 502 },
  );
}

function featureDisabledResponse(): Response {
  return Response.json(
    {
      code: FEATURE_DISABLED_CODE,
      feature: BROKER_PANEL_CONTRACT_FLAG,
      message: "Broker panels are disabled by feature flag. No panel is rendered and no broker data is served.",
      retryable: false,
    },
    { status: 503 },
  );
}

export async function handleBrokerReadsRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: BrokerReadsRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  const wantsAccounts = path.endsWith("/broker/accounts");
  const wantsPositions = path.endsWith("/broker/positions");
  const wantsStatus = path.endsWith("/broker/status");
  const wantsQuote = path.endsWith("/broker/quote");
  // Issue #3359: account history. `/broker/orders` is the stored-draft route
  // (brokerOrders.ts); these two are reads of the BROKER's own records and are
  // deliberately distinct paths so a draft can never be mistaken for an order
  // at the venue.
  const wantsOrderHistory = path.endsWith("/broker/orders/history");
  const wantsActivity = path.endsWith("/broker/activities");
  // Issue #3434: the broker's own saved lists. Declared per broker, like every
  // other read, so a broker without them answers by name instead of an empty table.
  const wantsWatchlists = path.endsWith("/broker/watchlists");
  // Issue #3937: the broker's own alerts. The selected broker either has
  // them or the catalog gate below refuses it by name.
  const wantsAlerts = path.endsWith("/broker/alerts");
  if (!wantsAccounts && !wantsPositions && !wantsStatus && !wantsQuote && !wantsOrderHistory && !wantsActivity && !wantsWatchlists && !wantsAlerts)
    return null;
  if (request.method !== "GET") return null;

  // Flag first: a disabled surface must not touch the broker at all.
  if (!(await isFeatureEnabled(deps.env, BROKER_PANEL_CONTRACT_FLAG))) {
    return featureDisabledResponse();
  }

  const broker = await resolveTenantBroker(deps.env);
  const userLogin = request.headers.get("x-user-login") || "";
  // #7577 (f): the stored env comes from D1 when the host supplies the
  // D1 reader; the sync resolver is fed the awaited value.
  const storedEnv = await readBrokerEnvironmentStored(deps);
  const environment = resolveBrokerEnvironmentFromSettings(
    (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? storedEnv : null),
    deps.env,
  );

  // Status and quote do not share the accounts/positions capability gate.
  if (wantsAccounts || wantsPositions) {
    const operation = wantsAccounts ? "accounts" : "positions";
    if (!brokerSupports(broker, operation)) {
      return unsupportedResponse(broker, wantsAccounts ? "Accounts" : "Positions");
    }
  }

  // Issue #3359: history is a declared capability, like every other read.
  if (wantsOrderHistory && !brokerSupports(broker, "orderHistory")) {
    return unsupportedResponse(broker, "Order history");
  }
  if (wantsActivity && !brokerSupports(broker, "accountActivity")) {
    return unsupportedResponse(broker, "Account activity");
  }
  if (wantsWatchlists && !brokerSupports(broker, "watchlists")) {
    return unsupportedResponse(broker, "Watchlists");
  }
  if (wantsAlerts && !brokerSupports(broker, "alerts")) {
    return unsupportedResponse(broker, "Alerts");
  }

  // Issue #3293: validate the quote request before constructing the broker,
  // so a refusal never instantiates a platform it cannot use.
  let quoteSymbol = "";
  if (wantsQuote) {
    quoteSymbol = String(url.searchParams.get("symbol") ?? "").trim().toUpperCase();
    if (!quoteSymbol) {
      return Response.json({ code: "invalid_request", message: "symbol is required." }, { status: 400 });
    }
    if (!brokerSupports(broker, "quote")) {
      return unsupportedResponse(broker, "Quotes");
    }
  }

  const platform = TradingPlatformRegistry.getPlatform(broker, deps.env, deps.getOrm(), userLogin, environment);

  if (wantsAccounts) {
    if (typeof platform.getAccounts !== "function") {
      return notImplementedResponse(broker, "Accounts");
    }
    try {
      const result = await platform.getAccounts();
      return Response.json({ broker, environment, result });
    } catch (error) {
      const reason = (error as Error)?.message || "the accounts read failed";
      return readFailedResponse(ACCOUNTS_FAILED_CODE, broker, "accounts", reason);
    }
  }

  if (wantsPositions) {
    if (typeof platform.getPositions !== "function") {
      return notImplementedResponse(broker, "Positions");
    }
    try {
      const result = await platform.getPositions();
      return Response.json({ broker, environment, result });
    } catch (error) {
      const reason = (error as Error)?.message || "the positions read failed";
      return readFailedResponse(POSITIONS_FAILED_CODE, broker, "positions", reason);
    }
  }

  // Issue #3359: the broker's own order history. An unconfigured or failed read
  // is a named failure — an empty list would read as "no orders", which is a
  // different fact entirely.
  if (wantsOrderHistory) {
    if (typeof platform.getOrderHistory !== "function") {
      return notImplementedResponse(broker, "Order history");
    }
    const statusParam = String(url.searchParams.get("status") ?? "open").trim().toLowerCase();
    const status = statusParam === "closed" || statusParam === "all" ? statusParam : "open";
    try {
      const orders = await platform.getOrderHistory(status);
      return Response.json({ broker, environment, status, orders });
    } catch (error) {
      const reason = (error as Error)?.message || "the order-history read failed";
      return Response.json(
        {
          code: HISTORY_FAILED_CODE,
          broker,
          message: `The selected broker (${broker}) could not list its orders: ${sentence(reason)}.`,
          retryable: true,
        },
        { status: 502 },
      );
    }
  }

  // Issue #3359: the broker's own account activity, in its own vocabulary.
  if (wantsActivity) {
    if (typeof platform.getAccountActivity !== "function") {
      return notImplementedResponse(broker, "Account activity");
    }
    const activityType = String(url.searchParams.get("type") ?? "").trim();
    try {
      const activities = await platform.getAccountActivity(activityType || undefined);
      return Response.json({ broker, environment, activities });
    } catch (error) {
      const reason = (error as Error)?.message || "the activity read failed";
      return Response.json(
        {
          code: ACTIVITY_FAILED_CODE,
          broker,
          message: `The selected broker (${broker}) could not list account activity: ${sentence(reason)}.`,
          retryable: true,
        },
        { status: 502 },
      );
    }
  }

  // Issue #3434: the broker's own watchlists. A failed read is a named failure;
  // an empty array would read as "you saved nothing", which is a different fact.
  if (wantsWatchlists) {
    if (typeof platform.getWatchlists !== "function") {
      return notImplementedResponse(broker, "Watchlists");
    }
    try {
      const watchlists = await platform.getWatchlists();
      return Response.json({ broker, environment, watchlists });
    } catch (error) {
      const reason = (error as Error)?.message || "the watchlist read failed";
      return Response.json(
        {
          code: WATCHLISTS_FAILED_CODE,
          broker,
          message: `The selected broker (${broker}) could not list its watchlists: ${sentence(reason)}.`,
          retryable: true,
        },
        { status: 502 },
      );
    }
  }

  // Issue #3937: the broker's own alerts. A failed read is a named failure;
  // an empty array would read as "you have no alerts", which is a different fact.
  if (wantsAlerts) {
    if (typeof platform.getAlerts !== "function") {
      return notImplementedResponse(broker, "Alerts");
    }
    try {
      const alerts = await platform.getAlerts();
      return Response.json({ broker, environment, alerts });
    } catch (error) {
      const reason = (error as Error)?.message || "the alerts read failed";
      return Response.json(
        {
          code: ALERTS_FAILED_CODE,
          broker,
          message: `The selected broker (${broker}) could not list its alerts: ${sentence(reason)}.`,
          retryable: true,
        },
        { status: 502 },
      );
    }
  }

  // Shared by the two reads below; placed after the position branch so the
  // route inventory keeps its file order (accounts, positions, status, quote).
  if (wantsStatus) {
    try {
      const status = await platform.getStatus();
      return Response.json({ broker, environment, status });
    } catch (error) {
      const reason = (error as Error)?.message || "the status read failed";
      return Response.json(
        { code: STATUS_FAILED_CODE, broker, message: `The selected broker (${broker}) could not report its status: ${sentence(reason)}.` },
        { status: 502 },
      );
    }
  }

  try {
    const quote = await platform.getQuote(quoteSymbol);
    return Response.json({ broker, environment, symbol: quoteSymbol, quote });
  } catch (error) {
    const reason = (error as Error)?.message || "the quote read failed";
    return Response.json(
      { code: QUOTE_FAILED_CODE, broker, symbol: quoteSymbol, message: `The selected broker (${broker}) could not quote ${quoteSymbol}: ${sentence(reason)}.` },
      { status: 502 },
    );
  }
}
