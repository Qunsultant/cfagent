/**
 * Issue #3272 (S5): one place that decides which screening endpoint a surface calls.
 *
 * Why: the client hardcoded the E*TRADE routes, so a tenant on another broker
 * was sent to a path that cannot serve it. The servers now expose neutral
 * equivalents (`/api/broker/options/screen`, `/api/broker/screen`, #3272), but
 * switching every tenant onto them would change E*TRADE behaviour — those
 * routes carry the legacy paid seam, universe discovery and listings branch.
 *
 * So the rule is explicit and testable: E*TRADE keeps its own endpoint, every
 * other broker gets the neutral one. No default, no fallback: an unknown
 * selection is treated as non-E*TRADE and gets the neutral route, whose
 * refusals are coded and named rather than silently wrong.
 */
import { readTenantProvidersState } from "./tenantProviders";

export const LEGACY_OPTION_SCREEN_ENDPOINT = "/api/trading/options/screen";
export const NEUTRAL_OPTION_SCREEN_ENDPOINT = "/api/broker/options/screen";
export const LEGACY_STOCK_SCREEN_ENDPOINT = "/api/etrade/screen";
export const NEUTRAL_STOCK_SCREEN_ENDPOINT = "/api/broker/screen";
export const LEGACY_STATUS_ENDPOINT = "/api/etrade/status";
export const NEUTRAL_STATUS_ENDPOINT = "/api/broker/status";
export const LEGACY_QUOTE_ENDPOINT = "/api/etrade/quote";
export const NEUTRAL_QUOTE_ENDPOINT = "/api/broker/quote";
export const LEGACY_POSITIONS_ENDPOINT = "/api/etrade/positions";
export const NEUTRAL_POSITIONS_ENDPOINT = "/api/v2/broker/positions";
export const LEGACY_ACCOUNTS_ENDPOINT = "/api/etrade/accounts";
export const NEUTRAL_ACCOUNTS_ENDPOINT = "/api/broker/accounts";
export const LEGACY_ALERTS_ENDPOINT = "/api/etrade/alerts?count=50";
export const NEUTRAL_ALERTS_ENDPOINT = "/api/broker/alerts";
export const LEGACY_TRANSACTIONS_ENDPOINT = "/api/etrade/transactions?count=50&sortOrder=DESC";
export const NEUTRAL_TRANSACTIONS_ENDPOINT = "/api/broker/activities";
export const LEGACY_WATCHLISTS_ENDPOINT = "/api/etrade/watchlists";
export const NEUTRAL_WATCHLISTS_ENDPOINT = "/api/broker/watchlists";
export const LEGACY_REMOTE_ORDERS_ENDPOINT = "/api/etrade/orders/remote?count=50";
export const NEUTRAL_REMOTE_ORDERS_ENDPOINT = "/api/broker/orders/history?status=all";
/** Issue #7402 (S2): the account detail + write legs. The detail and delete share one URL per leg; the save is addressed by the list's name. */
export const LEGACY_ALERT_DETAILS_ENDPOINT = "/api/etrade/alerts";
export const NEUTRAL_ALERT_DETAILS_ENDPOINT = "/api/broker/alerts";
export const LEGACY_TRANSACTION_DETAILS_ENDPOINT = "/api/etrade/transactions";
export const LEGACY_CREATE_WATCHLIST_ENDPOINT = "/api/etrade/watchlist/create";
export const NEUTRAL_CREATE_WATCHLIST_ENDPOINT = "/api/broker/watchlists";
export const LEGACY_SAVE_WATCHLIST_ENDPOINT = "/api/etrade/watchlist/save-screen";
export const NEUTRAL_SAVE_WATCHLIST_ENDPOINT = "/api/broker/watchlists";
export const LEGACY_DELETE_WATCHLIST_ENDPOINT = "/api/etrade/watchlist/delete?id=";
export const NEUTRAL_DELETE_WATCHLIST_ENDPOINT = "/api/broker/watchlists";
/** Issue #7402 (S3): the stored options reads — IV history, discovery runs,
 *  scan runs, saved strategy profiles. The by-id and diff legs build on the
 *  list literal, like the S2 detail legs. */
