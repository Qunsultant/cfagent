/**
 * Issue #5782 — per-step durability policy for PaymentWorkflow steps.
 *
 * Values derive from the externalized pipeline retry buckets
 * (pipelinePolicy.ts) — this module maps each payment step to the
 * bucket matching its semantics; it introduces no new numbers.
 * Provider reads (gate-check, confirm-paid) ride the acquisition
 * bucket; durable record writes ride the report bucket (short,
 * bounded); money-moving steps (issue-failure-credit,
 * start-screener) ride the delivery bucket.
 */
import { DEFAULT_PIPELINE_POLICY, type PipelinePolicy } from "./pipelinePolicy";
import type { PaymentStepId } from "../../../workflows/stageRuntimeIds";

export interface PaymentStepDurability {
  retries: { limit: number; delay: number; backoff: "exponential" };
  timeout: number;
}

type Bucket = keyof PipelinePolicy["retry"];

const STEP_BUCKET: Record<PaymentStepId, Bucket> = {
  "gate-check": "acquisition",
  "record-coverage-required": "report",
  "record-quota-exhausted": "report",
  "consume-coverage": "report",
  "record-checkout": "report",
  "record-approval": "report",
  "record-expiry": "report",
  "record-rejection": "report",
  "confirm-paid": "acquisition",
  "record-payment": "report",
  "record-native-ledger": "report",
  "record-usage": "report",
  "issue-failure-credit": "delivery",
  "start-screener": "delivery",
};

export function paymentStepDurability(
  stepId: PaymentStepId,
  policy: PipelinePolicy = DEFAULT_PIPELINE_POLICY,
): PaymentStepDurability {
  const bucket = policy.retry[STEP_BUCKET[stepId]];
  return {
    retries: { limit: bucket.maxAttempts, delay: bucket.baseDelayMs, backoff: "exponential" },
    timeout: policy.stageTimeoutMs,
  };
}

/**
 * Terminal payment failures: retrying cannot change the outcome
 * (identity/tenant violations, unservable capability). The flow
 * rethrows these as NonRetryableError so the platform fails the
 * instance immediately instead of burning the retry budget.
 */
export function isTerminalPaymentError(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === "string" && /^(AUTH|TENANT|IDENTITY|UNSERVABLE|CAPABILITY)_/.test(code)) return true;
  const message = err instanceof Error ? err.message : String(err);
  return /tenant mismatch|missing verified userId|no default identity/i.test(message);
}
