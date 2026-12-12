/**
 * Issue #4193 (CDO, #3667 universe integration, slice 3) — the
 * Yahoo S&P 400 quotes feed job. TDD Red first.
 *
 * Scope pinned here:
 * - Registry: buildFeedJobRegistry lists "yahoo-sp400-quotes"
 *   (source yahoo, dataset quotes, universe index "sp400",
 *   label "S&P MidCap 400"), registered on the same contract as the
 *   Dow job.
 * - Lineage derivation: the enrich registry derives
 *   "yahoo-sp400-quotes-enrich" and the analyze registry derives
 *   "yahoo-sp400-quotes-enrich-analyze" from it — the new feed
 *   job flows through the pipeline families by derivation,
 *   never by a second literal.
 * - Surface resolution: resolveFeedJob("sp400") and
 *   ("SP400") resolve to the new job; the pre-existing
 *   resolutions are unchanged ("dow" still resolves to
 *   yahoo-dow-quotes; "sp500" still resolves to
 *   yahoo-sp500-quotes; bare "yahoo" still resolves to the
 *   Nasdaq-100 job — the sp400 entry must not claim it).
 * - Run level (the feed_jobs_s1_3530 harness pattern): with a
 *   stored sp400 list the run persists a quotes artifact; with
 *   NO stored list the run fails typed FEED_UNIVERSE_MISSING
 *   with the honest "No stored S&P MidCap 400 index list exists"
 *   message and never fetches.
 */
import { describe, it, expect } from "vitest";
import { InMemoryFeedDatasetStore } from "@supra/tap";
import { InMemoryIndexListStore } from "../src/data/inMemoryIndexListAdapter";
import type { IndexListStore } from "../src/data/indexListPorts";
import {
  buildFeedJobRegistry,
  runFeedJob,
  FEED_JOB_CODES,
  YAHOO_SP400_QUOTES_JOB_ID,
} from "@supra/tap";
import { buildEnrichJobRegistry } from "../src/services/enrichJobs";
import { buildAnalyzeJobRegistry } from "../src/services/analyzeJobs";
import { resolveFeedJob, resolveFeedJobWithUniverse } from "@supra/tap";
import type {
  DataProvider,
  DataResult,
  QuoteResult,
} from "../src/trading/dataProviders/contract";
import type { MarketDataResearchQuote } from "../src/types";

// ---------------------------------------------------------------------------
// Fixtures (the feed_jobs_s1_3530 harness pattern)
// ---------------------------------------------------------------------------

