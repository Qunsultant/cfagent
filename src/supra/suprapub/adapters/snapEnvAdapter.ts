/**
 * SupraPub snap env adapter (#8388) — the one place SupraPub
 * snap binding reads resolve (destructured, SupraExe precedent).
 */
import type { SupraPubSnapEnvPort } from "../ports/snapEnvPort";

export const supraPubSnapEnv: SupraPubSnapEnvPort = {
  browserAgent: ({ BROWSER_AGENT }) => BROWSER_AGENT,
  slackAgent: ({ SLACK_AGENT }) => SLACK_AGENT,
};
