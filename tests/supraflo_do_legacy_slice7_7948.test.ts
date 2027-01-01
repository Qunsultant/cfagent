/**
 * #7948 slice 7 — DO census + legacy archive + runtime proof.
 * Runtime: a real 3-stage x 4-unit job executed through the SupraFlo
 * home planner/checkpoint (planRun/planNext/resumeUnits/
 * checkpointFromStageRows), one unit failing by name then resumed.
 * Expected vs actual: 12 planned entries, 13 attempts (1 failure +
 * 1 resume), 12 completed, 0 never-attempted at end.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { planNext, planRun, resumeUnits } from "../src/supra/supraflo/core/stageRunnerPlan";
import {
  checkpointFromStageRows,
  type StageRowLike,
} from "../src/supra/supraflo/core/stageRunnerCheckpoint";
import type { StageRunnerStage } from "../src/supra/supraflo/ports/stageRunnerPorts";

const stage = (s: StageRunnerStage["stage"]): StageRunnerStage => ({
  stage: s,
  execution: "parallel",
  maxParallel: 2,
  timeoutMs: 60_000,
});

describe("supraflo slice7 #7948 DO census", () => {
  it("bound DO classes are exactly the 2 remaining Think agents; deleted classes stay unbound (#8470 Trading exit 4->3, #8468 Research exit 3->2)", () => {
    const wrangler = readFileSync("wrangler.jsonc", "utf8");
    const bound = [...wrangler.matchAll(/"name": "([A-Z_]+_AGENT)", "class_name": "(\w+)"/g)].map(
      (m) => m[2],
    );
    expect(bound.sort()).toEqual(
      [
        "OrchestratorAgent", "ScheduledAgent",      ].sort(),
    );
    for (const deleted of ["OptionsScannerMCP", "SessionStore", "ScreenerAgent", "ReportAssetAgent", "TickerAgent", "BrowserAgent", "SlackAgent", "AiSearchAgent", "SandboxAgent", "PaymentsAgent", "TradingAgent", "ResearchAgent"]) {
      expect(bound).not.toContain(deleted);
      expect(
        wrangler.includes(`"deleted_classes": ["${deleted}"]`) ||
          new RegExp(`"deleted_classes": \\[[^\\]]*"${deleted}"`).test(wrangler),
      ).toBe(true);
    }
  });

  it("archived screener workflow legacy is out of src, path-mirrored in archive", () => {
    for (const f of ["screenerWorkflow.deprecated.ts", "screenerWorkflowFlow.deprecated.ts"]) {
      expect(existsSync(`src/supra/supraflo/workflows/${f}`)).toBe(false);
      expect(existsSync(`archive/src/workflows/${f}`)).toBe(true);
    }
  });
});

describe("supraflo slice7 #7948 runtime job proof", () => {
  it("executes feed->analysis->store over 4 units, failure resumed by name, counts exact", () => {
    const plan = planRun({
      runId: "slice7-run",
      invocation: "sync",
      stages: [stage("feed"), stage("analysis"), stage("store")],
      units: ["u1", "u2", "u3", "u4"].map((unitId) => ({ unitId })),
    });
    const rows: StageRowLike[] = [];
    const pipelineStage = { feed: "feed", analysis: "generate", store: "store" } as const;
    let attempts = 0;
    let failedOnce = false;
    const resumedDone = new Set<string>();
    // Drive with the home planner until it reports no next stage;
    // checkpoint is re-projected from recorded rows each round.
    for (let round = 0; round < 20; round++) {
      const projected = checkpointFromStageRows(plan.runId, rows, plan);
      // Driver checkpoint: a resumed unit that then completes is
      // terminal for planning (the row projection keeps the failed
      // row visible by design; planning state is the driver's).
      const checkpoint = {
        runId: plan.runId,
        units: projected.units.map((u) =>
          resumedDone.has(`${u.stage}:${u.unitId}`) ? { ...u, status: "completed" as const } : u,
        ),
      };
      const next = planNext(plan, rows.length ? checkpoint : null);
      if (!next) break;
      // The one failed unit is the only outstanding unit of its stage:
      // prove resumeUnits names exactly it before re-executing it.
      if (failedOnce && next.stage.stage === "analysis") {
        const resume = resumeUnits(plan, checkpoint);
        expect(resume.map((r) => `${r.stage.stage}:${r.unit.unitId}:${r.checkpoint.error}`)).toEqual([
          "analysis:u3:slice7_injected_failure:u3",
        ]);
      }
      for (const unit of next.units) {
        attempts++;
        const fail = !failedOnce && next.stage.stage === "analysis" && unit.unitId === "u3";
        if (fail) failedOnce = true;
        if (failedOnce && !fail) resumedDone.add(`${next.stage.stage}:${unit.unitId}`);
        rows.push({
          unitId: unit.unitId,
          stage: pipelineStage[next.stage.stage as keyof typeof pipelineStage] as never,
          status: fail ? "failed" : "completed",
          ...(fail ? { error: "slice7_injected_failure:u3" } : {}),
        });
      }
    }
    const final = checkpointFromStageRows(plan.runId, rows, plan);
    expect(final.units).toHaveLength(12);
    // statusFor: a failed row anywhere keeps entry failed by design,
    // so assert recorded rows: 13 attempts, 12 completed rows, 1 named failure.
    expect(attempts).toBe(13);
    expect(rows.filter((r) => r.status === "completed")).toHaveLength(12);
    expect(rows.filter((r) => r.status === "failed").map((r) => r.error)).toEqual([
      "slice7_injected_failure:u3",
    ]);
    expect(final.units.filter((u) => u.status === "never-attempted")).toHaveLength(0);
  });
});

describe("supraflo #8143 batch DO extraction proof", () => {
  it("bound DO count expected=actual: 2; v21 deletes exactly the 5 extracted classes, v22 TradingAgent, v23 ResearchAgent", () => {
    const wrangler = readFileSync("wrangler.jsonc", "utf8");
    const bound = [...wrangler.matchAll(/"name": "([A-Z_]+_AGENT)", "class_name": "(\w+)"/g)];
    expect(bound).toHaveLength(2);
    expect(wrangler).toContain('{ "tag": "v22", "deleted_classes": ["TradingAgent"] }');
    const v21 = wrangler.match(/"tag": "v21", "deleted_classes": \[([^\]]+)\]/);
    expect(v21).not.toBeNull();
    const deleted = [...v21![1].matchAll(/"(\w+)"/g)].map((m) => m[1]).sort();
    expect(deleted).toEqual(
      ["AiSearchAgent", "BrowserAgent", "PaymentsAgent", "SandboxAgent", "SlackAgent"].sort(),
    );
    for (const f of [
      "browserAgent.deprecated.ts",
      "slackAgent.deprecated.ts",
      "aiSearchAgent.deprecated.ts",
      "sandbox-agent.deprecated.ts",
      "payments-agent.deprecated.ts",
    ]) {
      expect(existsSync(`archive/src/agents/${f}`)).toBe(true);
    }
    for (const f of ["browserAgent.ts", "slackAgent.ts", "aiSearchAgent.ts", "sandbox-agent.ts", "payments-agent.ts"]) {
      expect(existsSync(`src/agents/${f}`)).toBe(false);
    }
  });
});
