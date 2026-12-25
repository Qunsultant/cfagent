/** Email recipient domain allowlist binding read (#8446): one config-port read so adapters never read env directly (Policy Gate m4). */
import type { Env } from "../types";

export function emailAllowedDomains(env: Env): string | undefined {
  return (env as { EMAIL_TO_ALLOWED_DOMAINS?: string }).EMAIL_TO_ALLOWED_DOMAINS;
}