const T0 = Date.parse("2026-11-12T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

function quote(symbol: string, price = 100): MarketDataResearchQuote {
  return {
    symbol,
    provider: "yfinance",
    provenance: "live",
    price,
    lastPrice: price,
    change: 1,
    changePercent: 1,
    volume: 1_000_000,
    open: 99,
    high: 101,
    low: 98,
    previousClose: 99,
    timestamp: iso(T0),
  } as MarketDataResearchQuote;
}

const SYMBOLS = ["AAPL", "MSFT", "NVDA"];

async function sp400UniverseStore(
  symbols: string[] = SYMBOLS,
): Promise<IndexListStore> {
  const store = new InMemoryIndexListStore();
  await store.store({
    index: "sp400",
    snapshotDate: new Date().toISOString().slice(0, 10),
    symbols: symbols.map((symbol) => ({ symbol })),
    source: "wikipedia",
    sourceLabel: "Wikipedia (S&P MidCap 400 table)",
    derivedFromHoldings: false,
    nowIso: iso(T0 - 4 * 24 * 3600_000),
  });
  return store;
}

function fakeProvider(result: QuoteResult[] | Error): {
  provider: DataProvider;
  calls: Array<{ symbols: string[]; runId?: string }>;
} {
  const calls: Array<{ symbols: string[]; runId?: string }> = [];
  const provider: DataProvider = {
    id: "yahoo",
    name: "Yahoo Finance",
    capabilities: ["quotes", "historicalBars", "fundamentals"],
    isConfigured: () => true,
    getQuotesBatch: async (symbols: string[], runContext) => {
      calls.push({ symbols: [...symbols], runId: runContext?.runId });
      if (result instanceof Error) throw result;
      return {
        providerId: "yahoo",
        capability: "quotes",
        result,
      } as DataResult<QuoteResult[]>;
    },
  };
  return { provider, calls };
}

// ---------------------------------------------------------------------------
// Registry + derivation + resolution
// ---------------------------------------------------------------------------

describe("yahoo-sp400-quotes feed job (#4193)", () => {
  it("the fixed-universe sp400 job is retired; the parameterized Yahoo job serves it (#7523)", () => {
    const registry = buildFeedJobRegistry({});
    expect(registry.get(YAHOO_SP400_QUOTES_JOB_ID)).toBeUndefined();
    const job = registry.get("yahoo-nasdaq100-quotes");
    expect(job).toBeDefined();
    expect(job?.sourceId).toBe("yahoo");
    expect(job?.dataset).toBe("quotes");
    expect(job?.parameterizedUniverse).toBe(true);
    expect(registry.list().map((j) => j.id)).not.toContain("yahoo-sp400-quotes");
  });

  it("no sp400 enrich job is derived (#7523 parameterized)", () => {
    const enrich = buildEnrichJobRegistry({});
    expect(enrich.get("yahoo-sp400-quotes-enrich")).toBeUndefined();
    expect(enrich.get("yahoo-nasdaq100-quotes-enrich")).toBeDefined();
  });

  it("no sp400 analyze job is derived (#7523 parameterized)", () => {
    const analyze = buildAnalyzeJobRegistry({});
    expect(analyze.get("yahoo-sp400-quotes-enrich-analyze")).toBeUndefined();
  });

  it("surface resolution: sp400 names resolve to the parameterized job with sp400 universe (#7523)", () => {
    expect(resolveFeedJobWithUniverse("sp400")?.entry.jobId).toBe("yahoo-nasdaq100-quotes");
    expect(resolveFeedJobWithUniverse("sp400")?.universe).toBe("sp400");
    expect(resolveFeedJobWithUniverse("SP400")?.universe).toBe("sp400");
    expect(resolveFeedJobWithUniverse("dow")?.universe).toBe("dow");
    expect(resolveFeedJobWithUniverse("sp500")?.universe).toBe("sp500");
    expect(resolveFeedJob("yahoo")?.jobId).toBe("yahoo-nasdaq100-quotes");
  });
});

// ---------------------------------------------------------------------------
// Run level
// ---------------------------------------------------------------------------

describe("runFeedJob yahoo-sp400-quotes (#4193)", () => {
  const registry = buildFeedJobRegistry({});

  it("with a stored sp400 list, the run persists a quotes artifact", async () => {
    const datasetStore = new InMemoryFeedDatasetStore();
    const { provider, calls } = fakeProvider(SYMBOLS.map((s) => quote(s)));
    const result = await runFeedJob(
      registry,
      { provider, universeStore: await sp400UniverseStore(), datasetStore },
      "yahoo-nasdaq100-quotes",
      { runId: "feed-run-sp400-happy", now: () => new Date(T0), universe: "sp400" },
    );
    expect(result.status).toBe("completed");
    expect(result.requested).toBe(3);
    expect(result.received).toBe(3);
    expect(result.failed).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].symbols).toEqual(SYMBOLS);
    const artifact = await datasetStore.latest("yahoo", "quotes");
    expect(artifact?.jobId).toBe("yahoo-nasdaq100-quotes");
    expect(
      artifact?.quotes.map((q) => (q as MarketDataResearchQuote).symbol),
    ).toEqual(SYMBOLS);
    expect(artifact?.universe).toMatchObject({
      index: "sp400",
      label: "S&P MidCap 400",
      size: 3,
    });
    expect(artifact?.run).toMatchObject({
      runId: "feed-run-sp400-happy",
      status: "completed",
    });
  });

  it("with NO stored sp400 list, the run fails honestly: FEED_UNIVERSE_MISSING, named message, never fetches", async () => {
    const datasetStore = new InMemoryFeedDatasetStore();
    const { provider, calls } = fakeProvider(SYMBOLS.map((s) => quote(s)));
    const result = await runFeedJob(
      registry,
      { provider, universeStore: new InMemoryIndexListStore(), datasetStore },
      "yahoo-nasdaq100-quotes",
      { runId: "feed-run-sp400-nouniverse", now: () => new Date(T0), universe: "sp400" },
    );
    expect(result.status).toBe("failed");
    expect(result.codedError).toBe(FEED_JOB_CODES.universeMissing);
    expect(calls).toHaveLength(0);
    const artifact = await datasetStore.latest("yahoo", "quotes");
    expect(artifact?.run.codedError).toBe(FEED_JOB_CODES.universeMissing);
    expect(artifact?.run.errorMessage ?? "").toContain(
      "No stored S&P MidCap 400 index list exists",
    );
  });
});
