// @vitest-environment node
/**
 * Issue #7245 — the options-chains feed legs, sharded:
 *
 * - Config: the per-job `optionsChainsShards` knob (env > D1 row
 *   > file default, 100) following the cadence precedent.
 * - Definition: options-chains jobs (etrade, alpaca, public) are
 *   a sharded pull root (`s0`..`sN-1`, parallel) with a monolith
 *   `feed.collate` child; every other dataset stays monolith.
 * - Step: an empty partition succeeds trivially with no runner
 *   call; a sharded failed unit returns its output instead of
 *   throwing; the pull output carries startedAt.
 * - Collate: merges the units' partial artifacts (loaded by id)
 *   into ONE merged artifact; the run fails only when every unit
 *   failed or nothing was received.
 * - Store: `get(id)` + deferred prune for unit artifacts (the
 *   keep-10 prune would otherwise delete all but the last 10
 *   units' artifacts before the collation reads them).
 *
 * No fixed calendar literals: expiries derive from the current
 * date, and run timestamps read the live clock.
 */
import { describe, expect, it } from "vitest";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import { InMemoryFeedDatasetStore } from "@supra/tap";
import { InMemoryIndexListStore } from "../src/data/inMemoryIndexListAdapter";
import type { JobPipelineStores   } from "@supra/flo/data/ports/jobPipelinePorts";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import { resolveJobDefinition } from "../src/supra/supraflo/core/jobPipelineConfig";
import { InMemoryMessagingAdapter } from "../src/messaging/inMemoryMessagingAdapter";
import type { MessagingPorts } from "../src/messaging/messagingPorts";
import {
  buildFeedJobRegistry,
  FEED_JOB_CODES,
  FEED_JOB_DEFAULTS,
  feedJobKnobKey,
  type FeedJobDefinition,
} from "@supra/tap";
import {
  FEED_COLLATE_STEP,
  FEED_PULL_STEP,
  buildAllFeedPipelineJobDefinitions,
  buildFeedPipelineJobDefinition,
  createFeedStepRegistry,
  ensureFeedPipelineJobs,
  mergeFeedOptionsChainRows,
  optionsChainsShardKeys,
} from "@supra/tap";
import {
  feedJobOptionsChainsShardsKey,
  resolveFeedJobConfig,
} from "@supra/tap";
import type {
  FeedDatasetArtifact,
  FeedOptionsChainRow,
} from "@supra/tap";
import type {
  DataProvider,
  DataResult,
} from "../src/trading/dataProviders/contract";
import type {
  JobStepContext,
} from "../src/supra/supraflo/core/jobPipelineSteps";
import type {
  BrokerOptionChain,
  ETradeOptionExpireDate,
} from "../src/types";

const SYMBOLS_12 = [
  "AAPL",
  "MSFT",
  "NVDA",
  "AMZN",
  "GOOG",
  "META",
  "TSLA",
  "AMD",
  "NFLX",
  "AVGO",
  "COST",
  "ADBE",
];
const SYMBOLS_3 = ["AAPL", "MSFT", "NVDA"];

/** Expiries relative to today: +30d / +90d in the DTE window, +400d out. */
function expiryDaysOut(days: number): ETradeOptionExpireDate {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}
const STUB_EXPIRIES: ETradeOptionExpireDate[] = [
  expiryDaysOut(30),
  expiryDaysOut(90),
  expiryDaysOut(400),
];

function stubChain(symbol: string, expiry: ETradeOptionExpireDate): BrokerOptionChain {
  return {
    symbol,
    underlyingPrice: 150.25,
    selectedExpiry: { ...expiry },
    pairs: [150, 155].map((strike) => ({
      call: {
        optionType: "CALL",
        strikePrice: strike,
        symbol: `${symbol}${expiry.year}${expiry.month}${expiry.day}C${strike}`,
        bid: 1.2,
        ask: 1.4,
        lastPrice: 1.3,
      },
      put: {
        optionType: "PUT",
        strikePrice: strike,
        symbol: `${symbol}${expiry.year}${expiry.month}${expiry.day}P${strike}`,
        bid: 1.1,
        ask: 1.3,
        lastPrice: 1.2,
      },
    })),
  } as BrokerOptionChain;
}

interface StubKnobs {
  /** Symbols whose expiries fetch throws (a per-symbol failure). */
  throwExpiriesFor?: Set<string>;
}

