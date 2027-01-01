// @generated Generation: generated mirrored suite executed through scripts/supraops/generated-tests.mjs; retired equivalent manual test tests/feed_job_tools_3535.test.ts moved same PR (#8027, check (r)), titles/assertions preserved
/**
 * Issue #3535 — the feed-job copilot tools.
 *
 * "Run the Yahoo feed job and show its status" must work through
 * the General Copilot's tool catalog: run_feed_job /
 * get_feed_job_status / list_feed_jobs / manage_feed_job dispatch
 * over the Worker-side pipeline dispatcher (the pipeline
 * control plane,
 * #3543) — the same operations the UX surface makes, never a
 * second engine entry.
 *
 * The dispatcher is faked over an in-memory control
 * harness (the agent RPC shapes are mirrored exactly); identity
 * rides the turn context, and the door refuses without one.
 */
import { describe, it, expect } from "vitest";
import { MCP_TOOLS } from "../../../../src/mcps/openaimp/index";
import {
  runFeedJobOperation,
  getFeedJobStatusOperation,
  listFeedJobsOperation,
  manageFeedJobOperation,
} from "@supra/flo/operations";
import type { McpToolContext } from "../../../../src/patterns/interfaces";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
} from "../../../../src/supra/supraflo/core/jobPipelineEngine";
import { createInMemoryJobPipelineStores } from "../../../../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../../../../src/data/inMemoryJobRunRecordAdapter";
import { InMemoryFeedDatasetStore } from "@supra/tap";
import { InMemoryIndexListStore } from "../../../../src/data/inMemoryIndexListAdapter";
import { buildFeedJobRegistry, type FeedJobDefinition } from "@supra/tap";
import {
  createFeedStepRegistry,
  ensureFeedPipelineJobs,
  buildFeedJobSurfaceView,
  FEED_PIPELINE_CATALOG,
} from "@supra/tap";
import type {
  DataProvider,
  DataResult,
  QuoteResult,
} from "../../../../src/trading/dataProviders/contract";
import type { MarketDataResearchQuote } from "../../../../src/types";
import type { Env } from "../../../../src/types";

const T0 = Date.parse("2026-11-06T12:00:00.000Z");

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
    timestamp: new Date(T0).toISOString(),
  } as MarketDataResearchQuote;
}

/** A fake dispatcher mirroring the control-plane surface. */
async function makeStub() {
  const datasetStore = new InMemoryFeedDatasetStore();
  const universeStore = new InMemoryIndexListStore();
  await universeStore.store({
    index: "nasdaq100",
    snapshotDate: new Date().toISOString().slice(0, 10),
    symbols: [{ symbol: "AAPL" }, { symbol: "MSFT" }],
    source: "manual",
    sourceLabel: "Test seed",
    derivedFromHoldings: false,
  });
  const provider: DataProvider = {
    id: "yahoo",
    name: "Yahoo Finance",
    capabilities: ["quotes", "historicalBars", "fundamentals"],
    isConfigured: () => true,
    getQuotesBatch: async (symbols: string[]) =>
      ({
        providerId: "yahoo",
        capability: "quotes",
        result: symbols.map((s) => quote(s)),
      }) as DataResult<QuoteResult[]>,
  };
  const registry = buildFeedJobRegistry({});
  const stores = createInMemoryJobPipelineStores();
  const control = new JobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromStore(new InMemoryJobRunRecordStore()),
    steps: createFeedStepRegistry({
      registry,
      providerFor: (def: FeedJobDefinition) => (def.sourceId === "yahoo" ? provider : undefined),
      universeStore,
      datasetStore,
    }),
    now: () => new Date(T0),
  });
  await ensureFeedPipelineJobs(control, stores, {});
  const surface = async (jobId: string) => {
    const entry = FEED_PIPELINE_CATALOG.find((e) => e.jobId === jobId)!;
    return buildFeedJobSurfaceView({
      entry,
      datasetStore,
      registry,
      pipeline: await control.getJob(jobId).catch(() => null),
      nowMs: T0,
    });
  };
  const runOutcome = async (
    dispatch: {
      runId: string;
      completion?: Promise<{ state: string; error?: string }>;
    },
    jobId: string,
  ) => {
    const outcome = await dispatch.completion!;
    return {
      jobId,
      runId: dispatch.runId,
      state: outcome.state,
      error: outcome.error,
    };
  };
  return {
    runPipelineJob: async (jobId: string) =>
      runOutcome(await control.runJob(jobId, { trigger: "manual" }), jobId),
    pausePipelineJob: async (jobId: string) => control.pauseJob(jobId),
    resumePipelineJob: async (jobId: string) =>
      runOutcome(await control.resumeJob(jobId, { trigger: "manual" }), jobId),
    cancelPipelineJob: async (jobId: string) => control.cancelJob(jobId),
    retryPipelineJob: async (jobId: string) =>
      runOutcome(await control.retryJob(jobId, { trigger: "manual" }), jobId),
    getFeedJobSurfaceStatus: surface,
    listFeedJobSurfaceStatuses: async () =>
      Promise.all(FEED_PIPELINE_CATALOG.map((e) => surface(e.jobId))),
  };
}

