// @vitest-environment node
/**
 * Issue #3537 — the analyze-job copilot tools.
 *
 * "Analyze the Yahoo dataset and show its status" must work
 * through the General Copilot's tool catalog: run_analyze_job /
 * get_analyze_job_status / list_analyze_jobs / manage_analyze_job
 * dispatch over the Worker-side pipeline dispatcher (the
 * pipeline host's
 * control plane, #3543) — the same operations the UX surface
 * makes, never a second engine entry.
 *
 * The dispatcher is faked over an in-memory
 * control harness (the enrich_job_tools_3536 idiom; the agent RPC
 * shapes are mirrored exactly); identity rides the turn context,
 * and the door refuses without one.
 */
import { describe, it, expect } from "vitest";
import { MCP_TOOLS } from "../src/mcps/openaimp/index";
import {
  runAnalyzeJobOperation,
  getAnalyzeJobStatusOperation,
  listAnalyzeJobsOperation,
  manageAnalyzeJobOperation,
  type FloDoorContext,
} from "@supra/flo/doors";
import { MeshDoorError } from "../src/agents/orchestrator/meshDoors";
import type { McpToolContext } from "../src/patterns/interfaces";
import { JobPipelineControl, jobRunRecorderFromStore } from "../src/services/jobPipelineEngine";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import { InMemoryFeedDatasetStore } from "@supra/tap";
import { InMemoryEnrichedDatasetStore } from "../src/data/inMemoryEnrichedDatasetAdapter";
import { InMemoryAnalyzedDatasetStore } from "../src/data/inMemoryAnalyzedDatasetAdapter";
import { InMemoryIndexListStore } from "../src/data/inMemoryIndexListAdapter";
import {
  buildFeedJobRegistry,
  type FeedJobDefinition,
} from "@supra/tap";
import {
  ensureFeedPipelineJobs,
  type FeedStepDeps,
} from "@supra/tap";
import { buildEnrichJobRegistry } from "../src/services/enrichJobs";
import {
  createPipelineStepRegistry,
  ensureEnrichPipelineJobs,
} from "../src/services/enrichPipelineJobs";
import { buildAnalyzeJobRegistry } from "../src/services/analyzeJobs";
import {
  ANALYZE_PIPELINE_CATALOG,
  buildAnalyzeJobSurfaceView,
  ensureAnalyzePipelineJobs,
} from "../src/services/analyzePipelineJobs";
import type { DataProvider, DataResult, QuoteResult } from "../src/trading/dataProviders/contract";
import type { MarketDataResearchQuote } from "../src/types";
import type { Env } from "../src/types";


/** #7793: adapt the turn context to the SupraFlo door context. */
function floCtx(context: any): FloDoorContext {
  return {
    env: context.env,
    actingLogin: context.actingLogin?.(),
    sessionId: context.sessionId,
    audit: context.audit ?? (() => {}),
    getJob: context.getJob,
    listJobs: context.listJobs,
    storage: context.storage,
    traceparent: context.traceparent?.(),
    scopedJobListModes: context.scopedJobListModes,
  };
}

const T0 = Date.parse("2026-11-07T12:00:00.000Z");
const ENRICH_ID = "yahoo-quotes-enrich";
const ANALYZE_ID = `${ENRICH_ID}-analyze`;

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
  const enrichedStore = new InMemoryEnrichedDatasetStore();
  const analyzedStore = new InMemoryAnalyzedDatasetStore();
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
  const feedRegistry = buildFeedJobRegistry({});
  const stores = createInMemoryJobPipelineStores();
  const feedDeps: FeedStepDeps = {
    registry: feedRegistry,
    providerFor: (def: FeedJobDefinition) => (def.sourceId === "yahoo" ? provider : undefined),
    universeStore,
    datasetStore,
  };
  const control = new JobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromStore(new InMemoryJobRunRecordStore()),
    steps: createPipelineStepRegistry(
      feedDeps,
      {
        registry: buildEnrichJobRegistry({}),
        datasetStore,
        enrichedStore,
      },
      {
        registry: buildAnalyzeJobRegistry({}),
        enrichedStore,
        analyzedStore,
      },
    ),
    now: () => new Date(T0),
  });
  await ensureFeedPipelineJobs(control, stores, {});
  await ensureEnrichPipelineJobs(control, stores, {});
  await ensureAnalyzePipelineJobs(control, stores, {});
  const surface = async (jobId: string) => {
    const entry = ANALYZE_PIPELINE_CATALOG.find((e) => e.jobId === jobId)!;
    return buildAnalyzeJobSurfaceView({
      entry,
      analyzedStore,
      registry: buildAnalyzeJobRegistry({}),
      pipeline: await control.getJob(jobId).catch(() => null),
      nowMs: Date.now(),
    });
  };
  const runOutcome = async (dispatch: { runId: string; completion?: Promise<{ state: string; error?: string }> }, jobId: string) => {
    const outcome = await dispatch.completion!;
    return { jobId, runId: dispatch.runId, state: outcome.state, error: outcome.error };
  };
  return {
    stub: {
      runPipelineJob: async (jobId: string) => runOutcome(await control.runJob(jobId, { trigger: "manual" }), jobId),
      pausePipelineJob: async (jobId: string) => control.pauseJob(jobId),
      resumePipelineJob: async (jobId: string) => runOutcome(await control.resumeJob(jobId, { trigger: "manual" }), jobId),
      cancelPipelineJob: async (jobId: string) => control.cancelJob(jobId),
      retryPipelineJob: async (jobId: string) => runOutcome(await control.retryJob(jobId, { trigger: "manual" }), jobId),
      getFeedJobSurfaceStatus: async () => {
        throw new Error("not exercised by this suite");
      },
      listFeedJobSurfaceStatuses: async () => [],
      getEnrichJobSurfaceStatus: async () => {
        throw new Error("not exercised by this suite");
      },
      listEnrichJobSurfaceStatuses: async () => [],
      getAnalyzeJobSurfaceStatus: surface,
      listAnalyzeJobSurfaceStatuses: async () =>
        Promise.all(ANALYZE_PIPELINE_CATALOG.map((e) => surface(e.jobId))),
    },
    datasetStore,
    enrichedStore,
    analyzedStore,
  };
}

