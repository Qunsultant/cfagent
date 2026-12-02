/**
 * TickerAgent instance naming + missed-push threshold (extracted from
 * ticker-agent.ts; issue #6933 — platform code must not value-import
 * the agent class module for a pure naming helper / constant, so they
 * live here, mirroring screenerAgentName.ts).
 */
import type { Env } from "../types";
import { resolveEnvironmentConfig } from "../config/environment";

/** Name of the single shared ticker instance. */
export const TICKER_INSTANCE_NAME = "ticker";

/**
 * Stale threshold default, in missed intervals (issue #4237):
 * the Schedules home shows a missed push once the last push is
 * older than this many push cadences. Owner-visible override: the
 * TICKER_PUSH_STALE_AFTER_INTERVALS wrangler var; a threshold
 * CHANGE is a product call, like the interval.
 */
export const TICKER_PUSH_STALE_AFTER_INTERVALS = 2;

/**
 * Resolve the missed-push threshold from the resolved context (issue
 * #4237, AOP): Phase 3 (#6550) — TICKER_PUSH_STALE_AFTER_INTERVALS
 * now lives in environment.config.json (defaults.polling,
 * 2 in production); a still-set env var wins when it parses to a
 * positive integer, and anything else falls back to the file value.
 * The health derivation never carries a literal.
 */
export function resolveTickerPushStaleAfterIntervals(env: Env | undefined): number {
  const value = resolveEnvironmentConfig(env).workerSettings.polling.tickerPushStaleAfterIntervals;
  if (Number.isFinite(value) && value > 0) return value;
  return TICKER_PUSH_STALE_AFTER_INTERVALS;
}
