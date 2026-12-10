// @vitest-environment node
/**
 * Issue #7358 — the Nasdaq-100 screen scans only 25 symbols.
 *
 * The 25 is a frozen stale snapshot: the scheduled index refresh
 * died (schedules deleted, discrete job deregistered), the
 * successor group feed jobs have no proven trigger, hydration
 * is cold-store-only, and the producer stores ANY non-empty
 * parse. The fix restores the refresh trigger, makes hydration
 * stale-aware, and refuses partial snapshots below a per-index
 * floor. Pins, in the order the slice builds them:
 *  1. Producer floor: a parse below the index's configured
 *     minimum member count is refused, never stored; at the
 *     floor it stores; with no floor a small list still stores
 *     (today's behavior, opt-in).
 *  2. Config floors: file-default minima per index (nasdaq100
 *     50, sp500 250, dow 15, russell2000 1000), a D1 row
 *     overrides the file default, the view carries the floor
 *     with its source, an invalid D1 row fails closed, and
 *     minMembersByIndex covers every refresh index.
 *  3. Refresh-job floor: a partial index lands in `failures`
 *     (never stored) while a healthy index completes; every
 *     index below its floor throws naming the floor.
 *  4. Stale-aware hydration: a stale list refreshes inline and
 *     the run completes on the fresh list; a stale list whose
 *     refresh throws, whose refresh stores a still-stale list,
 *     or that has no refresh wired fails named
 *     FEED_UNIVERSE_REFRESH_FAILED and scans nothing; a fresh
 *     list never invokes the refresh; the fundamentals runner
 *     names refresh failures the same way.
 *  5. Trigger: ensure + registerSchedules yields the three
 *     group universe jobs with enabled intervals; ensure
 *     repairs a stored DISABLED universe schedule (keeping the
 *     stored interval) and leaves a disabled non-universe
 *     schedule alone.
 */
import { describe, expect, it } from "vitest";
import { InMemoryIndexListStore } from "../src/data/inMemoryIndexListAdapter";
import { InMemoryFeedDatasetStore } from "../src/data/inMemoryFeedDatasetAdapter";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import {
  InMemoryFeedJobConfigStore,
  parseFeedJobConfigRow,
} from "../src/data/feedJobConfigPorts";
import { resolveFeedJobConfig, resolveFeedJobConfigFromStore } from "../src/services/feedJobConfig";
import { INDEX_MIN_MEMBERS } from "../src/trading/indexMembership";
import {
  produceIndexListSnapshot,
  type IndexListFetchService,
} from "../src/services/indexListProducer";
import {
  executeIndexListRefreshJob,
  INDEX_REFRESH_INDICES,
} from "../src/services/indexListJob";
import {
  buildFeedJobRegistry,
  runFeedJob,
  runFeedFundamentalsJob,
  FEED_JOB_CODES,
} from "../src/services/feedJobs";
import {
  buildAllFeedPipelineJobDefinitions,
  createFeedStepRegistry,
  ensureFeedPipelineJobs,
} from "../src/services/feedPipelineJobs";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
} from "../src/services/jobPipelineEngine";
import type {
  DataProvider,
  DataResult,
  QuoteResult,
} from "../src/trading/dataProviders/contract";
import type { MarketDataResearchCompanyFundamentals } from "../src/types";

const MEMBERS = ["AAPL", "MSFT", "NVDA"];
const MANY = Array.from({ length: 25 }, (_, i) => `SYM${String(i).padStart(2, "0")}`);

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

function memberService(
  symbols: string[] = MEMBERS,
  snapshotDate: string = today(),
): IndexListFetchService {
  return {
    getMembers: async (index) => ({
      index,
      snapshotDate,
      symbols: symbols.map((symbol) => ({ symbol })),
      source: "wikipedia",
      sourceLabel: "Wikipedia component table",
      derivedFromHoldings: false,
    }),
  };
}

function countingService(
  symbols: string[] = MEMBERS,
  snapshotDate: string = today(),
): { service: IndexListFetchService; calls: () => number } {
  let calls = 0;
  return {
    service: {
      getMembers: async (index) => {
        calls += 1;
        return {
          index,
          snapshotDate,
          symbols: symbols.map((symbol) => ({ symbol })),
          source: "wikipedia",
          sourceLabel: "Wikipedia component table",
          derivedFromHoldings: false,
        };
      },
    },
    calls: () => calls,
  };
}

