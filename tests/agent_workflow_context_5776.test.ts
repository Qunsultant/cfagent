/**
 * SupraFlo host decoupling — the AgentWorkflow param stamp is GONE.
 *
 * #5776/#5777 centralized `__agentName`/`__agentBinding`/
 * `__workflowName` injection in workflowInstanceSeam because the
 * ThinkWorkflow/AgentWorkflow host threw in `_initAgent` before
 * `run()` without them (#4140). The host is now plain
 * WorkflowEntrypoint (ADR 0004 W13 superseded): no stamp is injected,
 * params pass through startManagedWorkflowInstance verbatim on both
 * the create and the fallback create, and the stamp helpers no
 * longer exist.
 */
import { describe, expect, it, vi } from "vitest";
import * as seam from "../src/supra/supraflo/adapters/workflowInstanceSeam";
import { startManagedWorkflowInstance } from "../src/supra/supraflo/adapters/workflowInstanceSeam";

describe("agent workflow context stamp deleted (SupraFlo decoupling)", () => {
  it("exports no stamp helper or defaults", () => {
    expect("withAgentWorkflowContext" in seam).toBe(false);
    expect("DEFAULT_AGENT_BINDING" in seam).toBe(false);
    expect("DEFAULT_WORKFLOW_NAME" in seam).toBe(false);
  });

  it("passes params through verbatim on create — no __agent* keys injected", async () => {
    const create = vi.fn(async () => ({ id: "wf-1" }));
    const get = vi.fn(async () => {
      throw new Error("not found");
    });
    const params = { jobId: "options-chain:09b4", trigger: "scheduled" };
    const started = await startManagedWorkflowInstance(
      { create, get },
      { id: "options-chain-09b4", params },
    );
    expect(started.workflowId).toBe("wf-1");
    expect(create).toHaveBeenCalledWith({ id: "options-chain-09b4", params });
    const sent = (create.mock.calls[0][0] as { params: Record<string, unknown> }).params;
    expect(sent.__agentName).toBeUndefined();
    expect(sent.__agentBinding).toBeUndefined();
    expect(sent.__workflowName).toBeUndefined();
  });

  it("passes params through verbatim on the fallback create too", async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error("id taken"))
      .mockResolvedValueOnce({ id: "wf-fallback" });
    const get = vi.fn(async () => {
      throw new Error("not found");
    });
    const params = { jobId: "saga-1", userLogin: "trader@example.com" };
    const started = await startManagedWorkflowInstance(
      { create, get },
      { id: "saga-1", fallbackId: () => "saga-h-1", params },
    );
    expect(started.workflowId).toBe("wf-fallback");
    expect(create).toHaveBeenLastCalledWith({ id: "saga-h-1", params });
  });
});
