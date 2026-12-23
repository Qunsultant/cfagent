// @vitest-environment node
/**
 * Issue #6798 (SupraFlo R2 parity, slice A3) — discrete-job dispatch.
 *
 * The dispatch trio over a fake workflow binding: workflow (R2, default)
 * starts + awaits one DiscreteJobWorkflow instance; host (R1) runs the
 * same executor inline; in-memory (R3) refuses by name; an unknown job or
 * an unbound binding refuses by name. The await parses the instance output
 * back into the executor's outcome — an unreadable output is a named
 * refusal, never a vacuous success.
 */
import { describe, expect, it, vi } from "vitest";
import type { Env } from "../src/types";
import {
  awaitDiscreteJobOutcome,
  dispatchDiscreteJob,
  parseDiscreteJobWorkflowOutcome,
  resolveDiscreteJobAwaitTimeoutMs,
  resolveDiscreteJobPollMs,
  startDiscreteJob,
  DEFAULT_DISCRETE_JOB_AWAIT_TIMEOUT_MS,
  DEFAULT_DISCRETE_JOB_POLL_MS,
} from "../src/supra/supraflo/core/discreteJobDispatch";

function fakeBinding(output: unknown, status = "complete") {
  const instances = new Map<string, unknown>();
  return {
    create: vi.fn(async ({ id, params }: { id: string; params: unknown }) => {
      instances.set(id, params);
      return { id };
    }),
    get: vi.fn(async (id: string) => ({
      id,
      status: async () => ({ status, output }),
    })),
  };
}

function envWithBinding(output: unknown, extra: Record<string, unknown> = {}) {
  return {
    AGENT_DB: {},
    DISCRETE_JOB_WORKFLOW: fakeBinding(output),
    ...extra,
  } as unknown as Env;
}

