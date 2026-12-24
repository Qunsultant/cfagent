/**
 * SupraPub snap env port (#8388) — doors depend on this port
 * only; direct binding reads live in adapters/snapEnvAdapter.ts
 * (the SupraExe env port precedent, AOP gate m4).
 */
import type { Env } from "../../../types";

export interface SupraPubSnapEnvPort {
  /** BROWSER_AGENT: BrowserAgent DO namespace binding. */
  browserAgent(env: Env): Env["BROWSER_AGENT"];
  /** SLACK_AGENT: SlackAgent DO namespace binding. */
  slackAgent(env: Env): Env["SLACK_AGENT"];
}
