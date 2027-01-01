/**
 * Generated mirrored contract (#8621): retired flat manual test
 * tests/feed_platform_context_7743.test.ts moved into the mirrored generated suite preserving its
 * titles on generated equivalence (#8643).
 */
/**
 * #7743 — feed jobs are the first consumer of the one PlatformContext /
 * SupraReg catalogue / serviceDefaults. TDD.
 */
import { describe, expect, it } from "vitest";
import { buildFeedJobRegistry, runFeedJob, InMemoryFeedDatasetStore, FEED_JOB_CODES, feedPlatformContextFor } from "@supra/tap";
import { createPlatformContext } from "../../../../src/supra/supraset/core/platformContext";
import { InMemoryIndexListStore } from "../../../../src/data/inMemoryIndexListAdapter";
import type { DataProvider, DataResult, QuoteResult } from "../../../../src/trading/dataProviders/contract";

const registry = () => buildFeedJobRegistry({});

describe("#7743 feed jobs consume PlatformContext/catalogue", () => {
  it("alpaca quotes job resolves catalogue providers + stockscr broker default", () => {
    const def = registry().get("alpaca-quotes")!;
    const ctx = feedPlatformContextFor(def, { tenantId: "t1", userLogin: "op", runId: "r1", accountId: "a1" });
    expect(ctx.providers.map((p) => p.providerId)).toEqual(["alpaca", "etrade"]);
    expect(ctx.brokers).toEqual([{ brokerId: "alpaca", mode: "paper", assetType: "stock", accountType: "margin", accountId: "a1" }]);
    expect(ctx.identity).toMatchObject({ tenantId: "t1", userLogin: "op" });
    expect(ctx).not.toHaveProperty("execution");
  });

  it("provider-only job has no broker tuple; defaults tenant/principal", () => {
    const def = registry().get("yahoo-fundamentals")!;
    const ctx = feedPlatformContextFor(def, {});
    expect(ctx.providers.map((p) => p.providerId)).toEqual(["yahoo"]);
    expect(ctx.brokers).toEqual([]);
    expect(ctx.identity.tenantId).toBeTruthy();
    expect(ctx.identity.principalId).toBeTruthy();
  });

  it("supplied context naming other providers refuses FEED_PROVIDER_MISMATCH", () => {
    const def = registry().get("alpaca-quotes")!;
    const supplied = createPlatformContext({
      identity: { tenantId: "t1", principalId: "p1", principalType: "user" },
      environment: { name: "prod" },
      providers: [{ providerId: "yahoo" }],
    });
    expect(() => feedPlatformContextFor(def, { platformContext: supplied }))
      .toThrowError(expect.objectContaining({ code: "FAILURE_FEED_PROVIDER_MISMATCH" }));
  });

  it("runFeedJob carries resolved platformContext on result", async () => {
    const universeStore = new InMemoryIndexListStore();
    await universeStore.store({
      index: "nasdaq100", snapshotDate: "2026-12-15",
      symbols: [{ symbol: "AAPL" }], source: "wikipedia",
      sourceLabel: "Wikipedia (Nasdaq-100 table)", derivedFromHoldings: false,
      nowIso: new Date().toISOString(),
    });
    const provider: DataProvider = {
      id: "yahoo", name: "Yahoo Finance", capabilities: ["quotes"],
      isConfigured: () => true,
      getQuotesBatch: async () => ({
        providerId: "yahoo", capability: "quotes",
        result: [{ symbol: "AAPL", price: 100 }] as unknown as QuoteResult[],
      } as DataResult<QuoteResult[]>),
    };
    const result = await runFeedJob(registry(),
      { provider, universeStore, datasetStore: new InMemoryFeedDatasetStore() },
      "yahoo-quotes", { runId: "feed-ctx-1", tenantId: "t9" });
    expect(result.platformContext.providers.map((p) => p.providerId)).toEqual(["yahoo", "etrade"]);
    expect(result.platformContext.identity.tenantId).toBe("t9");
    expect(result.platformContext).not.toHaveProperty("execution");
  });
});
