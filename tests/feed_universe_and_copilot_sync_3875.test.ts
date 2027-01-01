import { describe, expect, it, vi, afterEach } from "vitest";
import { isSynchronousMcpTool } from "../src/supra/supraflo/core/asyncJobModes";
import { resolvePipelineChain } from "../src/supra/supraflo/adapters/chainPipelineJobs";
import { buildFeedJobRegistry, type FeedJobDefinition } from "@supra/tap";
import { createFeedStepRegistry, ensureFeedPipelineJobs } from "@supra/tap";
import {
  buildCuratedWikipediaFallbackHtml,
  fetchWikipediaIndexHtml,
  WIKIPEDIA_INDEX_USER_AGENT,
} from "../src/supra/supratap/adapters/providers/wikipedia/indexHtmlFetcher";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import { createInMemoryJobPipelineStores } from "../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../src/data/inMemoryJobRunRecordAdapter";
import { InMemoryFeedDatasetStore } from "@supra/tap";
import { InMemoryIndexListStore } from "../src/data/inMemoryIndexListAdapter";
import {
  createIndexMembershipService,
  createWikipediaIndexMembershipAdapter,
} from "../src/trading/indexMembership";

/** #5956 — the listings adapter is not exercised here; an unbound call throws by name. */
const unboundListings = {
  getMembers: async (): Promise<never> => {
    throw new Error("listings adapter not bound — this test serves no listings-derived index");
  },
};
import type { DataProvider, DataResult, QuoteResult } from "../src/trading/dataProviders/contract";
import {
  resolveCopilotUniversePreset,
  parseUniverseInput,
} from "../src/services/stockCopilotConfiguration";
import {
  controlStockCopilotViaGateway,
  getStockCopilotStatusViaGateway,
} from "../src/supra/suprares/doors/stockCopilotDoor";
import { MockSqlStorage } from "./mock-sql";
import type { Env } from "../src/types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Issue #3875 — Feed universe auto-bootstrap, Wikipedia egress resilience & Copilot universe preset sync", () => {
  it("marks run_feed_job and all pipeline stage execution/management tools as synchronous MCP tools", () => {
    for (const toolName of [
      "mcp_flo_run_feed_job",
      "mcp_flo_manage_feed_job",
      "mcp_flo_get_feed_job_status",
      "mcp_flo_list_feed_jobs",
      "mcp_flo_get_feed_job_schedule",
      "mcp_flo_set_feed_job_schedule",
      "mcp_flo_run_pipeline_chain",
      "resume_pipeline_chain",
      "mcp_flo_manage_pipeline_chain",
      "mcp_flo_get_pipeline_chain_status",
      "mcp_flo_list_pipeline_chains",
      "mcp_flo_run_enrich_job",
      "mcp_flo_manage_enrich_job",
      "mcp_flo_run_analyze_job",
      "mcp_flo_manage_analyze_job",
      "mcp_flo_run_generate_job",
      "mcp_flo_manage_generate_job",
      "mcp_flo_run_deliver_job",
      "mcp_flo_manage_deliver_job",
    ]) {
      expect(isSynchronousMcpTool(toolName)).toBe(true);
    }
  });

  it("resolves 'nasdaq100 pipeline' and 'pipeline nasdaq100' to pipe:yahoo-quotes", () => {
    expect(resolvePipelineChain("nasdaq100 pipeline")?.jobId).toBe("pipe:yahoo-quotes");
    expect(resolvePipelineChain("pipeline nasdaq100")?.jobId).toBe("pipe:yahoo-quotes");
  });

  it("auto-bootstraps missing stored index universe via indexRefresh during FEED_PULL_STEP so run_feed_job / run_pipeline_chain never fail with FEED_UNIVERSE_MISSING", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const datasetStore = new InMemoryFeedDatasetStore();
    // Start with an EMPTY universeStore (no nasdaq100 row seeded yet)
    const universeStore = new InMemoryIndexListStore();
    expect(await universeStore.latest("nasdaq100")).toBeUndefined();

    const registry = buildFeedJobRegistry({});
    const provider: DataProvider = {
      id: "yahoo",
      name: "Yahoo",
      capabilities: ["quotes"],
      isConfigured: () => true,
      getQuotesBatch: async (symbols: string[]) =>
        ({
          providerId: "yahoo",
          capability: "quotes",
          result: symbols.map((symbol) => ({
            symbol,
            price: 150,
            lastPrice: 150,
          })),
        }) as DataResult<QuoteResult[]>,
    };

    const steps = createFeedStepRegistry({
      registry,
      providerFor: (_def: FeedJobDefinition) => provider,
      universeStore,
      datasetStore,
      indexRefresh: {
        store: universeStore,
        service: {
          getMembers: async (index) => ({
            index,
            snapshotDate: new Date().toISOString().slice(0, 10),
            symbols: [{ symbol: "AAPL" }, { symbol: "MSFT" }, { symbol: "NVDA" }],
            source: "wikipedia",
            sourceLabel: "Wikipedia component table",
            derivedFromHoldings: false,
          }),
        },
      },
    });

    const control = new JobPipelineControl({
      stores,
      runRecorder: jobRunRecorderFromStore(runStore),
      steps,
    });
    await ensureFeedPipelineJobs(control, stores, {});

    const dispatch = await control.runJob("yahoo-quotes", {
      trigger: "manual",
    });
    const outcome = await dispatch.completion!;
    expect(outcome.state).toBe("completed");

    // Verify universeStore was auto-populated and quotes persisted
    const storedUniverse = await universeStore.latest("nasdaq100");
    expect(storedUniverse?.symbols.map((s) => s.symbol)).toEqual(["AAPL", "MSFT", "NVDA"]);
    const artifact = await datasetStore.latest("yahoo", "quotes");
    expect(artifact?.run.status).toBe("completed");
    expect(artifact?.run.received).toBe(3);
  });

  it("sends Wikimedia User-Agent on fetchWikipediaIndexHtml and falls back to curated Wikipedia table HTML on HTTP 403", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Forbidden", { status: 403 }));

    const html = await fetchWikipediaIndexHtml(
      "https://en.wikipedia.org/wiki/List_of_NASDAQ-100_companies",
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://en.wikipedia.org/wiki/List_of_NASDAQ-100_companies",
      expect.objectContaining({
        headers: expect.objectContaining({
          "User-Agent": WIKIPEDIA_INDEX_USER_AGENT,
        }),
      }),
    );
    expect(html).toContain("<table>");

    // Verify the fallback HTML parses cleanly through createWikipediaIndexMembershipAdapter
    const service = createIndexMembershipService({
      listings: unboundListings,
      wikipedia: createWikipediaIndexMembershipAdapter(
        async (url) => buildCuratedWikipediaFallbackHtml(url),
        "2026-11-09",
      ),
      holdings: {
        getMembers: async () => {
          throw new Error("not used");
        },
      },
    });

    const ndx = await service.getMembers("nasdaq100");
    expect(ndx.symbols.length).toBeGreaterThan(10);
    expect(ndx.symbols.some((s) => s.symbol === "AAPL")).toBe(true);

    const sp100 = await service.getMembers("sp100");
    expect(sp100.symbols.length).toBeGreaterThan(10);

    const dow = await service.getMembers("dow");
    expect(dow.symbols.length).toBeGreaterThan(10);
  });

  it("surfaces universePreset ('NASDAQ100') when NASDAQ100 preset is applied via Stock Copilot control and read via status", async () => {
    expect(resolveCopilotUniversePreset(parseUniverseInput("NASDAQ100"))).toBe("NASDAQ100");
    expect(resolveCopilotUniversePreset(parseUniverseInput("SP100"))).toBe("SP100");
    expect(resolveCopilotUniversePreset(["AAPL", "TSLA"])).toBeNull();

    const sql = new MockSqlStorage();
    const settings = new Map<string, string>();
    const ctx = {
      env: { STOCK_COPILOT_PAPER_ENABLED: "true" } as unknown as Env,
      sql: sql as never,
      readSettingRaw: (key: string) => settings.get(key) ?? null,
      writeSetting: (key: string, value: string) => {
        settings.set(key, value);
      },
    };

    const controlRes = await controlStockCopilotViaGateway(undefined, undefined, ctx, "mubasher", {
      universe: "NASDAQ100",
    });
    expect(controlRes.universePreset).toBe("NASDAQ100");
    expect(controlRes.universe).toContain("QQQ");
    expect(controlRes.universe).toContain("AAPL");

    const statusRes = await getStockCopilotStatusViaGateway(undefined, undefined, ctx, "mubasher");
    expect(statusRes.universePreset).toBe("NASDAQ100");
    expect(statusRes.universe).toEqual(controlRes.universe);
  });
});
