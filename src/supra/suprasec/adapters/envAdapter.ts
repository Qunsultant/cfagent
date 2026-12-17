/**
 * SupraSec env adapter (#7780, #7666 PR 2): the concrete
 * SupraSecEnvPort over the Worker env. This adapter is the single
 * home for the direct env reads the SupraSec doors need
 * (APP_BASE_URL, SESSION_IDLE_TIMEOUT_MS, ORCHESTRATOR_AGENT,
 * AGENT_DB) — doors consume `suprasecEnv.<accessor>(env)` and
 * never read a binding directly (AOP gate (m4), #2363).
 */

import type { SupraSecEnvPort } from "@supra/sec/ports/envPort";

export const suprasecEnv: SupraSecEnvPort = {
  appBaseUrl: ({ APP_BASE_URL }) => APP_BASE_URL,
  sessionIdleTimeoutMs: ({ SESSION_IDLE_TIMEOUT_MS }) => SESSION_IDLE_TIMEOUT_MS,
  orchestratorAgent: ({ ORCHESTRATOR_AGENT }) => ORCHESTRATOR_AGENT,
  agentDb: ({ AGENT_DB }) => AGENT_DB,
};
