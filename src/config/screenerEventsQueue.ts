/**
 * SupraQue screener-events queue resolution (#5828): the one
 * config-port read of the SCREENER_EVENTS binding, so callers
 * outside src/config/ never read env directly (check (m4)).
 */
import type { Env } from "../types";

export function screenerEventsQueue(
  env: Pick<Env, "SCREENER_EVENTS"> | Record<string, unknown>,
): Queue<unknown> | null {
  return (env as Pick<Env, "SCREENER_EVENTS">).SCREENER_EVENTS ?? null;
}