export const LEGACY_IV_HISTORY_ENDPOINT = "/api/etrade/options/iv-history";
export const NEUTRAL_IV_HISTORY_ENDPOINT = "/api/broker/options/iv-history";
export const LEGACY_DISCOVERY_RUNS_ENDPOINT = "/api/etrade/options/discovery-runs";
export const NEUTRAL_DISCOVERY_RUNS_ENDPOINT = "/api/broker/options/discovery-runs";
export const LEGACY_SCANS_ENDPOINT = "/api/etrade/options/scans";
export const NEUTRAL_SCANS_ENDPOINT = "/api/broker/options/scans";
export const LEGACY_PROFILES_ENDPOINT = "/api/etrade/options/profiles";
export const NEUTRAL_PROFILES_ENDPOINT = "/api/broker/options/profiles";

/** The options-screen endpoint for a broker selection (defaults to the live one). */
export function optionScreenEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_OPTION_SCREEN_ENDPOINT : NEUTRAL_OPTION_SCREEN_ENDPOINT;
}

/** The stock-screen endpoint for a broker selection (defaults to the live one). */
export function stockScreenEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_STOCK_SCREEN_ENDPOINT : NEUTRAL_STOCK_SCREEN_ENDPOINT;
}

/** Issue #3294: the hub reads follow the same rule. */
export function statusEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_STATUS_ENDPOINT : NEUTRAL_STATUS_ENDPOINT;
}

export function quoteEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_QUOTE_ENDPOINT : NEUTRAL_QUOTE_ENDPOINT;
}

export function positionsEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_POSITIONS_ENDPOINT : NEUTRAL_POSITIONS_ENDPOINT;
}

export function accountsEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_ACCOUNTS_ENDPOINT : NEUTRAL_ACCOUNTS_ENDPOINT;
}

/** Issue #7402 (S1): the account list reads follow the same rule. */
export function alertsEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_ALERTS_ENDPOINT : NEUTRAL_ALERTS_ENDPOINT;
}

export function transactionsEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_TRANSACTIONS_ENDPOINT : NEUTRAL_TRANSACTIONS_ENDPOINT;
}

export function watchlistsEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_WATCHLISTS_ENDPOINT : NEUTRAL_WATCHLISTS_ENDPOINT;
}

export function remoteOrdersEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_REMOTE_ORDERS_ENDPOINT : NEUTRAL_REMOTE_ORDERS_ENDPOINT;
}

/** Issue #7402 (S2): the account detail + write endpoints follow the same rule. */
export function alertDetailsEndpoint(id: string | number, brokerId: string = readTenantProvidersState().brokerId): string {
  const encoded = encodeURIComponent(String(id));
  return brokerId === "etrade" ? `${LEGACY_ALERT_DETAILS_ENDPOINT}/${encoded}` : `${NEUTRAL_ALERT_DETAILS_ENDPOINT}/${encoded}`;
}

export function transactionDetailsEndpoint(id: string | number, brokerId: string = readTenantProvidersState().brokerId): string {
  const encoded = encodeURIComponent(String(id));
  // The neutral leg is built inline (not a bare const): there is no
  // neutral transaction LIST route — the list is /broker/activities —
  // so a bare "/api/broker/transactions" literal would be an unmounted
  // path the zero-API-in-DO boundary gate probes and fails on.
  return brokerId === "etrade" ? `${LEGACY_TRANSACTION_DETAILS_ENDPOINT}/${encoded}` : `/api/broker/transactions/${encoded}`;
}

export function createWatchlistEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_CREATE_WATCHLIST_ENDPOINT : NEUTRAL_CREATE_WATCHLIST_ENDPOINT;
}

export function saveWatchlistEndpoint(name: string, brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_SAVE_WATCHLIST_ENDPOINT : `${NEUTRAL_SAVE_WATCHLIST_ENDPOINT}/${encodeURIComponent(name)}`;
}

export function deleteWatchlistEndpoint(id: string | number, brokerId: string = readTenantProvidersState().brokerId): string {
  const encoded = encodeURIComponent(String(id));
  return brokerId === "etrade" ? `${LEGACY_DELETE_WATCHLIST_ENDPOINT}${encoded}` : `${NEUTRAL_DELETE_WATCHLIST_ENDPOINT}/${encoded}`;
}

