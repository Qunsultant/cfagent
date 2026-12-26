// @vitest-environment node
/**
 * #7523 — cold-database run-path proof.
 *
 * Empty D1 -> real migrations (DDL-only, #7654) -> seeding
 * job inserts every area (smart-seeded, verified) -> FK
 * enforcement ON -> D1 limits enforced (100 bound params, 2 MB
 * value) -> seeding job through the engine -> feed job against a
 * cold 101-member universe -> chain -> deliver with no input.
 * Row counts are asserted per table, not only run state: half
 * the defects this pins were silent best-effort failures.
 * The provider is a fixture at the real provider port; every
 * store, the engine, and the step registry are production code.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_TIMEOUTS } from "../config/timeouts";
import { MockD1Database } from "./mock-d1";
import { createJobPipelineStoresFromD1 } from "../src/data/createJobPipelinePorts";
import { createD1JobRunRecordDb, D1JobRunRecordStore } from "../src/data/d1JobRunRecordAdapter";
import {
  jobRunRecorderFromD1,
  resolveLedgerAttribution,
} from "../src/data/createJobRunRecordPorts";
import { createD1JobStageEventStore } from "../src/data/d1JobStageEventAdapter";
import { createD1IndexListDb, D1IndexListStore } from "../src/data/d1IndexListAdapter";
import { D1FeedDatasetStore, createD1FeedDatasetDb } from "@supra/tap";
import {
  D1EnrichedDatasetStore,
  createD1EnrichedDatasetDb,
} from "../src/data/d1EnrichedDatasetAdapter";
import {
  D1AnalyzedDatasetStore,
  createD1AnalyzedDatasetDb,
} from "../src/data/d1AnalyzedDatasetAdapter";
import {
  D1GeneratedDatasetStore,
  createD1GeneratedDatasetDb,
} from "../src/data/d1GeneratedDatasetAdapter";
import {
  D1DeliveryDatasetStore,
  createD1DeliveryDatasetDb,
} from "../src/supra/suprapub/adapters/d1DeliveryDatasetAdapter";
import { JobPipelineControl } from "../src/supra/supraflo/core/jobPipelineEngine";
import { InMemoryMessagingAdapter } from "../src/messaging/inMemoryMessagingAdapter";
import { buildEnrichJobRegistry } from "../src/services/enrichJobs";
import { buildAnalyzeJobRegistry } from "../src/services/analyzeJobs";
import { buildGenerateJobRegistry } from "@supra/doc";
import { buildDeliverJobRegistry, runDeliverJob, ensureDeliverPipelineJobs } from "@supra/pub/jobs";
import {
  buildFeedJobRegistry,
  ensureFeedPipelineJobs,
  type FeedJobDefinition,
  type FeedStepDeps,
} from "@supra/tap";
import {
  createPipelineStepRegistry,
  ensureEnrichPipelineJobs,
} from "../src/supra/supraflo/adapters/enrichPipelineJobs";
import { ensureAnalyzePipelineJobs } from "../src/supra/supraflo/adapters/analyzePipelineJobs";
import { ensureGeneratePipelineJobs } from "../src/supra/supraflo/adapters/generatePipelineJobs";
import { ensureChainPipelineJobs } from "../src/supra/supraflo/adapters/chainPipelineJobs";
import {
  ensureSeedingJobDefinition,
  runSeedingJob,
  seedingStepDepsForHost,
  SEEDING_JOB_ID,
} from "../src/supra/supraflo/core/seeding/seedingJob";
import { resolveSeedingCadenceMinutes } from "@supra/set";
import { getPipelineDispatcher } from "../src/supra/supraflo/doors/pipelineDispatcher";
import type {
  DataProvider,
  DataResult,
  NewsResult,
  QuoteResult,
} from "../src/trading/dataProviders/contract";
import type {
  MarketDataResearchCompanyFundamentals,
  MarketDataResearchHistoricalBar,
  MarketDataResearchQuote,
} from "../src/types";

const MIG = path.resolve(__dirname, "../src/data/migrations");
// Time-invariant: the feed staleness guard reads the real clock, so a
// fixed T0 rots (the 2026-12-11 snapshot went stale on 2026-12-21 and
// turned shard 3 red on main, blocking unrelated merges).
const T0 = Date.now() - 3600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const SYMBOLS = Array.from({ length: 101 }, (_, i) => `S${i}`);
const FEED_ID = "yahoo-quotes";
const CHAIN_ID = "pipe:yahoo-quotes";

class ColdD1 extends MockD1Database {
  maxBound = 0;
  constructor() {
    super({ empty: true });
    for (const f of [
      "0000_initial_schema.sql",
      "0001_seeds.sql",
      "0002_restore_stock_market_screen.sql",
      "0003_schedule_tick_history.sql",
      "0004_spine_default_parents.sql",
      "0005_useful_princess_powerful.sql",
      "0007_job_definition_seeds.sql",
      "0008_async_jobs_d1_ledger_7505.sql",
      // #7827 item 5: seed provenance columns (fully migrated cold DB).
      "20261225235900_supraset_seed_provenance_7827.sql",
    ]) {
      this.sqlite.exec(
        readFileSync(path.join(MIG, f), "utf8").replaceAll("--> statement-breakpoint", ";"),
      );
    }
    this.sqlite.exec("PRAGMA foreign_keys = ON;");
  }
  override prepare(sql: string) {
    const inner = super.prepare(sql);
    const self = this;
    return {
      bind(...params: unknown[]) {
        self.maxBound = Math.max(self.maxBound, params.length);
        if (params.length > 100)
          throw new Error(`D1_ERROR: ${params.length} bound parameters, limit 100`);
        for (const p of params) {
          if (typeof p === "string" && new TextEncoder().encode(p).length > 2_000_000) {
            throw new Error("D1_ERROR: string value too large");
          }
        }
        return inner.bind(...params);
      },
    };
  }
  count(table: string, where = ""): number {
    const row = this.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get() as {
      n: number;
    };
    return row.n;
  }
}

function quote(symbol: string): MarketDataResearchQuote {
  return {
    symbol,
    provider: "yfinance",
    provenance: "live",
    price: 100,
    lastPrice: 100,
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

async function makeCold() {
  const d1 = new ColdD1();
  const db = d1 as unknown as D1Database;
  const stores = createJobPipelineStoresFromD1(db);
  const runStore = new D1JobRunRecordStore(createD1JobRunRecordDb(db, {} as never));
  const datasetStore = new D1FeedDatasetStore(createD1FeedDatasetDb(db));
  const enrichedStore = new D1EnrichedDatasetStore(createD1EnrichedDatasetDb(db));
  const analyzedStore = new D1AnalyzedDatasetStore(createD1AnalyzedDatasetDb(db));
  const generatedStore = new D1GeneratedDatasetStore(createD1GeneratedDatasetDb(db));
  const deliveryStore = new D1DeliveryDatasetStore(createD1DeliveryDatasetDb(db));
  const universes = new D1IndexListStore(createD1IndexListDb(db));
  await universes.store({
    index: "nasdaq100",
    snapshotDate: iso(T0).slice(0, 10),
    symbols: SYMBOLS.map((symbol) => ({ symbol })),
    source: "wikipedia",
    sourceLabel: "Wikipedia (index table)",
    derivedFromHoldings: false,
    nowIso: iso(T0 - 3600_000),
  } as never);
  // #7654 startup gate seeding leg: empty tables -> insert.
  const seeded = await runSeedingJob(
    seedingStepDepsForHost({ AGENT_DB: db }, stores.definitions, {}),
  );
  expect(seeded.definitionsTotal).toBe(53);
  const messaging = new InMemoryMessagingAdapter();
  const fakeProvider = (id: DataProvider["id"]): DataProvider => ({
    id,
    name: id,
    capabilities: ["quotes", "historicalBars", "fundamentals", "news"],
    isConfigured: () => true,
    getQuotesBatch: async (symbols: string[]) => {
      const wanted = new Set(symbols.map((s) => s.toUpperCase()));
      const result = SYMBOLS.map(quote).filter((q) => wanted.has(q.symbol));
      return { providerId: id, capability: "quotes", result } as DataResult<QuoteResult[]>;
    },
    getFundamentals: async (symbol: string) =>
      ({
        providerId: id,
        capability: "fundamentals",
        result: {
          symbol,
          marketCap: 1_000_000,
          peTrailing: 25,
        } as MarketDataResearchCompanyFundamentals,
      }) as DataResult<MarketDataResearchCompanyFundamentals>,
    getHistoricalBars: async (symbol: string) =>
      ({
        providerId: id,
        capability: "historicalBars",
        result: Array.from({ length: 30 }, (_, i) => ({
          provenance: "live",
          timestamp: iso(T0 - (29 - i) * 86400_000),
          open: 99.5,
          high: 101,
          low: 99,
          close: 100 + i,
          volume: 1_000_000,
        })) as MarketDataResearchHistoricalBar[],
      }) as DataResult<MarketDataResearchHistoricalBar[]>,
    getNews: async (symbol: string) =>
      ({
        providerId: id,
        capability: "news",
        result: [
          { headline: `${symbol} reports`, source: "Yahoo Finance", publishedAt: iso(T0), symbol },
        ],
      }) as DataResult<NewsResult>,
  });
  const shardsFor = async (jobId: string) =>
    (await stores.definitions.getDefinition(jobId))?.config.processing.shards ?? [];
  const feedDeps: FeedStepDeps = {
    registry: buildFeedJobRegistry({}),
    now: () => new Date(T0),
    providerFor: (def: FeedJobDefinition) => fakeProvider(def.sourceId),
    universeStore: universes,
    datasetStore,
    shardsFor,
    indexRefresh: null,
  };
  const control = new JobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromD1(runStore, resolveLedgerAttribution({} as never)),
    publisher: messaging,
    stageEvents: createD1JobStageEventStore(db),
    steps: createPipelineStepRegistry(
      feedDeps,
      { registry: buildEnrichJobRegistry({}), datasetStore, enrichedStore, shardsFor },
      { registry: buildAnalyzeJobRegistry({}), enrichedStore, analyzedStore, shardsFor },
      {
        registry: buildGenerateJobRegistry({}),
        analyzedStore,
        generatedStore,
        canonicalReportStore: null,
        shardsFor,
      },
      {
        registry: buildDeliverJobRegistry({}),
        generatedStore,
        deliveryStore,
        senders: {
          slack: async () => ({ ok: true }),
          email: async () => ({ ok: true }),
          webhook: async () => ({ ok: true, target: "hooks.example.com" }),
        },
        shardsFor,
      },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      seedingStepDepsForHost({ AGENT_DB: db }, stores.definitions, {}),
    ),
    now: () => new Date(T0),
  });
  return { d1, db, stores, runStore, datasetStore, deliveryStore, generatedStore, control };
}

describe("#7523 cold database run path", () => {
  it("migration DDL-only + seeding inserts every parent the run path references", async () => {
    const { d1 } = await makeCold();
    expect(d1.sqlite.prepare("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    expect(d1.count("job_pipeline_definitions")).toBe(53); // #8439 migration removed (52) + #8436 clean-reseed
    expect(d1.count("job_pipeline_definition_versions")).toBe(53);
    expect(d1.count("users", "WHERE user_login='system'")).toBe(2);
    expect(d1.count("mas_index_members")).toBe(101);
  });

  it(
    "seeding job runs its first run through the engine, then a feed job and the chain complete with one ledger row each",
    async () => {
      const h = await makeCold();
      await ensureSeedingJobDefinition(h.control, resolveSeedingCadenceMinutes({}));
      const seedDispatch = await h.control.runJob(SEEDING_JOB_ID, { trigger: "manual" });
      const seedOutcome = await seedDispatch.completion!;
      expect(seedOutcome.state).toBe("completed");
      expect(h.d1.count("agent_data_providers")).toBe(9);
      expect(h.d1.count("agent_data_provider_routes")).toBe(5);
      expect(h.d1.count("job_run_records", `WHERE job_id='${SEEDING_JOB_ID}'`)).toBe(1);

      await ensureFeedPipelineJobs(h.control, h.stores, {});
      const feedDispatch = await h.control.runJob(FEED_ID, { trigger: "manual" });
      const feedOutcome = await feedDispatch.completion!;
      expect(feedOutcome.state).toBe("completed");
      expect(h.d1.count("mas_feed_datasets")).toBe(1);
      expect(h.d1.count("job_pipeline_instances", `WHERE job_id='${FEED_ID}'`)).toBe(1);
      expect(h.d1.count("job_run_records", `WHERE job_id='${FEED_ID}'`)).toBe(1);
      expect(h.d1.count("job_stage_events")).toBeGreaterThan(0);

      await ensureEnrichPipelineJobs(h.control, h.stores, {});
      await ensureAnalyzePipelineJobs(h.control, h.stores, {});
      await ensureGeneratePipelineJobs(h.control, h.stores, {});
      await ensureDeliverPipelineJobs(h.control, h.stores, {});
      await ensureChainPipelineJobs(h.control, h.stores, {});
      const chainDispatch = await h.control.runJob(CHAIN_ID, { trigger: "manual" });
      const chainOutcome = await chainDispatch.completion!;
      expect(chainOutcome.state).toBe("completed");
      expect(h.d1.count("job_run_records", `WHERE job_id='${CHAIN_ID}'`)).toBe(1);
      expect(h.d1.count("job_delivery_datasets")).toBe(1);
      expect(h.d1.maxBound).toBeLessThanOrEqual(100);
    },
    TEST_TIMEOUTS.coldDbRunPathMs,
  );

  it("owner example shape: manual screener dispatch with timestamped chain identity stores, async FK null, ledger joined", async () => {
    const h = await makeCold();
    const chainId = "screener:manual:NASDAQ100:2026-12-11T02:44:04.821Z";
    // The screener definition is seeding-inserted; dispatch a
    // no-op-shaped run through the instance store exactly as the
    // engine stamps it, then the ledger row the settle writes.
    await h.stores.instances.saveInstance({
      jobId: "screener",
      state: "queued",
      desiredState: "none",
      currentRunId: "run:mxidttvy-1",
      runStartedAt: iso(T0),
      runTrigger: "manual",
      runKind: "original",
      runOriginId: null,
      runScheduleId: null,
      runAsyncJobId: null,
      runWorkflowInstanceId: "screen-screener-manual-NASDAQ100-2026-12-11T02-44-04-821Z",
      runDefinitionVersion: 1,
      runProvenance: { brokerId: "alpaca", dataProviderId: "alpaca", mode: null, modeSource: null },
      checkpoint: null,
      stageCheckpoint: {
        runId: "run:mxidttvy-1",
        trigger: "manual",
        kind: "original",
        units: [],
        chainId,
      },
      stageDesired: null,
      lastError: null,
      updatedAt: iso(T0),
    } as never);
    const row = h.d1.sqlite
      .prepare(
        "SELECT run_async_job_id, run_definition_version, stage_checkpoint_json FROM job_pipeline_instances WHERE job_id='screener'",
      )
      .get() as {
      run_async_job_id: string | null;
      run_definition_version: number;
      stage_checkpoint_json: string;
    };
    expect(row.run_async_job_id).toBeNull();
    expect(row.run_definition_version).toBe(1);
    expect(JSON.parse(row.stage_checkpoint_json).chainId).toBe(chainId);
  });

  it("deliver with no input records the coded failure without an FK throw", async () => {
    const h = await makeCold();
    const registry = buildDeliverJobRegistry({});
    const deliverId = `${FEED_ID}-enrich-analyze-generate-deliver`;
    const result = await runDeliverJob(
      registry,
      {
        generatedStore: h.generatedStore,
        deliveryStore: h.deliveryStore,
        senders: {
          slack: async () => ({ ok: true }),
          email: async () => ({ ok: true }),
          webhook: async () => ({ ok: true }),
        },
      } as never,
      deliverId,
      {},
    );
    expect(result.status).toBe("failed");
    expect(result.codedError).toBeTruthy();
    expect(result.artifactId).toBeNull();
    expect(h.d1.count("job_delivery_datasets")).toBe(0);
  });

  it(
    "a feed job runs through the one dispatch door the Workflows UX uses (cold DB)",
    async () => {
      // The UX route POST /api/workflow-runs/run calls
      // getPipelineDispatcher(env).runPipelineJob — this exact door.
      // Seam stated plainly: the dispatcher test seam injects the
      // fixture-provider control (an injected control owns its
      // definitions, so the feed ensure runs here; production ensure
      // is the same ensureFeedPipelineJobs), and FEED_JOB_RESIDENCY
      // =host keeps execution in-process (production default is the
      // workflow residency, which needs the Cloudflare binding).
      // Door, carrier, trigger resolution, engine, stores: production.
      const h = await makeCold();
      await ensureFeedPipelineJobs(h.control, h.stores, {});
      const env = {
        AGENT_DB: h.db,
        FEED_JOB_RESIDENCY: "host",
        PIPELINE_DISPATCHER_SEAMS: { control: h.control },
      } as never;
      const outcome = await getPipelineDispatcher(env).runPipelineJob(FEED_ID, {
        userLogin: "system",
      });
      expect(outcome.jobId).toBe(FEED_ID);
      expect(outcome.state).toBe("completed");
      expect(outcome.runId).toBeTruthy();
      // Expected vs actual counts.
      expect(h.d1.count("mas_feed_datasets")).toBe(1);
      expect(h.d1.count("job_run_records", `WHERE job_id='${FEED_ID}'`)).toBe(1);
      expect(h.d1.count("job_pipeline_instances", `WHERE job_id='${FEED_ID}'`)).toBe(1);
      expect(h.d1.count("mas_index_members")).toBe(101);
      expect(h.d1.maxBound).toBeLessThanOrEqual(100);
    },
    TEST_TIMEOUTS.coldDbRunPathMs,
  );
});
