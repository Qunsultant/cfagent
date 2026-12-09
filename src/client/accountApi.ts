/**
 * Client for the broker account endpoints surfaced by issue #67:
 * alerts, transactions, watchlists, and remote (broker-side) orders.
 * Response types are type-only imports from src/types — single-sourced.
 */

import type {
  BrokerActivity,
  BrokerTransaction,
  ETradeAlert,
  ETradeAlertDetails,
  ETradeCancelOrderResult,
  ETradeRemoteOrder,
  ETradeTransaction,
  ETradeTransactionDetails,
  ETradeWatchlist,
} from "../types";
import { apiFetch } from "./apiFetch";
import { alertsEndpoint, positionsEndpoint, remoteOrdersEndpoint, transactionsEndpoint, watchlistsEndpoint } from "./brokerEndpoints";
import { activitiesFromPayload, alertsFromPayload, positionsFromPayload, remoteOrdersFromPayload, transactionsFromPayload, watchlistsFromPayload } from "./brokerPortfolio";

export type { ETradeAlert, ETradeAlertDetails, ETradeCancelOrderResult, ETradeRemoteOrder, ETradeTransaction, ETradeTransactionDetails, ETradeWatchlist };

/**
 * Issue #2573: the client-side end of the coded broker-error contract.
 *
 * The broker routes now answer a failure with the coded form
 * `{ code, message, retryable }` (see
 * `src/server/routes/handlers/brokerCodedError.ts`). These helpers render
 * exactly that coded message — `"[CODE] business message"` — and
 * NEVER the server's `error` field, which used to carry the raw
 * broker `lastError` string (raw upstream body included, e.g.
 * `oauth_problem=...`). A response without a coded payload falls
 * back to the generic coded message below, not to the raw string
 * and not to a bare HTTP status. That fallback's code and wording
 * match the `FAILURE_ETRADE_UPSTREAM` catalog entry verbatim; this
 * module does not resolve codes itself — the catalog remains the
 * single resolver, server-side.
 *
 * Consequence for `AccountPanels.tsx`: every error it renders from
 * these helpers is already a coded message, so assigning
 * `err.message` into an error div is safe here — the translation
 * happens in this module, before the panel ever sees the string.
 */
export const ACCOUNT_PANEL_FALLBACK_MESSAGE =
  "[FAILURE_ETRADE_UPSTREAM] Broker data is temporarily unavailable. Please try again, and reconnect your E*TRADE account if the problem persists.";

type CodedErrorBody = { code?: string; message?: string; error?: string };

function codedErrorFromBody(data: CodedErrorBody): Error {
  if (data.code && data.message) {
    const err = new Error(`[${data.code}] ${data.message}`);
    (err as Error & { code?: string }).code = data.code;
    return err;
  }
  // No coded payload (legacy/uncoded error, validation error, or a
  // body that failed to parse): generic coded message, never the
  // raw `error` field.
  return new Error(ACCOUNT_PANEL_FALLBACK_MESSAGE);
}

async function getJson<T>(path: string, env: string): Promise<T> {
  const resp = await apiFetch(path, { headers: { "x-environment": env } });
  const data = (await resp.json().catch(() => ({}))) as T & CodedErrorBody;
  if (!resp.ok) throw codedErrorFromBody(data);
  return data;
}

