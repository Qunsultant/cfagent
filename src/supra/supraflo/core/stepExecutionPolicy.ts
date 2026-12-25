/**
 * Issue #5781 (Option C) — the platform-wide step execution contract.
 *
 * One resolution path for every step's retry/timeout config: a step
 * names a retry bucket (job config data), this module resolves it
 * against the externalized pipeline policy. Values are data
 * (pipelinePolicy.ts); this module introduces no numbers. An
 * unknown bucket refuses by name — never a silent default.
 *
 * Attempt semantics (the contract #6681 later preserves while
 * retiring engine re-retry): `attempt` is the PLATFORM attempt —
 * the 1-indexed count of platform executions of the step. Engine
 * retries inside one platform attempt do not mint a second
 * meaning; consumers read exactly one attempt value.
 */
import {
  DEFAULT_PIPELINE_POLICY,
  RETRY_BUCKET_NAMES,
  isRetryBucketName,
  type PipelinePolicy,
} from "@supra/set/client";

export type RetryBucketName = keyof PipelinePolicy["retry"];
import { JobPipelineError } from "./jobPipelineConfig";

export interface StepExecutionConfig {
  retries: { limit: number; delay: number; backoff: "exponential" };
  timeout: number;
}

export function resolveStepExecutionConfig(
  bucket: RetryBucketName,
  policy: PipelinePolicy = DEFAULT_PIPELINE_POLICY,
): StepExecutionConfig {
  if (!isRetryBucketName(bucket)) {
    throw new JobPipelineError(
      "job_config_invalid",
      `Step retry bucket ${JSON.stringify(bucket)} is invalid — a step retries under one of: ${RETRY_BUCKET_NAMES.join(", ")}.`,
    );
  }
  const resolved = policy.retry[bucket];
  return {
    retries: { limit: resolved.maxAttempts, delay: resolved.baseDelayMs, backoff: "exponential" },
    timeout: policy.stageTimeoutMs,
  };
}

/** The platform step context shape consumers read (mirrors the platform's WorkflowStepContext). */
export interface PlatformStepContext {
  step: { name: string; count: number };
  attempt: number;
  config: StepExecutionConfig;
}