function throwingService(message: string): IndexListFetchService {
  return {
    getMembers: async () => {
      throw new Error(message);
    },
  };
}

async function seedList(
  store: InMemoryIndexListStore,
  index: "nasdaq100" | "sp500" = "nasdaq100",
  snapshotDate: string = daysAgo(30),
  symbols: string[] = MEMBERS,
): Promise<void> {
  await store.store({
    index,
    snapshotDate,
    symbols: symbols.map((symbol) => ({ symbol })),
    source: "wikipedia",
    sourceLabel: "Wikipedia component table",
    derivedFromHoldings: false,
  });
}

function quotesProvider(): DataProvider {
  return {
    id: "yahoo",
    name: "Yahoo",
    capabilities: ["quotes", "fundamentals"],
    isConfigured: () => true,
    getQuotesBatch: async (symbols: string[]) =>
      ({
        providerId: "yahoo",
        capability: "quotes",
        result: symbols.map((symbol) => ({ symbol, price: 150, lastPrice: 150 })),
      }) as DataResult<QuoteResult[]>,
    getFundamentals: async (symbol: string) =>
      ({
        providerId: "yahoo",
        capability: "fundamentals",
        result: {
          symbol,
          marketCap: 3_000_000_000,
          peTrailing: 28.5,
        } as MarketDataResearchCompanyFundamentals,
      }) as DataResult<MarketDataResearchCompanyFundamentals>,
  } as DataProvider;
}

describe("producer minimum-count guard (#7358)", () => {
  it("a parse below the floor is refused and nothing is stored", async () => {
    const store = new InMemoryIndexListStore();
    await expect(
      produceIndexListSnapshot({
        store,
        service: memberService(MANY),
        index: "nasdaq100",
        minMembers: 50,
      }),
    ).rejects.toThrow(
      "Index list for nasdaq100 not stored: 25-member result is below the configured minimum of 50 — refusing a partial snapshot",
    );
    expect(await store.latest("nasdaq100")).toBeUndefined();
  });

  it("a parse at the floor stores", async () => {
    const store = new InMemoryIndexListStore();
    const fifty = Array.from({ length: 50 }, (_, i) => `SYM${String(i).padStart(2, "0")}`);
    const descriptor = await produceIndexListSnapshot({
      store,
      service: memberService(fifty),
      index: "nasdaq100",
      minMembers: 50,
    });
    expect(descriptor.memberCount).toBe(50);
    expect((await store.latest("nasdaq100"))?.symbols).toHaveLength(50);
  });

  it("no floor ⇒ a small list still stores, exactly as before", async () => {
    const store = new InMemoryIndexListStore();
    const descriptor = await produceIndexListSnapshot({
      store,
      service: memberService(),
      index: "nasdaq100",
    });
    expect(descriptor.memberCount).toBe(3);
    expect((await store.latest("nasdaq100"))?.symbols).toHaveLength(3);
  });
});

