/**
 * Issue #3417 (epic #3416): the portfolio read, in one shape, from any broker.
 *
 * Why this module exists: the hub renders one portfolio hero for every broker,
 * but the two brokers answer different payloads for the same question.
 *
 *   E*TRADE  GET /api/etrade/positions  →  { account, positions }
 *   neutral  GET /api/v2/broker/positions  →  { broker, environment, result: { account, positions } }
 *
 * The hub read only the first shape, so an Alpaca tenant's portfolio resolved
 * `account = undefined` and `positions = []` and rendered "$0.00" for a funded
 * account. A zero is a claim; unknown is not zero. Unwrapping is therefore not
 * cosmetic — it is the difference between "you have no money" and "this read
 * did not report".
 *
 * Everything here is pure and takes `unknown`, because a broker payload is
 * untrusted input: a malformed body must degrade to "not reported", never throw
 * inside a render, and never substitute a fabricated number.
 */
import type { BrokerAccount, BrokerActivity, BrokerAlert, BrokerAlertDetails, BrokerPosition, BrokerRemoteOrder, BrokerTransaction, BrokerTransactionDetails, BrokerWatchlist } from "../types";
import type { BrokerEnvironment } from "./brokerEnvironment";

/** What a portfolio surface needs, with `null` meaning "not reported". */
export interface PortfolioSummary {
  /** Total account value, else the sum of position market values. */
  readonly equity: number | null;
  /** Cash available for investment. */
  readonly cash: number | null;
  /** Margin buying power when the broker reports it, else cash. */
  readonly buyingPower: number | null;
  /** Today's gain across open positions. */
  readonly dayGain: number | null;
  /** Unrealised gain across open positions. */
  readonly unrealisedGain: number | null;
  readonly positionCount: number;
  readonly optionCount: number;
  readonly equityCount: number;
  /**
   * Issue #3880: did a read actually land? The hero used to print
   * "0 positions" before the first response arrived, which is a claim the
   * platform had not verified. `false` must render as unknown, never as zero.
   */
  readonly reported: boolean;
}

export interface PortfolioRead {
  readonly account: BrokerAccount | null;
  readonly positions: BrokerPosition[];
  /**
   * True when the payload actually carried a positions array. An absent array
   * is "not reported" and must not clear a previously rendered portfolio; an
   * empty array is "you hold nothing" and must.
   */
  readonly reported: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * The neutral routes wrap a platform result in `{ broker, environment, result }`
 * so a caller can tell WHICH broker answered. E*TRADE's legacy routes answer
 * the platform result directly. Accept both, and prefer the explicit wrapper
 * when both are present.
 */
function unwrap(payload: unknown): unknown {
  if (isRecord(payload) && isRecord(payload.result)) return payload.result;
  return payload;
}

/** Positions array from either payload shape. A non-array is "none reported". */
export function positionsFromPayload(payload: unknown): BrokerPosition[] {
  const body = unwrap(payload);
  if (!isRecord(body)) return [];
  const positions = body.positions;
  return Array.isArray(positions) ? (positions as BrokerPosition[]) : [];
}

/** The account embedded in a positions payload, when the broker includes one. */
export function accountFromPayload(payload: unknown): BrokerAccount | null {
  const body = unwrap(payload);
  if (!isRecord(body)) return null;
  const account = body.account;
  return isRecord(account) ? (account as unknown as BrokerAccount) : null;
}

/** One read: the account (when carried) and the positions. */
export function portfolioFromPayload(payload: unknown): PortfolioRead {
  const body = unwrap(payload);
  const reported = isRecord(body) && Array.isArray(body.positions);
  return {
    account: accountFromPayload(payload),
    positions: positionsFromPayload(payload),
    reported,
  };
}

/**
 * Accounts array from either payload shape:
 *   E*TRADE  { count, accounts }
 *   neutral  { broker, environment, result: BrokerAccount[] }
 */
export function accountsFromPayload(payload: unknown): BrokerAccount[] {
  if (!isRecord(payload)) return [];
  const direct = payload.accounts;
  if (Array.isArray(direct)) return direct as BrokerAccount[];
  const result = payload.result;
  if (Array.isArray(result)) return result as BrokerAccount[];
  return [];
}

/**
 * Issue #7402 (S1): the account list reads, from either payload shape.
 *
 * The neutral routes wrap the rows in `{ broker, environment, <key> }`
 * (which broker answered is part of the answer); the legacy routes
 * answer `{ count, <key> }`. A top-level array is accepted too, so a
 * caller holding bare rows needs no envelope. A non-array is "none
 * reported", never a throw inside a render.
 */
function rowsFromPayload<T>(payload: unknown, key: string): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (!isRecord(payload)) return [];
  const rows = payload[key];
  return Array.isArray(rows) ? (rows as T[]) : [];
}

/** Alerts from the legacy or the neutral envelope. */
export function alertsFromPayload(payload: unknown): BrokerAlert[] {
  return rowsFromPayload<BrokerAlert>(payload, "alerts");
}

/** Watchlists from the legacy or the neutral envelope. */
export function watchlistsFromPayload(payload: unknown): BrokerWatchlist[] {
  return rowsFromPayload<BrokerWatchlist>(payload, "watchlists");
}

