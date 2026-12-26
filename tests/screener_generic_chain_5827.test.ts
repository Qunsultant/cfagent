// @vitest-environment node
/**
 * Issue #5827 (#4437 slice 6 — the redefinition): the screener
 * definition is composed of generic steps. No `screener.*` step
 * remains in the "screener" spec — the bespoke enrich.screener /
 * analyze.screener steps ride nothing (they stay registered for
 * slice 7, #5828, to retire). The enrich node runs enrich.apply
 * with the `handOff: true` param and the analyze node runs
 * analyze.apply with `inputMode: "handOff"`, so the hand-off the
 * analyze mode consumes is produced and consumed by the generic
 * steps. The goal leg rides the same generic nodes: the
 * goalScreen spec's analyze node carries the leg kit with the
 * market spec's analyze params (`inputMode: "handOff"`), and
 * the leg resolves the generic steps.
 */
import { describe, expect, it } from "vitest";
import { jobDefinitionSpec } from "../src/supra/supraflo/core/jobDefinitionCatalog";
import { ENRICH_APPLY_STEP } from "../src/supra/supraflo/adapters/enrichPipelineJobs";
import { ANALYZE_APPLY_STEP } from "../src/supra/supraflo/adapters/analyzePipelineJobs";
import {
  buildScreenerJobDefinition,
  SCREENER_NODE_STEPS,
} from "../src/supra/supraflo/adapters/screenerPipelineJobs";
import type { WorkflowJobCommand } from "../src/supra/supraflo/ports/workflowPorts";

function marketCommand(): WorkflowJobCommand {
  return {
    jobId: "screen-generic-5827",
    type: "run-screen",
    source: "manual",
    trigger: "manual",
    userLogin: "owner",
    role: "parent",
    shards: [{ shardId: "s0", symbols: [] }],
    provider: "yahoo",
    deliver: false,
  };
}

function goalCommand(): WorkflowJobCommand {
  return {
    ...marketCommand(),
    jobId: "goal-5827",
    goalScreen: {
      scenario: { goalKind: "growth", direction: "long" } as never,
      scenarioSource: "built",
      symbols: ["AAPL"],
    },
  };
}

describe("generic chain redefinition (#5827)", () => {
  it("no screener.* step remains in the screener spec", () => {
    const spec = jobDefinitionSpec("screener");
    const steps = spec.stages.map((s) => s.step);
    expect(steps.filter((s) => s.startsWith("screener."))).toEqual([]);
    // The ten-node shape is unchanged: five generic producing
    // nodes plus a store node after each (#6833).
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
    expect(spec.stages.map((s) => s.step)).toEqual([
      "feed.pull",
      "store.apply",
      "enrich.apply",
      "store.apply",
      "analyze.apply",
      "store.apply",
      "generate.apply",
      "store.apply",
      "deliver.apply",
      "store.apply",
    ]);
  });

  it("the enrich node carries the hand-off param; the analyze node carries inputMode handOff", () => {
    const spec = jobDefinitionSpec("screener");
    const byKind = new Map(spec.stages.map((s) => [s.kind, s]));
    expect(byKind.get("enrich")!.step).toBe(ENRICH_APPLY_STEP);
    expect(byKind.get("enrich")!.params).toEqual({ handOff: true });
    expect(byKind.get("analyze")!.step).toBe(ANALYZE_APPLY_STEP);
    expect(byKind.get("analyze")!.params).toEqual({
      ruleSets: ["screen", "factors"],
      inputMode: "handOff",
    });
  });

  it("the built definition matches the spec step for step", () => {
    const spec = jobDefinitionSpec("screener");
    const raw = buildScreenerJobDefinition(marketCommand()) as any;
    const steps: string[] = [];
    let node = raw.root;
    while (node) {
      steps.push(node.steps?.[0]?.step);
      node = node.children?.[0];
    }
    expect(steps).toEqual(spec.stages.map((s) => s.step));
    expect(steps.filter((s) => s.startsWith("screener."))).toEqual([]);
  });

  it("the node-step projection names the generic steps", () => {
    expect(SCREENER_NODE_STEPS.enrich).toBe(ENRICH_APPLY_STEP);
    expect(SCREENER_NODE_STEPS.analyze).toBe(ANALYZE_APPLY_STEP);
  });

  it("the goal leg rides the same generic nodes", () => {
    const raw = buildScreenerJobDefinition(goalCommand()) as any;
    const paramsByKind = new Map<string, Record<string, unknown>>();
    let node = raw.root;
    while (node) {
      paramsByKind.set(node.kind, node.steps?.[0]?.params ?? {});
      node = node.children?.[0];
    }
    // The leg kit rides the goal analyze node, carrying the
    // market spec's analyze params — inputMode handOff — so
    // the leg's analyze call runs the generic hand-off mode.
    expect(paramsByKind.get("analyze")!.stockLegAnalyzeParams).toEqual({
      ruleSets: ["screen", "factors"],
      inputMode: "handOff",
    });
  });
});