async function sendJson<T>(path: string, env: string, method: string, body?: unknown): Promise<T> {
  const resp = await apiFetch(path, {
    method,
    headers: { "Content-Type": "application/json", "x-environment": env },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await resp.json().catch(() => ({}))) as T & CodedErrorBody;
  if (!resp.ok) throw codedErrorFromBody(data);
  return data;
}

// Alerts ----------------------------------------------------------------------

/**
 * The broker returns alert createTime in epoch SECONDS while the rest of
 * the app (and the alert type) uses epoch milliseconds — unnormalized,
 * alerts render as January 1970. Values below 1e12 are seconds-scale for
 * any date in this product's lifetime; normalize them to ms.
 */
export function normalizeEpochMs(value: number): number {
  return value > 0 && value < 1e12 ? value * 1000 : value;
}

/**
 * Issue #7402 (S1): the alerts read follows the one broker routing rule
 * (`alertsEndpoint()` in `brokerEndpoints.ts`) instead of the hardcoded
 * legacy broker route, so a tenant only ever runs its own selected
 * broker's token check. The payload is read through
 * `alertsFromPayload` (brokerPortfolio.ts), which unwraps the neutral
 * `{ broker, environment, alerts }` envelope and the legacy
 * `{ count, alerts }` shape.
 */
export async function fetchAlerts(env: string): Promise<{ count: number; alerts: ETradeAlert[] }> {
  const data = await getJson<unknown>(alertsEndpoint(), env);
  // Shape guard (issue #71): never hand the renderer a non-array.
  const alerts = alertsFromPayload(data);
  return { count: alerts.length, alerts: alerts.map((a) => ({ ...a, createTime: normalizeEpochMs(a.createTime) })) };
}

export async function fetchAlertDetails(env: string, id: string | number): Promise<ETradeAlertDetails> {
  const details = await getJson<ETradeAlertDetails>(`/api/etrade/alerts/${encodeURIComponent(String(id))}`, env);
  return { ...details, createTime: normalizeEpochMs(details.createTime) };
}

export function deleteAlert(env: string, id: string | number): Promise<{ success: boolean }> {
  return sendJson(`/api/etrade/alerts/${encodeURIComponent(String(id))}`, env, "DELETE");
}

// Transactions ----------------------------------------------------------------

/**
 * Issue #7402 (S1, decision D3): one activity row as the transaction row
 * the panel renders. The neutral activities read carries the broker's own
 * vocabulary (`activityType`, `activityDate`, `netAmount`) instead of the
 * legacy transaction shape, so the client maps it — no new server route
 * for a shape the client can map (reuse first).
 *
 * Nothing is invented: the description is composed from the row's own
 * fields, the amount is the row's net amount (0 when the broker reports
 * none), and the account id stays empty — the neutral read carries no
 * account id and the panel never renders it.
 */
export function activityToTransaction(activity: BrokerActivity): BrokerTransaction {
  const symbol = typeof activity.symbol === "string" ? activity.symbol.trim() : "";
  const quantity = typeof activity.quantity === "number" && Number.isFinite(activity.quantity) ? activity.quantity : undefined;
  const price = typeof activity.price === "number" && Number.isFinite(activity.price) ? activity.price : undefined;
  const description = [activity.activityType, symbol, quantity !== undefined ? `× ${quantity}` : "", price !== undefined ? `@ ${price}` : ""]
    .filter(Boolean)
    .join(" ");
  return {
    transactionId: String(activity.activityId),
    accountId: "",
    transactionDate: normalizeEpochMs(activity.activityDate),
    amount: typeof activity.netAmount === "number" && Number.isFinite(activity.netAmount) ? activity.netAmount : 0,
    description,
    transactionType: activity.activityType,
  };
}

/**
 * Issue #7402 (S1): the transactions read follows the one broker routing
 * rule (`transactionsEndpoint()` in `brokerEndpoints.ts`). The legacy leg
 * answers `{ count, transactions }` and the rows are used as-is; the
 * neutral leg answers `{ broker, environment, activities }` and the rows
 * are mapped onto transaction rows by `activityToTransaction` and sorted
 * newest first (the legacy route sorted server-side; the neutral one
 * returns the broker's own order).
 */
export async function fetchTransactions(env: string): Promise<{ count: number; transactions: ETradeTransaction[] }> {
  const data = await getJson<unknown>(transactionsEndpoint(), env);
  const legacy = transactionsFromPayload(data);
  if (legacy.length > 0) return { count: legacy.length, transactions: legacy };
  const transactions = activitiesFromPayload(data)
    .map(activityToTransaction)
    .sort((a, b) => b.transactionDate - a.transactionDate);
  return { count: transactions.length, transactions };
}

export function fetchTransactionDetails(env: string, id: string): Promise<ETradeTransactionDetails> {
  return getJson(`/api/etrade/transactions/${encodeURIComponent(id)}`, env);
}

// Watchlists ------------------------------------------------------------------

/**
 * Issue #7402 (S1): the watchlists read follows the one broker routing
 * rule (`watchlistsEndpoint()` in `brokerEndpoints.ts`) instead of the
 * hardcoded legacy broker route. The payload is read through
 * `watchlistsFromPayload` (brokerPortfolio.ts), which unwraps the neutral
 * `{ broker, environment, watchlists }` envelope and the legacy
 * `{ count, watchlists }` shape.
 */
export async function fetchWatchlists(env: string): Promise<{ count: number; watchlists: ETradeWatchlist[] }> {
  const data = await getJson<unknown>(watchlistsEndpoint(), env);
  const watchlists = watchlistsFromPayload(data);
  return { count: watchlists.length, watchlists };
}

export function fetchWatchlistDetails(env: string, id: string | number): Promise<ETradeWatchlist> {
  return getJson(`/api/etrade/watchlist/details?id=${encodeURIComponent(String(id))}`, env);
}

// Positions ------------------------------------------------------------------

/**
 * Issue #2116: symbols held in the portfolio, for the tape's holdings set.
 * Option contracts are excluded — their broker symbols are not
 * feed-servable tape symbols. Returns [] when the account is unconnected.
 *
 * Issue #7402 (SW-54): the read follows the one broker routing rule
 * (`positionsEndpoint()` in `brokerEndpoints.ts`) instead of the hardcoded
 * legacy broker route, so a tenant only ever runs its own selected
 * broker's token check. The payload is read through
 * `positionsFromPayload` (brokerPortfolio.ts), which unwraps the neutral
 * `{ broker, environment, result }` wrapper and the legacy direct shape.
 * Options are excluded on both markers: `optionType` (legacy) and
 * `securityType === "OPTN"` (neutral) — the neutral shape does not always
 * carry contract detail, so `optionType` alone would let option contracts
 * through.
 */
export async function fetchPositionSymbols(env: string): Promise<string[]> {
  const data = await getJson<unknown>(positionsEndpoint(), env);
  const positions = positionsFromPayload(data);
  const symbols: string[] = [];
  for (const p of positions) {
    if (p?.optionType) continue;
    if (p?.securityType === "OPTN") continue;
    if (typeof p?.symbol === "string" && p.symbol.trim()) symbols.push(p.symbol);
  }
  return parseSymbolList(symbols.join(","));
}

export function createWatchlist(env: string, name: string, symbols: string[]): Promise<unknown> {
  return sendJson("/api/etrade/watchlist/create", env, "POST", { name, symbols });
}

export function saveScreenAsWatchlist(env: string, name: string, symbols: string[]): Promise<unknown> {
  return sendJson("/api/etrade/watchlist/save-screen", env, "POST", { name, symbols });
}

export function deleteWatchlist(env: string, id: string | number): Promise<{ success: boolean }> {
  return sendJson(`/api/etrade/watchlist/delete?id=${encodeURIComponent(String(id))}`, env, "DELETE");
}

// Remote (broker-side) orders ---------------------------------------------------

/**
 * Issue #7402 (S1): the remote-orders read follows the one broker routing
 * rule (`remoteOrdersEndpoint()` in `brokerEndpoints.ts`) instead of the
 * hardcoded legacy broker route. The payload is read through
 * `remoteOrdersFromPayload` (brokerPortfolio.ts), which unwraps the
 * neutral `{ broker, environment, orders }` envelope and the legacy
 * `{ count, orders }` shape.
 */
export async function fetchRemoteOrders(env: string): Promise<{ count: number; orders: ETradeRemoteOrder[] }> {
  const data = await getJson<unknown>(remoteOrdersEndpoint(), env);
  const orders = remoteOrdersFromPayload(data);
  return { count: orders.length, orders };
}

export function cancelRemoteOrder(env: string, orderId: string | number): Promise<ETradeCancelOrderResult> {
  return sendJson("/api/broker/order/cancel", env, "POST", { orderId });
}

// Helpers (unit-tested) ---------------------------------------------------------

/** Parses a free-form symbol list ("aapl, msft  SPY") into unique uppercase symbols. */
export function parseSymbolList(text: string): string[] {
  const seen = new Set<string>();
  for (const token of text.split(/[\s,;]+/)) {
    const symbol = token.trim().toUpperCase();
    if (symbol) seen.add(symbol);
  }
  return [...seen];
}
