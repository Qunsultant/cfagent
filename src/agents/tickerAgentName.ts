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
 * Callback label of the ticker-push record (issue #4237). The value
 * stays "pushTicks" — the s0-parity pin and the record's callback
 * field pin it — but it is a label only: since #6935 slice 2 no
 * pushTicks method exists anywhere (the WS loop lives once in
 * `handleMarketQuotesWebSocket`). Moved here from ticker-agent.ts
 * so platform code never value-imports the agent class module.
 */
export const TICKER_PUSH_CALLBACK = "pushTicks";

/** Tick push cadence default, in seconds (issue #2443). Owner-visible override: the TICKER_PUSH_INTERVAL_S wrangler var (seconds); an interval CHANGE is a product call and is out of #2443. */
export const TICKER_PUSH_INTERVAL_SECONDS = 5;

/**
 * Resolve the tick push cadence from the resolved context (issue
 * #2443, AOP): Phase 3 (#6550) — TICKER_PUSH_INTERVAL_S now lives in
 * environment.config.json (defaults.polling, 3000 in production); a
 * still-set env var wins when it parses to a positive integer, and
 * anything else falls back to the file value. The arm call sites
 * never carry a literal. Moved here from ticker-agent.ts (#6935
 * slice 2) — the handler and the record helpers resolve through it.
 */
export function resolveTickerPushIntervalSeconds(env: Env | undefined): number {
  const value = resolveEnvironmentConfig(env).workerSettings.polling.tickerPushIntervalS;
  if (Number.isFinite(value) && value > 0) return value;
  return TICKER_PUSH_INTERVAL_SECONDS;
}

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
