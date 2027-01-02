/**
 * Issue #3072/#3073 - the catalog must describe the seam that now exists.
 *
 * The failure this guards against is the one that already happened twice in
 * this programme: a declaration that reads well and is not true. So the pins
 * here do not check that the page renders; they check that what it renders
 * matches the code:
 *
 *   - a seam-wired family publishes exactly the runtime steps it executes;
 *   - an unwired family publishes nothing and says why;
 *   - the families whose flows now emit boundaries are the ones flagged wired.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WORKFLOW_CATALOG, workflowById } from "../src/supra/supraflo/core/workflowCatalog";
import { STAGE_IDS_BY_FAMILY } from "../src/supra/supraflo/core/stageMessage";

const read = (path: string) => readFileSync(path, "utf8");

describe("declared seam state matches the code (#3072/#3073)", () => {
  it("the four newly wired families are flagged wired", () => {
    for (const id of ["chain:optionsscr", "chain:tradrun", "chain:payrun", "chain:sagarun", "chain:stockscr"]) {
      expect(workflowById(id)!.stageSeam).toBe(true);
    }
  });

  it("the families that run on someone else's seam stay unwired and say so", () => {
    for (const id of ["chain:goalscr", "chain:strategyscr"]) {
      const workflow = workflowById(id)!;
      expect(workflow.stageSeam).toBe(false);
      expect(workflow.stages.every((stage) => stage.publishes.length === 0)).toBe(true);
      expect((workflow.runtimeMappingGap ?? "").length).toBeGreaterThan(10);
    }
  });

  it("every wired stage publishes exactly the steps it executes", () => {
    for (const workflow of WORKFLOW_CATALOG) {
      if (!workflow.stageSeam) continue;
      for (const stage of workflow.stages) {
        expect(stage.publishes).toEqual(stage.runtimeStageIds ?? []);
      }
    }
  });

  it("the catalog's per-family ids are the ones the seam validates against", () => {
    const familyOf: Record<string, keyof typeof STAGE_IDS_BY_FAMILY> = {
      "chain:stockscr": "stock",
      "chain:optionsscr": "options",
      "chain:tradrun": "trading",
      "chain:payrun": "payment",
      "chain:sagarun": "saga",
    };
    for (const [workflowId, family] of Object.entries(familyOf)) {
      const declared = workflowById(workflowId)!.stages.flatMap((stage) => stage.runtimeStageIds ?? []);
      expect([...declared].sort()).toEqual([...STAGE_IDS_BY_FAMILY[family]].sort());
    }
  });

  it("every id the catalog publishes is one the emitter can actually send", () => {
    // The emitter validates through stageMessage, which knows STAGE_IDS_BY_FAMILY.
    const allKnown = new Set(Object.values(STAGE_IDS_BY_FAMILY).flat());
    for (const workflow of WORKFLOW_CATALOG) {
      for (const stage of workflow.stages) {
        for (const topic of stage.publishes) expect(allKnown.has(topic)).toBe(true);
      }
    }
  });
});

describe("the flows behind the declarations still emit (#3072/#3073)", () => {
  it("payment routes every step through the boundary wrapper", () => {
    const source = read("src/supra/supraflo/workflows/paymentWorkflowFlow.ts");
    expect(source).toMatch(/const doStep = async/);
    expect(source).not.toMatch(/await step\.do\(\s*"/);
  });

  it("saga routes its declared stages through the wrapper and not its wait", () => {
    const source = read("src/supra/supraflo/workflows/sagaWorkflowFlow.ts");
    expect(source).toMatch(/const doStage = async/);
    expect(source).toMatch(/step\.do\(`poll-/);
  });

  it("trading emits both of its steps", () => {
    const source = read("src/agents/trading-trade-workflow.ts");
    expect(source).toMatch(/emitBoundary\(env, params, "await-approval"\)/);
    expect(source).toMatch(/emitBoundary\(env, params, "settle-trade"\)/);
  });

  it("options publishes per stage, after persist, through the pipeline composer", () => {
    // Old pin asserted the manual handler published once, at the end,
    // through emitOptionsStageBoundaries; #3186 step 3d retired that
    // end-of-run emitter in favour of per-stage messages published by the
    // pipeline composer after each stage persists. #4068 moved the route
    // onto the engine-routed dispatch (runOptionsScreenViaEngine), which
    // drives the same composer — the shared runOptionsStageOnce still
    // publishes after persist. This pin proves the route runs the pipeline
    // through the engine and the composer publishes after persist.
    const route = read("src/server/routes/handlers/etradeOptionsScreen.ts");
    expect(route).toContain("runOptionsScreenViaEngine");
    const composer = read("src/supra/supraflo/workflows/optionsScreenWorkflow.ts");
    expect(composer).toContain("publishStageBoundaryMessage");
    expect(composer.indexOf("await port.persist(")).toBeGreaterThan(0);
    expect(composer.indexOf("publishStageBoundaryMessage({")).toBeGreaterThan(
      composer.indexOf("await port.persist("),
    );
  });
});
