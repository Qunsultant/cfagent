// @vitest-environment node
/**
 * Issue #6895 — deliver → store: the screener spec ends
 * … → generate → store → deliver → store, so delivery evidence
 * (channels delivered/skipped with named reasons, claim ids)
 * is recorded by a real store stage verified against the D1
 * delivery-dataset port, never only in claim records.
 */
import { describe, expect, it } from "vitest";
import { jobDefinitionSpec } from "../src/supra/supraflo/seeds/jobDefinitionSpecs";
import { DELIVER_APPLY_STEP } from "@supra/pub/jobs";
import {
  STORE_APPLY_STEP,
  registerStoreStep,
} from "../src/supra/supraflo/adapters/storePipelineJobs";
import {
  buildScreenerJobDefinition,
  SCREENER_NODE_KINDS,
} from "../src/supra/supraflo/adapters/screenerPipelineJobs";

import type { WorkflowJobCommand } from "../src/supra/supraflo/ports/workflowPorts";
import { JobStepRegistry, type JobStepContext } from "../src/supra/supraflo/core/jobPipelineSteps";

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
    jobId: "screen-deliver-store-6895",
    type: "run-screen",
    source: "manual",
    trigger: "manual",
    userLogin: "owner",
    role: "parent",
    shards: [{ shardId: "s0", symbols: [listing("AAPL")] }],
    provider: "yahoo",
    deliver: true,
    ...over,
  };
}

function nodesOf(raw: unknown) {
  const out: { kind: string; step: string; params: Record<string, unknown> }[] = [];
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

describe("screener spec deliver → store (#6895)", () => {
  it("spec is v4, ten stages, ending deliver → store", () => {
    const spec = jobDefinitionSpec("screener");
    expect(spec.version).toBe(4);
    expect(spec.stages.map((s) => s.kind)).toEqual([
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
    ]);
    expect(spec.stages.at(-2)?.step).toBe(DELIVER_APPLY_STEP);
    expect(spec.stages.at(-1)?.step).toBe(STORE_APPLY_STEP);
    expect(spec.stages.at(-1)?.params?.storeOf).toBe("deliver");
    expect([...SCREENER_NODE_KINDS]).toEqual(spec.stages.map((s) => s.kind));
  });

  it("builder builds ten nodes; the deliver store node carries storeOf deliver", () => {
    const nodes = nodesOf(buildScreenerJobDefinition(marketCommand()));
    expect(nodes).toHaveLength(10);
    expect(nodes.at(-2)?.kind).toBe("deliver");
    expect(nodes.at(-1)?.kind).toBe("store");
    expect(nodes.at(-1)?.params.storeOf).toBe("deliver");
  });
});

function stepCtx(over: Partial<JobStepContext>): JobStepContext {
  return {
    jobId: "screen-deliver-store-6895",
    runId: "run-6895",
    nodePath: "0",
    kind: "store",
    stepIndex: 0,
    item: null,
    itemIndex: null,
    items: [],
    shardKey: null,
    params: {},
    input: undefined,
    now: "2026-11-30T00:00:00.000Z",
    trigger: "manual",
    runKind: "original",
    ...over,
  } as JobStepContext;
}

const deliverPrior = {
  deliverJobId: "yahoo-quotes-enrich-analyze-generate-deliver",
  generateJobId: "yahoo-quotes-enrich-analyze-generate",
  artifactId: "art-deliver",
  status: "completed",
  requested: 2,
  received: 2,
  failed: 0,
  reportsDelivered: 1,
  channelOutcomes: [
    { channel: "slack", status: "delivered" },
    { channel: "email", status: "not_configured", reason: "email_recipient_not_configured" },
  ],
  suppressedClaims: ["claim-1"],
};

describe("store.apply deliver (#6895)", () => {
  it("records delivery counts/refs verified through the delivery-dataset port", async () => {
    const registry = new JobStepRegistry();
    registerStoreStep(registry, {
      deliveryStore: {
        latestUsable: async () => ({ id: "art-deliver", run: { runId: "run-6895" } }),
      },
    } as never);
    const result = await registry.resolve(STORE_APPLY_STEP)(
      stepCtx({
        params: { storeOf: "deliver", deliverJobId: deliverPrior.deliverJobId },
        input: deliverPrior,
      }),
    );
    expect(result.output).toEqual(deliverPrior);
    expect(result.counts).toEqual(
      expect.objectContaining({
        requested: 2,
        received: 2,
        failed: 0,
        reportsDelivered: 1,
        channelsDelivered: 1,
        channelsSkipped: 1,
        claimsSuppressed: 1,
      }),
    );
    expect(result.refs?.artifactIds).toEqual(["art-deliver"]);
  });

  it("refuses by name when the delivery artifact is unreadable", async () => {
    const registry = new JobStepRegistry();
    registerStoreStep(registry, {
      deliveryStore: { latestUsable: async () => undefined },
    } as never);
    await expect(
      registry.resolve(STORE_APPLY_STEP)(
        stepCtx({
          params: { storeOf: "deliver", deliverJobId: deliverPrior.deliverJobId },
          input: deliverPrior,
        }),
      ),
    ).rejects.toThrow(/STORE_ARTIFACT_UNREADABLE/);
  });

  it("refuses by name when the delivery port is unwired", async () => {
    const registry = new JobStepRegistry();
    registerStoreStep(registry, { deliveryStore: null } as never);
    await expect(
      registry.resolve(STORE_APPLY_STEP)(
        stepCtx({
          params: { storeOf: "deliver", deliverJobId: deliverPrior.deliverJobId },
          input: deliverPrior,
        }),
      ),
    ).rejects.toThrow(/STORE_NOT_CONFIGURED/);
  });
});
