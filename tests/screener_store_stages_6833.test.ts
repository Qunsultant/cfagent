// @vitest-environment node
/**
 * Issue #6833 (convergence programme #6832, slice 1) — recording
 * becomes real store stages: the screener spec is
 * feed → store → enrich → store → analyze → store → generate →
 * store → deliver, and every stage is a real engine node whose
 * checkpoint entry carries its inputs/outputs/counts/refs.
 *
 * Design decision (evidence in the PR): a generic `store.apply`
 * step over the D1 dataset ports — the family idiom
 * (`*.apply` over family registries/ports, as generate.apply /
 * deliver.apply) — NOT the bespoke `screener.store`, which is
 * goal-shaped and calls agent doors (the #6699 direction is
 * ports, never agent calls from workflow steps). Each source
 * stage already persisted its output through its D1 dataset
 * port; the store stage verifies that persisted copy is
 * readable through the same port and records the stage's
 * counts/refs as its own checkpointed output, passing the
 * hand-off through verbatim so downstream contracts are
 * byte-identical. The generate → store stage records the
 * canonical row id + per-format R2 keys as its refs (the
 * canonical leg itself stays in generate, #6762).
 */
import { describe, expect, it } from "vitest";
import { jobDefinitionSpec } from "../src/config/jobDefinitionCatalog";
import { FEED_PULL_STEP } from "../src/services/feedPipelineJobs";
import { ENRICH_APPLY_STEP } from "../src/services/enrichPipelineJobs";
import { ANALYZE_APPLY_STEP } from "../src/services/analyzePipelineJobs";
import { GENERATE_APPLY_STEP } from "../src/services/generatePipelineJobs";
import { DELIVER_APPLY_STEP } from "../src/services/deliverPipelineJobs";
import { STORE_APPLY_STEP, registerStoreStep } from "../src/services/storePipelineJobs";
import {
  buildScreenerJobDefinition,
  SCREENER_NODE_KINDS,
  SCREENER_NODE_STEPS,
} from "../src/services/screenerPipelineJobs";
import { JobStepRegistry, type JobStepContext } from "../src/services/jobPipelineSteps";
import { stagesFromEngineViews } from "../src/services/workflowRuns";
import type { JobStageView } from "../src/services/jobPipelineEngine";
import type { WorkflowJobCommand } from "../src/workflows/workflowPorts";

function listing(symbol: string) {
  return {
    symbol,
    companyName: `${symbol} Inc`,
    exchange: "NASDAQ" as const,
    change: 1,
    changePercent: 1,
  };
}

function marketCommand(over: Partial<WorkflowJobCommand> = {}): WorkflowJobCommand {
  return {
    jobId: "screen-store-6833",
    type: "run-screen",
    source: "manual",
    trigger: "manual",
    userLogin: "owner",
    role: "parent",
    shards: [
      { shardId: "s0", symbols: [listing("AAPL"), listing("MSFT")] },
    ],
    provider: "yahoo",
    deliver: false,
    ...over,
  };
}

interface NodeView {
  kind: string;
  step: string;
  params: Record<string, unknown>;
}

function nodesOf(raw: unknown): NodeView[] {
  const out: NodeView[] = [];
  let node: any = (raw as any).root;
  while (node) {
    out.push({
      kind: node.kind,
      step: node.steps?.[0]?.step,
      params: node.steps?.[0]?.params ?? {},
    });
    node = node.children?.[0];
  }
  return out;
}

const EXPECTED_KINDS = [
  "feed",
  "store",
  "enrich",
  "store",
  "analyze",
  "store",
  "generate",
  "store",
  "deliver",
  "store",
];

