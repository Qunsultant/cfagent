/**
 * Issue #7402 (S2): broker-neutral account detail + write equivalents.
 *
 *   GET    /broker/alerts/:id
 *   DELETE /broker/alerts/:id
 *   GET    /broker/transactions/:id
 *   POST   /broker/watchlists
 *   POST   /broker/watchlists/:id     (save, addressed by the list's name)
 *   DELETE /broker/watchlists/:id
 *
 * Same shape as the reads (`brokerReads.ts`): the SELECTED broker serves
 * the call, the persisted trading environment is echoed, and a capability
 * the broker does not declare is a coded 501 naming that broker — never
 * an empty detail, never another broker's data, never a write that
 * silently did nothing. A capability the catalog declares but the
 * platform does not implement is the distinct not-implemented 501, and
 * an upstream failure is a coded 502; only a genuine not-found keeps
 * the 404. The save is addressed by name and creates or merges (the
 * legacy save-screen semantic: a list by that name keeps its symbols
 * and gains the new ones).
 *
 * Gated by the same panel-contract flag as the reads: OFF wins, and a
 * disabled surface answers FEATURE_DISABLED rather than touching the
 * broker at all.
 */
import { TradingPlatformRegistry, brokerSupports } from "../../../trading";
import { resolveTenantBroker } from "../../../services/tenantProviders";
import { isFeatureEnabled } from "../../../config/featureFlags";
import {
  BROKER_ENVIRONMENT_SETTING_KEY,
  readBrokerEnvironmentStored,
  resolveBrokerEnvironmentFromSettings,
} from "./brokerEnvironment";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "../../../security/executionContext";
import {
  BROKER_PANEL_CONTRACT_FLAG,
  notImplementedResponse,
  sentence,
  unsupportedResponse,
  type BrokerReadsRouteDeps,
} from "./brokerReads";

export type BrokerWritesRouteDeps = BrokerReadsRouteDeps;

const ALERT_DETAIL_FAILED_CODE = "BROKER_ALERT_DETAIL_FAILED";
const ALERT_DELETE_FAILED_CODE = "BROKER_ALERT_DELETE_FAILED";
const TRANSACTION_DETAIL_FAILED_CODE = "BROKER_TRANSACTION_DETAIL_FAILED";
const WATCHLIST_CREATE_FAILED_CODE = "BROKER_WATCHLIST_CREATE_FAILED";
const WATCHLIST_SAVE_FAILED_CODE = "BROKER_WATCHLIST_SAVE_FAILED";
const WATCHLIST_DELETE_FAILED_CODE = "BROKER_WATCHLIST_DELETE_FAILED";
const FEATURE_DISABLED_CODE = "FEATURE_DISABLED";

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

function writeFailedResponse(code: string, broker: string, what: string, reason: string): Response {
  return Response.json(
    {
      code,
      broker,
      message: `The selected broker (${broker}) could not ${what}: ${sentence(reason)}.`,
      retryable: true,
    },
    { status: 502 },
  );
}

function invalidRequestResponse(message: string): Response {
  return Response.json({ code: "invalid_request", message }, { status: 400 });
}

