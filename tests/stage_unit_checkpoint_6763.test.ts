// @vitest-environment node
/**
 * Issue #6763 — StageUnitCheckpoint carries inputs/outputs/counts/refs/
 * errorCode at the common contract, stamped by the engine at its existing
 * completion write and carried through projectStageViews ->
 * JobStageView.units[] -> stagesFromEngineViews.
 *
 * Cross-family conformance (stock parent, stock shard, options, goal,
 * research, feed): every stage has a checkpoint entry with the required
 * fields; completed stages have non-empty outputs; ids are minted only
 * (the platform execution-tree identity: run id / shard keys / stage ids,
 * plus step-minted refs — never surface-invented).
 */
import { describe, expect, it } from "vitest";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
  projectStageViews,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import { JobStepRegistry } from "../src/supra/supraflo/core/jobPipelineSteps";
import { stagesFromEngineViews } from "../src/supra/supraflo/core/workflowRuns";
import { analysisCountsFromOutput } from "../src/supra/supraflo/adapters/screenerPipelineJobs";

const T0 = Date.parse("2026-11-29T12:00:00.000Z");

function tickingClock(startMs: number) {
  let current = startMs;
  return () => {
    const at = new Date(current);
    current += 1000;
    return at;
  };
}

/** Steps that record like the real families: counts + minted refs. */
function recordingRegistry(): JobStepRegistry {
  const registry = new JobStepRegistry();
  registry.register("feed.step", async (ctx) => ({
    output: { rows: [1, 2, 3] },
    descriptor: "feed rows",
    counts: { requested: 3, received: 3, failed: 0 },
    refs: { captureIds: [`capture:${ctx.runId}:feed`] },
  }));
  registry.register("analyze.step", async () => ({
    output: { ranked: [1, 2], screenedOut: [3] },
    descriptor: "analyze ranked",
    counts: { totalScanned: 3, ranked: 2, screenedOut: 1, outputRows: 2 },
  }));
  registry.register("generate.step", async (ctx) => ({
    output: { report: true },
    descriptor: "generate report",
    refs: {
      reportId: `report:${ctx.runId}`,
      bodyR2Key: `reports/${ctx.runId}/body.json`,
      formatKeys: { pdf: `reports/${ctx.runId}/report.pdf` },
    },
  }));
  registry.register("plain.step", async (ctx) => ({ output: ctx.input ?? { ok: true } }));
  registry.register("fail.step", async () => {
    throw new Error("ANALYZE_RUN_FAILED: synthetic coded failure");
  });
  return registry;
}

function chain(jobId: string, stages: Array<{ kind: string; step: string; shards?: string[] }>) {
  let node: Record<string, unknown> | undefined;
  for (let i = stages.length - 1; i >= 0; i -= 1) {
    const next: Record<string, unknown> = {
      kind: stages[i].kind,
      steps: [{ step: stages[i].step }],
      ...(stages[i].shards ? { processing: { shards: stages[i].shards } } : {}),
      ...(node ? { children: [node] } : {}),
    };
    node = next;
  }
  return { jobId, name: `Job ${jobId}`, root: node };
}

async function runJob(config: ReturnType<typeof chain>) {
  const stores = createInMemoryJobPipelineStores();
  const runStore = new InMemoryJobRunRecordStore();
  const control = new JobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromStore(runStore),
    publisher: null,
    steps: recordingRegistry(),
    now: tickingClock(T0),
  });
  await control.defineJob(config);
  const dispatch = await control.runJob(config.jobId, { trigger: "manual" });
  const outcome = dispatch.completion ? await dispatch.completion : null;
  const view = await control.getJob(config.jobId);
  const instance = await stores.instances.getInstance(config.jobId);
  return { stores, control, outcome, view, instance };
}

const FAMILIES: Array<{
  name: string;
  config: ReturnType<typeof chain>;
  analyzeKind?: string;
}> = [
  {
    name: "stock parent",
    config: chain("stock-parent-6763", [
      { kind: "feed", step: "feed.step" },
      { kind: "analyze", step: "analyze.step" },
      { kind: "generate", step: "generate.step" },
      { kind: "deliver", step: "plain.step" },
    ]),
    analyzeKind: "analyze",
  },
  {
    name: "stock shard",
    config: chain("stock-shard-6763", [
      { kind: "feed", step: "feed.step", shards: ["shard-a", "shard-b"] },
      { kind: "analyze", step: "analyze.step", shards: ["shard-a", "shard-b"] },
    ]),
    analyzeKind: "analyze",
  },
  {
    name: "options",
    config: chain("options-6763", [
      { kind: "feed", step: "feed.step" },
      { kind: "analyze", step: "analyze.step" },
      { kind: "generate", step: "generate.step" },
    ]),
    analyzeKind: "analyze",
  },
  {
    name: "goal",
    config: chain("goal-6763", [
      { kind: "feed", step: "feed.step" },
      { kind: "analyze", step: "analyze.step" },
      { kind: "generate", step: "generate.step" },
    ]),
    analyzeKind: "analyze",
  },
  {
    name: "research",
    config: chain("research-6763", [
      { kind: "feed", step: "feed.step" },
      { kind: "analyze", step: "analyze.step" },
      { kind: "generate", step: "generate.step" },
      { kind: "deliver", step: "plain.step" },
    ]),
    analyzeKind: "analyze",
  },
  {
    name: "feed",
    config: chain("feed-6763", [{ kind: "feed", step: "feed.step" }]),
  },
];

