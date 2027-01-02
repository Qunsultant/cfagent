// @vitest-environment node
/**
 * Issue #6797 (slice A2, program #6783) — pipeline-composed step
 * families onto R2: options screen, options chain, generic screener
 * steps. Seven pins.
 *
 * What this pins:
 *  - Options screen + options chain execute in the workflow residency
 *    without consulting any Durable Object: a manual-shape options
 *    run completes all eight stages, and all six chain steps run,
 *    with an env whose SCREENER_AGENT / SCHEDULED_AGENT /
 *    ORCHESTRATOR_AGENT accesses throw. (#6699 moved the report
 *    recording to the env-based path, so the screen no longer calls
 *    the orchestrator door at all.)
 *  - The production workflow composition carries the generic screener
 *    steps (enrich.screener / analyze.screener), which run over D1
 *    stores with no agent in the harness.
 *
 * What was stripped (2026-12-04, rebase onto current main):
 *  - The twelve bespoke-screener gap pins: they asserted
 *    SCREENER_AGENT_UNBOUND / createScreenerStepRegistry, both gone
 *    from the pipeline file (#6699 port, #5828 deprecate-in-place) —
 *    they failed on current main and the gap they pinned no longer
 *    exists in that form.
 *  - The screener catalog stage-list pin: the exact ten-node list is
 *    already pinned by tests/screener_store_stages_6833.test.ts (#6833).
 */
import { describe, expect, it, vi } from "vitest";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import type { JobPipelineStores   } from "@supra/flo/data/ports/jobPipelinePorts";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
  type JobPipelineDeps,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import { createBuiltinStepRegistry, JobStepRegistry } from "../src/supra/supraflo/core/jobPipelineSteps";
import {
  createJobPipelineWorkflowDeps,
  optionsStepDepsForWorkflow,
} from "../src/supra/supraflo/adapters/jobPipelineWorkflow";

import { runJobPipelineWorkflowFlow } from "../src/supra/supraflo/adapters/jobPipelineWorkflowFlow";
import { registerOptionsWorkflowSteps } from "../src/supra/supraflo/adapters/optionsPipelineJobs";
import {
  optionsScreenJobDefinition,
  optionsScreenJobId,
  OPTIONS_SCREEN_ROOT_STEP,
  OPTIONS_SCREEN_STEP,
} from "../src/workflows/optionsScreenEngine";
import { OPTIONS_PIPELINE_STAGES } from "../src/supra/supraflo/core/stageRuntimeIds";
import { DynamicOptionsScreener } from "../src/trading/optionsScreener";
import type { ETradeOptionChain, ETradeOptionExpireDate, Env } from "../src/types";
import {
  OPTIONS_CHAIN_ASSEMBLE_STEP,
  OPTIONS_CHAIN_DELIVER_STEP,
  OPTIONS_CHAIN_FEED_STEP,
  OPTIONS_CHAIN_FORMATS,
  OPTIONS_CHAIN_GENERATE_STEP,
  OPTIONS_CHAIN_SERVE_STEP,
  OPTIONS_CHAIN_STAGE_KINDS,
  OPTIONS_CHAIN_STORE_STEP,
} from "../src/services/optionsChainJobDefinition";
import {
  createOptionsChainStepRegistry,
  optionsChainStepDepsForWorkflow,
  type OptionsChainStepDeps,
} from "../src/supra/supraflo/adapters/optionsChainPipelineJobs";
import type { JobStepContext } from "../src/supra/supraflo/core/jobPipelineSteps";
import type { ShardChainContext } from "../src/types";
import {
  ANALYZE_SCREENER_STEP,
  registerScreenerAnalyzeStep,
} from "../src/supra/supraflo/adapters/analyzePipelineJobs";
import { AnalyzeJobRegistry, type AnalyzeJobDefinition } from "../src/services/analyzeJobs";
import {
  ENRICH_SCREENER_STEP,
  registerEnrichStep,
  type EnrichStepDeps,
} from "../src/supra/supraflo/adapters/enrichPipelineJobs";
import { buildEnrichJobRegistry, ENRICH_DEFAULT_ELEMENTS } from "../src/services/enrichJobs";
import { InMemoryFeedDatasetStore } from "@supra/tap";
import { InMemoryEnrichedDatasetStore } from "../src/data/inMemoryEnrichedDatasetAdapter";
import { InMemoryAnalyzedDatasetStore } from "../src/data/inMemoryAnalyzedDatasetAdapter";
import type { FeedDatasetStoreInput } from "@supra/tap";
import type { DataProviderId, IndexId, QuoteResult } from "../src/trading";
import { SCREENER_FEED_STEP } from "../src/supra/supraflo/adapters/screenerPipelineJobs";

