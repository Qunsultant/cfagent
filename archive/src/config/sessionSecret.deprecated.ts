// @deprecated Archived 2026-12-23 (#7666 slice 3): superseded by src/supra/suprasec/config/sessionSecret.ts; consumers import @supra/sec. #CISO-bhdm
/** #7979: session-secret resolution through the config home (AOP env-read rule, policy gate m4). */

export function sessionSecretFromEnv(env: { SESSION_SECRET: string }): string {
  return env.SESSION_SECRET;
}