describe("feed-job config floors (#7358)", () => {
  it("file defaults: nasdaq100 50, sp500 250, dow 15, russell2000 1000; unknown index 0", () => {
    const snapshot = resolveFeedJobConfig({}, []);
    expect(snapshot.minMembers("nasdaq100")).toBe(50);
    expect(snapshot.minMembers("sp500")).toBe(250);
    expect(snapshot.minMembers("dow")).toBe(15);
    expect(snapshot.minMembers("russell2000")).toBe(1000);
    expect(snapshot.minMembers("not-an-index")).toBe(0);
    expect(INDEX_MIN_MEMBERS.nasdaq100).toBe(50);
    expect(snapshot.minMembersSource("nasdaq100")).toBe("file");
  });

  it("a D1 row overrides the file default; the view carries it with source d1", () => {
    const snapshot = resolveFeedJobConfig({}, [
      {
        key: "feedJob:minMembers:nasdaq100",
        valueJson: "80",
        updatedAtMs: 0,
      },
    ]);
    expect(snapshot.minMembers("nasdaq100")).toBe(80);
    expect(snapshot.minMembersSource("nasdaq100")).toBe("d1");
    expect(snapshot.view()["feedJob:minMembers:nasdaq100"]).toEqual({
      value: 80,
      source: "d1",
    });
    // A D1 row for one index leaves the others on file defaults.
    expect(snapshot.minMembers("sp500")).toBe(250);
    expect(snapshot.minMembersSource("sp500")).toBe("file");
  });

  it("an invalid D1 row fails closed", () => {
    expect(() =>
      parseFeedJobConfigRow({
        key: "feedJob:minMembers:nasdaq100",
        valueJson: "0",
        updatedAtMs: 0,
      }),
    ).toThrow("FEED_JOB_CONFIG_INVALID");
    expect(() =>
      parseFeedJobConfigRow({
        key: "feedJob:minMembers:nasdaq100",
        valueJson: "-5",
        updatedAtMs: 0,
      }),
    ).toThrow("FEED_JOB_CONFIG_INVALID");
    expect(() =>
      parseFeedJobConfigRow({
        key: "feedJob:minMembers:nasdaq100",
        valueJson: "\"fifty\"",
        updatedAtMs: 0,
      }),
    ).toThrow("FEED_JOB_CONFIG_INVALID");
  });

  it("minMembersByIndex covers every refresh index with a positive floor", () => {
    const snapshot = resolveFeedJobConfig({}, []);
    const floors = snapshot.minMembersByIndex();
    for (const index of [
      ...INDEX_REFRESH_INDICES.wikipedia,
      ...INDEX_REFRESH_INDICES.holdings,
      ...INDEX_REFRESH_INDICES.listings,
    ]) {
      expect(floors[index]).toBeGreaterThan(0);
    }
    expect(floors.nasdaq100).toBe(50);
  });

  it("the D1-backed snapshot resolves the same floors", async () => {
    const store = new InMemoryFeedJobConfigStore();
    await store.set("feedJob:minMembers:sp500", "400");
    const snapshot = await resolveFeedJobConfigFromStore({}, store);
    expect(snapshot.minMembers("sp500")).toBe(400);
    expect(snapshot.minMembersSource("sp500")).toBe("d1");
  });
});

describe("refresh-job floor (#7358)", () => {
  it("a partial index lands in failures (never stored) while a healthy index completes", async () => {
    const store = new InMemoryIndexListStore();
    const service: IndexListFetchService = {
      getMembers: async (index) => ({
        index,
        snapshotDate: today(),
        symbols: (index === "nasdaq100" ? MANY : Array.from({ length: 600 }, (_, i) => `S${i}`)).map(
          (symbol) => ({ symbol }),
        ),
        source: "wikipedia",
        sourceLabel: "Wikipedia component table",
        derivedFromHoldings: false,
      }),
    };
    const result = await executeIndexListRefreshJob({
      store,
      service,
      indices: ["nasdaq100", "sp500"],
      minMembersByIndex: { nasdaq100: 50, sp500: 250 },
    });
    expect(result.status).toBe("partial");
    expect(result.artifacts.map((r) => r.index)).toEqual(["sp500"]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.index).toBe("nasdaq100");
    expect(result.failures[0]?.error).toContain("below the configured minimum of 50");
    expect(await store.latest("nasdaq100")).toBeUndefined();
    expect((await store.latest("sp500"))?.symbols).toHaveLength(600);
  });

  it("every index below its floor ⇒ the job throws naming the floor", async () => {
    const store = new InMemoryIndexListStore();
    await expect(
      executeIndexListRefreshJob({
        store,
        service: memberService(MANY),
        indices: ["nasdaq100"],
        minMembersByIndex: { nasdaq100: 50 },
      }),
    ).rejects.toThrow("below the configured minimum of 50");
    expect(await store.latest("nasdaq100")).toBeUndefined();
  });
});

