/**
 * Agent D1 binding resolution (#7893): the one config-port read of
 * the AGENT_DB binding, so callers outside src/config/ never read
 * env directly (Policy Gate check (m4)). Undefined = unbound;
 * consumers fail closed, never a DO fallback.
 */
import type { Env } from "../types";

export function agentDb(env: Env): D1Database | undefined {
  return (env as { AGENT_DB?: D1Database }).AGENT_DB;
}
