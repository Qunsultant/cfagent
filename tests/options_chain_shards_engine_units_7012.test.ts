// @vitest-environment node
/**
 * Issue #7012 — the options-chain shards run as engine units
 * (planStageFanout), and the old shard-executor path for these
 * shards is retired.
 *
 * Pins:
 *  - 7012-P01 the old planner plans nothing for options chains:
 *    planShardAdvance returns [] for an options chain at every
 *    stage that used to mint specs (feed / generate / store);
 *    stock chains keep advancing through the same planner.
 *  - 7012-P02 the old row handler refuses options shard rows by
 *    name (options_shard_retired) instead of executing the scan;
 *    a stock row passes the guard (it reaches the executor, not
 *    the retirement refusal).
 *  - 7012-P03 a split screen's shards are engine units: the chain
 *    job run through the engine executes one feed unit per symbol
 *    (shardKey = the symbol), one generate/store unit per format,
 *    and completes — the fan-out is the engine's planStageFanout,
 *    not a minted shard.execute row.
 */
import { describe, expect, it } from "vitest";
import {
  planShardAdvance,
  type ShardChainContext,
  type ShardRow,
} from "../src/supra/supraflo/core/shardJobs";
import {
  buildOptionsChainJobDefinition,
  OPTIONS_CHAIN_DELIVER_STEP,
  OPTIONS_CHAIN_FEED_STEP,
  OPTIONS_CHAIN_FORMATS,
  OPTIONS_CHAIN_GENERATE_STEP,
  OPTIONS_CHAIN_SERVE_STEP,
  OPTIONS_CHAIN_STORE_STEP,
  OPTIONS_CHAIN_ASSEMBLE_STEP,
} from "../src/services/optionsChainJobDefinition";
import { ASYNC_CAPABILITY_HANDLERS } from "../src/supra/supraflo/index";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import {
  createJobPipelineControl,
  jobRunRecorderFromStore,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import {
  createBuiltinStepRegistry,
  type JobStepContext,
} from "../src/supra/supraflo/core/jobPipelineSteps";

const chain = (over: Partial<ShardChainContext> = {}): ShardChainContext => ({
  chainId: "chain-7012",
  universe: "symbols",
  userLogin: "u1",
  trigger: "scheduled",
  timestamp: "2026-12-01T12:00:00.000Z",
  channels: [],
  screenType: "options",
  options: {
    symbols: ["AAPL", "MSFT"],
    thesis: "bullish",
    targetDate: "2026-12-31",
    riskProfile: "balanced",
  },
  ...over,
});

const stockChain = (over: Partial<ShardChainContext> = {}): ShardChainContext => ({
  chainId: "chain-stock",
  universe: "NASDAQ100",
  userLogin: "u1",
  trigger: "scheduled",
  timestamp: "2026-12-01T12:00:00.000Z",
  channels: [],
  screenType: "stock",
  ...over,
});

const row = (over: Partial<ShardRow> & { jobId: string }): ShardRow => ({
  stage: "feed",
  status: "completed",
  createdAt: "2026-12-01T12:00:00.000Z",
  attempts: 0,
  ...over,
});

const T = "2026-12-01T12:00:00.000Z";

describe("options-chain shards are engine units; the old shard path is retired (#7012)", () => {
  it("P01: planShardAdvance plans nothing for an options chain — feed, generate, store", () => {
    const options = chain();
    // Feed: every symbol terminal (one completed, one failed) — the
    // old path planned the assemble shard here.
    expect(
      planShardAdvance({
        chain: options,
        rows: [
          row({ jobId: "f-a", stage: "feed", shardKey: "AAPL" }),
          row({ jobId: "f-m", stage: "feed", shardKey: "MSFT", status: "failed", error: "timeout" }),
        ],
        completedStage: "feed",
        completedKey: "AAPL",
        rootJobId: "f-a",
        nowIso: T,
      }),
    ).toEqual([]);
    // Generate: a failed pdf leg beside completed formats — the old
    // path planned the store shards for the completed formats.
    expect(
      planShardAdvance({
        chain: options,
        rows: [
          row({ jobId: "g-a", stage: "generate", shardKey: "assemble", result: { scanned: 2, withTrades: 1, opportunities: [], coverage: { evaluated: 2, considered: 2 } } }),
          row({ jobId: "g-p", stage: "generate", shardKey: "pdf", status: "failed", error: "PDF renderer boom" }),
          row({ jobId: "g-x", stage: "generate", shardKey: "xlsx", result: { format: "xlsx", key: "options:xlsx:1", fileName: "x.xlsx" } }),
          row({ jobId: "g-c", stage: "generate", shardKey: "csv", result: { format: "csv", key: "options:csv:1", fileName: "x.csv" } }),
        ],
        completedStage: "generate",
        completedKey: "csv",
        rootJobId: "root",
        nowIso: T,
      }),
    ).toEqual([]);
    // Store: a stored format beside a failed one — the old path
    // planned the serve job here.
    expect(
      planShardAdvance({
        chain: options,
        rows: [
          row({ jobId: "g-a", stage: "generate", shardKey: "assemble", result: { scanned: 2, withTrades: 1, opportunities: [], coverage: { evaluated: 2, considered: 2 } } }),
          row({ jobId: "g-x", stage: "generate", shardKey: "xlsx", result: { format: "xlsx", key: "options:xlsx:1", fileName: "x.xlsx" } }),
          row({ jobId: "s-p", stage: "store", shardKey: "pdf", status: "failed", error: "blob unreadable" }),
          row({ jobId: "s-x", stage: "store", shardKey: "xlsx", result: { format: "xlsx", key: "options:xlsx:1", reportId: "r1" } }),
        ],
        completedStage: "store",
        completedKey: "xlsx",
        rootJobId: "root",
        nowIso: T,
      }),
    ).toEqual([]);
  });

  it("P01b: stock chains keep advancing through the same planner", () => {
    const specs = planShardAdvance({
      chain: stockChain(),
      rows: [row({ jobId: "f-n", stage: "feed", shardKey: "nasdaq" })],
      completedStage: "feed",
      completedKey: "nasdaq",
      rootJobId: "f-n",
      nowIso: T,
    });
    expect(specs).toHaveLength(1);
    expect((specs[0].payload as { shard: { key: string } }).shard.key).toBe("etrade");
  });

  it("P02: the shard.execute row handler refuses an options shard row by name", async () => {
    const handler = ASYNC_CAPABILITY_HANDLERS["shard.execute"];
    const execution = {
      ctx: {},
      job: { capability: "shard.execute" },
      jobId: "row-options-feed",
      payload: {
        shard: { stage: "feed", key: "AAPL" },
        chain: chain(),
      },
      deadline: {
        promise: new Promise<never>(() => {}),
        cancel: () => {},
        signal: new AbortController().signal,
      },
      queue: {},
    };
    await expect(handler(execution as never)).rejects.toThrow("options_shard_retired");
  });

  it("P02b: a stock shard row passes the retirement guard (it reaches the executor, not the refusal)", async () => {
    const handler = ASYNC_CAPABILITY_HANDLERS["shard.execute"];
    const execution = {
      ctx: {},
      job: { capability: "shard.execute" },
      jobId: "row-stock-feed",
      payload: {
        shard: { stage: "feed", key: "nasdaq" },
        chain: stockChain(),
      },
      deadline: {
        promise: new Promise<never>(() => {}),
        cancel: () => {},
        signal: new AbortController().signal,
      },
      queue: {},
    };
    let message = "";
    try {
      await handler(execution as never);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    // The fake executor context cannot run a real shard (no DO/SQL
    // runtime), so the call still fails — but it must NOT fail with
    // the retirement refusal: the guard did not fire for stock.
    expect(message).not.toContain("options_shard_retired");
  });

  it("P03: a split screen's shards execute as engine units — one feed unit per symbol", async () => {
    const stores = createInMemoryJobPipelineStores();
    const runStore = new InMemoryJobRunRecordStore();
    const steps = createBuiltinStepRegistry();
    const feedKeys: Array<string | null> = [];
    const generateKeys: Array<string | null> = [];
    const storeKeys: Array<string | null> = [];
    const seenSteps: string[] = [];
    steps.register(OPTIONS_CHAIN_FEED_STEP, async (ctx: JobStepContext) => {
      feedKeys.push(ctx.shardKey);
      seenSteps.push(OPTIONS_CHAIN_FEED_STEP);
      return {
        output: { symbol: ctx.shardKey, status: "completed", result: { symbol: ctx.shardKey } },
      };
    });
    steps.register(OPTIONS_CHAIN_ASSEMBLE_STEP, async () => {
      seenSteps.push(OPTIONS_CHAIN_ASSEMBLE_STEP);
      return {
        output: { scanned: 2, withTrades: 1, opportunities: [], coverage: { evaluated: 2, considered: 2 } },
      };
    });
    steps.register(OPTIONS_CHAIN_GENERATE_STEP, async (ctx: JobStepContext) => {
      generateKeys.push(ctx.shardKey);
      seenSteps.push(OPTIONS_CHAIN_GENERATE_STEP);
      return {
        output: { format: ctx.shardKey, status: "generated", key: `options:${ctx.shardKey}:1`, fileName: `${ctx.shardKey}.bin` },
      };
    });
    steps.register(OPTIONS_CHAIN_STORE_STEP, async (ctx: JobStepContext) => {
      storeKeys.push(ctx.shardKey);
      seenSteps.push(OPTIONS_CHAIN_STORE_STEP);
      return {
        output: { format: ctx.shardKey, status: "stored", key: `options:${ctx.shardKey}:1` },
      };
    });
    steps.register(OPTIONS_CHAIN_SERVE_STEP, async () => {
      seenSteps.push(OPTIONS_CHAIN_SERVE_STEP);
      return { output: { generatedFormats: [...OPTIONS_CHAIN_FORMATS] } };
    });
    steps.register(OPTIONS_CHAIN_DELIVER_STEP, async () => {
      seenSteps.push(OPTIONS_CHAIN_DELIVER_STEP);
      return { output: { status: "delivered" } };
    });
    let runCounter = 0;
    const control = createJobPipelineControl({
      stores,
      runRecorder: jobRunRecorderFromStore(runStore),
      publisher: null,
      steps,
      now: () => new Date("2026-12-01T12:00:00.000Z"),
      newRunId: () => `run-${++runCounter}`,
    });
    const definition = buildOptionsChainJobDefinition(chain()) as {
      jobId: string;
      root: { executionMode?: Record<string, unknown> };
    };
    // The pin is the fan-out, not the delivery mode: the production
    // chain runs delivery "async" through the workflow host, but
    // the host drives the SAME runJob/execNode — so the test runs
    // the same definition synchronously to observe the units inline.
    // The shape ("sharded", one unit per symbol) is untouched.
    definition.root.executionMode = {
      ...definition.root.executionMode,
      delivery: "sync",
    };
    await control.defineJob(definition);
    const dispatch = await control.runJob(definition.jobId);
    expect(dispatch.state).toBe("completed");
    // The feed fanned out one engine unit per symbol — the shard
    // key IS the symbol, executed through the engine's
    // planStageFanout, never a minted shard.execute row.
    expect(feedKeys).toEqual(["AAPL", "MSFT"]);
    expect(generateKeys).toEqual([...OPTIONS_CHAIN_FORMATS]);
    expect(storeKeys).toEqual([...OPTIONS_CHAIN_FORMATS]);
    expect(seenSteps).toContain(OPTIONS_CHAIN_ASSEMBLE_STEP);
    expect(seenSteps).toContain(OPTIONS_CHAIN_SERVE_STEP);
    expect(seenSteps).toContain(OPTIONS_CHAIN_DELIVER_STEP);
  });
});