describe("stale-aware hydration (#7358)", () => {
  it("a stale list refreshes inline and the run completes on the fresh list", async () => {
    const registry = buildFeedJobRegistry({});
    const universeStore = new InMemoryIndexListStore();
    const datasetStore = new InMemoryFeedDatasetStore();
    await seedList(universeStore);

    const result = await runFeedJob(
      registry,
      {
        provider: quotesProvider(),
        universeStore,
        datasetStore,
        indexRefresh: { store: universeStore, service: memberService() },
      },
      "yahoo-nasdaq100-quotes",
      { runId: "feed-7358-stale-refreshes" },
    );

    expect(result.status).toBe("completed");
    expect(result.received).toBe(3);
    expect(result.codedError).toBeNull();
    const stored = await universeStore.latest("nasdaq100");
    expect(stored?.snapshotDate).toBe(today());
  });

  it("a stale list whose refresh throws fails named and scans nothing", async () => {
    const registry = buildFeedJobRegistry({});
    const universeStore = new InMemoryIndexListStore();
    const datasetStore = new InMemoryFeedDatasetStore();
    await seedList(universeStore);

    const result = await runFeedJob(
      registry,
      {
        provider: quotesProvider(),
        universeStore,
        datasetStore,
        indexRefresh: {
          store: universeStore,
          service: throwingService("wikipedia fetch exploded"),
        },
      },
      "yahoo-nasdaq100-quotes",
      { runId: "feed-7358-stale-refresh-throws" },
    );

    expect(result.status).toBe("failed");
    expect(result.codedError).toBe("FEED_UNIVERSE_REFRESH_FAILED");
    const artifact = await datasetStore.latest("yahoo", "quotes");
    expect(artifact?.run.codedError).toBe("FEED_UNIVERSE_REFRESH_FAILED");
    expect(artifact?.run.errorMessage).toContain("wikipedia fetch exploded");
    // The stale list is still in the store — refused, never scanned.
    expect((await universeStore.latest("nasdaq100"))?.snapshotDate).toBe(daysAgo(30));
  });

  it("a stale list with no refresh wired fails named, never scans silently", async () => {
    const registry = buildFeedJobRegistry({});
    const universeStore = new InMemoryIndexListStore();
    const datasetStore = new InMemoryFeedDatasetStore();
    await seedList(universeStore);

    const result = await runFeedJob(
      registry,
      { provider: quotesProvider(), universeStore, datasetStore },
      "yahoo-nasdaq100-quotes",
      { runId: "feed-7358-stale-unwired" },
    );

    expect(result.status).toBe("failed");
    expect(result.codedError).toBe("FEED_UNIVERSE_REFRESH_FAILED");
    expect(result.codedError).not.toBe(FEED_JOB_CODES.universeMissing);
    const artifact = await datasetStore.latest("yahoo", "quotes");
    expect(artifact?.run.errorMessage).toContain("stale");
    expect(artifact?.run.errorMessage).toContain("no index refresh is wired");
  });

  it("a fresh list never invokes the refresh", async () => {
    const registry = buildFeedJobRegistry({});
    const universeStore = new InMemoryIndexListStore();
    const datasetStore = new InMemoryFeedDatasetStore();
    await seedList(universeStore, "nasdaq100", today());
    const { service, calls } = countingService();

    const result = await runFeedJob(
      registry,
      {
        provider: quotesProvider(),
        universeStore,
        datasetStore,
        indexRefresh: { store: universeStore, service },
      },
      "yahoo-nasdaq100-quotes",
      { runId: "feed-7358-fresh-no-refresh" },
    );

    expect(result.status).toBe("completed");
    expect(calls()).toBe(0);
  });

  it("a refresh that stores a still-stale list fails named", async () => {
    const registry = buildFeedJobRegistry({});
    const universeStore = new InMemoryIndexListStore();
    const datasetStore = new InMemoryFeedDatasetStore();
    await seedList(universeStore);

    const result = await runFeedJob(
      registry,
      {
        provider: quotesProvider(),
        universeStore,
        datasetStore,
        indexRefresh: {
          store: universeStore,
          service: memberService(MEMBERS, daysAgo(30)),
        },
      },
      "yahoo-nasdaq100-quotes",
      { runId: "feed-7358-refresh-still-stale" },
    );

    expect(result.status).toBe("failed");
    expect(result.codedError).toBe("FEED_UNIVERSE_REFRESH_FAILED");
    const artifact = await datasetStore.latest("yahoo", "quotes");
    expect(artifact?.run.errorMessage).toContain("no usable list");
  });

  it("fundamentals runner: a stale list whose refresh throws fails named", async () => {
    const registry = buildFeedJobRegistry({});
    const universeStore = new InMemoryIndexListStore();
    const datasetStore = new InMemoryFeedDatasetStore();
    await seedList(universeStore);

    const result = await runFeedFundamentalsJob(
      registry,
      {
        provider: quotesProvider(),
        universeStore,
        datasetStore,
        indexRefresh: {
          store: universeStore,
          service: throwingService("holdings feed unavailable"),
        },
      },
      "yahoo-nasdaq100-fundamentals",
      { runId: "feed-7358-fundamentals-stale-throws" },
    );

    expect(result.status).toBe("failed");
    expect(result.codedError).toBe("FEED_UNIVERSE_REFRESH_FAILED");
    const artifact = await datasetStore.latest("yahoo", "fundamentals");
    expect(artifact?.run.errorMessage).toContain("holdings feed unavailable");
  });
});

