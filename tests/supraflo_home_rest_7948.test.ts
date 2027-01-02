/**
 * #7948 remaining SupraFlo moves + #8208 seeds/config shape.
 * Census A MOVE list (60): union of #8271 + #8151-successor moved 38;
 * this slice moves the remaining 22, evacuates config/ (5) into core/,
 * and creates seeds/ carrying catalogueDefinitions with a registered
 * SEED_SET. Runtime proof executes moved seed/catalogue code with
 * expected-vs-actual counts.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import {
  SEED_SET,
  buildJobDefinitionSeedRows,
  jobDefinitionSeedJobIds,
} from "../src/supra/supraflo/seeds/index";
import { SEED_INDEX } from "../src/supra/suprareg/seeding/seedIndex.generated";
import { resolveWorkflowRunsStageReadLimit } from "../src/supra/supraflo/core/workflowRunsStageRead";
import { JOB_DEFINITION_SCHEDULE_CALLBACK } from "../src/supra/supraflo/seeds/jobDefinitionScheduling";

const MOVED: Array<[string, string]> = [
  ["src/config/asyncJobModes.ts", "src/supra/supraflo/core/asyncJobModes.ts"],
  ["src/config/jobCatalogue.ts", "src/supra/supratik/config/jobCatalogue.ts"],
  ["src/config/jobDefinitionCatalog.ts", "src/supra/supraflo/seeds/jobDefinitionSpecs.ts"],
  ["src/config/jobDefinitionParamRegistry.ts", "src/supra/supraflo/seeds/jobDefinitionParams.ts"],
  ["src/config/jobDefinitionScheduling.ts", "src/supra/supraflo/seeds/jobDefinitionScheduling.ts"],
  ["src/config/workflowRunsStageRead.ts", "src/supra/supraflo/core/workflowRunsStageRead.ts"],
  ["src/services/enrichPipelineJobs.ts", "src/supra/supraflo/adapters/enrichPipelineJobs.ts"],
  [
    "src/services/jobDefinitionParamBinders.ts",
    "src/supra/supraflo/core/jobDefinitionParamBinders.ts",
  ],
  [
    "src/services/jobDefinitionSpecBuilder.ts",
    "src/supra/supraflo/core/jobDefinitionSpecBuilder.ts",
  ],
  ["src/services/jobOutcomes.ts", "src/supra/supraflo/core/jobOutcomes.ts"],
  ["src/services/jobRunRecordReads.ts", "src/supra/supraflo/core/jobRunRecordReads.ts"],
  ["src/services/jobRunRecords.ts", "src/supra/supraflo/core/jobRunRecords.ts"],
  [
    "src/services/optionsChainPipelineJobs.ts",
    "src/supra/supraflo/adapters/optionsChainPipelineJobs.ts",
  ],
  ["src/services/researchPipelineJobs.ts", "src/supra/supraflo/adapters/researchPipelineJobs.ts"],
  ["src/services/runLedgerWorkflowRuns.ts", "src/supra/supraflo/core/runLedgerWorkflowRuns.ts"],
  ["src/services/screenerPipelineJobs.ts", "src/supra/supraflo/adapters/screenerPipelineJobs.ts"],
  ["src/services/workflowRuns.ts", "src/supra/supraflo/core/workflowRuns.ts"],
  [
    "src/supra/supraflo/workflows/optionsStageControl.ts",
    "src/supra/supraflo/core/optionsStageControl.ts",
  ],
  [
    "src/supra/supraflo/workflows/optionsStageSeam.ts",
    "src/supra/supraflo/adapters/optionsStageSeam.ts",
  ],
  [
    "src/supra/supraflo/workflows/optionsWorkflowHost.ts",
    "src/supra/supraflo/adapters/optionsWorkflowHost.ts",
  ],
  [
    "src/supra/supraflo/workflows/researchWorkflowHost.ts",
    "src/supra/supraflo/adapters/researchWorkflowHost.ts",
  ],
  [
    "src/supra/supraflo/workflows/researchWorkflowStageDeps.ts",
    "src/supra/supraflo/adapters/researchWorkflowStageDeps.ts",
  ],
  [
    "src/supra/supraflo/config/jobPipelineConfig.ts",
    "src/supra/supraflo/core/jobPipelineConfig.ts",
  ],
  ["src/supra/supraflo/config/jobPipelineError.ts", "src/supra/supraflo/core/jobPipelineError.ts"],
  [
    "src/supra/supraflo/config/paymentStepPolicy.ts",
    "src/supra/supraflo/core/paymentStepPolicy.ts",
  ],
  [
    "src/supra/supraflo/config/screenerExecutionMode.ts",
    "src/supra/supraflo/core/screenerExecutionMode.ts",
  ],
  [
    "src/supra/supraflo/config/stepExecutionPolicy.ts",
    "src/supra/supraflo/core/stepExecutionPolicy.ts",
  ],
  [
    "src/supra/supraflo/core/catalogueDefinitions.ts",
    "src/supra/supraflo/seeds/catalogueDefinitions.ts",
  ],
];

describe("supraflo remaining moves #7948/#8208 census", () => {
  it("22 MOVE + config 5 + catalogueDefinitions live in home, old paths absent", () => {
    expect(MOVED).toHaveLength(28);
    for (const [oldPath, newPath] of MOVED) {
      expect(existsSync(oldPath), oldPath).toBe(false);
      expect(existsSync(newPath), newPath).toBe(true);
    }
    // #7827: the three job-definition seed files' intermediate core/
    // homes are also gone — seeds/ is their one home.
    for (const f of [
      "jobDefinitionCatalog",
      "jobDefinitionParamRegistry",
      "jobDefinitionSpecs",
      "jobDefinitionParams",
      "jobDefinitionScheduling",
    ]) {
      expect(existsSync(`src/supra/supraflo/core/${f}.ts`), f).toBe(false);
    }
  });

  it("directed shape exactly {core,ports,adapters,doors,seeds,workflows}; config/ gone", () => {
    const dirs = readdirSync("src/supra/supraflo", { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    expect(dirs).toEqual(["adapters", "core", "doors", "ports", "seeds", "workflows"]);
  });

  it("seeds registered in generated SupraReg index", () => {
    expect(SEED_SET).toEqual({
      id: "supraflo-seeds",
      owner: "supraflo",
      dependencies: ["suprareg"],
      version: 1,
    });
    const entry = SEED_INDEX.find((e) => e.id === "supraflo-seeds");
    expect(entry?.path).toBe("src/supra/supraflo/seeds/index.ts");
    // #7827: one seed set per capability home — 18 registered
    // (seed_singularity_7827 pins the same count + homes on disk).
    expect(SEED_INDEX).toHaveLength(18);
  });
});

describe("supraflo remaining moves runtime proof (moved code executes)", () => {
  it("seed rows: actual count equals seed job ids, all unique", () => {
    const ids = jobDefinitionSeedJobIds();
    const rows = buildJobDefinitionSeedRows();
    expect(ids.length).toBeGreaterThan(0);
    expect(rows).toHaveLength(ids.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("moved config resolvers execute with named defaults", () => {
    expect(resolveWorkflowRunsStageReadLimit({})).toBe(200);
    expect(resolveWorkflowRunsStageReadLimit({ WORKFLOW_RUNS_STAGE_READ_LIMIT: "50" })).toBe(50);
    expect(JOB_DEFINITION_SCHEDULE_CALLBACK).toBe("runPipelineJobSchedule");
  });
});
