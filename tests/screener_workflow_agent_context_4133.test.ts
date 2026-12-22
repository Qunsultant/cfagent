// @vitest-environment node
/**
 * Issue #4140 — a workflow started outside an agent errored in
 * AgentWorkflow's `_initAgent` (324 errored screener firings, zero
 * steps) because the start path passed the bare command as params;
 * the fix stamped __agentName/__agentBinding/__workflowName.
 *
 * SupraFlo host decoupling supersedes that fix: JobPipelineWorkflow
 * extends PortThinkWorkflow, which now extends plain
 * WorkflowEntrypoint — there is no agent init to satisfy, so the
 * stamp is deleted. This pin freezes the stamp's ABSENCE on the
 * start path, and that the generic payload's id fields ride alone
 * (#6836).
 */
import { describe, it, expect } from "vitest";
import { startWorkflowInstance } from "../src/supra/supraflo/adapters/cfWorkflowAdapter";
import type { WorkflowJobCommand } from "../src/supra/supraflo/adapters/workflowPorts";

function command(overrides: Partial<WorkflowJobCommand> = {}): WorkflowJobCommand {
  return {
    jobId: "job-4133",
    type: "run-screen",
    source: "manual",
    trigger: "manual",
    userLogin: "owner@example.com",
    ...overrides,
  } as WorkflowJobCommand;
}

function captureBinding() {
  const calls: Array<{ id: string; params: Record<string, unknown> }> = [];
  const binding = {
    create: async (options: { id: string; params: Record<string, unknown> }) => {
      calls.push(options);
      return { id: options.id };
    },
    get: async (id: string) => {
      throw new Error(`no instance ${id}`);
    },
  };
  return { binding, calls };
}

describe("workflow start carries no AgentWorkflow stamp (#4140 superseded)", () => {
  it("passes no __agentName, __agentBinding or __workflowName alongside the command", async () => {
    const { binding, calls } = captureBinding();
    await startWorkflowInstance(binding as never, command());

    expect(calls).toHaveLength(1);
    const params = calls[0].params;
    expect(params.__agentName).toBeUndefined();
    expect(params.__agentBinding).toBeUndefined();
    expect(params.__workflowName).toBeUndefined();

    // The generic payload carries ids only (#6836 claim-check):
    // the run's identity and idempotency key ride these fields;
    // the command itself rides the D1 artifact.
    expect(params.jobId).toBe("job-4133");
    expect(params.userLogin).toBe("owner@example.com");
    expect(params.trigger).toBe("manual");
    expect(params.type).toBeUndefined();
    expect(params.shards).toBeUndefined();
  });

  it("invents no system identity when the command has no login", async () => {
    const { binding, calls } = captureBinding();
    await startWorkflowInstance(binding as never, command({ userLogin: "" }));

    // run() still refuses an empty login (#1185); no stamp names a DO.
    expect(calls[0].params.__agentName).toBeUndefined();
    expect(calls[0].params.userLogin).toBe("");
  });
});