describe("universe refresh trigger (#7358)", () => {
  function makeControl() {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const steps = createFeedStepRegistry({
      registry: buildFeedJobRegistry({}),
      providerFor: () => undefined,
      universeStore: new InMemoryIndexListStore(),
      datasetStore: null,
      indexRefresh: null,
    });
    const control = new JobPipelineControl({
      stores,
      runRecorder: jobRunRecorderFromStore(runStore),
      steps,
      now: () => new Date("2026-12-08T00:00:00.000Z"),
    });
    return { stores, control };
  }

  function scheduleOf(
    raw: unknown,
  ): { enabled?: boolean; interval?: string } | undefined {
    return (raw as { root?: { schedule?: { enabled?: boolean; interval?: string } } })
      .root?.schedule;
  }

  it("ensure + registerSchedules yields the three group universe jobs with enabled intervals", async () => {
    const { stores, control } = makeControl();
    await ensureFeedPipelineJobs(control, stores, {});

    const specs: Array<{ jobId: string }> = [];
    const registrations = await control.registerSchedules({
      schedule: async (spec) => {
        specs.push(spec);
        return `reg:${spec.jobId}`;
      },
    });
    expect(specs.map((s) => s.jobId)).toContain("wikipedia-universe");
    expect(specs.map((s) => s.jobId)).toContain("holdings-universe");
    expect(specs.map((s) => s.jobId)).toContain("listings-universe");
    expect(registrations.length).toBeGreaterThan(0);

    const wiki = await stores.definitions.getDefinition("wikipedia-universe");
    expect(scheduleOf(wiki!.rawConfig)).toEqual({
      enabled: true,
      interval: "every 10080 minutes",
    });
    const holdings = await stores.definitions.getDefinition("holdings-universe");
    expect(scheduleOf(holdings!.rawConfig)).toEqual({
      enabled: true,
      interval: "every 1440 minutes",
    });
    const listings = await stores.definitions.getDefinition("listings-universe");
    expect(scheduleOf(listings!.rawConfig)).toEqual({
      enabled: true,
      interval: "every 10080 minutes",
    });
  });

  it("ensure repairs a stored DISABLED universe schedule, keeping the stored interval", async () => {
    const { stores, control } = makeControl();
    const defs = buildAllFeedPipelineJobDefinitions({});
    const wiki = defs.find(
      (d) => (d as { jobId: string }).jobId === "wikipedia-universe",
    ) as Record<string, any>;
    // A stale stored copy: disabled, re-timed by an operator.
    wiki.root.schedule = { enabled: false, interval: "every 60 minutes" };
    await control.defineJob(wiki);

    await ensureFeedPipelineJobs(control, stores, {});

    const after = await stores.definitions.getDefinition("wikipedia-universe");
    expect(scheduleOf(after!.rawConfig)).toEqual({
      enabled: true,
      interval: "every 60 minutes",
    });
    // Idempotent: a second ensure leaves the repaired copy alone.
    await ensureFeedPipelineJobs(control, stores, {});
    const again = await stores.definitions.getDefinition("wikipedia-universe");
    expect(scheduleOf(again!.rawConfig)).toEqual({
      enabled: true,
      interval: "every 60 minutes",
    });
  });

  it("ensure leaves a disabled non-universe schedule alone (scoping pin)", async () => {
    const { stores, control } = makeControl();
    const defs = buildAllFeedPipelineJobDefinitions({});
    const quotes = defs.find(
      (d) => (d as { jobId: string }).jobId === "yahoo-nasdaq100-quotes",
    ) as Record<string, any>;
    // The catalog says enabled for this pull job; the stored
    // copy is disabled. The #3530 preserve rule keeps it
    // disabled — the #7358 repair is universe-only.
    quotes.root.schedule = { enabled: false, interval: "every 60 minutes" };
    await control.defineJob(quotes);

    await ensureFeedPipelineJobs(control, stores, {});

    const after = await stores.definitions.getDefinition("yahoo-nasdaq100-quotes");
    expect(scheduleOf(after!.rawConfig)).toEqual({
      enabled: false,
      interval: "every 60 minutes",
    });
  });
});
