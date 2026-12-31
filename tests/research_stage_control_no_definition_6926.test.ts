/**
 * Issue #6926 — stage control: NO definition fallback.
 *
 * A stage control op on a run with no recorded definition refuses
 * by name — it never rebuilds a DEFAULT definition the run never
 * executed (the #6401 class of bug, extended from `replay` to
 * every executing op). There is no dual-read and no silent
 * substitution: the run's configuration was not retained, so the
 * control cannot know what it would run. `status` alone answers
 * idle without a definition.
 *
 * The dispatch (`dispatchResearchEngineRun`) is the entry that
 * defines a run; the control is for runs that already exist.
 */
import { describe, expect, it } from "vitest";
import { executeResearchStageControl } from "../src/workflows/researchScreenEngine";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import { jobRunRecorderFromStore } from "../src/supra/supraflo/core/jobPipelineEngine";

function base(op: string) {
  return {
    runId: "run-6926-no-definition",
    userLogin: "owner",
    stageId: "feed",
    op,
    stores: createInMemoryJobPipelineStores(),
    runRecorder: jobRunRecorderFromStore(new InMemoryJobRunRecordStore()),
    researchDeps: {},
  } as never;
}

describe("stage control without a recorded definition (#6926)", () => {
  it.each([["run"], ["rerun"], ["resume"], ["stop"], ["cancel"]])(
    "op %s refuses by name instead of rebuilding a default definition",
    async (op) => {
      await expect(executeResearchStageControl(base(op))).rejects.toThrow(
        `Research run "run-6926-no-definition" cannot ${op}: no definition is recorded`,
      );
    },
  );

  it("status answers idle without a definition", async () => {
    const res = await executeResearchStageControl(base("status"));
    expect(res.jobState).toBe("idle");
    expect(res.engineRunId).toBeNull();
  });
});