/** Remote (broker-side) orders from the legacy or the neutral envelope. */
export function remoteOrdersFromPayload(payload: unknown): BrokerRemoteOrder[] {
  return rowsFromPayload<BrokerRemoteOrder>(payload, "orders");
}

/** Account-activity rows from the neutral envelope (or a top-level array). */
export function activitiesFromPayload(payload: unknown): BrokerActivity[] {
  return rowsFromPayload<BrokerActivity>(payload, "activities");
}

/** Transactions from the legacy `{ count, transactions }` envelope. */
export function transactionsFromPayload(payload: unknown): BrokerTransaction[] {
  return rowsFromPayload<BrokerTransaction>(payload, "transactions");
}

/**
 * Issue #7402 (S2): a single detail, from either payload shape. The
 * neutral routes wrap the detail in `{ broker, environment, <key> }`;
 * the legacy routes answer the detail directly. Anything else is "not
 * reported", never a fabricated detail.
 */
function detailFromPayload<T>(payload: unknown, key: string): T | null {
  if (!isRecord(payload)) return null;
  const detail = payload[key];
  return isRecord(detail) ? (detail as T) : (payload as T);
}

/** Alert detail from the legacy direct shape or the neutral envelope. */
export function alertDetailsFromPayload(payload: unknown): BrokerAlertDetails | null {
  const detail = detailFromPayload<BrokerAlertDetails>(payload, "alert");
  return detail && typeof detail.id !== "undefined" && typeof detail.subject === "string" ? detail : null;
}

/** Transaction detail from the legacy direct shape or the neutral envelope. */
export function transactionDetailsFromPayload(payload: unknown): BrokerTransactionDetails | null {
  const detail = detailFromPayload<BrokerTransactionDetails>(payload, "transaction");
  return detail && typeof detail.transactionId === "string" && typeof detail.description === "string" ? detail : null;
}

/**
 * The numbers the hero prints. `null` means the read did not report the value —
 * the surface renders an em dash, because "$0.00" for an unread account is a
 * fabricated fact (the same rule the option chain and quote reads follow).
 */
export function portfolioSummary(
  account: BrokerAccount | null,
  positions: readonly BrokerPosition[],
): PortfolioSummary {
  const positionValue = positions.reduce((sum, position) => {
    const value = asNumber(position?.marketValue);
    return sum + (value ?? 0);
  }, 0);
  const dayGain = positions.reduce((sum, position) => sum + (asNumber(position?.daysGain) ?? 0), 0);
  const unrealisedGain = positions.reduce(
    (sum, position) => sum + (asNumber(position?.unrealizedGainLoss) ?? 0),
    0,
  );

  // Nothing was read at all: every money figure is unknown, not zero.
  const read = account !== null || positions.length > 0;

  // A reported zero beside open positions is a contradiction, not a number:
  // the broker's total yields to the sum of what it just told us it holds.
  const rawEquity = account ? asNumber(account.totalAccountValue) : null;
  const reportedEquity = rawEquity !== null && rawEquity > 0 ? rawEquity : null;
  const equity = reportedEquity ?? (positionValue > 0 ? positionValue : rawEquity ?? (read ? positionValue : null));
  const cash = account ? asNumber(account.cashAvailableForInvestment) : null;
  const reportedBuyingPower = account ? asNumber(account.marginBuyingPower) : null;
  const buyingPower = reportedBuyingPower ?? cash;

  return {
    equity,
    cash,
    buyingPower,
    // Issue #3880: the same "read landed" fact the money figures already use,
    // surfaced so counts can say "unknown" instead of "0".
    reported: read,
    dayGain: read ? dayGain : null,
    unrealisedGain: read ? unrealisedGain : null,
    positionCount: positions.length,
    optionCount: positions.filter((position) => position?.securityType === "OPTN").length,
    equityCount: positions.filter((position) => position?.securityType !== "OPTN").length,
  };
}

/**
 * Money for the hero. Unknown is an em dash with the broker's name attached by
 * the caller, so the sentence reads "not reported" rather than "zero".
 */
export function formatMoney(value: number | null): string {
  if (value === null) return "—";
  return `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Signed money for gain/loss lines (the sign is part of the figure). */
export function formatSignedMoney(value: number | null): string {
  if (value === null) return "—";
  const sign = value >= 0 ? "+" : "-";
  return `${sign}$${Math.abs(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Issue #3880 — which side a hero badge should print.
 *
 * The hub derived the side from local state (`activeEnv === "PROD"`) while the
 * server resolves the side from the persisted selection and ignores the
 * request's environment hint. The two disagree whenever the client's stored
 * default is stale, and the page then printed "LIVE TRADING" for a paper
 * account. A payload that echoes `environment` is the authoritative answer;
 * local state is only the fallback for a surface with no server read yet.
 */
export function heroTradingType(
  environment: unknown,
  fallback: BrokerEnvironment,
): "live" | "paper" {
  const value = typeof environment === "string" ? environment.trim().toLowerCase() : "";
  if (value === "live") return "live";
  if (value === "paper") return "paper";
  return fallback;
}
