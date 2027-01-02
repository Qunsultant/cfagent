/**
 * #7948 slice 8 — SupraFlo remainder: agents/services/workflows
 * engine, stages, doors and residency code moved into the capability
 * home; zero-caller legacy archived path-mirrored; DO census held.
 * Runtime proof executes the moved step registry through the home
 * stage planner over 5 units x 4 stages with one named failure
 * resumed: expected 20 planned entries, 21 attempts, 20 completed
 * rows, 1 named failure, 0 never-attempted.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { planNext, planRun, resumeUnits } from "../src/supra/supraflo/core/stageRunnerPlan";
import {
  checkpointFromStageRows,
  type StageRowLike,
} from "../src/supra/supraflo/core/stageRunnerCheckpoint";
import { createBuiltinStepRegistry } from "../src/supra/supraflo/core/jobPipelineSteps";
import { vocabularyStageForNodeKind } from "../src/supra/supraflo/core/jobPipelineEngine";
import type { StageRunnerStage } from "../src/supra/supraflo/ports/stageRunnerPorts";

const MOVED: Array<[string, string]> = [
  ["src/services/jobPipelineEngine.ts", "src/supra/supraflo/core/jobPipelineEngine.ts"],
  ["src/services/jobPipelineSteps.ts", "src/supra/supraflo/core/jobPipelineSteps.ts"],
  ["src/services/analyzePipelineJobs.ts", "src/supra/supraflo/adapters/analyzePipelineJobs.ts"],
  ["src/agents/pipelineDispatcher.ts", "src/supra/supraflo/core/pipelineDispatcher.ts"],
  ["src/supra/supraflo/workflows/workflowCatalog.ts", "src/supra/supraflo/core/workflowCatalog.ts"],
  [
    "src/supra/supraflo/workflows/blocks/blockContract.ts",
    "src/supra/supraflo/core/blocks/blockContract.ts",
  ],
];
const ARCHIVED = [
  "src/agents/orchestrator/settingsWebhook.deprecated.ts",
  "src/services/scheduleManagement.deprecated.ts",
  "src/data/pausedSchedulePorts.deprecated.ts",
  "src/client/scheduleApi.deprecated.ts",
];

describe("supraflo slice8 #7948 census", () => {
  it("moved code lives in the home, old paths absent; archived legacy out of src", () => {
    for (const [oldPath, newPath] of MOVED) {
      expect(existsSync(oldPath), oldPath).toBe(false);
      expect(existsSync(newPath), newPath).toBe(true);
    }
    for (const f of ARCHIVED) {
      expect(existsSync(f), f).toBe(false);
      expect(existsSync(`archive/${f}`), f).toBe(true);
    }
  });

  it("remaining deprecated in src is exactly zero (#8142 batch cutover)", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`],
      );
    const deprecated = walk("src").filter((f) => f.includes(".deprecated."));
    expect(deprecated).toHaveLength(0); // #8142: final 20 batch cutover (20 -> 0)
  });

  it("DO census: 9 bound Think agents (#8380 TickerAgent extracted), none zero-caller, deleted stay unbound", () => {
    const wrangler = readFileSync("wrangler.jsonc", "utf8");
    const bound = [...wrangler.matchAll(/"name": "([A-Z_]+_AGENT)", "class_name": "(\w+)"/g)].map(
      (m) => m[2],
    );
    expect(bound).toHaveLength(9); // #8380: TickerAgent DO extraction (10 -> 9)
    for (const deleted of [
      "OptionsScannerMCP",
      "SessionStore",
      "ScreenerAgent",
      "ReportAssetAgent",
      "TickerAgent",
    ]) {
      expect(bound).not.toContain(deleted);
    }
  });
});

describe("supraflo slice8 #7948 runtime job proof (moved engine/steps)", () => {
  it("executes feed->analysis->store->serve over 5 units, counts exact", async () => {
    // Moved engine vocabulary mapping is live code, not a stub.
    expect(vocabularyStageForNodeKind("analyze")).toBe("analysis");
    expect(vocabularyStageForNodeKind("enrich")).toBe("gather");
    const registry = createBuiltinStepRegistry();
    expect(registry.names()).toEqual(["echo", "fail", "noop", "record"]);
    const stage = (s: StageRunnerStage["stage"]): StageRunnerStage => ({
      stage: s,
      execution: "parallel",
      maxParallel: 3,
      timeoutMs: 60_000,
    });
    const plan = planRun({
      runId: "slice8-run",
      invocation: "sync",
      stages: [stage("feed"), stage("analysis"), stage("store"), stage("serve")],
      units: ["u1", "u2", "u3", "u4", "u5"].map((unitId) => ({ unitId })),
    });
    const rows: StageRowLike[] = [];
    const pipelineStage = {
      feed: "feed",
      analysis: "generate",
      store: "store",
      serve: "serve",
    } as const;
    let attempts = 0;
    let failedOnce = false;
    const resumedDone = new Set<string>();
    const record = registry.resolve("record");
    for (let round = 0; round < 30; round++) {
      const projected = checkpointFromStageRows(plan.runId, rows, plan);
      const checkpoint = {
        runId: plan.runId,
        units: projected.units.map((u) =>
          resumedDone.has(`${u.stage}:${u.unitId}`) ? { ...u, status: "completed" as const } : u,
        ),
      };
      const next = planNext(plan, rows.length ? checkpoint : null);
      if (!next) break;
      if (failedOnce && next.stage.stage === "analysis") {
        expect(
          resumeUnits(plan, checkpoint).map(
            (r) => `${r.stage.stage}:${r.unit.unitId}:${r.checkpoint.error}`,
          ),
        ).toEqual(["analysis:u4:slice8_injected_failure:u4"]);
      }
      for (const unit of next.units) {
        attempts++;
        const fail = !failedOnce && next.stage.stage === "analysis" && unit.unitId === "u4";
        if (fail) failedOnce = true;
        if (failedOnce && !fail) resumedDone.add(`${next.stage.stage}:${unit.unitId}`);
        if (!fail) {
          const out = await record({
            kind: next.stage.stage,
            nodePath: next.stage.stage,
            stepIndex: 0,
            params: {},
            item: unit.unitId,
            itemIndex: 0,
            items: [unit.unitId],
            shardKey: null,
            input: unit.unitId,
            now: "2026-12-21T00:00:00.000Z",
            attempt: 1,
            stepName: "record",
            stepCount: 1,
            config: undefined as never,
          } as never);
          expect((out.output as { recordedBy: string }).recordedBy).toBe("record");
        }
        rows.push({
          unitId: unit.unitId,
          stage: pipelineStage[next.stage.stage as keyof typeof pipelineStage] as never,
          status: fail ? "failed" : "completed",
          ...(fail ? { error: "slice8_injected_failure:u4" } : {}),
        });
      }
    }
    const final = checkpointFromStageRows(plan.runId, rows, plan);
    expect(final.units).toHaveLength(20);
    expect(attempts).toBe(21);
    expect(rows.filter((r) => r.status === "completed")).toHaveLength(20);
    expect(rows.filter((r) => r.status === "failed").map((r) => r.error)).toEqual([
      "slice8_injected_failure:u4",
    ]);
    expect(final.units.filter((u) => u.status === "never-attempted")).toHaveLength(0);
  });
});
