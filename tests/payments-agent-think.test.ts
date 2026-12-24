/**
 * Issue #1957 / #8143 — PaymentsAgent DO class retired; the Worker
 * executor carries the same RPC surface, no turn hooks, no chat.
 */
import { describe, it, expect } from "vitest";
import { createPaymentsWorkerExecutor } from "../src/agents/payments/workerExecutor";
import type { Env } from "../src/types";

describe("Payments Worker executor (#8143)", () => {
  it("keeps its RPC surface intact", () => {
    const executor = createPaymentsWorkerExecutor({} as Env);
    for (const method of ["budgetCheck", "processPaidRequest", "todaySpent", "listPayments"]) {
      expect(typeof (executor as any)[method], method).toBe("function");
    }
  });
  it("defines no turn hooks", () => {
    const executor = createPaymentsWorkerExecutor({} as Env) as any;
    for (const hook of ["beforeTurn", "onChatResponse", "onChatError", "portHooks"]) {
      expect(executor[hook], hook).toBeUndefined();
    }
  });
});