/** A provider serving canned chains for any symbol. */
function stubChainsProvider(knobs: StubKnobs = {}): DataProvider {
  return {
    id: "alpaca",
    name: "alpaca",
    capabilities: ["quotes", "optionsChains"],
    isConfigured: () => true,
    getOptionExpiryDates: async (symbol: string) => {
      if (knobs.throwExpiriesFor?.has(symbol)) {
        throw new Error(`stub expiries failure for ${symbol}`);
      }
      return {
        providerId: "alpaca",
        capability: "optionsChains",
        result: STUB_EXPIRIES,
      } as DataResult<ETradeOptionExpireDate[]>;
    },
    getOptionsChain: async (request: {
      symbol: string;
      expiryYear?: number;
      expiryMonth?: number;
      expiryDay?: number;
    }) => {
      const expiry = STUB_EXPIRIES.find(
        (e) =>
          e.year === request.expiryYear &&
          e.month === request.expiryMonth &&
          e.day === request.expiryDay,
      )!;
      return {
        providerId: "alpaca",
        capability: "optionsChains",
        result: stubChain(request.symbol, expiry),
      } as DataResult<BrokerOptionChain | null>;
    },
  } as DataProvider;
}

async function universeStore(symbols: string[]) {
  const store = new InMemoryIndexListStore();
  await store.store({
    index: "nasdaq100",
    snapshotDate: null,
    symbols: symbols.map((symbol) => ({ symbol })),
    source: "wikipedia",
    sourceLabel: "Wikipedia (Nasdaq-100 table)",
    derivedFromHoldings: false,
    nowIso: new Date().toISOString(),
  });
  return store;
}

interface Harness {
  control: JobPipelineControl;
  stores: JobPipelineStores;
  runStore: InMemoryJobRunRecordStore;
  datasetStore: InMemoryFeedDatasetStore;
}

async function makeHarness(args: {
  symbols: string[];
  env?: Record<string, string | undefined>;
  providerKnobs?: StubKnobs;
}): Promise<Harness> {
  const stores = createInMemoryJobPipelineStores();
  const runStore = new InMemoryJobRunRecordStore();
  const datasetStore = new InMemoryFeedDatasetStore();
  const universes = await universeStore(args.symbols);
  const messaging = new InMemoryMessagingAdapter();
  const ports: MessagingPorts = {
    producer: messaging,
    consumer: messaging,
    publisher: messaging,
    subscriber: messaging,
  };
  const registry = buildFeedJobRegistry({});
  const provider = stubChainsProvider(args.providerKnobs);
  const steps = createFeedStepRegistry({
    registry,
    providerFor: () => provider,
    universeStore: universes,
    datasetStore,
    shardsFor: async (jobId) =>
      (await stores.definitions.getDefinition(jobId))?.config.processing.shards ?? [],
    indexRefresh: {
      store: universes,
      service: {
        getMembers: async (index) => ({
          index,
          snapshotDate: null,
          symbols: args.symbols.map((symbol) => ({ symbol })),
          source: "wikipedia",
          sourceLabel: "Wikipedia (Nasdaq-100 table)",
          derivedFromHoldings: false,
        }),
      },
    },
  });
  const control = new JobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromStore(runStore),
    publisher: ports.publisher,
    steps,
    now: () => new Date(),
  });
  const env = args.env ?? {};
  const config = resolveFeedJobConfig(env, []);
  // #7654 stored definitions mandatory: seeding owns D1 rows;
  // the harness seeds the catalogue definitions directly.
  for (const raw of buildAllFeedPipelineJobDefinitions(env, config)) {
    await control.defineJob(raw);
  }
  await ensureFeedPipelineJobs(control, stores, env, config);
  return { control, stores, runStore, datasetStore };
}

function chainsDef(
  defs: unknown[],
  jobId: string,
): Record<string, any> {
  const found = (defs as Array<Record<string, any>>).find((d) => d.jobId === jobId);
  expect(found).toBeDefined();
  return found!;
}