async function makeContext(withIdentity = true) {
  const { stub, datasetStore, enrichedStore, analyzedStore } = await makeStub();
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
  return { context, audits, stub, datasetStore, enrichedStore, analyzedStore };
}

describe("analyze-job copilot tools (#3537)", () => {
  it("the catalog carries the four analyze-job tools", () => {
    const names = MCP_TOOLS.map((d) => d.name);
    // Issue #3917: the catalog SIZE is not pinned here — one new tool would
    // rewrite this line in eleven suites. The tool↔scope accounting pin lives
    // in tests/tool_attribution_audit_1763.test.ts (sets must match exactly).
    for (const name of ["mcp_flo_run_analyze_job", "mcp_flo_get_analyze_job_status", "mcp_flo_list_analyze_jobs", "mcp_flo_manage_analyze_job"]) {
      expect(names).toContain(name);
    }
  });

  it("run_analyze_job analyzes the persisted enriched copy and returns its status", async () => {
    const { context, audits, stub } = await makeContext();
    // The chain runs first (feed copy → enriched copy are the inputs).
    await stub.runPipelineJob("yahoo-quotes");
    await stub.runPipelineJob(ENRICH_ID);
    const result = (await runAnalyzeJobOperation.handler({ source: "yahoo analyze" }, floCtx(context))) as any;
    expect(result.jobId).toBe(ANALYZE_ID);
    expect(result.state).toBe("completed");
    expect(result.status.analyze.snapshot.rowsPersisted).toBe(2);
    expect(result.status.analyze.snapshot.summary.symbols).toBe(2);
    expect(audits.map((a) => a.type)).toContain("mcp.tool_called");
  });

  it("run_analyze_job with no persisted enriched copy surfaces the refusal, never a fake success", async () => {
    const { context } = await makeContext();
    const result = (await runAnalyzeJobOperation.handler({ source: "analyze alpaca" }, floCtx(context))) as any;
    expect(result.state).toBe("failed");
    expect(result.error).toContain("ANALYZE_INPUT_MISSING");
    expect(result.status.analyze.state).toBe("ready"); // the failed run IS recorded
    expect(result.status.analyze.snapshot).toBeNull(); // but no usable copy exists
  });

  it("get + list report the merged status the UX renders", async () => {
    const { context, stub } = await makeContext();
    await stub.runPipelineJob("yahoo-quotes");
    await stub.runPipelineJob(ENRICH_ID);
    await runAnalyzeJobOperation.handler({ source: "yahoo analyze" }, floCtx(context));
    const status = (await getAnalyzeJobStatusOperation.handler({ source: ANALYZE_ID }, floCtx(context))) as any;
    expect(status.jobId).toBe(ANALYZE_ID);
    expect(status.analyze.snapshot.inputRunId).toBeTruthy();
    const list = (await listAnalyzeJobsOperation.handler({}, floCtx(context))) as any;
    expect(list.jobs).toHaveLength(4); // #7523: 19 → 4 (see analyze_pipeline_jobs).
    expect(list.jobs.map((j: any) => j.jobId)).toContain(ANALYZE_ID);
  });

  it("manage_analyze_job retry re-runs through the control plane", async () => {
    const { context, stub } = await makeContext();
    await stub.runPipelineJob("yahoo-quotes");
    await stub.runPipelineJob(ENRICH_ID);
    await runAnalyzeJobOperation.handler({ source: "yahoo analyze" }, floCtx(context));
    const managed = (await manageAnalyzeJobOperation.handler(
      { source: "yahoo analyze", action: "retry" },
      floCtx(context),
    )) as any;
    expect(managed.action).toBe("retry");
    expect(managed.run.state).toBe("completed");
  });

  it("the door refuses without an acting identity, and unknown names by code", async () => {
    const { context } = await makeContext(false);
    await expect(
      runAnalyzeJobOperation.handler({ source: "yahoo analyze" }, floCtx(context)),
    ).rejects.toMatchObject({ code: "identity_required" });
    const identified = (await makeContext()).context;
    await expect(
      getAnalyzeJobStatusOperation.handler({ source: "analyze bitcoin" }, floCtx(identified)),
    ).rejects.toBeInstanceOf(MeshDoorError);
    await expect(
      getAnalyzeJobStatusOperation.handler({ source: "analyze bitcoin" }, floCtx(identified)),
    ).rejects.toMatchObject({ code: "analyze_job_not_found" });
  });
});
