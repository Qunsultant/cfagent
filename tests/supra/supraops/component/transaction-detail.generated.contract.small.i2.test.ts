// @generated transaction detail contract (#7772 census shrink):
// assertions carried verbatim, titles preserved, from retired flat
// tests/transaction_detail_mapping_7402.test.ts, deleted same PR.
import { describe, expect, it } from "vitest";
import { transactionDetailsFromActivity } from "../../../../src/trading/activityDetail";

describe("transactionDetailsFromActivity (#7402 S2)", () => {
  it("maps a fill onto the detail the panel renders", () => {
    const detail = transactionDetailsFromActivity({
      activityId: "a1", activityType: "FILL", activityDate: 1700000000000,
      symbol: "AAPL", quantity: 10, price: 150.25, netAmount: -1502.5,
    });
    expect(detail.transactionId).toBe("a1");
    expect(detail.transactionDate).toBe(1700000000000);
    expect(detail.amount).toBe(-1502.5);
    expect(detail.description).toBe("FILL AAPL \u00d7 10 @ 150.25");
    expect(detail.accountId).toBe("");
  });
  it("normalizes a seconds-scale date and defaults a missing amount to zero", () => {
    const detail = transactionDetailsFromActivity({ activityId: "a2", activityType: "DIV", activityDate: 1700000000 });
    expect(detail.transactionDate).toBe(1700000000000);
    expect(detail.amount).toBe(0);
    expect(detail.description).toBe("DIV");
  });
});
