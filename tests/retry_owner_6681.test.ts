/**
 * Issue #6681 — one retry owner per residency.
 *
 * Pins:
 * - workflow residency: the platform step config owns retry; the
 *   engine aspect does not re-retry inside a platform-retried step
 *   (engine attempts == 1 per platform attempt — total handler
 *   executions equal the platform limit, never limit × engine
 *   budget);
 * - terminal coded failures fail fast in workflow residency (one
 *   execution, coded error named, no platform retries consumed);
 * - non-workflow residency keeps engine retry (the engine budget
 *   still multiplies attempts there, where no platform step sits
 *   beneath it).
 */
import { describe, expect, it } from "vitest";
import { createInMemoryJobPipelineStores   } from "@supra/flo/data/adapters/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore   } from "@supra/flo/data/adapters/inMemoryJobRunRecordAdapter";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
  type JobPipelineDeps,
} from "../src/supra/supraflo/core/jobPipelineEngine";
import { JobPipelineError } from "../src/supra/supraflo/core/jobPipelineConfig";
import { createBuiltinStepRegistry } from "../src/supra/supraflo/core/jobPipelineSteps";
import { runJobPipelineWorkflowFlow } from "../src/supra/supraflo/adapters/jobPipelineWorkflowFlow";
import { DEFAULT_PIPELINE_POLICY } from "@supra/set";

const BUCKET = "acquisition" as const;
const PLATFORM_LIMIT = DEFAULT_PIPELINE_POLICY.retry[BUCKET].maxAttempts;

function jobWith(stepName: string) {
  return {
    jobId: `retry-owner-${stepName}`,
    name: "Retry owner pin job",
    root: {
      kind: "dummy",
      steps: [{ step: stepName, retry: { bucket: BUCKET } }],
      executionMode: { delivery: "sync" },
    },
  };
}

function depsWith(
  handler: () => Promise<{ output: unknown }>,
  overrides?: Partial<JobPipelineDeps>,
): JobPipelineDeps {
  const steps = createBuiltinStepRegistry();
  steps.register("fail", handler);
  steps.register("poison", handler);
  return {
    stores: createInMemoryJobPipelineStores(),
    runRecorder: jobRunRecorderFromStore(new InMemoryJobRunRecordStore()),
    publisher: null,
    steps,
    ...overrides,
  };
}

/** A platform step fake: retries like step.do, honoring NonRetryableError. */
function platformStep() {
  return {
    async do<T>(
      name: string,
      configOrFn: unknown,
      maybeFn?: (ctx: never) => Promise<T>,
    ): Promise<T> {
      const fn =
        typeof configOrFn === "function"
          ? (configOrFn as (ctx: never) => Promise<T>)
          : (maybeFn as (ctx: never) => Promise<T>);
      const config =
        typeof configOrFn === "function"
          ? undefined
          : (configOrFn as { retries: { limit: number } });
      const limit = config?.retries.limit ?? 1;
      let lastError: unknown;
      for (let attempt = 1; attempt <= limit; attempt++) {
        try {
          return await fn({
            step: { name, count: 1 },
            attempt,
            config: configOrFn,
          } as never);
        } catch (error) {
          lastError = error;
          if (error instanceof Error && error.name === "NonRetryableError") {
            throw error;
          }
        }
      }
      throw lastError;
    },
  };
}

describe("one retry owner per residency (#6681)", () => {
  it("workflow residency: platform owns retry, engine attempts == 1 per platform attempt", async () => {
    let calls = 0;
    const deps = depsWith(
      async () => {
        calls += 1;
        throw new Error("provider temporarily unavailable");
      },
      { invocation: "workflow-shard" },
    );
    const control = new JobPipelineControl(deps);
    await control.defineJob(jobWith("fail"));
    const outcome = await runJobPipelineWorkflowFlow(deps, platformStep() as never, {
      jobId: "retry-owner-fail",
      trigger: "manual",
    });
    expect(outcome.state).toBe("failed");
    // Platform attempts only: limit, never limit × engine budget.
    expect(calls).toBe(PLATFORM_LIMIT);
    const view = await control.getJob("retry-owner-fail");
    const failed = view.stages
      .flatMap((s) => s.units)
      .find((u) => u.status === "failed");
    expect(failed?.error).toContain("provider temporarily unavailable");
  });

  it("workflow residency: terminal coded failures fail fast with the code named", async () => {
    let calls = 0;
    const deps = depsWith(
      async () => {
        calls += 1;
        throw new JobPipelineError(
          "job_config_invalid",
          "feed leg refused: universe is not configured",
        );
      },
      { invocation: "workflow-shard" },
    );
    const control = new JobPipelineControl(deps);
    await control.defineJob(jobWith("poison"));
    const outcome = await runJobPipelineWorkflowFlow(deps, platformStep() as never, {
      jobId: "retry-owner-poison",
      trigger: "manual",
    });
    expect(outcome.state).toBe("failed");
    expect(calls).toBe(1);
    const view = await control.getJob("retry-owner-poison");
    const failed = view.stages
      .flatMap((s) => s.units)
      .find((u) => u.status === "failed");
    expect(failed?.error).toContain("universe is not configured");
    expect(failed?.errorCode).toBe("job_config_invalid");
  });

  it("sync residency: engine retry is kept (no platform step beneath it)", async () => {
    let calls = 0;
    const deps = depsWith(async () => {
      calls += 1;
      throw new Error("provider temporarily unavailable");
    });
    const control = new JobPipelineControl(deps);
    await control.defineJob(jobWith("fail"));
    const outcome = await control.runJob("retry-owner-fail");
    expect(outcome.state).toBe("failed");
    expect(calls).toBe(PLATFORM_LIMIT);
  });
});
