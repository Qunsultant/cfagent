// @vitest-environment node
/**
 * Issue #6752 — a manual NASDAQ100 screen ran one shard partition
 * (25 symbols) instead of the full universe (101), and the run
 * detail recorded no expected-vs-actual counts.
 *
 * Pins:
 *  - 6752-P01 the one partition decision: a universe-shard unit
 *    (shard row carries a universe) never partitions — it pulls
 *    its whole universe (#5955's rule, now shared by every
 *    generic step, not only feed.pull); a partition-shard unit
 *    (row without universe) still partitions; shard ids are read
 *    from shard-table rows, not cast from objects.
 *  - 6752-P02 feed.pull's output carries the full requested
 *    symbol set for a universe run, so the collation can record
 *    the resolved universe on the run.
 *  - 6752-P03 the collation records expected-vs-actual counts
 *    for a universe shard: expectedCount from the feed's
 *    requested count, plus requested/received/report-row counts
 *    on the shard outcome.
 */
import { describe, expect, it } from "vitest";
import {
  createFeedStepRegistry,
  FEED_PULL_STEP,
  unitPartitionSymbols,
  type FeedStepDeps,
} from "../src/services/feedPipelineJobs";
import { buildFeedJobRegistry } from "../src/services/feedJobs";
import { InMemoryFeedDatasetStore } from "../src/data/inMemoryFeedDatasetAdapter";
import { InMemoryIndexListStore } from "../src/data/inMemoryIndexListAdapter";
import type { JobStepContext } from "../src/services/jobPipelineSteps";
import type { DataProvider, DataResult, QuoteResult } from "../src/trading";
import {
  linkageFromStageOutputs,
  shardOutcomeFromStageOutputs,
} from "../src/workflows/screenerCollation";

const SYMBOLS = ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "GGG", "HHH"];

function ctxWith(shardKey: string | null, shards: unknown): JobStepContext {
  return {
    jobId: "job-6752",
    runId: "run-6752",
    nodePath: "root",
    kind: "feed",
    stepIndex: 0,
    item: null,
    itemIndex: null,
    items: [],
    shardKey,
    params: { shards },
    input: null,
    now: new Date().toISOString(),
    trigger: "manual",
    runKind: "manual",
  } as unknown as JobStepContext;
}

describe("6752-P01 one partition decision", () => {
  it("a universe-shard unit never partitions", () => {
    const ctx = ctxWith("NASDAQ100", [{ shardId: "NASDAQ100", universe: "NASDAQ100" }]);
    expect(unitPartitionSymbols(ctx, ["NASDAQ100", "SP100", "SP500", "ETF"], SYMBOLS)).toBeNull();
  });

  it("a family partition-shard unit still partitions by index", () => {
    const ctx = ctxWith("s1", ["s0", "s1"]);
    expect(unitPartitionSymbols(ctx, ["s0", "s1"], SYMBOLS)).toEqual(["BBB", "DDD", "FFF", "HHH"]);
  });

  it("shard ids are read from string entries when no configured keys ride", () => {
    const ctx = ctxWith("s0", ["s0", "s1"]);
    expect(unitPartitionSymbols(ctx, [], SYMBOLS)).toEqual(["AAA", "CCC", "EEE", "GGG"]);
  });

  it("a shard-table unit never re-partitions its already-scoped input", () => {
    const ctx = ctxWith("s1", [
      { shardId: "s0", symbols: ["AAA", "CCC"] },
      { shardId: "s1", symbols: ["BBB", "DDD"] },
    ]);
    expect(unitPartitionSymbols(ctx, ["s0", "s1"], ["BBB", "DDD"])).toBeNull();
  });

  it("monolith never partitions", () => {
    const ctx = ctxWith(null, [{ shardId: "NASDAQ100", universe: "NASDAQ100" }]);
    expect(unitPartitionSymbols(ctx, ["NASDAQ100"], SYMBOLS)).toBeNull();
  });
});

function quoteFor(symbol: string): QuoteResult {
  return {
    symbol,
    companyName: `${symbol} Inc.`,
    lastPrice: 100,
    price: 100,
    change: 0,
    changePercent: 0,
    bid: 0,
    ask: 0,
    volume: 1_000_000,
    averageVolume: 1_000_000,
    open: 100,
    high: 100,
    low: 100,
    week52High: 120,
    week52Low: 80,
    peRatio: 20,
    rsi: 50,
    sector: "Technology",
    source: "test",
    timestamp: new Date().toISOString(),
  } as unknown as QuoteResult;
}

describe("6752-P02 feed output carries the full requested set", () => {
  it("a universe run records every resolved symbol", async () => {
    const universeStore = new InMemoryIndexListStore();
    await universeStore.store({
      index: "nasdaq100",
      snapshotDate: new Date(Date.now() - 86_400_000).toISOString(),
      symbols: SYMBOLS.map((symbol) => ({ symbol })),
      source: "wikipedia",
      sourceLabel: "Wikipedia (nasdaq100 table)",
      derivedFromHoldings: false,
    });
    const seen: string[][] = [];
    const provider = {
      id: "yahoo",
      name: "Yahoo Finance",
      capabilities: ["quotes"],
      isConfigured: () => true,
      getQuotesBatch: async (symbols: string[]): Promise<DataResult<QuoteResult[]>> => {
        seen.push([...symbols]);
        return {
          providerId: "yahoo",
          capability: "quotes",
          result: symbols.map(quoteFor),
        } as DataResult<QuoteResult[]>;
      },
    } as unknown as DataProvider;
    const deps: FeedStepDeps = {
      registry: buildFeedJobRegistry({}),
      providerFor: () => provider,
      universeStore,
      datasetStore: new InMemoryFeedDatasetStore(),
      shardsFor: async () => ["NASDAQ100", "SP100", "SP500", "ETF"],
    } as unknown as FeedStepDeps;
    const registry = createFeedStepRegistry(deps);
    const handler = registry.resolve(FEED_PULL_STEP);
    const ctx = ctxWith("NASDAQ100", [{ shardId: "NASDAQ100", universe: "NASDAQ100" }]);
    (ctx as { params: Record<string, unknown> }).params = {
      feedJobId: "yahoo-nasdaq100-quotes",
      shards: [{ shardId: "NASDAQ100", universe: "NASDAQ100" }],
    };
    const result = await handler(ctx);
    const output = (result as { output: Record<string, unknown> }).output;
    expect(output.requested).toBe(SYMBOLS.length);
    expect(output.requestedSymbols).toEqual(SYMBOLS);
    expect(seen.flat()).toEqual(SYMBOLS);
  });
});

describe("6752-P03 collation records expected-vs-actual counts", () => {
  it("a universe shard outcome carries feed counts and report rows", () => {
    const feed = {
      requested: 8,
      received: 8,
      requestedSymbols: SYMBOLS,
      sourceId: "alpaca",
    };
    const deepest = {
      payload: { totalScanned: 8, opportunities: [{ symbol: "AAA" }, { symbol: "BBB" }] },
      canonical: { "screener-report": "stored" },
      formatsGenerated: ["pdf", "csv"],
    };
    const linkage = linkageFromStageOutputs(feed, deepest);
    const outcome = shardOutcomeFromStageOutputs("NASDAQ100", deepest, [], undefined, linkage);
    expect(outcome.status).toBe("completed");
    expect(outcome.expectedCount).toBe(8);
    expect(outcome.requestedCount).toBe(8);
    expect(outcome.receivedCount).toBe(8);
    expect(outcome.reportRowCount).toBe(2);
    expect(outcome.requestedSymbols).toEqual(SYMBOLS);
  });
});
