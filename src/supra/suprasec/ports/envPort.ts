/**
 * SupraSec env port (#7780, #7666 PR 2): the one interface through
 * which SupraSec doors read Worker env bindings/config values.
 * Doors depend on this port only — direct `env.<BINDING>` reads
 * live in the adapter (adapters/envAdapter.ts), the registered
 * port/adapter home the AOP gate (policy_gate.py (m4), #2363)
 * allows env reads in. Core semantics never see the raw env shape
 * for these values; each accessor names exactly one binding.
 */

import type { Env } from "../../../types";

export interface SupraSecEnvPort {
  /** APP_BASE_URL: canonical app origin for the origin allowlist. */
  appBaseUrl(env: Env): Env["APP_BASE_URL"];
  /** SESSION_IDLE_TIMEOUT_MS: raw idle-timeout config (parsed by config/sessionLimits). */
  sessionIdleTimeoutMs(env: Env): Env["SESSION_IDLE_TIMEOUT_MS"];
  /** ORCHESTRATOR_AGENT: shared orchestrator DO namespace binding. */
  orchestratorAgent(env: Env): Env["ORCHESTRATOR_AGENT"];
  /** AGENT_DB: D1 binding every SupraSec family store lives on; undefined = unbound, fail closed. */
  agentDb(env: Env): Env["AGENT_DB"];
}
