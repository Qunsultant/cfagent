import { describe, expect, it } from "vitest";
import { isTerminalPaymentError, paymentStepDurability } from "../src/supra/supraflo/config/paymentStepPolicy";
import { PaymentNonRetryableError } from "../src/workflows/paymentWorkflowFlow";
import { PAYMENT_STEP_IDS } from "../src/workflows/stageRuntimeIds";
import { DEFAULT_PIPELINE_POLICY } from "../src/supra/supraflo/config/pipelinePolicy";

describe("Payment step durability (#5782)", () => {
  it("every payment step carries a per-step config derived from the retry buckets", () => {
    for (const id of PAYMENT_STEP_IDS) {
      const cfg = paymentStepDurability(id);
      expect(cfg.retries.limit).toBeGreaterThan(0);
      expect(cfg.retries.backoff).toBe("exponential");
      expect(cfg.timeout).toBe(DEFAULT_PIPELINE_POLICY.stageTimeoutMs);
    }
    // Provider reads ride acquisition; money-moving steps ride delivery.
    expect(paymentStepDurability("confirm-paid").retries.limit).toBe(DEFAULT_PIPELINE_POLICY.retry.acquisition.maxAttempts);
    expect(paymentStepDurability("issue-failure-credit").retries.limit).toBe(DEFAULT_PIPELINE_POLICY.retry.delivery.maxAttempts);
  });

  it("terminal errors classify for fail-fast; transient errors do not", () => {
    expect(isTerminalPaymentError(new Error("Tenant mismatch: run tenant must equal the verified account tenant."))).toBe(true);
    expect(isTerminalPaymentError(Object.assign(new Error("nope"), { code: "AUTH_REJECTED" }))).toBe(true);
    expect(isTerminalPaymentError(new Error("provider 503"))).toBe(false);
  });

  it("the terminal error carries the platform-honored NonRetryableError name", () => {
    const err = new PaymentNonRetryableError("terminal");
    expect(err.name).toBe("NonRetryableError");
    expect(err).toBeInstanceOf(Error);
  });
});