/** An env key whose access is a test failure: the step under test must never read it. */
function armHostileGetter(env: Record<string, unknown>, key: string, accessed: string[]): void {
  // Non-enumerable: env iteration (Object.entries / spread) never trips it;
  // a direct read — the only way a step can consult the binding — does.
  Object.defineProperty(env, key, {
    enumerable: false,
    configurable: true,
    get() {
      accessed.push(key);
      throw new Error(`6797: step code read env.${key} — a DO binding it must not consult.`);
    },
  });
}

/* ------------------------------------------------------------------ */
/* Options screen                                                      */
/* ------------------------------------------------------------------ */

function expiryAtDte(dte: number): ETradeOptionExpireDate {
  const now = new Date();
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dte));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function makeChain(symbol: string): ETradeOptionChain {
  const expiry = expiryAtDte(30);
  return {
    symbol,
    underlyingPrice: 100,
    selectedExpiry: { year: expiry.year, month: expiry.month, day: expiry.day },
    pairs: [
      {
        call: {
          symbol,
          optionType: "CALL",
          strikePrice: 100,
          bid: 1.0,
          ask: 1.2,
          openInterest: 500,
          volume: 100,
        },
        put: {
          symbol,
          optionType: "PUT",
          strikePrice: 100,
          bid: 1.0,
          ask: 1.2,
          openInterest: 500,
          volume: 100,
        },
      },
    ],
  } as unknown as ETradeOptionChain;
}

// Fixture shape copied from tests/options_workflow_host_4289.test.ts
// (the manual-shape run that completes all eight stages there).
const MANUAL_REQUEST = {
  assetClass: "options",
  runIdentity: { runId: "options-host-manual" },
  trigger: "manual",
  classInput: { request: { filter: { underlyingSymbols: ["AAPL"] } } },
};

/** A journal that records every step name + result and executes the handler. */
function recordingJournal() {
  const entries = new Map<string, unknown>();
  const names: string[] = [];
  return {
    entries,
    names,
    step: {
      do: async <T>(name: string, configOrFn: unknown, maybeFn?: (ctx: never) => Promise<T>): Promise<T> => {
        names.push(name);
        const result = await (typeof configOrFn === "function" ? (configOrFn as () => Promise<T>)() : (maybeFn as (ctx: never) => Promise<T>)({ step: { name, count: 1 }, attempt: 1, config: configOrFn } as never));
        entries.set(name, result);
        return result;
      },
    },
  };
}