describe("options-chains shard-count config (#7245)", () => {
  const knob = feedJobKnobKey("alpaca-options-chains", "OPTIONS_CHAINS_SHARDS");
  const key = feedJobOptionsChainsShardsKey("alpaca-options-chains");

  it("defaults to 100 from the file default", () => {
    const snapshot = resolveFeedJobConfig({}, []);
    expect(snapshot.optionsChainsShards("alpaca-options-chains")).toBe(100);
    expect(snapshot.optionsChainsShards("alpaca-options-chains")).toBe(
      FEED_JOB_DEFAULTS.optionsChainsShards,
    );
    expect(snapshot.optionsChainsShardsSource("alpaca-options-chains")).toBe("file");
  });

  it("env beats a D1 row beats the file default", () => {
    const row = {
      key,
      valueJson: "4",
      updatedAtMs: Date.now(),
    };
    expect(resolveFeedJobConfig({}, [row]).optionsChainsShards("alpaca-options-chains")).toBe(4);
    expect(
      resolveFeedJobConfig({}, [row]).optionsChainsShardsSource("alpaca-options-chains"),
    ).toBe("d1");
    const withEnv = resolveFeedJobConfig({ [knob]: "3" }, [row]);
    expect(withEnv.optionsChainsShards("alpaca-options-chains")).toBe(3);
    expect(withEnv.optionsChainsShardsSource("alpaca-options-chains")).toBe("env");
  });

  it("an invalid env value falls back to the D1 row / default, never throws", () => {
    const row = { key, valueJson: "4", updatedAtMs: Date.now() };
    expect(
      resolveFeedJobConfig({ [knob]: "not-a-number" }, [row]).optionsChainsShards(
        "alpaca-options-chains",
      ),
    ).toBe(4);
    expect(
      resolveFeedJobConfig({ [knob]: "0" }, []).optionsChainsShards("alpaca-options-chains"),
    ).toBe(100);
  });

  it("an invalid D1 row fails closed by name", () => {
    expect(() =>
      resolveFeedJobConfig(
        {},
        [{ key, valueJson: "0", updatedAtMs: Date.now() }],
      ),
    ).toThrow(/FEED_JOB_CONFIG_INVALID/);
    expect(() =>
      resolveFeedJobConfig(
        {},
        [{ key, valueJson: "\"four\"", updatedAtMs: Date.now() }],
      ),
    ).toThrow(/FEED_JOB_CONFIG_INVALID/);
  });

  it("the merged view carries the shard count with its source", () => {
    const row = { key, valueJson: "7", updatedAtMs: Date.now() };
    const view = resolveFeedJobConfig({}, [row]).view();
    expect(view[key]).toEqual({ value: 7, source: "d1" });
  });

  it("shard keys are static s0..sN-1 labels", () => {
    expect(optionsChainsShardKeys(3)).toEqual(["s0", "s1", "s2"]);
    expect(optionsChainsShardKeys(100)).toHaveLength(100);
    expect(optionsChainsShardKeys(100)[99]).toBe("s99");
  });
});