/** The first path segment after `prefix`, or null when there is none. */
function segmentAfter(path: string, prefix: string): string | null {
  const idx = path.indexOf(prefix);
  if (idx < 0) return null;
  const rest = path.slice(idx + prefix.length);
  if (!rest.startsWith("/")) return null;
  const raw = rest.slice(1).split("/")[0].split("?")[0];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function symbolsFromBody(body: unknown): string[] {
  if (!body || typeof body !== "object") return [];
  const symbols = (body as { symbols?: unknown }).symbols;
  return Array.isArray(symbols) ? symbols.filter((s): s is string => typeof s === "string") : [];
}

export async function handleBrokerWritesRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: BrokerWritesRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  void url;
  void sessionId;
  const alertId = segmentAfter(path, "/broker/alerts");
  const transactionId = segmentAfter(path, "/broker/transactions");
  const watchlistId = segmentAfter(path, "/broker/watchlists");
  const wantsAlertDetail = alertId !== null && request.method === "GET";
  const wantsAlertDelete = alertId !== null && request.method === "DELETE";
  const wantsTransactionDetail = transactionId !== null && request.method === "GET";
  const wantsWatchlistCreate = watchlistId === null && path.endsWith("/broker/watchlists") && request.method === "POST";
  const wantsWatchlistSave = watchlistId !== null && request.method === "POST";
  const wantsWatchlistDelete = watchlistId !== null && request.method === "DELETE";
  if (!wantsAlertDetail && !wantsAlertDelete && !wantsTransactionDetail && !wantsWatchlistCreate && !wantsWatchlistSave && !wantsWatchlistDelete)
    return null;

  // Flag first: a disabled surface must not touch the broker at all.
  if (!(await isFeatureEnabled(deps.env, BROKER_PANEL_CONTRACT_FLAG))) {
    return featureDisabledResponse();
  }

  const broker = await resolveTenantBroker(deps.env);
  const userLogin = request.headers.get("x-user-login") || "";
  // #7577 (f): the stored env comes from D1 when the host supplies the
  // D1 reader (deps is BrokerReadsRouteDeps, which carries the field);
  // the sync resolver is fed the awaited value.
  const storedEnv = await readBrokerEnvironmentStored(deps);
  const environment = resolveBrokerEnvironmentFromSettings(
    (key) => (key === BROKER_ENVIRONMENT_SETTING_KEY ? storedEnv : null),
    deps.env,
  );

  if ((wantsAlertDetail || wantsAlertDelete) && !brokerSupports(broker, "alerts")) {
    return unsupportedResponse(broker, "Alerts");
  }
  if (wantsTransactionDetail && !brokerSupports(broker, "accountActivity")) {
    return unsupportedResponse(broker, "Account activity");
  }
  if ((wantsWatchlistCreate || wantsWatchlistSave || wantsWatchlistDelete) && !brokerSupports(broker, "watchlists")) {
    return unsupportedResponse(broker, "Watchlists");
  }

  const platform = TradingPlatformRegistry.getPlatform(broker, deps.env, deps.getOrm(), userLogin, environment);

  if (wantsAlertDetail) {
    if (typeof platform.getAlertDetails !== "function") {
      return notImplementedResponse(broker, "Alert details");
    }
    try {
      const alert = await platform.getAlertDetails(alertId as string);
      if (!alert) {
        const lastError = typeof platform.getLastError === "function" ? platform.getLastError() : undefined;
        if (lastError) return writeFailedResponse(ALERT_DETAIL_FAILED_CODE, broker, "read the alert detail", lastError);
        return Response.json({ error: "Alert not found" }, { status: 404 });
      }
      return Response.json({ broker, environment, alert });
    } catch (error) {
      const reason = (error as Error)?.message || "the alert-detail read failed";
      return writeFailedResponse(ALERT_DETAIL_FAILED_CODE, broker, "read the alert detail", reason);
    }
  }

  if (wantsAlertDelete) {
    if (typeof platform.deleteAlert !== "function") {
      return notImplementedResponse(broker, "Alert deletion");
    }
    try {
      const result = await platform.deleteAlert(alertId as string);
      return Response.json(
        { broker, environment, success: result.success, ...(result.message ? { message: result.message } : {}) },
        { status: result.success ? 200 : 400 },
      );
    } catch (error) {
      const reason = (error as Error)?.message || "the alert delete failed";
      return writeFailedResponse(ALERT_DELETE_FAILED_CODE, broker, "delete the alert", reason);
    }
  }

  if (wantsTransactionDetail) {
    if (typeof platform.getTransactionDetails !== "function") {
      return notImplementedResponse(broker, "Transaction details");
    }
    try {
      const transaction = await platform.getTransactionDetails(transactionId as string);
      if (!transaction) {
        const lastError = typeof platform.getLastError === "function" ? platform.getLastError() : undefined;
        if (lastError) return writeFailedResponse(TRANSACTION_DETAIL_FAILED_CODE, broker, "read the transaction detail", lastError);
        return Response.json({ error: "Transaction not found" }, { status: 404 });
      }
      return Response.json({ broker, environment, transaction });
    } catch (error) {
      const reason = (error as Error)?.message || "the transaction-detail read failed";
      return writeFailedResponse(TRANSACTION_DETAIL_FAILED_CODE, broker, "read the transaction detail", reason);
    }
  }

  if (wantsWatchlistCreate) {
    if (typeof platform.createWatchlist !== "function") {
      return notImplementedResponse(broker, "Watchlist creation");
    }
    const body = (await request.json().catch(() => ({}))) as { name?: unknown };
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return invalidRequestResponse("A watchlist needs a name.");
    try {
      const watchlist = await platform.createWatchlist({ name, symbols: symbolsFromBody(body) });
      return Response.json({ broker, environment, watchlist });
    } catch (error) {
      const reason = (error as Error)?.message || "the watchlist create failed";
      return writeFailedResponse(WATCHLIST_CREATE_FAILED_CODE, broker, "create the watchlist", reason);
    }
  }

  if (wantsWatchlistSave) {
    if (typeof platform.saveWatchlist !== "function") {
      return notImplementedResponse(broker, "Watchlist saving");
    }
    const name = (watchlistId as string).trim();
    if (!name) return invalidRequestResponse("A watchlist needs a name.");
    const body = (await request.json().catch(() => ({}))) as { items?: unknown };
    const symbols = symbolsFromBody(body);
    if (symbols.length === 0) return invalidRequestResponse("Saving a watchlist needs at least one symbol.");
    const items = Array.isArray(body.items) ? (body.items as never[]) : undefined;
    try {
      const watchlist = await platform.saveWatchlist({ name, symbols, ...(items ? { items } : {}) });
      return Response.json({ broker, environment, watchlist });
    } catch (error) {
      const reason = (error as Error)?.message || "the watchlist save failed";
      return writeFailedResponse(WATCHLIST_SAVE_FAILED_CODE, broker, "save the watchlist", reason);
    }
  }

  // wantsWatchlistDelete: the last remaining branch.
  if (typeof platform.deleteWatchlist !== "function") {
    return notImplementedResponse(broker, "Watchlist deletion");
  }
  try {
    const result = await platform.deleteWatchlist(watchlistId as string);
    return Response.json({ broker, environment, success: result.success });
  } catch (error) {
    const reason = (error as Error)?.message || "the watchlist delete failed";
    return writeFailedResponse(WATCHLIST_DELETE_FAILED_CODE, broker, "delete the watchlist", reason);
  }
}
