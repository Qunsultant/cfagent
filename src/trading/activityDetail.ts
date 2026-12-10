/**
 * Issue #7402 (S2): one activity row as the transaction detail the panel
 * renders, for brokers whose API has no single-activity endpoint.
 *
 * The list read is the broker's own record — there is no deeper detail to
 * fetch — so the detail is built from the row the list already returned:
 * the id, the broker's type word, the date, the net amount, and the
 * description composed from the row's own fields. Nothing is invented:
 * the description composition mirrors `activityToTransaction` in
 * `src/client/accountApi.ts` word for word, so the list row and its
 * detail never disagree, and the account id stays empty — the activity
 * read carries none and the panel never renders it.
 */
import type { BrokerActivity, BrokerTransactionDetails } from "../types";

/**
 * The broker returns activity dates in epoch milliseconds; a
 * seconds-scale value (below 1e12) is normalized the same way the
 * client normalizes it, so a detail date never renders as 1970.
 */
function normalizeEpochMs(value: number): number {
  return value > 0 && value < 1e12 ? value * 1000 : value;
}

export function transactionDetailsFromActivity(activity: BrokerActivity): BrokerTransactionDetails {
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
  };
}