async function makeContext(withIdentity = true) {
  const stub = await makeStub();
  const env = {
    // #6796 pin update (§7): the control plane is the Worker-side
    // dispatcher now — the in-memory harness is installed through
    // the PIPELINE_DISPATCHER_SEAMS dispatcher override, not faked
    // as a SCHEDULED_AGENT stub.
    PIPELINE_DISPATCHER_SEAMS: { dispatcher: stub },
  } as unknown as Env;
  const audits: Array<{ type: string }> = [];
  const context = {
    env,
    orm: undefined,
    sessionId: "session-1",
    actingLogin: () => (withIdentity ? "owner" : undefined),
    audit: (type: string) => {
      audits.push({ type });
    },
  } as unknown as McpToolContext;
  return { context, audits };
}

describe("feed-job copilot tools (#3535)", () => {
  it("the catalog carries the four feed-job tools", () => {
    const names = MCP_TOOLS.map((d) => d.name);
    // Issue #3917: the catalog SIZE is not pinned here — one new tool would
    // rewrite this line in eleven suites. The tool↔scope accounting pin lives
    // in tests/tool_attribution_audit_1763.test.ts (sets must match exactly).
    for (const name of [
      "mcp_flo_run_feed_job",
      "mcp_flo_get_feed_job_status",
      "mcp_flo_list_feed_jobs",
      "mcp_flo_manage_feed_job",
    ]) {
      expect(names).toContain(name);
    }
  });

  it("run_feed_job 'yahoo' runs the Yahoo job and returns its status", async () => {
    const { context, audits } = await makeContext();
    const result = (await runFeedJobOperation.run({ source: "yahoo" }, context)) as any;
    expect(result.jobId).toBe("yahoo-quotes");
    expect(result.state).toBe("completed");
    expect(result.status.feed.state).toBe("ready");
    expect(result.status.feed.snapshot.rowsPersisted).toBe(2);
    expect(audits.some((a) => a.type === "mcp.tool_called")).toBe(true);
  });

  it("get_feed_job_status reports the honest never-run state", async () => {
    const { context } = await makeContext();
    const result = (await getFeedJobStatusOperation.run({ source: "alpaca" }, context)) as any;
    expect(result.jobId).toBe("alpaca-quotes");
    expect(result.feed.state).toBe("never-run");
    expect(result.feed.lastRun).toBeNull();
  });

  it("list_feed_jobs returns every feed job's merged view", async () => {
    const { context } = await makeContext();
    const result = (await listFeedJobsOperation.run({}, context)) as any;
    // #4065 pin update: three options-chains jobs join the registry.
    expect(result.jobs).toHaveLength(13); // #7523: 13 parameterized jobs (15 fixed-universe retired)
    const ids = result.jobs.map((j: any) => j.jobId);
    expect(ids).toContain("wikipedia-universe"); // #6799: nasdaq job replaced by 3 group universe jobs
    expect(ids).toContain("holdings-universe");
    expect(ids).toContain("listings-universe");
    expect(ids).not.toContain("nasdaq-nasdaq100-universe");
  });

  it("manage_feed_job retries a completed run through the same plane", async () => {
    const { context } = await makeContext();
    await runFeedJobOperation.run({ source: "yahoo" }, context);
    const result = (await manageFeedJobOperation.run(
      { source: "yahoo", action: "retry" },
      context,
    )) as any;
    expect(result.jobId).toBe("yahoo-quotes");
    expect(result.action).toBe("retry");
    expect(result.run.state).toBe("completed");
    expect(result.status.feed.history).toHaveLength(2);
  });

  it("an unknown source refuses by name (feed_job_not_found)", async () => {
    const { context } = await makeContext();
    await expect(runFeedJobOperation.run({ source: "bloomberg" }, context)).rejects.toThrow(
      /No feed job matches "bloomberg"/,
    );
  });

  it("no acting identity refuses before dispatch (identity_required)", async () => {
    const { context } = await makeContext(false);
    await expect(runFeedJobOperation.run({ source: "yahoo" }, context)).rejects.toThrow(
      /requires the chat turn's acting identity/,
    );
  });
});

describe("feed.acquire consumer composition (#7665 slice B)", () => {
  it("composed feed step registry registers feed.acquire beside feed.pull and feed.universe", () => {
    const steps = createFeedStepRegistry({
      registry: buildFeedJobRegistry({}),
      providerFor: () => undefined,
      universeStore: null,
      datasetStore: null,
    });
    expect(steps.has("feed.acquire")).toBe(true);
    expect(steps.has("feed.pull")).toBe(true);
    expect(steps.has("feed.universe")).toBe(true);
  });
});