describe("options screen onto R2 (#6797)", () => {
  it("step constants are options.runRoot / options.runStage", () => {
    expect(OPTIONS_SCREEN_ROOT_STEP).toBe("options.runRoot");
    expect(OPTIONS_SCREEN_STEP).toBe("options.runStage");
  });

  it("the production workflow deps carry the options steps with only AGENT_DB bound", () => {
    const env = { AGENT_DB: {} } as unknown as Env;
    const deps = createJobPipelineWorkflowDeps(env);
    expect(deps.steps.has(OPTIONS_SCREEN_STEP)).toBe(true);
    expect(deps.steps.has(OPTIONS_SCREEN_ROOT_STEP)).toBe(true);
    expect(deps.invocation).toBe("workflow-shard");
  });

  it("a manual-shape run completes with no DO consulted (hostile env)", async () => {
    DynamicOptionsScreener.setTestChainsFixture({ AAPL: makeChain("AAPL") });
    try {
      const stores = createInMemoryJobPipelineStores();
      const env = {} as unknown as Record<string, unknown>;
      const doAccesses: string[] = [];
      armHostileGetter(env, "SCREENER_AGENT", doAccesses);
      armHostileGetter(env, "SCHEDULED_AGENT", doAccesses);
      // No orchestrator door either: #6699 moved the report recording
      // to the env-based path (recordPipelineGenerateReportFromEnv),
      // so the screen run must never read the ORCHESTRATOR_AGENT
      // binding at all.
      armHostileGetter(env, "ORCHESTRATOR_AGENT", doAccesses);
      const stepDeps = {
        ...optionsStepDepsForWorkflow(env as unknown as Env, stores),
        // The static test-chains fixture intercepts fetches (the #4271 idiom).
        chainSourceFor: () => undefined,
      };
      const registry = registerOptionsWorkflowSteps(
        createBuiltinStepRegistry(),
        stepDeps as never,
      );
      const deps: JobPipelineDeps = {
        stores,
        runRecorder: jobRunRecorderFromStore(new InMemoryJobRunRecordStore()),
        publisher: null,
        steps: registry,
        invocation: "workflow-shard",
      };
      const runId = "options-6797:manual:1";
      const jobId = optionsScreenJobId(runId);
      const control = new JobPipelineControl(deps);
      await control.defineJob(optionsScreenJobDefinition(jobId, MANUAL_REQUEST, "tester"));
      const outcome = await runJobPipelineWorkflowFlow(deps, recordingJournal().step, {
        jobId,
        trigger: "manual",
      });
      expect(outcome.state).toBe("completed");
      const view = await control.getJob(jobId);
      for (const stageId of OPTIONS_PIPELINE_STAGES) {
        const stage = view.stages.find((s) => s.kind === stageId);
        expect(stage?.units.map((unit) => unit.status)).toEqual(["completed"]);
      }
      expect(doAccesses).toEqual([]);
    } finally {
      DynamicOptionsScreener.clearTestChainsFixture();
    }
  });
});

/* ------------------------------------------------------------------ */
/* Options chain                                                       */
/* ------------------------------------------------------------------ */

// Helpers copied from tests/options_chain_engine_4780.test.ts.
// Dates derive from the wall clock (no fixed dates, #7050): the
// fixture's timestamp is now and its target is now + 30d, keeping
// the original 30-day relationship.
function chain(over: Partial<ShardChainContext> = {}): ShardChainContext {
  const now = new Date();
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 30));
  const targetDate = `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(target.getUTCDate()).padStart(2, "0")}`;
  return {
    chainId: "chain-6797",
    universe: "symbols",
    userLogin: "tester",
    brokerId: "alpaca",
    mode: "paper",
    modeSource: "selection",
    trigger: "scheduled",
    timestamp: now.toISOString(),
    channels: [],
    options: {
      symbols: ["AAPL", "MSFT"],
      thesis: "bullish",
      targetDate,
      riskProfile: "balanced",
      eventCalendarBySymbol: { AAPL: {}, MSFT: {} },
    },
    ...over,
  };
}

function chainStepCtx(over: Partial<JobStepContext> = {}): JobStepContext {
  return {
    jobId: "options-chain:chain-6797",
    runId: "chain-6797",
    nodePath: "",
    kind: "options-chain.feed",
    stepIndex: 0,
    item: null,
    itemIndex: null,
    items: [],
    shardKey: null,
    params: { chain: chain() },
    input: undefined,
    now: new Date().toISOString(),
    ...over,
  };
}

function chainDataset(): Record<string, unknown> {
  return {
    scanned: 2,
    withTrades: 1,
    opportunities: [],
    skipped: [],
    truncatedSymbols: 0,
    assumptions: [],
    matrix: [
      {
        symbol: "AAPL",
        verdict: "pass",
        targetPrice: 205,
        targetSource: "analyst",
        targetEmUnits: 0.8,
        gateBucket: "fit",
        gateReasons: [],
        cells: [],
      },
    ],
    typeRollup: [],
    mode: "strategy_fit",
    fits: [],
    fitsTotal: 0,
    gate: { fit: 1, borderline: 0, noFit: 0 },
    borderline: [],
    gateParams: {},
    profileRef: null,
    coverage: { considered: 2, evaluated: 1, skipped: 1 },
  };
}

