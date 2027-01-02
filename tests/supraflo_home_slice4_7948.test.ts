// @vitest-environment node
/**
 * SupraFlo migration slice 4 (#7948): the five workflow classes
 * (JobPipelineWorkflow, PaymentWorkflow, CrossDomainSagaWorkflow,
 * DiscreteJobWorkflow, PortThinkWorkflow) live in the capability
 * home adapters/, not src/supra/supraflo/workflows/. Bindings/class_names are
 * unchanged (wrangler untouched); only module paths moved.
 *
 * Runtime proof (owner addendum 2026-12-20 — real job, not just
 * moves): DiscreteJobWorkflow.run executes the real
 * `resource.rollup_daily` discrete job through its durable step
 * against a D1 stand-in, and an unknown job refuses by name
 * inside the step. Expected vs actual counts are asserted.
 */
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { MockD1Database } from "./mock-d1";
import { PortThinkWorkflow } from "../src/supra/supraflo/adapters/portThinkWorkflow";
import { JobPipelineWorkflow } from "../src/supra/supraflo/adapters/jobPipelineWorkflow";
import { PaymentWorkflow } from "../src/supra/supraflo/adapters/paymentWorkflow";
import { CrossDomainSagaWorkflow } from "../src/supra/supraflo/adapters/sagaWorkflow";
import { DiscreteJobWorkflow } from "../src/supra/supraflo/adapters/discreteJobWorkflow";

const FILES = [
  "jobPipelineWorkflow",
  "paymentWorkflow",
  "sagaWorkflow",
  "discreteJobWorkflow",
  "portThinkWorkflow",
];

describe("supraflo home slice4 #7948", () => {
  it("workflow classes live in capability home adapters, not workflows", () => {
    for (const f of FILES) {
      expect(existsSync(`src/supra/supraflo/adapters/${f}.ts`)).toBe(true);
      expect(existsSync(`src/supra/supraflo/workflows/${f}.ts`)).toBe(false);
    }
  });

  it("all four concrete classes extend the moved PortThinkWorkflow seam", () => {
    for (const cls of [
      JobPipelineWorkflow,
      PaymentWorkflow,
      CrossDomainSagaWorkflow,
      DiscreteJobWorkflow,
    ]) {
      expect(cls.prototype instanceof PortThinkWorkflow).toBe(true);
    }
  });

  it("runtime: DiscreteJobWorkflow runs resource.rollup_daily as one named step", async () => {
    const mock = new MockD1Database();
    const env = { AGENT_DB: mock };
    const workflow = new DiscreteJobWorkflow({} as never, env as never);
    // Durable-step journal stand-in: records every step the run
    // executes, in order, with its outcome — the stage record.
    const steps: Array<{ name: string; outcome?: string }> = [];
    const step = {
      do: async (name: string, fn: () => Promise<{ outcome: string }>) => {
        const result = await fn();
        steps.push({ name, outcome: result.outcome });
        return result;
      },
    };
    const nowMs = new Date("2026-12-20T12:00:00.000Z").getTime();
    const outcome = await workflow.run(
      { payload: { job: "resource.rollup_daily", nowMs } } as never,
      step as never,
    );
    // Expected vs actual: exactly 1 step, named for the job,
    // success outcome for the previous UTC day.
    expect(steps).toEqual([
      { name: "resource.rollup_daily", outcome: "success" },
    ]);
    expect(outcome).toMatchObject({
      job: "resource.rollup_daily",
      outcome: "success",
      descriptor: "rollup complete",
      detail: "2026-12-19",
    });
  });

  it("runtime: unknown discrete job refuses by name inside the step", async () => {
    const workflow = new DiscreteJobWorkflow(
      {} as never,
      { AGENT_DB: new MockD1Database() } as never,
    );
    const steps: string[] = [];
    const step = {
      do: async (name: string, fn: () => Promise<unknown>) => {
        steps.push(name);
        return fn();
      },
    };
    await expect(
      workflow.run(
        { payload: { job: "no-such-job-7948" } } as never,
        step as never,
      ),
    ).rejects.toThrow(/discrete_job_unknown: no discrete job "no-such-job-7948"/);
    expect(steps).toEqual(["no-such-job-7948"]);
  });
});
