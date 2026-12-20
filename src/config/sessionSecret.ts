/** #7979: session-secret resolution through the config home (AOP env-read rule, policy gate m4). */

export function resolveSessionSecret(env: { SESSION_SECRET?: string }): string | undefined {
  return env.SESSION_SECRET;
}