describe("options chain onto R2 (#6797)", () => {
  it("the six step constants and their execution order", () => {
    expect(OPTIONS_CHAIN_FEED_STEP).toBe("options-chain.feed");
    expect(OPTIONS_CHAIN_ASSEMBLE_STEP).toBe("options-chain.assemble");
    expect(OPTIONS_CHAIN_GENERATE_STEP).toBe("options-chain.generate");
    expect(OPTIONS_CHAIN_STORE_STEP).toBe("options-chain.store");
    expect(OPTIONS_CHAIN_SERVE_STEP).toBe("options-chain.serve");
    expect(OPTIONS_CHAIN_DELIVER_STEP).toBe("options-chain.deliver");
    expect([...OPTIONS_CHAIN_STAGE_KINDS]).toEqual([
      "options-chain.feed",
      "options-chain.assemble",
      "options-chain.generate",
      "options-chain.store",
      "options-chain.serve",
      "options-chain.deliver",
    ]);
    expect([...OPTIONS_CHAIN_FORMATS]).toEqual(["pdf", "xlsx", "csv"]);
  });

  it("the workflow deps refuse by name without AGENT_DB and build with only it bound", () => {
    expect(() => optionsChainStepDepsForWorkflow({} as Env)).toThrow(
      "job_pipeline_workflow_not_configured",
    );
    const deps = optionsChainStepDepsForWorkflow({ AGENT_DB: {} } as unknown as Env);
    expect(deps.env).toBeDefined();
    expect(typeof deps.chainSourceFor).toBe("function");
  });

  it("all six steps execute with no DO consulted (hostile env, doors faked)", async () => {
    const env = { AGENT_DB: {} } as unknown as Record<string, unknown>;
    const doAccesses: string[] = [];
    armHostileGetter(env, "SCREENER_AGENT", doAccesses);
    armHostileGetter(env, "SCHEDULED_AGENT", doAccesses);
    armHostileGetter(env, "ORCHESTRATOR_AGENT", doAccesses);
    const blobs = new Map<string, { bytes: Uint8Array; fileName: string }>();
    const storeReport = vi.fn(async () => ({ reportId: "rep-1", created: true, fanout: "pending" }));
    const recordServeReport = vi.fn(async () => true);
    const deliverOutcome = vi.fn(async () => undefined);
    const deps: OptionsChainStepDeps = {
      ...optionsChainStepDepsForWorkflow(env as unknown as Env),
      // No resolvable chain source: the feed unit records a per-symbol
      // FAILED outcome instead of throwing (4780-P04).
      chainSourceFor: () => undefined,
      blobPut: vi.fn(async (key, fileName, bytes) => {
        blobs.set(key, { bytes, fileName });
      }),
      blobGet: vi.fn(async (key: string) => blobs.get(key)),
      storeReport,
      recordServeReport,
      deliverOutcome,
    };
    const registry = createOptionsChainStepRegistry(deps);
    for (const step of OPTIONS_CHAIN_STAGE_KINDS) {
      expect(registry.has(step)).toBe(true);
    }
    // Feed: no source → per-symbol FAILED, never a throw.
    const feed = await registry
      .resolve("options-chain.feed")(chainStepCtx({ kind: "options-chain.feed", shardKey: "AAPL" }));
    const feedOutput = feed.output as { symbol: string; status: string; error?: string };
    expect(feedOutput.symbol).toBe("AAPL");
    expect(feedOutput.status).toBe("failed");
    expect(feedOutput.error).toContain("could not be resolved");
    // Assemble: no evaluable symbol → a named refusal, never an agent error.
    await expect(
      registry.resolve("options-chain.assemble")(
        chainStepCtx({ kind: "options-chain.assemble", input: { AAPL: feedOutput } }),
      ),
    ).rejects.toThrow("produced no evaluable symbols");
    // Generate: no report pipeline bound → per-format FAILED, never a throw.
    const generated = await registry
      .resolve("options-chain.generate")(
        chainStepCtx({ kind: "options-chain.generate", shardKey: "pdf", input: chainDataset() }),
      );
    const genOutput = generated.output as { format: string; status: string; error?: string };
    expect(genOutput.format).toBe("pdf");
    expect(genOutput.status).toBe("failed");
    expect(genOutput.error).toBeTruthy();
    // Store: a failed generate is a failed outcome; no canonical row is written.
    const storedFailed = await registry
      .resolve("options-chain.store")(
        chainStepCtx({
          kind: "options-chain.store",
          shardKey: "pdf",
          input: { pdf: { format: "pdf", status: "failed", error: "renderer blew up", dataset: chainDataset() } },
        }),
      );
    expect((storedFailed.output as { status: string }).status).toBe("failed");
    expect(storeReport).not.toHaveBeenCalled();
    // Store (generated) + serve + deliver, mirroring 4780-P06.
    const ds = chainDataset();
    const stored: Record<string, unknown> = {};
    for (const format of ["pdf", "xlsx"] as const) {
      const key = `options:chain-6797.${format}`;
      blobs.set(key, { bytes: new Uint8Array([1, 2, 3]), fileName: `options.${format}` });
      const result = await registry
        .resolve("options-chain.store")(
          chainStepCtx({
            kind: "options-chain.store",
            shardKey: format,
            input: { [format]: { format, status: "generated", key, fileName: `options.${format}`, dataset: ds } },
          }),
        );
      stored[format] = result.output;
    }
    expect(storeReport).toHaveBeenCalled();
    const served = await registry
      .resolve("options-chain.serve")(chainStepCtx({ kind: "options-chain.serve", input: stored }));
    const serveOutput = served.output as {
      generatedFormats: string[];
      artifacts: Record<string, { status: string; key?: string }>;
    };
    expect(serveOutput.generatedFormats).toEqual(expect.arrayContaining(["pdf", "xlsx"]));
    expect(serveOutput.artifacts.pdf.status).toBe("generated");
    expect(recordServeReport).toHaveBeenCalled();
    await registry
      .resolve("options-chain.deliver")(
        chainStepCtx({ kind: "options-chain.deliver", input: serveOutput as never }),
      );
    expect(deliverOutcome).toHaveBeenCalledTimes(1);
    const [payload, userLogin, deliveryId, chainId] = deliverOutcome.mock.calls[0];
    expect((payload as { kind: string }).kind).toBe("options");
    expect(userLogin).toBe("tester");
    expect(deliveryId).toBe("workflow:options-chain:chain-6797");
    expect(chainId).toBe("chain-6797");
    expect(doAccesses).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Generic screener steps (enrich.screener / analyze.screener)        */
/* ------------------------------------------------------------------ */

const T0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const SCREENER_ENRICH_ID = "yahoo-quotes-enrich";
const SCREENER_ANALYZE_ID = `${SCREENER_ENRICH_ID}-analyze`;

function screenerQuote(overrides: Record<string, unknown>): QuoteResult {
  return {
    symbol: "AAPL",
    companyName: "Apple Inc.",
    lastPrice: 180,
    price: 180,
    change: 5.24,
    changePercent: 3.0,
    bid: 0,
    ask: 0,
    volume: 50_000_000,
    averageVolume: 40_000_000,
    open: 176,
    high: 182,
    low: 175,
    week52High: 200,
    week52Low: 150,
    peRatio: 25,
    rsi: 45,
    sector: "Technology",
    source: "test",
    timestamp: iso(T0),
    ...overrides,
  } as unknown as QuoteResult;
}

function screenerFeedInput(runId: string, atMs: number, quotes: QuoteResult[]): FeedDatasetStoreInput {
  return {
    sourceId: "yahoo" as DataProviderId,
    dataset: "quotes",
    jobId: "yahoo-quotes",
    universe: {
      kind: "index",
      index: "nasdaq100",
      label: "Nasdaq-100",
      snapshotDate: null,
      sourceLabel: null,
      size: quotes.length,
    },
    run: {
      runId,
      trigger: "manual",
      startedAt: iso(atMs),
      finishedAt: iso(atMs + 1000),
      status: "completed",
      requested: quotes.length,
      received: quotes.length,
      failed: 0,
      missingSymbols: [],
      codedError: null,
      errorMessage: null,
    },
    quotes,
    asOf: iso(atMs + 1000),
    nowIso: iso(atMs + 1000),
  };
}

function screenerAnalyzeDef(): AnalyzeJobDefinition {
  return {
    id: SCREENER_ANALYZE_ID,
    enrichJobId: SCREENER_ENRICH_ID,
    feedJobId: "yahoo-quotes",
    sourceId: "yahoo" as DataProviderId,
    dataset: "quotes",
    universe: { kind: "index", index: "nasdaq100" as IndexId, label: "Nasdaq-100" },
    ruleSets: ["screen", "factors"],
    cadenceMinutes: 60,
    staleAfterMinutes: 180,
  };
}

function screenerStepCtx(overrides: {
  jobId: string;
  kind?: string;
  runId?: string;
  shardKey?: string | null;
  params?: Record<string, unknown>;
  input?: unknown;
}) {
  return {
    jobId: overrides.jobId,
    runId: overrides.runId ?? "engine-run-1",
    nodePath: "0",
    kind: overrides.kind ?? "enrich",
    stepIndex: 0,
    item: null,
    itemIndex: null,
    items: [],
    shardKey: overrides.shardKey ?? null,
    params: overrides.params ?? {},
    input: overrides.input ?? null,
    now: iso(T0),
    trigger: "manual",
    runKind: "original",
  };
}

describe("generic screener steps onto R2 (#6797)", () => {
  it("the production workflow composition carries the generic screener steps", () => {
    const env = { AGENT_DB: {} } as unknown as Env;
    const deps = createJobPipelineWorkflowDeps(env);
    expect(deps.steps.has(ENRICH_SCREENER_STEP)).toBe(true);
    expect(deps.steps.has(ANALYZE_SCREENER_STEP)).toBe(true);
    // Composed too — but no longer on the screener catalog definition: the #6833 ten-node spec runs feed.pull + the generic *.apply steps, and the bespoke steps execute through the stageServices port (#6699).
    expect(deps.steps.has(SCREENER_FEED_STEP)).toBe(true);
  });

  it("enrich.screener → analyze.screener run over D1 stores with no agent in the harness", async () => {
    const quotes = [
      screenerQuote({}),
      screenerQuote({
        symbol: "MSFT",
        companyName: "Microsoft Corporation",
        lastPrice: 400,
        price: 400,
        change: -16.67,
        changePercent: -4.0,
        open: 410,
        high: 412,
        low: 398,
        week52High: 450,
        week52Low: 350,
        peRatio: 30,
        rsi: 25,
        volume: 30_000_000,
        averageVolume: 25_000_000,
      }),
    ];
    const datasetStore = new InMemoryFeedDatasetStore();
    await datasetStore.store(screenerFeedInput("feed-run-1", T0, quotes));
    const enrichedStore = new InMemoryEnrichedDatasetStore();
    const enrichSteps = new JobStepRegistry();
    registerEnrichStep(enrichSteps, {
      registry: buildEnrichJobRegistry({}),
      datasetStore,
      enrichedStore,
    } satisfies EnrichStepDeps);
    expect(ENRICH_SCREENER_STEP).toBe("enrich.screener");
    const enrichResult = await enrichSteps.resolve(ENRICH_SCREENER_STEP)(
      screenerStepCtx({
        jobId: SCREENER_ENRICH_ID,
        kind: "enrich",
        params: {
          enrichJobId: SCREENER_ENRICH_ID,
          elements: [...ENRICH_DEFAULT_ELEMENTS],
          enrichFrom: [],
        },
      }) as never,
    );
    const enrichOutput = enrichResult.output as Record<string, unknown>;
    expect((enrichOutput.acquired as { quotes: unknown[] }).quotes).toHaveLength(2);
    expect(enrichOutput).toMatchObject({ status: "completed", requested: 2, received: 2 });
    const analyzedStore = new InMemoryAnalyzedDatasetStore();
    const analyzeRegistry = new AnalyzeJobRegistry();
    analyzeRegistry.register(screenerAnalyzeDef());
    const analyzeSteps = new JobStepRegistry();
    registerScreenerAnalyzeStep(analyzeSteps, {
      registry: analyzeRegistry,
      enrichedStore: null,
      analyzedStore,
    });
    expect(ANALYZE_SCREENER_STEP).toBe("analyze.screener");
    const analyzeResult = await analyzeSteps.resolve(ANALYZE_SCREENER_STEP)(
      screenerStepCtx({
        jobId: SCREENER_ANALYZE_ID,
        kind: "analyze",
        params: {
          analyzeJobId: SCREENER_ANALYZE_ID,
          inputMode: "handOff",
          ruleSets: ["screen", "factors"],
        },
        input: enrichOutput,
      }) as never,
    );
    expect(analyzeResult.output).toMatchObject({
      analyzeJobId: SCREENER_ANALYZE_ID,
      status: "completed",
      requested: 2,
      received: 2,
    });
    expect(await analyzedStore.latest(SCREENER_ANALYZE_ID)).not.toBeNull();
  });
});