/** Issue #7402 (S3): the stored options reads follow the same rule. */
export function ivHistoryEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_IV_HISTORY_ENDPOINT : NEUTRAL_IV_HISTORY_ENDPOINT;
}

export function discoveryRunsEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_DISCOVERY_RUNS_ENDPOINT : NEUTRAL_DISCOVERY_RUNS_ENDPOINT;
}

export function discoveryRunEndpoint(id: string, brokerId: string = readTenantProvidersState().brokerId): string {
  return `${discoveryRunsEndpoint(brokerId)}/${encodeURIComponent(id)}`;
}

export function scansEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_SCANS_ENDPOINT : NEUTRAL_SCANS_ENDPOINT;
}

export function scanRunEndpoint(id: string, brokerId: string = readTenantProvidersState().brokerId): string {
  return `${scansEndpoint(brokerId)}/${encodeURIComponent(id)}`;
}

export function scanDiffEndpoint(fromId: string, toId: string, brokerId: string = readTenantProvidersState().brokerId): string {
  const params = new URLSearchParams({ from: fromId, to: toId });
  return `${scansEndpoint(brokerId)}/diff?${params.toString()}`;
}

export function profilesEndpoint(brokerId: string = readTenantProvidersState().brokerId): string {
  return brokerId === "etrade" ? LEGACY_PROFILES_ENDPOINT : NEUTRAL_PROFILES_ENDPOINT;
}

export function profileEndpoint(id: string, brokerId: string = readTenantProvidersState().brokerId): string {
  return `${profilesEndpoint(brokerId)}/${encodeURIComponent(id)}`;
}

/**
 * Diagnostics read E*TRADE OAuth state and have no neutral equivalent: the
 * hub must not call them for another broker. Null means "do not call".
 */
export function diagnosticsEndpoint(brokerId: string = readTenantProvidersState().brokerId): string | null {
  return brokerId === "etrade" ? "/api/etrade/diagnostics" : null;
}

/**
 * Issue #3669: where the order page asks whether the selected broker is
 * connected. Each broker answers that question on its own connect surface:
 * E*TRADE's OAuth status, Alpaca's neutral connect read (configured for
 * this trading type, or signed in with the user's own pair — the same
 * `GET /api/broker/connect/alpaca` the dynamic menu uses). A broker with
 * no connect surface here gets null ("do not call"), never another
 * broker's status read, which is exactly how an Alpaca tenant ended up
 * staring at a permanent "Connect your E*TRADE account" notice.
 */
export function connectStatusEndpoint(brokerId: string = readTenantProvidersState().brokerId): string | null {
  if (brokerId === "etrade") return "/api/v2/sec/etrade/oauth/status";
  if (brokerId === "alpaca") return "/api/broker/connect/alpaca";
  if (brokerId === "public") return "/api/broker/connect/public";
  return null;
}

/**
 * Issue #3990: where a personal-token broker's token is pasted and
 * dropped. Only Public uses this kind today; a broker with no token
 * surface here gets null ("do not call"), never another broker's
 * connect endpoint.
 */
export function tokenConnectEndpoint(brokerId: string = readTenantProvidersState().brokerId): string | null {
  if (brokerId === "public") return "/api/v2/sec/public/connect";
  return null;
}

export function tokenDisconnectEndpoint(brokerId: string = readTenantProvidersState().brokerId): string | null {
  if (brokerId === "public") return "/api/v2/sec/public/disconnect";
  return null;
}

/**
 * Issue #3368: where the Sync control asks.
 *
 * E*TRADE's diagnostics answer a question only E*TRADE has (its OAuth session);
 * `diagnosticsEndpoint` already says "do not call" for every other broker, and
 * the menu used to ignore that. The neutral status read answers the question the
 * control actually asks ("is this broker usable right now"), so it is the
 * target when diagnostics do not exist — and `diagnostics` says whether
 * E*TRADE's window events belong to the call.
 */
export function syncTarget(
  brokerId: string = readTenantProvidersState().brokerId,
): { path: string; diagnostics: boolean } {
  const diagnostics = diagnosticsEndpoint(brokerId);
  return diagnostics ? { path: diagnostics, diagnostics: true } : { path: statusEndpoint(brokerId), diagnostics: false };
}
