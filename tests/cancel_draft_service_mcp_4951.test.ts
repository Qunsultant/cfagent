import { describe, expect, it, vi } from "vitest";
import {
  markDraftRowCancelledIfPresent,
  markScopedDraftsCancelledIfPresent,
} from "../src/services/orderCancellation";
import { markDraftCancelledIfPresent } from "../src/server/routes/handlers/brokerOrders";

describe("Issue #4951 — Service & route draft cancellation sync", () => {
  it("updates mas_trades draft row to cancelled when orderId and orm.trades.update are present", async () => {
    const update = vi.fn(async () => null);
    await markDraftRowCancelledIfPresent({ update } as any, "ord-123");
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith("ord-123", { status: "cancelled" });
  });

  it("is a no-op when orderId is empty, orm is missing, or update throws", async () => {
    const throwingUpdate = vi.fn(() => {
      throw new Error("no such row");
    });
    await expect(markDraftRowCancelledIfPresent(null, "ord-1")).resolves.not.toThrow();
    await expect(
      markDraftRowCancelledIfPresent({ update: throwingUpdate } as any, ""),
    ).resolves.not.toThrow();
    expect(throwingUpdate).not.toHaveBeenCalled();
    await expect(
      markDraftRowCancelledIfPresent({ update: throwingUpdate } as any, "ord-1"),
    ).resolves.not.toThrow();
    expect(throwingUpdate).toHaveBeenCalledTimes(1);
  });

  it("syncs all cancelled orders in a scoped receipt and skips dryRun", async () => {
    const update = vi.fn(async () => null);
    await markScopedDraftsCancelledIfPresent(
      { update } as any,
      { dryRun: true, cancelled: [{ orderId: "ord-skip" }] as never },
    );
    expect(update).not.toHaveBeenCalled();

    await markScopedDraftsCancelledIfPresent(
      { update } as any,
      { dryRun: false, cancelled: [{ orderId: "ord-a" }, { orderId: "ord-b" }] as never },
    );
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenNthCalledWith(1, "ord-a", { status: "cancelled" });
    expect(update).toHaveBeenNthCalledWith(2, "ord-b", { status: "cancelled" });
  });

  it("delegates brokerOrders.markDraftCancelledIfPresent to the service helper", async () => {
    const update = vi.fn(async () => null);
    await markDraftCancelledIfPresent({ update } as any, "ord-route-1");
    expect(update).toHaveBeenCalledWith("ord-route-1", { status: "cancelled" });
  });
});
