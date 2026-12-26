// @vitest-environment node
/**
 * The OODA job's stage wiring, pinned.
 *
 * Issue #7214 item 4 — the catalogue declares the real steps directly
 * (feed → research.feed, enrich → research.enrich, analyze → analyze.ooda,
 * generate → research.generate, deliver → research.deliver, evaluate →
 * evaluate.apply); the builder no longer rewrites them. Before this pin
 * only the children's KINDS were asserted, so a regression in the old
 * rewrite would have turned four stages into silent no-ops while every
 * existing test still passed — and a run would still have reported
 * "6/6 stages". The pin now asserts the spec AND the built job, so a
 * divergence between them fails here first.
 */
import { describe, it, expect } from "vitest";
import { jobDefinitionSpec } from "../src/supra/supraflo/core/jobDefinitionCatalog";
import { buildResearchJobDefinition } from "../src/supra/supraflo/adapters/researchPipelineJobs";

const definition = buildResearchJobDefinition("r-stage-pin", {
  userLogin: "trader@example.com",
  trigger: "manual",
} as never);

describe("research job — every stage runs its own step", () => {
  it("binds the six stages to feed → enrich → analyze → generate → deliver → evaluate", () => {
    const children = definition.root.children ?? [];
    expect(children.map((child) => child.kind)).toEqual([
      "feed",
      "enrich",
      "analyze",
      "generate",
      "deliver",
      "evaluate",
    ]);
  });

  it("declares the registered step on every child in the catalogue, and the built job carries it", () => {
    const specChildren = jobDefinitionSpec("research").stages[0]?.children ?? [];
    expect(specChildren.map((child) => child.step)).toEqual([
      "research.feed",
      "research.enrich",
      "analyze.ooda",
      "research.generate",
      "research.deliver",
      "evaluate.apply",
    ]);
    const children = definition.root.children ?? [];
    expect(children.map((child) => child.steps?.[0]?.step)).toEqual([
      "research.feed",
      "research.enrich",
      "analyze.ooda",
      "research.generate",
      "research.deliver",
      "evaluate.apply",
    ]);
  });

  it("keeps the container's own step a noop — the work is in the children", () => {
    expect(definition.root.steps?.[0]?.step).toBe("noop");
  });
});

describe("research job — every stage's step carries the bound owner and trigger", () => {
  it("passes userLogin, trigger and runId to feed / enrich / generate / deliver (issue #6355)", () => {
    const children = definition.root.children ?? [];
    for (const kind of ["feed", "enrich", "generate", "deliver"] as const) {
      const child = children.find((c) => c.kind === kind)!;
      const params = (child.steps?.[0]?.params ?? {}) as Record<string, unknown>;
      expect(params.userLogin).toBe("trader@example.com");
      expect(params.trigger).toBe("manual");
      expect(params.runId).toBe("r-stage-pin");
    }
  });

  it("keeps userLogin and trigger on analyze and evaluate too", () => {
    const children = definition.root.children ?? [];
    for (const kind of ["analyze", "evaluate"] as const) {
      const child = children.find((c) => c.kind === kind)!;
      const params = (child.steps?.[0]?.params ?? {}) as Record<string, unknown>;
      expect(params.userLogin).toBe("trader@example.com");
      expect(params.trigger).toBe("manual");
    }
  });
});

describe("research job — built shape beyond the step names (characterization, #7214 item 4)", () => {
  const shaped = buildResearchJobDefinition("r-shape-pin", {
    userLogin: "trader@example.com",
    trigger: "manual",
    sourceId: "test-feed",
    dataset: "test-dataset",
    stageModes: { feed: { concurrency: "parallel" } },
  } as never);

  it("carries feed/enrich inputs (sources + datasets)", () => {
    const children = shaped.root.children ?? [];
    for (const kind of ["feed", "enrich"] as const) {
      const child = children.find((c) => c.kind === kind)!;
      const inputs = (child as unknown as { inputs?: unknown }).inputs;
      expect(inputs).toEqual({ sources: ["test-feed"], datasets: ["test-dataset"] });
    }
  });

  it("applies per-stage execution-mode overrides", () => {
    const children = shaped.root.children ?? [];
    const feed = children.find((c) => c.kind === "feed")!;
    const mode = (feed as unknown as { executionMode?: Record<string, unknown> }).executionMode;
    expect(mode?.concurrency).toBe("parallel");
  });

  it("keeps the merged params on every child step", () => {
    const children = shaped.root.children ?? [];
    for (const child of children) {
      const params = (child.steps?.[0]?.params ?? {}) as Record<string, unknown>;
      expect(params.userLogin).toBe("trader@example.com");
      expect(params.trigger).toBe("manual");
      expect(params.runId).toBe("r-shape-pin");
    }
  });
});