describe("screener spec store stages (#6833)", () => {
  it("spec is v4 with a store stage after every producing stage", () => {
    const spec = jobDefinitionSpec("screener");
    expect(spec.version).toBe(4);
    expect(spec.stages.map((s) => s.kind)).toEqual(EXPECTED_KINDS);
    expect(spec.stages.map((s) => s.step)).toEqual([
      FEED_PULL_STEP,
      STORE_APPLY_STEP,
      // Issue #5827 (slice 6): the enrich and analyze nodes
      // run the generic steps — the bespoke enrich.screener /
      // analyze.screener steps no longer ride the definition.
      ENRICH_APPLY_STEP,
      STORE_APPLY_STEP,
      ANALYZE_APPLY_STEP,
      STORE_APPLY_STEP,
      GENERATE_APPLY_STEP,
      STORE_APPLY_STEP,
      DELIVER_APPLY_STEP,
      STORE_APPLY_STEP,
    ]);
    const storeOfs = spec.stages
      .filter((s) => s.kind === "store")
      .map((s) => s.params?.storeOf);
    expect(storeOfs).toEqual(["feed", "enrich", "analyze", "generate", "deliver"]);
  });

  it("builder builds ten nodes 1:1 with the spec, store nodes carry their source job id", () => {
    const nodes = nodesOf(buildScreenerJobDefinition(marketCommand()));
    expect(nodes.map((n) => n.kind)).toEqual(EXPECTED_KINDS);
    const stores = nodes.filter((n) => n.kind === "store");
    expect(stores.map((n) => n.params.storeOf)).toEqual([
      "feed",
      "enrich",
      "analyze",
      "generate",
      "deliver",
    ]);
    expect(stores[0].params.feedJobId).toBe("yahoo-nasdaq100-quotes");
    expect(stores[1].params.enrichJobId).toBe("yahoo-nasdaq100-quotes-enrich");
    expect(stores[2].params.analyzeJobId).toBe("yahoo-nasdaq100-quotes-enrich-analyze");
    expect(stores[3].params.generateJobId).toBe(
      "yahoo-nasdaq100-quotes-enrich-analyze-generate",
    );
    // No goal param rides any market node.
    for (const node of nodes) expect(node.params).not.toHaveProperty("goalScreen");
  });

  it("SCREENER_NODE_KINDS/STEPS project the spec (the #4365 parity)", () => {
    const spec = jobDefinitionSpec("screener");
    expect([...SCREENER_NODE_KINDS]).toEqual(spec.stages.map((s) => s.kind));
    for (const stage of spec.stages) {
      expect(SCREENER_NODE_STEPS[stage.kind as keyof typeof SCREENER_NODE_STEPS]).toBe(
        stage.step,
      );
    }
  });
});

function stepCtx(over: Partial<JobStepContext>): JobStepContext {
  return {
    jobId: "screen-store-6833",
    runId: "run-6833",
    nodePath: "0",
    kind: "store",
    stepIndex: 0,
    item: null,
    itemIndex: null,
    items: [],
    shardKey: null,
    params: {},
    input: undefined,
    now: "2026-11-29T00:00:00.000Z",
    trigger: "manual",
    runKind: "original",
    ...over,
  } as JobStepContext;
}

function storeRegistry(stores: Record<string, unknown>) {
  const registry = new JobStepRegistry();
  registerStoreStep(registry, stores as never);
  return registry;
}

const readableStore = {
  latestUsable: async () => ({ id: "art-1", run: { runId: "run-6833" } }),
};

