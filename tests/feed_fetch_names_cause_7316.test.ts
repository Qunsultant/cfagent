/**
 * Issue #7316 (defect (b) of the stockscr fix program, #6251 verification) —
 * the Alpaca feed fetch fails 0 of 25 and the step error names nothing.
 *
 * 2026-12-07 live failure (CAIO verification, 0 of 7 universes):
 *   Step "feed.pull" ... failed: FEED_FETCH_FAILED: feed job
 *   "alpaca-quotes" run run:mxdex2eh-1 failed (25 requested,
 *   0 received).
 * The runner had already captured the cause (errorMessage on the feed run
 * record) but the step error dropped it, and FeedRunResult carried no
 * errorMessage field — so the cause could not travel from the runner to
 * the step error.
 *
 * These tests pin the fix:
 * 1. A provider throw records FEED_FETCH_FAILED with the scrubbed cause
 *    on the run result AND on the stored run record.
 * 2. The feed.pull step error names the cause in the job history.
 * 3. (#7523) An unconfigured provider is refused up front:
 *    FEED_JOB_NOT_CONFIGURED, recorded, with no fetch attempted —
 *    the "unconfigured" candidate from the Dec 7 run is named
 *    before the fetch, never hidden behind FEED_FETCH_FAILED.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import { InMemoryFeedDatasetStore } from "@supra/tap";
import { InMemoryIndexListStore } from "../src/data/inMemoryIndexListAdapter";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import { InMemoryMessagingAdapter } from "../src/messaging/inMemoryMessagingAdapter";
import {
  ALPACA_QUOTES_JOB_ID,
  buildFeedJobRegistry,
  FEED_JOB_CODES,
  runFeedJob,
} from "@supra/tap";
import {
  createFeedStepRegistry,
  ensureFeedPipelineJobs,
} from "@supra/tap";
import type { DataProvider } from "../src/trading/dataProviders/contract";

// Dynamic dates (no fixed dates): freshness compares against the
// wall clock, so T0 is today noon UTC and the snapshot yesterday.
const _today = new Date();
const T0 = Date.UTC(_today.getUTCFullYear(), _today.getUTCMonth(), _today.getUTCDate(), 12);
const SNAPSHOT_DATE = new Date(T0 - 24 * 3600_000).toISOString().slice(0, 10);
const iso = (ms: number) => new Date(ms).toISOString();
const SYMBOLS = ["AAPL", "MSFT", "NVDA", "AMZN"];
// The Dec 7 throw, verbatim in shape: a named Alpaca failure from
// inside getQuotes (HTTP non-2xx branch).
const ALPACA_THROW = new Error("Alpaca batch quotes HTTP 401 (feed=default)");

async function nasdaq100UniverseStore() {
  const store = new InMemoryIndexListStore();
  await store.store({
    index: "nasdaq100",
    snapshotDate: SNAPSHOT_DATE,
    symbols: SYMBOLS.map((symbol) => ({ symbol })),
    source: "wikipedia",
    sourceLabel: "Wikipedia (Nasdaq-100 table)",
    derivedFromHoldings: false,
    nowIso: iso(T0 - 24 * 3600_000),
  });
  return store;
}

function throwingProvider(): DataProvider {
  return {
    id: "alpaca",
    name: "Alpaca",
    capabilities: ["quotes"],
    isConfigured: () => true,
    getQuotesBatch: async () => {
      throw ALPACA_THROW;
    },
  };
}

function unconfiguredProvider(calls: { fetch: number }): DataProvider {
  return {
    id: "alpaca",
    name: "Alpaca",
    capabilities: ["quotes"],
    isConfigured: () => false,
    getQuotesBatch: async () => {
      calls.fetch += 1;
      throw ALPACA_THROW;
    },
  };
}

describe("feed failure names its cause (#7316)", () => {
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); vi.setSystemTime(T0); });
  afterEach(() => { vi.useRealTimers(); });
  it("runFeedJob: a provider throw records FEED_FETCH_FAILED with the cause on the result and the stored run", async () => {
    const datasetStore = new InMemoryFeedDatasetStore();
    const result = await runFeedJob(
      buildFeedJobRegistry({}),
      {
        provider: throwingProvider(),
        universeStore: await nasdaq100UniverseStore(),
        datasetStore,
      },
      ALPACA_QUOTES_JOB_ID,
      { runId: "feed-run-7316-cause", now: () => new Date(T0) },
    );
    expect(result.status).toBe("failed");
    expect(result.codedError).toBe(FEED_JOB_CODES.fetchFailed);
    expect(result.requested).toBe(4);
    expect(result.received).toBe(0);
    expect(result.errorMessage ?? "").toContain(
      "Alpaca batch quotes HTTP 401",
    );
    const artifact = await datasetStore.latest("alpaca", "quotes");
    expect(artifact?.run.codedError).toBe(FEED_JOB_CODES.fetchFailed);
    expect(artifact?.run.errorMessage ?? "").toContain(
      "Alpaca batch quotes HTTP 401",
    );
  });

  it("runFeedJob: an unconfigured provider is refused up front — FEED_JOB_NOT_CONFIGURED, no fetch attempted", async () => {
    const datasetStore = new InMemoryFeedDatasetStore();
    const calls = { fetch: 0 };
    const result = await runFeedJob(
      buildFeedJobRegistry({}),
      {
        provider: unconfiguredProvider(calls),
        universeStore: await nasdaq100UniverseStore(),
        datasetStore,
      },
      ALPACA_QUOTES_JOB_ID,
      { runId: "feed-run-7316-unconfigured", now: () => new Date(T0) },
    );
    expect(result.status).toBe("failed");
    expect(result.codedError).toBe(FEED_JOB_CODES.jobNotConfigured);
    expect(result.requested).toBe(4);
    expect(result.received).toBe(0);
    expect(result.errorMessage ?? "").toContain("not configured");
    expect(calls.fetch).toBe(0);
    const artifact = await datasetStore.latest("alpaca", "quotes");
    expect(artifact?.run.codedError).toBe(FEED_JOB_CODES.jobNotConfigured);
    expect(artifact?.run.errorMessage ?? "").toContain("not configured");
  });

  it("feed.pull: the step error names the cause in the job history", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const datasetStore = new InMemoryFeedDatasetStore();
    const universes = await nasdaq100UniverseStore();
    const messaging = new InMemoryMessagingAdapter();
    const steps = createFeedStepRegistry({
      registry: buildFeedJobRegistry({}),
      providerFor: () => throwingProvider(),
      universeStore: universes,
      datasetStore,
      shardsFor: async (jobId) =>
        (await stores.definitions.getDefinition(jobId))?.config.processing
          .shards ?? [],
      indexRefresh: {
        store: universes,
        service: {
          getMembers: async (index) => ({
            index,
            snapshotDate: SNAPSHOT_DATE,
            symbols: SYMBOLS.map((symbol) => ({ symbol })),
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
      publisher: messaging,
      steps,
      now: () => new Date(T0),
    });
    await ensureFeedPipelineJobs(control, stores, {});
    const dispatch = await control.runJob(ALPACA_QUOTES_JOB_ID, {
      trigger: "manual",
    });
    const outcome = await dispatch.completion!;
    expect(outcome.state).toBe("failed");
    expect(outcome.error).toContain("FEED_FETCH_FAILED");
    expect(outcome.error).toContain("4 requested, 0 received");
    expect(outcome.error).toContain("Alpaca batch quotes HTTP 401");
  });
});
