import { describe, expect, it } from "vitest";
import { ALL_FEATURE_FLAGS } from "../src/features/featureFlagPorts";
import { dispatchResearchEngineRun } from "../src/supra/supraflo/workflows/researchScreenEngine";

describe("Issue #5122 (Sub-issue 8 of #5109) — Research Release & Operations", () => {
  it("no rollback flag exists; the engine is the only execution path (#7214 item 3)", () => {
    expect(ALL_FEATURE_FLAGS).toContain("research_engine_cutover");
    expect(ALL_FEATURE_FLAGS).not.toContain("research_engine_direct_rollback");
  });

  it("emits stageVisibility with start/end/duration for Workflow Runs", async () => {
    const res = await dispatchResearchEngineRun({
      runId: "r-rel-1",
      userLogin: "trader@example.com",
      trigger: "scheduled",
      execute: async () => ({ success: true }),
    });
    expect(res.cutoverMode).toBe("engine");
    expect(res.stageVisibility).toHaveLength(6);
    for (const stage of res.stageVisibility) {
      if (stage.status === "completed") {
        expect(stage.startedAt).toBeTruthy();
        expect(stage.finishedAt).toBeTruthy();
        expect(stage.durationMs).toBeGreaterThanOrEqual(0);
      } else {
        expect(stage.status).toBe("unknown");
        expect(stage.startedAt).toBeNull();
        expect(stage.finishedAt).toBeNull();
        expect(stage.durationMs).toBeNull();
      }
    }
  });
});