describe("options-chains definitions (#7245)", () => {
  it("all three options-chains jobs shard (100 by default) with a collate child; the schedule stays on the root", () => {
    const defs = buildAllFeedPipelineJobDefinitions({});
    for (const jobId of ["etrade-options-chains", "alpaca-options-chains", "public-options-chains"]) {
      const raw = chainsDef(defs, jobId);
      const resolved = resolveJobDefinition(raw);
      expect(resolved.root.kind).toBe("feed");
      expect(resolved.root.steps?.[0]?.step).toBe(FEED_PULL_STEP);
      // The pull params carry the same shard list the
      // processing declares: unitPartitionSymbols falls back to
      // string entries in ctx.params.shards when the host's
      // shardsFor read returns none, so a unit partitions
      // correctly instead of silently pulling the whole universe.
      expect(resolved.root.steps?.[0]?.params).toEqual({
        feedJobId: jobId,
        shards: optionsChainsShardKeys(100),
      });
      expect((raw.root as Record<string, unknown>).processing).toEqual({
        shards: optionsChainsShardKeys(100),
      });
      expect((raw.root as Record<string, unknown>).executionMode).toEqual({
        shape: "sharded",
        concurrency: "parallel",
      });
      expect(resolved.config.schedule.enabled).toBe(true);
      expect(resolved.config.schedule.interval).toMatch(/^every \d+ minutes$/);
      const children = (raw.root as Record<string, any>).children as Array<Record<string, any>>;
      expect(children).toHaveLength(1);
      expect(children[0]?.steps?.[0]?.step).toBe(FEED_COLLATE_STEP);
      expect(children[0]?.steps?.[0]?.params).toEqual({ feedJobId: jobId });
      expect(children[0]?.schedule).toBeUndefined();
      // The collate child is monolith by declaration: without
      // this it would inherit the root's sharded mode and fan
      // out once per shard key (twelve merges, each pruning the
      // partials the next one needs).
      expect(children[0]?.executionMode).toEqual({
        shape: "monolith",
        concurrency: "sequential",
      });
    }
  });

  it("the shard count follows the config knob per job", () => {
    const knob = feedJobKnobKey("alpaca-options-chains", "OPTIONS_CHAINS_SHARDS");
    const env = { [knob]: "3" };
    const config = resolveFeedJobConfig(env, []);
    const defs = buildAllFeedPipelineJobDefinitions(env, config);
    expect(
      ((chainsDef(defs, "alpaca-options-chains").root as Record<string, any>).processing as { shards: string[] }).shards,
    ).toEqual(["s0", "s1", "s2"]);
    // The other chains jobs keep the default: the knob is per job.
    expect(
      ((chainsDef(defs, "etrade-options-chains").root as Record<string, any>).processing as { shards: string[] }).shards,
    ).toHaveLength(100);
    // A D1 row sets the count too.
    const rowConfig = resolveFeedJobConfig(
      {},
      [
        {
          key: feedJobOptionsChainsShardsKey("public-options-chains"),
          valueJson: "2",
          updatedAtMs: Date.now(),
        },
      ],
    );
    const rowDefs = buildAllFeedPipelineJobDefinitions({}, rowConfig);
    expect(
      ((chainsDef(rowDefs, "public-options-chains").root as Record<string, any>).processing as { shards: string[] }).shards,
    ).toEqual(["s0", "s1"]);
  });

  it("quotes / fundamentals / technicals / sentiment jobs stay monolith", () => {
    const defs = buildAllFeedPipelineJobDefinitions({});
    for (const jobId of [
      "yahoo-quotes",
      "yahoo-fundamentals",
      "yahoo-technicals",
      "yahoo-sentiment",
      "alpaca-quotes",
    ]) {
      const raw = chainsDef(defs, jobId);
      const root = raw.root as Record<string, unknown>;
      expect(root.processing).toBeUndefined();
      expect(root.executionMode).toBeUndefined();
      expect(root.children).toBeUndefined();
      expect(root.steps).toEqual([{ step: FEED_PULL_STEP, params: { feedJobId: jobId } }]);
    }
  });

  it("buildFeedPipelineJobDefinition takes an explicit shard count", () => {
    const def = buildFeedJobRegistry({}).get("alpaca-options-chains")!;
    const raw = buildFeedPipelineJobDefinition(def, 2) as Record<string, any>;
    expect(raw.root.processing).toEqual({ shards: ["s0", "s1"] });
  });
});

