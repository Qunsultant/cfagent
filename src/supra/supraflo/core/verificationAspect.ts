/**
 * Issue #7654 — the SupraFlo engine verification aspect
 * (AOP/OTel, ADD.md aspects): a stage/job success is verified
 * against the persisted count before it may report success.
 * Wraps the existing outcome-aspect idiom (withLogging /
 * withExceptionHandling in src/outcomes/outcomeAspects.ts) and
 * the one OTel pipeline (span per verification, expected vs
 * actual attributes); it is not a second observability stack.
 * A count mismatch refuses by name — no swallowed write failure,
 * no silent zero.
 */
import { SpanStatusCode, trace } from "@opentelemetry/api";

export class VerificationError extends Error {
  readonly code = "PERSISTED_COUNT_MISMATCH";
  constructor(operation: string, expected: number, actual: number) {
    super(
      `PERSISTED_COUNT_MISMATCH: "${operation}" received ${expected} rows but ${actual} persisted — success refused until the write is verified.`,
    );
    this.name = "VerificationError";
  }
}

export interface VerificationSpec {
  /** Operation name (span + error naming), e.g. "feed.persist". */
  operation: string;
  /** Rows the operation received and must persist. */
  expected: number;
  /** Read back the persisted row count after the write. */
  readPersistedCount: () => Promise<number>;
}

/**
 * Run `fn`, then verify the persisted count equals expected.
 * Returns fn's result only on verified success.
 */
export async function withVerificationAspect<T>(
  spec: VerificationSpec,
  fn: () => Promise<T>,
): Promise<T> {
  const tracer = trace.getTracer("supraflo.verification");
  return tracer.startActiveSpan(`verify:${spec.operation}`, async (span) => {
    try {
      const result = await fn();
      const actual = await spec.readPersistedCount();
      span.setAttributes({
        "supraflo.verify.operation": spec.operation,
        "supraflo.verify.expected": spec.expected,
        "supraflo.verify.actual": actual,
      });
      if (actual !== spec.expected) {
        span.setStatus({ code: SpanStatusCode.ERROR, message: "persisted count mismatch" });
        throw new VerificationError(spec.operation, spec.expected, actual);
      }
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } finally {
      span.end();
    }
  });
}