describe("store.apply step (#6833)", () => {
  it("records feed counts/refs and passes the hand-off through verbatim", async () => {
    const registry = storeRegistry({ feedStore: readableStore });
    const prior = {
      feedJobId: "yahoo-nasdaq100-quotes",
      sourceId: "yahoo",
      dataset: "quotes",
      artifactId: "art-feed",
      requested: 101,
      received: 99,
      failed: 2,
    };
    const result = await registry.resolve(STORE_APPLY_STEP)(
      stepCtx({
        params: { storeOf: "feed", feedJobId: "yahoo-nasdaq100-quotes" },
        input: prior,
      }),
    );
    expect(result.output).toEqual(prior);
    expect(result.counts).toEqual(
      expect.objectContaining({ requested: 101, received: 99, failed: 2 }),
    );
    expect(result.refs?.artifactIds).toEqual(["art-feed"]);
  });

  it("generate → store records the canonical row + format-key linkage as refs", async () => {
    const registry = storeRegistry({ generatedStore: readableStore });
    const prior = {
      generateJobId: "yahoo-nasdaq100-quotes-enrich-analyze-generate",
      artifactId: "art-gen",
      requested: 3,
      received: 3,
      failed: 0,
      reportsGenerated: ["screener-report"],
      formatsGenerated: ["pdf", "csv"],
      canonical: { "screener-report": "stored" },
      reportId: "mas-123",
      pdfKey: "reports/run-6833.pdf",
      csvKey: "reports/run-6833.csv",
      payload: { totalScanned: 101 },
    };
    const result = await registry.resolve(STORE_APPLY_STEP)(
      stepCtx({
        params: {
          storeOf: "generate",
          generateJobId: "yahoo-nasdaq100-quotes-enrich-analyze-generate",
        },
        input: prior,
      }),
    );
    expect(result.output).toEqual(prior);
    expect(result.counts).toEqual(
      expect.objectContaining({ reportsGenerated: 1, formatsGenerated: 2 }),
    );
    expect(result.refs?.reportId).toBe("mas-123");
    expect(result.refs?.formatKeys).toEqual({
      pdf: "reports/run-6833.pdf",
      csv: "reports/run-6833.csv",
    });
    expect(result.refs?.artifactIds).toEqual(["art-gen"]);
  });

  it("refuses by name when the persisted artifact is unreadable through its port", async () => {
    const registry = storeRegistry({
      feedStore: { latestUsable: async () => undefined },
    });
    await expect(
      registry.resolve(STORE_APPLY_STEP)(
        stepCtx({
          params: { storeOf: "feed", feedJobId: "yahoo-nasdaq100-quotes" },
          input: {
            artifactId: "art-feed",
            sourceId: "yahoo",
            dataset: "quotes",
            requested: 1,
            received: 1,
            failed: 0,
          },
        }),
      ),
    ).rejects.toThrow(/STORE_ARTIFACT_UNREADABLE/);
  });

  it("refuses by name on an unknown storeOf and on a goal param", async () => {
    const registry = storeRegistry({ feedStore: readableStore });
    await expect(
      registry.resolve(STORE_APPLY_STEP)(
        stepCtx({ params: { storeOf: "serve" }, input: { artifactId: "a" } }),
      ),
    ).rejects.toThrow(/STORE_OF_UNKNOWN/);
    await expect(
      registry.resolve(STORE_APPLY_STEP)(
        stepCtx({
          params: { storeOf: "feed", feedJobId: "x", goalScreen: {} },
          input: { artifactId: "a" },
        }),
      ),
    ).rejects.toThrow(/GOAL_SCREEN_ON_MARKET_CHAIN/);
  });

  it("refuses by name when its dataset port is unwired", async () => {
    const registry = storeRegistry({ feedStore: null });
    await expect(
      registry.resolve(STORE_APPLY_STEP)(
        stepCtx({
          params: { storeOf: "feed", feedJobId: "yahoo-nasdaq100-quotes" },
          input: { artifactId: "art-feed", requested: 1, received: 1, failed: 0 },
        }),
      ),
    ).rejects.toThrow(/STORE_NOT_CONFIGURED/);
  });
});

describe("projection conformance (#6833)", () => {
  it("every spec stage maps 1:1 to a checkpoint entry with inputs/outputs/counts/refs", () => {
    const spec = jobDefinitionSpec("screener");
    const views: JobStageView[] = spec.stages.map((stage, i) => ({
      stageId: i === 0 ? "job:root" : `job:${Array(i).fill("0").join("/")}`,
      nodePath: i === 0 ? "" : Array(i).fill("0").join("/"),
      kind: stage.kind,
      stepStatus: "completed",
      status: "completed",
      startedAt: "2026-11-29T00:00:00.000Z",
      endedAt: "2026-11-29T00:01:00.000Z",
      durationMs: 60000,
      resultRef: null,
      executionMode: null,
      checkpointRunId: "run-6833",
      checkpointKind: "job",
      units: [
        {
          unitId: "s0",
          status: "completed",
          attempt: 1,
          inputRef: i === 0 ? undefined : `handoff-${i - 1}`,
          outputRef: `stage-output-${i}`,
          counts: { received: 99 },
          refs: { artifactIds: [`art-${i}`] },
        },
      ],
    })) as unknown as JobStageView[];
    const stages = stagesFromEngineViews(views, "screen-store-6833");
    expect(stages.map((s) => s.stage)).toEqual(spec.stages.map((s) => s.kind));
    expect(stages).toHaveLength(spec.stages.length);
    for (const [i, stage] of stages.entries()) {
      expect(stage.checkpoint?.stageId).toBe(views[i].stageId);
      expect(stage.output).toEqual(
        expect.objectContaining({
          outputRefs: [`stage-output-${i}`],
          counts: { received: 99 },
          refs: { artifactIds: [`art-${i}`] },
        }),
      );
      if (i > 0) {
        expect(stage.input).toEqual({ inputRefs: [`handoff-${i - 1}`] });
      }
    }
    // Store stages display under their spec-stage name.
    const storeStages = stages.filter((s) => s.stage === "store");
    expect(storeStages).toHaveLength(5);
    for (const s of storeStages) expect(s.label).toMatch(/^Store —/);
  });
});