describe("feed.pull step: sharded units (#7245)", () => {
  function stepCtx(overrides: Partial<JobStepContext>): JobStepContext {
    return {
      jobId: "alpaca-options-chains",
      runId: "run-step-1",
      nodePath: "",
      kind: "feed",
      stepIndex: 0,
      item: null,
      itemIndex: null,
      items: [],
      shardKey: null,
      params: { feedJobId: "alpaca-options-chains" },
      input: null,
      now: new Date().toISOString(),
      trigger: "manual",
      runKind: "original",
      ...overrides,
    };
  }

  async function stepHarness(symbols: string[], knobs: StubKnobs = {}) {
    const datasetStore = new InMemoryFeedDatasetStore();
    const universes = await universeStore(symbols);
    const provider = stubChainsProvider(knobs);
    let expiriesCalls = 0;
    const counting = {
      ...provider,
      getOptionExpiryDates: async (...a: Parameters<NonNullable<DataProvider["getOptionExpiryDates"]>>) => {
        expiriesCalls += 1;
        return provider.getOptionExpiryDates!(...a);
      },
    } as DataProvider;
    const registry = createFeedStepRegistry({
      registry: buildFeedJobRegistry({}),
      providerFor: () => counting,
      universeStore: universes,
      datasetStore,
      shardsFor: async () => ["s0", "s1", "s2", "s3"],
    });
    return {
      registry,
      datasetStore,
      calls: () => expiriesCalls,
    };
  }

  it("an empty partition succeeds trivially with zero counts and NO runner call", async () => {
    const h = await stepHarness(SYMBOLS_3);
    // 3 symbols over 4 shards: s3 owns no symbol.
    const handler = h.registry.resolve(FEED_PULL_STEP);
    const result = await handler(stepCtx({ shardKey: "s3" }));
    expect((result.output as Record<string, unknown>).status).toBe("completed");
    expect((result.output as Record<string, unknown>).requested).toBe(0);
    expect((result.output as Record<string, unknown>).received).toBe(0);
    expect((result.output as Record<string, unknown>).artifactId).toBeNull();
    expect(h.calls()).toBe(0);
    expect(await h.datasetStore.latest("alpaca", "options-chains")).toBeUndefined();
  });

  it("a unit partitions from the params shard list when shardsFor returns none", async () => {
    // The definition carries the shard list in the pull step's
    // params, so a host whose shardsFor read returns [] (its
    // definitions store was never ensured) still partitions:
    // s1 of s0/s1/s2 over [AAPL, MSFT, NVDA] owns [MSFT] only.
    const datasetStore = new InMemoryFeedDatasetStore();
    const universes = await universeStore(SYMBOLS_3);
    let expiriesCalls = 0;
    const provider = stubChainsProvider();
    const counting = {
      ...provider,
      getOptionExpiryDates: async (...a: Parameters<NonNullable<DataProvider["getOptionExpiryDates"]>>) => {
        expiriesCalls += 1;
        return provider.getOptionExpiryDates!(...a);
      },
    } as DataProvider;
    const registry = createFeedStepRegistry({
      registry: buildFeedJobRegistry({}),
      providerFor: () => counting,
      universeStore: universes,
      datasetStore,
      shardsFor: async () => [],
    });
    const handler = registry.resolve(FEED_PULL_STEP);
    const result = await handler(
      stepCtx({
        shardKey: "s1",
        params: { feedJobId: "alpaca-options-chains", shards: ["s0", "s1", "s2"] },
      }),
    );
    const output = result.output as Record<string, unknown>;
    expect(output.status).toBe("completed");
    expect(output.requested).toBe(1);
    expect(output.received).toBe(1);
    expect(expiriesCalls).toBe(1);
    const artifact = await datasetStore.latest("alpaca", "options-chains");
    expect(artifact?.chains.map((r) => r.symbol)).toEqual(["MSFT"]);
  });

  it("a sharded failed unit returns its output (with its failed artifact) instead of throwing", async () => {
    const h = await stepHarness(["NVDA"], { throwExpiriesFor: new Set(["NVDA"]) });
    const handler = h.registry.resolve(FEED_PULL_STEP);
    const result = await handler(stepCtx({ shardKey: "s0" }));
    const output = result.output as Record<string, unknown>;
    expect(output.status).toBe("failed");
    expect(typeof output.artifactId).toBe("string");
    expect(output.requested).toBe(1);
    expect(output.received).toBe(0);
    expect(typeof output.startedAt).toBe("string");
    const artifact = await h.datasetStore.latest("alpaca", "options-chains");
    expect(artifact?.run.status).toBe("failed");
    expect(artifact?.run.codedError).toBe(FEED_JOB_CODES.noChainsReturned);
  });

  it("a monolith failed unit still throws, exactly as before", async () => {
    const h = await stepHarness(["NVDA"], { throwExpiriesFor: new Set(["NVDA"]) });
    const handler = h.registry.resolve(FEED_PULL_STEP);
    await expect(handler(stepCtx({ shardKey: null }))).rejects.toThrow(
      /FEED_NO_CHAINS_RETURNED/,
    );
  });

  it("a successful pull output carries startedAt for the collation", async () => {
    const h = await stepHarness(["AAPL"]);
    const handler = h.registry.resolve(FEED_PULL_STEP);
    const result = await handler(stepCtx({ shardKey: "s0" }));
    const output = result.output as Record<string, unknown>;
    expect(output.status).toBe("completed");
    expect(output.startedAt).toBe(
      (await h.datasetStore.latest("alpaca", "options-chains"))?.run.startedAt,
    );
    expect(output.freshness).toBe(
      (await h.datasetStore.latest("alpaca", "options-chains"))?.run.finishedAt,
    );
  });
});

