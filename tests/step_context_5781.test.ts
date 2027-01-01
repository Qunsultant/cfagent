/**
 * Issue #5781 (Option C) — step context contract.
 *
 * Pins:
 * - platform-wide per-step config resolution from the existing
 *   pipeline retry buckets, refusing unknown buckets by name;
 * - ctx.attempt is the platform attempt: the payment confirm-paid
 *   step consumes it for an attempt-aware fallback (secondary gate
 *   read on attempt >= 2, never on attempt 1).
 */
import { describe, expect, it } from "vitest";
import { resolveStepExecutionConfig } from "../src/supra/supraflo/core/stepExecutionPolicy";
import {
  runPaymentWorkflowFlow,
  type PaymentGate,
  type PaymentWorkflowDeps,
  type PaymentWorkflowParams,
  type PaymentWorkflowStep,
} from "../src/supra/supraflo/workflows/paymentWorkflowFlow";
import type { CommercialAccount } from "../src/services/cfpayMonetization";

describe("step execution config resolution (#5781)", () => {
  it("resolves a bucket to retries + timeout from the pipeline policy", () => {
    const config = resolveStepExecutionConfig("acquisition");
    expect(config.retries.limit).toBeGreaterThan(0);
    expect(config.retries.backoff).toBe("exponential");
    expect(config.timeout).toBeGreaterThan(0);
  });

  it("refuses an unknown bucket by name", () => {
    expect(() => resolveStepExecutionConfig("nope" as never)).toThrow(/nope/);
  });
});

const account: CommercialAccount = {
  userId: "u1",
  email: "u1@example.com",
  tenantId: "t1",
  tier: "PayPerUse",
  creditsUSD: 0,
  includedRunsRemaining: 0,
};

const params: PaymentWorkflowParams = {
  runRequestId: "run-5781",
  family: "goal",
  trigger: "manual",
  tenantId: "t1",
  userId: "u1",
  email: "u1@example.com",
};

function stepWithAttempt(attemptFor: (name: string) => number): PaymentWorkflowStep {
  return {
    async waitForEvent(name: string) {
      if (name.includes("approval")) return { payload: { approved: true, approverId: "u1" } };
      return { payload: { sessionId: "cs_1", paymentIntentId: "pi_1" } };
    },
    async do<T>(name: string, _config: unknown, fn: (ctx: never) => Promise<T>): Promise<T> {
      const ctx = {
        step: { name, count: 1 },
        attempt: attemptFor(name),
        config: { retries: { limit: 3, delay: 1000, backoff: "exponential" }, timeout: 60000 },
      };
      return fn(ctx as never);
    },
  } as PaymentWorkflowStep;
}

describe("attempt-aware fallback (#5781)", () => {
  it("confirm-paid falls back to the secondary gate read on attempt 2, not attempt 1", async () => {
    const calls = { check: 0, confirmPaid: 0 };
    const gate: PaymentGate = {
      check: async (run) => {
        calls.check += 1;
        if (calls.check >= 2) {
          return { allowed: true, status: "covered", runRequestId: run.id, priceUSD: 0.1, family: run.family };
        }
        return {
          allowed: false,
          status: "payment_required",
          httpStatus: 402,
          runRequestId: run.id,
          priceUSD: 0.1,
          family: run.family,
          checkout: { checkoutId: "cs_1" },
        };
      },
      confirmPaid: async (run) => {
        calls.confirmPaid += 1;
        return { allowed: true, status: "paid", runRequestId: run.id, priceUSD: 0.1, paidVia: "stripe_checkout" };
      },
    };
    const deps: PaymentWorkflowDeps = {
      gate,
      account,
      startScreener: async (p) => ({ workflowId: `wf-${p.runRequestId}` }),
      recordEvent: async () => {},
      issueFailureCredit: async () => {},
    };
    const out = await runPaymentWorkflowFlow(params, deps, stepWithAttempt((n) => (n === "confirm-paid" ? 2 : 1)));
    expect(out.status).toBe("started");
    expect(calls.confirmPaid).toBe(0);
    expect(calls.check).toBe(2);
  });
});