describe("discrete-job dispatch (#6798)", () => {
  it("resolves the await/poll bounds from env, with the documented defaults", () => {
    expect(resolveDiscreteJobAwaitTimeoutMs({})).toBe(
      DEFAULT_DISCRETE_JOB_AWAIT_TIMEOUT_MS,
    );
    expect(DEFAULT_DISCRETE_JOB_AWAIT_TIMEOUT_MS).toBe(300_000);
    expect(resolveDiscreteJobPollMs({})).toBe(DEFAULT_DISCRETE_JOB_POLL_MS);
    expect(DEFAULT_DISCRETE_JOB_POLL_MS).toBe(1_000);
    expect(
      resolveDiscreteJobAwaitTimeoutMs({ DISCRETE_JOB_AWAIT_TIMEOUT_MS: "5000" }),
    ).toBe(5_000);
    expect(() =>
      resolveDiscreteJobAwaitTimeoutMs({ DISCRETE_JOB_AWAIT_TIMEOUT_MS: "0" }),
    ).toThrow(/DISCRETE_JOB_AWAIT_TIMEOUT_MS must be a positive number/);
    expect(() =>
      resolveDiscreteJobPollMs({ DISCRETE_JOB_POLL_MS: "-1" }),
    ).toThrow(/DISCRETE_JOB_POLL_MS must be a positive number/);
  });

  it("startDiscreteJob creates one instance through the binding", async () => {
    const env = envWithBinding({ job: "opportunity-hunt", outcome: "success", descriptor: "x" });
    const started = await startDiscreteJob(env, "opportunity-hunt", {
      userLogin: "owner",
      trigger: "scheduled",
    });
    expect(started.instanceId).toMatch(/^opportunity-hunt-[a-z0-9]{8}$/);
    const binding = env.DISCRETE_JOB_WORKFLOW as unknown as {
      create: ReturnType<typeof vi.fn>;
    };
    expect(binding.create).toHaveBeenCalledTimes(1);
    const params = binding.create.mock.calls[0][0].params as Record<string, unknown>;
    expect(params.job).toBe("opportunity-hunt");
    expect(params.userLogin).toBe("owner");
    expect(params.__workflowName).toBeUndefined(); // plain WorkflowEntrypoint host: no stamp
  });

  it("startDiscreteJob refuses an unknown job and an unbound binding by name", async () => {
    const env = envWithBinding({});
    await expect(startDiscreteJob(env, "no-such-job")).rejects.toThrow(
      /discrete_job_unknown/,
    );
    const unbound = { AGENT_DB: {} } as unknown as Env;
    await expect(startDiscreteJob(unbound, "opportunity-hunt")).rejects.toThrow(
      /discrete_job_workflow_not_configured/,
    );
    const noDb = { DISCRETE_JOB_WORKFLOW: fakeBinding({}) } as unknown as Env;
    await expect(startDiscreteJob(noDb, "opportunity-hunt")).rejects.toThrow(
      /discrete_job_workflow_not_configured/,
    );
  });

  it("awaitDiscreteJobOutcome parses a complete instance output", async () => {
    const output = {
      job: "lifecycle-digest",
      outcome: "success",
      descriptor: "digest pass day=2026-11-29 attempted=2 sent=1 skipped=1 failed=0",
      detail: "2026-11-29",
    };
    const env = envWithBinding(output);
    const outcome = await awaitDiscreteJobOutcome(env, "lifecycle-digest", "instance-1");
    expect(outcome).toEqual(output);
  });

  it("awaitDiscreteJobOutcome throws on errored/terminated and on unreadable output", async () => {
    const errored = envWithBinding({}, {});
    (errored.DISCRETE_JOB_WORKFLOW as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn(
      async () => ({
        id: "i",
        status: async () => ({ status: "errored", error: { message: "boom" } }),
      }),
    );
    await expect(
      awaitDiscreteJobOutcome(errored, "opportunity-hunt", "i"),
    ).rejects.toThrow("boom");

    const unreadable = envWithBinding({ job: "opportunity-hunt", outcome: "success" });
    await expect(
      awaitDiscreteJobOutcome(unreadable, "opportunity-hunt", "i"),
    ).rejects.toThrow(/discrete_job_workflow_outcome_unreadable/);
  });

  it("parseDiscreteJobWorkflowOutcome refuses a mismatched job or bad shape", () => {
    expect(() =>
      parseDiscreteJobWorkflowOutcome("opportunity-hunt", "i", {
        job: "lifecycle-digest",
        outcome: "success",
        descriptor: "x",
      }),
    ).toThrow(/discrete_job_workflow_outcome_unreadable/);
    expect(() =>
      parseDiscreteJobWorkflowOutcome("opportunity-hunt", "i", null),
    ).toThrow(/discrete_job_workflow_outcome_unreadable/);
  });

  it("dispatchDiscreteJob defaults to workflow and returns the instance outcome", async () => {
    const output = {
      job: "reports-index-backfill",
      outcome: "skipped",
      descriptor: "too-soon (last fired 2026-11-25)",
      detail: "2026-11-25",
    };
    const env = envWithBinding(output);
    const result = await dispatchDiscreteJob(env, "reports-index-backfill", {
      trigger: "scheduled",
    });
    expect(result.residency).toBe("workflow");
    expect(result.outcome).toEqual(output);
    expect(result.workflowInstanceId).toMatch(/^reports-index-backfill-/);
  });

  it("dispatchDiscreteJob host runs the executor inline (seam-injected)", async () => {
    const outcome = {
      job: "opportunity-hunt" as const,
      outcome: "success" as const,
      descriptor: "3 opportunities",
    };
    const executor = vi.fn(async () => outcome);
    const env = { DISCRETE_JOB_RESIDENCY: "host" } as unknown as Env;
    const result = await dispatchDiscreteJob(env, "opportunity-hunt", {}, {
      executors: { "opportunity-hunt": executor },
    });
    expect(result.residency).toBe("host");
    expect(result.outcome).toEqual(outcome);
    expect(result.workflowInstanceId).toBeUndefined();
    expect(executor).toHaveBeenCalledTimes(1);
  });

  it("dispatchDiscreteJob in-memory refuses by name and unknown jobs refuse", async () => {
    const env = { DISCRETE_JOB_RESIDENCY: "in-memory" } as unknown as Env;
    await expect(dispatchDiscreteJob(env, "opportunity-hunt")).rejects.toThrow(
      /discrete_job_in_memory_residency_unavailable/,
    );
    const workflowEnv = envWithBinding({});
    await expect(dispatchDiscreteJob(workflowEnv, "no-such-job")).rejects.toThrow(
      /discrete_job_unknown/,
    );
  });
});