describe("feed.collate step (#7245)", () => {
  function collateCtx(input: unknown, runId = "run-collate-1"): JobStepContext {
    return {
      jobId: "alpaca-options-chains",
      runId,
      nodePath: "0",
      kind: "feed",
      stepIndex: 0,
      item: null,
      itemIndex: null,
      items: [],
      shardKey: null,
      params: { feedJobId: "alpaca-options-chains" },
      input,
      now: new Date().toISOString(),
      trigger: "manual",
      runKind: "original",
    };
  }

  async function collateHarness() {
    const datasetStore = new InMemoryFeedDatasetStore();
    const registry = createFeedStepRegistry({
      registry: buildFeedJobRegistry({}),
      providerFor: () => undefined,
      universeStore: null,
      datasetStore,
    });
    return { datasetStore, handler: registry.resolve(FEED_COLLATE_STEP) };
  }

  function chainRow(
    symbol: string,
    expiries: ETradeOptionExpireDate[],
  ): FeedOptionsChainRow {
    return {
      symbol,
      expiries,
      chains: expiries.map((e) => stubChain(symbol, e)),
      fetchErrors: [],
    };
  }

  function runRecord(overrides: Record<string, unknown>) {
    return {
      runId: "run-collate-1",
      trigger: "manual",
      startedAt: new Date(Date.now() - 1000).toISOString(),
      finishedAt: new Date().toISOString(),
      status: "completed",
      requested: 1,
      received: 1,
      failed: 0,
      missingSymbols: [],
      codedError: null,
      errorMessage: null,
      ...overrides,
    };
  }

  async function storePartial(
    store: InMemoryFeedDatasetStore,
    rows: FeedOptionsChainRow[],
    runOverrides: Record<string, unknown>,
  ): Promise<FeedDatasetArtifact> {
    return store.store({
      jobId: "alpaca-options-chains",
      sourceId: "alpaca",
      dataset: "options-chains",
      elements: ["optionsChains"],
      universe: {
        kind: "index",
        index: "nasdaq100",
        label: "Nasdaq-100",
        snapshotDate: null,
        sourceLabel: null,
        size: rows.length,
      },
      providerId: "alpaca",
      asOf: new Date().toISOString(),
      quotes: [],
      chains: rows,
      run: runRecord(runOverrides) as FeedDatasetArtifact["run"],
      nowIso: new Date().toISOString(),
      deferPrune: true,
    });
  }

  function unitOutput(artifact: FeedDatasetArtifact) {
    return {
      feedJobId: "alpaca-options-chains",
      sourceId: "alpaca",
      dataset: "options-chains",
      feedRunId: artifact.run.runId,
      artifactId: artifact.id,
      status: artifact.run.status,
      requested: artifact.run.requested,
      received: artifact.run.received,
      failed: artifact.run.failed,
      missingSymbols: artifact.run.missingSymbols,
      requestedSymbols: artifact.chains?.map((r) => r.symbol) ?? [],
    };
  }

  it("merges 2 partial artifacts into one complete artifact with all symbols, rows in order", async () => {
    const h = await collateHarness();
    const [e30, e90] = [expiryDaysOut(30), expiryDaysOut(90)];
    const a = await storePartial(h.datasetStore, [chainRow("MSFT", [e90, e30])], {
      requested: 1,
      received: 1,
    });
    const b = await storePartial(h.datasetStore, [chainRow("AAPL", [e30, e90])], {
      requested: 1,
      received: 1,
    });
    const result = await h.handler(
      collateCtx({ s0: unitOutput(a), s1: unitOutput(b) }),
    );
    const output = result.output as Record<string, unknown>;
    expect(output.status).toBe("completed");
    expect(output.requested).toBe(2);
    expect(output.received).toBe(2);
    expect(output.failed).toBe(0);
    const merged = await h.datasetStore.get(output.artifactId as string);
    expect(merged?.chains?.map((r) => r.symbol)).toEqual(["AAPL", "MSFT"]);
    // Rows in ascending-expiry order inside each symbol, even
    // when the unit stored them out of order.
    expect(merged?.chains?.[1]?.expiries.map((e) => `${e.year}-${e.month}-${e.day}`)).toEqual(
      [e30, e90].map((e) => `${e.year}-${e.month}-${e.day}`),
    );
    expect(merged?.run.runId).toBe("run-collate-1");
    expect(merged?.run.requested).toBe(2);
    expect(merged?.run.received).toBe(2);
    // latestUsable is the complete dataset, not a partial unit.
    expect((await h.datasetStore.latestUsable("alpaca", "options-chains"))?.id).toBe(
      merged?.id,
    );
  });

  it("dedupes a symbol produced by two units, merging its chains by expiry", () => {
    const [e30, e90] = [expiryDaysOut(30), expiryDaysOut(90)];
    const merged = mergeFeedOptionsChainRows([
      [chainRow("AAPL", [e30])],
      [chainRow("AAPL", [e90, e30])],
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.expiries).toHaveLength(2);
    expect(merged[0]?.chains).toHaveLength(2);
    expect(merged[0]?.chains.map((c) => c.selectedExpiry?.day)).toEqual([
      e30.day,
      e90.day,
    ]);
  });

  it("one failed unit among good ones still completes, with the merged failed count", async () => {
    const h = await collateHarness();
    const [e30] = [expiryDaysOut(30)];
    const good = await storePartial(h.datasetStore, [chainRow("AAPL", [e30])], {
      requested: 1,
      received: 1,
    });
    const bad = await storePartial(h.datasetStore, [], {
      status: "failed",
      requested: 1,
      received: 0,
      failed: 1,
      missingSymbols: ["NVDA"],
      codedError: FEED_JOB_CODES.noChainsReturned,
      errorMessage: "no chains",
    });
    const result = await h.handler(
      collateCtx({ s0: unitOutput(good), s1: unitOutput(bad) }),
    );
    const output = result.output as Record<string, unknown>;
    expect(output.status).toBe("completed");
    expect(output.requested).toBe(2);
    expect(output.received).toBe(1);
    expect(output.failed).toBe(1);
    expect(output.missingSymbols).toEqual(["NVDA"]);
  });

  it("all units failed throws with the merged coded error (after storing the failed merge)", async () => {
    const h = await collateHarness();
    const bad = await storePartial(h.datasetStore, [], {
      status: "failed",
      requested: 1,
      received: 0,
      failed: 1,
      missingSymbols: ["NVDA"],
      codedError: FEED_JOB_CODES.noChainsReturned,
      errorMessage: "no chains",
    });
    await expect(
      h.handler(collateCtx({ s0: unitOutput(bad), s1: unitOutput(bad) })),
    ).rejects.toThrow(/FEED_NO_CHAINS_RETURNED/);
    const latest = await h.datasetStore.latest("alpaca", "options-chains");
    expect(latest?.run.status).toBe("failed");
    expect(latest?.run.requested).toBe(2);
    expect(latest?.run.received).toBe(0);
  });

  it("an empty universe (all units trivial) collates to a completed 0/0 run", async () => {
    const h = await collateHarness();
    const trivial = {
      feedJobId: "alpaca-options-chains",
      sourceId: "alpaca",
      dataset: "options-chains",
      feedRunId: "run-collate-1",
      artifactId: null,
      status: "completed",
      requested: 0,
      received: 0,
      failed: 0,
      missingSymbols: [],
      requestedSymbols: [],
    };
    const result = await h.handler(collateCtx({ s0: trivial, s1: trivial }));
    const output = result.output as Record<string, unknown>;
    expect(output.status).toBe("completed");
    expect(output.requested).toBe(0);
    expect(output.received).toBe(0);
    const merged = await h.datasetStore.get(output.artifactId as string);
    expect(merged?.run.status).toBe("completed");
    expect(merged?.universe.size).toBe(0);
  });

  it("a malformed hand-off refuses by name instead of fabricating a dataset", async () => {
    const h = await collateHarness();
    await expect(h.handler(collateCtx(null))).rejects.toThrow(/FEED_FETCH_FAILED/);
    await expect(h.handler(collateCtx({}))).rejects.toThrow(/FEED_FETCH_FAILED/);
  });
});

describe("sharded options-chains runs end to end (#7245)", () => {
  it("12 symbols over 12 shards collate into one complete dataset with ONE ledger row", async () => {
    const knob = feedJobKnobKey("alpaca-options-chains", "OPTIONS_CHAINS_SHARDS");
    const h = await makeHarness({
      symbols: SYMBOLS_12,
      env: { [knob]: "12" },
    });
    const dispatch = await h.control.runJob("alpaca-options-chains", {
      trigger: "manual",
    });
    const outcome = await dispatch.completion!;
    expect(outcome.state).toBe("completed");
    const artifact = await h.datasetStore.latestUsable("alpaca", "options-chains");
    expect(artifact?.run.runId).toBe(dispatch.runId);
    expect(artifact?.chains?.map((r) => r.symbol)).toEqual([...SYMBOLS_12].sort());
    expect(artifact?.run.requested).toBe(12);
    expect(artifact?.run.received).toBe(12);
    expect(artifact?.run.failed).toBe(0);
    // One job_run_records row per run — the collation writes no
    // second ledger row (the 12 partials are dataset artifacts,
    // not ledger rows).
    expect(h.runStore.listByJob("alpaca-options-chains")).toHaveLength(1);
  });

  it("the default 100 shards run 3 symbols through 97 trivial units to one complete dataset", async () => {
    const h = await makeHarness({ symbols: SYMBOLS_3 });
    const dispatch = await h.control.runJob("alpaca-options-chains", {
      trigger: "manual",
    });
    const outcome = await dispatch.completion!;
    expect(outcome.state).toBe("completed");
    const artifact = await h.datasetStore.latestUsable("alpaca", "options-chains");
    expect(artifact?.chains?.map((r) => r.symbol)).toEqual([...SYMBOLS_3].sort());
    expect(artifact?.run.requested).toBe(3);
    expect(artifact?.run.received).toBe(3);
    expect(h.runStore.listByJob("alpaca-options-chains")).toHaveLength(1);
  });

  it("one failed symbol still completes the run with the merged failed count", async () => {
    const knob = feedJobKnobKey("alpaca-options-chains", "OPTIONS_CHAINS_SHARDS");
    const h = await makeHarness({
      symbols: SYMBOLS_12,
      env: { [knob]: "12" },
      providerKnobs: { throwExpiriesFor: new Set(["NVDA"]) },
    });
    const dispatch = await h.control.runJob("alpaca-options-chains", {
      trigger: "manual",
    });
    const outcome = await dispatch.completion!;
    expect(outcome.state).toBe("completed");
    const artifact = await h.datasetStore.latestUsable("alpaca", "options-chains");
    expect(artifact?.run.received).toBe(11);
    expect(artifact?.run.failed).toBe(1);
    expect(artifact?.run.missingSymbols).toEqual(["NVDA"]);
    expect(artifact?.chains?.some((r) => r.symbol === "NVDA")).toBe(false);
  });

  it("every symbol failing fails the run named with the merged coded error", async () => {
    const knob = feedJobKnobKey("alpaca-options-chains", "OPTIONS_CHAINS_SHARDS");
    const h = await makeHarness({
      symbols: SYMBOLS_3,
      env: { [knob]: "3" },
      providerKnobs: { throwExpiriesFor: new Set(SYMBOLS_3) },
    });
    const dispatch = await h.control.runJob("alpaca-options-chains", {
      trigger: "manual",
    });
    const outcome = await dispatch.completion!;
    expect(outcome.state).toBe("failed");
    expect(outcome.error).toMatch(/FEED_NO_CHAINS_RETURNED/);
    // The merged failed artifact is stored; it is never usable.
    const latest = await h.datasetStore.latest("alpaca", "options-chains");
    expect(latest?.run.status).toBe("failed");
    expect(latest?.run.requested).toBe(3);
    expect(latest?.run.received).toBe(0);
    expect(await h.datasetStore.latestUsable("alpaca", "options-chains")).toBeUndefined();
    expect(h.runStore.listByJob("alpaca-options-chains")).toHaveLength(1);
  });
});

describe("feed dataset store get() + deferred prune (#7245)", () => {
  it("in-memory get(id) returns the artifact by id and undefined for unknown ids", async () => {
    const store = new InMemoryFeedDatasetStore();
    const stored = await store.store({
      jobId: "alpaca-options-chains",
      sourceId: "alpaca",
      dataset: "options-chains",
      elements: ["optionsChains"],
      universe: {
        kind: "index",
        index: "nasdaq100",
        label: "Nasdaq-100",
        snapshotDate: null,
        sourceLabel: null,
        size: 1,
      },
      providerId: "alpaca",
      asOf: new Date().toISOString(),
      quotes: [],
      chains: [],
      run: {
        runId: "run-get-1",
        trigger: "manual",
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        status: "completed",
        requested: 1,
        received: 0,
        failed: 1,
        missingSymbols: ["AAPL"],
        codedError: null,
        errorMessage: null,
      },
      nowIso: new Date().toISOString(),
    });
    expect((await store.get(stored.id))?.run.runId).toBe("run-get-1");
    expect(await store.get("no-such-id")).toBeUndefined();
  });
});
