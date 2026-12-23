/**
 * `croner`-backed cron validation and next-run schedule calculation (#7348).
 */
import { Cron } from "croner";

export interface CronValidationResult {
  valid: boolean;
  nextRunIso: string | null;
  error?: string;
}

/** Validate a cron expression (with optional IANA timezone) via `croner`. */
export function evaluateCronExpression(
  expression: string,
  timezone = "America/New_York",
  fromDate?: Date,
): CronValidationResult {
  try {
    const job = new Cron(expression, { paused: true, timezone });
    const next = job.nextRun(fromDate);
    return {
      valid: true,
      nextRunIso: next ? next.toISOString() : null,
    };
  } catch (err) {
    return {
      valid: false,
      nextRunIso: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
