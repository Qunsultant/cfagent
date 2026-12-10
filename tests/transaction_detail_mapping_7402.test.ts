/**
 * Issue #7402 (S2): one activity row as the transaction detail.
 *
 * The detail is built from the row the list already returned — the
 * list rows ARE the detail for brokers with no single-activity
 * endpoint — so the mapping must agree with the client's
 * `activityToTransaction` word for word, and must invent nothing.
 */
import { describe, it, expect } from "vitest";
import { transactionDetailsFromActivity } from "../src/trading/activityDetail";

describe("transactionDetailsFromActivity (#7402 S2)", () => {
  it("maps a fill onto the detail the panel renders", () => {
    const detail = transactionDetailsFromActivity({
      activityId: "a1",
      activityType: "FILL",
      activityDate: 1700000000000,
      symbol: "AAPL",
      quantity: 10,
      price: 150.25,
      netAmount: -1502.5,
    });
    expect(detail.transactionId).toBe("a1");
    expect(detail.transactionDate).toBe(1700000000000);
    expect(detail.amount).toBe(-1502.5);
    expect(detail.description).toBe("FILL AAPL × 10 @ 150.25");
    // The activity read carries no account id and the panel never
    // renders it — empty, never invented.
    expect(detail.accountId).toBe("");
  });

  it("normalizes a seconds-scale date and defaults a missing amount to zero", () => {
    const detail = transactionDetailsFromActivity({ activityId: "a2", activityType: "DIV", activityDate: 1700000000 });
    expect(detail.transactionDate).toBe(1700000000000);
    expect(detail.amount).toBe(0);
    expect(detail.description).toBe("DIV");
  });
});