describe("6763 cross-family checkpoint conformance", () => {
  for (const family of FAMILIES) {
    it(`${family.name}: every stage records inputs/outputs/counts/refs`, async () => {
      const h = await runJob(family.config);
      expect(h.outcome?.state).toBe("completed");
      const checkpoint = h.instance?.stageCheckpoint;
      expect(checkpoint).toBeTruthy();
      const units = checkpoint!.units;
      expect(units.length).toBeGreaterThan(0);

      // Every stage of the definition has a checkpoint entry.
      const stageIds = new Set(units.map((u) => u.stage));
      expect(stageIds.size).toBe(h.view.stages.length);

      for (const unit of units) {
        // Minted ids only: stage ids are job: addresses; unit ids are the
        // run id or a declared shard key.
        expect(unit.stage.startsWith("job:")).toBe(true);
        expect(
          unit.unitId === checkpoint!.runId || unit.unitId.startsWith("shard-"),
          `${unit.stage} unitId ${unit.unitId}`,
        ).toBe(true);
        expect(unit.status).toBe("completed");
        // Completed stages have non-empty outputs, referenced by key.
        expect(unit.outputRef, `${unit.stage} outputRef`).toBeTruthy();
        expect(unit.refs?.artifactIds?.length ?? 0).toBeGreaterThan(0);
        expect(unit.refs!.artifactIds!.some((k) => k.endsWith("/stage-output"))).toBe(true);
        // Non-root stages name the hand-off they consumed.
        if (unit.stage !== "job:root") {
          expect(unit.inputRef, `${unit.stage} inputRef`).toBeTruthy();
          expect(unit.inputRef!.endsWith("/stage-output")).toBe(true);
        }
      }

      // Analysis counts ride the checkpoint, not only the report body.
      if (family.analyzeKind) {
        const analyze = units.filter((u) =>
          h.view.stages.find((s) => s.stageId === u.stage)?.kind === family.analyzeKind,
        );
        expect(analyze.length).toBeGreaterThan(0);
        for (const unit of analyze) {
          expect(unit.counts).toMatchObject({ ranked: 2, screenedOut: 1, outputRows: 2 });
        }
      }

      // Step-minted refs survive verbatim (report id, R2 keys, captures).
      const generate = units.find((u) =>
        h.view.stages.find((s) => s.stageId === u.stage)?.kind === "generate",
      );
      if (generate) {
        expect(generate.refs?.reportId).toBe(`report:${checkpoint!.runId}`);
        expect(generate.refs?.bodyR2Key).toBe(`reports/${checkpoint!.runId}/body.json`);
        expect(generate.refs?.formatKeys?.pdf).toBe(`reports/${checkpoint!.runId}/report.pdf`);
      }
      const feed = units.find((u) =>
        h.view.stages.find((s) => s.stageId === u.stage)?.kind === "feed",
      );
      expect(feed?.refs?.captureIds).toContain(`capture:${checkpoint!.runId}:feed`);
      expect(feed?.counts).toMatchObject({ requested: 3, received: 3 });

      // The projection carries the fields to the stage row's checkpoint entry.
      const projected = projectStageViews(h.view.definition, h.instance);
      const rows = stagesFromEngineViews(projected, family.config.jobId);
      for (const row of rows) {
        expect(row.checkpoint, `${row.stage} checkpoint`).toBeTruthy();
        for (const unit of row.checkpoint!.units) {
          expect(unit.outputRef, `${row.stage} projected outputRef`).toBeTruthy();
          expect(unit.refs?.artifactIds?.length ?? 0).toBeGreaterThan(0);
        }
      }
      const analyzeRow = rows.find((r) => r.stage === family.analyzeKind);
      if (analyzeRow) {
        expect(analyzeRow.checkpoint!.units[0].counts).toMatchObject({ ranked: 2, screenedOut: 1 });
      }
    });
  }

  it("a failed unit records its coded error name", async () => {
    const h = await runJob(
      chain("failing-6763", [
        { kind: "feed", step: "feed.step" },
        { kind: "analyze", step: "fail.step" },
      ]),
    );
    expect(h.outcome?.state).not.toBe("completed");
    const failed = h.instance?.stageCheckpoint?.units.find((u) => u.status === "failed");
    expect(failed).toBeTruthy();
    expect(failed!.errorCode).toBeTruthy();
    expect(failed!.error).toContain("ANALYZE_RUN_FAILED");
    expect(failed!.inputRef).toBeTruthy();
  });
});

describe("6763 screener analysis counts", () => {
  it("derives ranked/screened-out/output rows from the recorded screen result", () => {
    expect(
      analysisCountsFromOutput({
        screenResult: { totalScanned: 101, matchedCount: 25, filterSummary: null },
        allStocks: new Array(101),
        opportunities: new Array(25),
      }),
    ).toEqual({ totalScanned: 101, ranked: 25, screenedOut: 76, outputRows: 101 });
  });

  it("returns undefined when the output carries no screen result", () => {
    expect(analysisCountsFromOutput({})).toBeUndefined();
    expect(analysisCountsFromOutput(null)).toBeUndefined();
  });
});
