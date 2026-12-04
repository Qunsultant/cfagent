/**
 * Issue #6333 (N8) first slice — engine/executor constants ride the
 * one pipeline-policy resolver: the global stage deadline and the
 * parallel-shard cap resolve settings > env > recorded default, the
 * wait/sleep/stuck bounds are writable settings (they resolved from
 * settings but the settings route rejected their keys), and the
 * fan-out cap honours the resolved value without a code change.
 */
import { describe, expect, it } from "vitest";
import {
  PIPELINE_POLICY_SETTING_KEYS,
  resolvePipelinePolicy,
  validatePipelinePolicySetting,
} from "../src/supra/supraflo/config/pipelinePolicy";
import { stageMaxParallel, type StageRunnerStage } from "../src/workflows/stageRunnerPorts";

describe("#6333 engine constants externalized through pipeline policy", () => {
  it("defaults: stage deadline 600s, parallel cap 4", () => {
    const p = resolvePipelinePolicy();
    expect(p.stageTimeoutMs).toBe(600_000);
    expect(p.maxParallelShards).toBe(4);
  });

  it("env overrides: STAGE_TIMEOUT_MS and PIPELINE_MAX_PARALLEL_SHARDS", () => {
    const p = resolvePipelinePolicy({
      STAGE_TIMEOUT_MS: "45000",
      PIPELINE_MAX_PARALLEL_SHARDS: "7",
    });
    expect(p.stageTimeoutMs).toBe(45_000);
    expect(p.maxParallelShards).toBe(7);
  });

  it("settings beat env for both engine knobs", () => {
    const p = resolvePipelinePolicy(
      { STAGE_TIMEOUT_MS: "45000", PIPELINE_MAX_PARALLEL_SHARDS: "7" },
      { "pipeline.stageTimeoutMs": "90000", "pipeline.maxParallelShards": "2" },
    );
    expect(p.stageTimeoutMs).toBe(90_000);
    expect(p.maxParallelShards).toBe(2);
  });

  it("wait/sleep/stuck bounds are writable settings keys", () => {
    for (const key of [
      "pipeline.stageTimeoutMs",
      "pipeline.maxParallelShards",
      "pipeline.waitDefaultTimeoutMs",
      "pipeline.sleepMaxDurationMs",
      "pipeline.stuckUnitAfterMs",
    ]) {
      expect(PIPELINE_POLICY_SETTING_KEYS).toContain(key);
      expect(
        validatePipelinePolicySetting(key, key.endsWith("maxParallelShards") ? "8" : "5000"),
      ).toBeNull();
    }
    expect(validatePipelinePolicySetting("pipeline.maxParallelShards", "0")).not.toBeNull();
    expect(validatePipelinePolicySetting("pipeline.stageTimeoutMs", "-1")).not.toBeNull();
  });

  it("fan-out cap honours the resolved policy cap, stage override wins", () => {
    const stage = { execution: "parallel" } as StageRunnerStage;
    expect(stageMaxParallel(stage)).toBe(4);
    expect(stageMaxParallel(stage, 2)).toBe(2);
    expect(stageMaxParallel({ ...stage, maxParallel: 9 } as StageRunnerStage, 2)).toBe(9);
    expect(stageMaxParallel({ execution: "sequential" } as StageRunnerStage, 2)).toBe(1);
  });
});
