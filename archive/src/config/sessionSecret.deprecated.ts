// @deprecated superseded-by: src/supra/suprasec/config/sessionSecret.ts (#8290)
/** #7979: session-secret resolution through the config home (AOP env-read rule, policy gate m4). */

export function sessionSecretFromEnv(env: { SESSION_SECRET: string }): string {
  return env.SESSION_SECRET;
}
