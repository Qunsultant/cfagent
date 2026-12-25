/** Deployment platform identity (#7666): config leaf, no imports. */
export const DEFAULT_PLATFORM_ID = "cfagent";

/** Resolve the deployment platform id: the configured value, else the platform's own name. */
export function resolvePlatformId(envValue?: string | null): string {
  const trimmed = typeof envValue === "string" ? envValue.trim() : "";
  return trimmed.length > 0 ? trimmed : DEFAULT_PLATFORM_ID;
}

/** Resolve from the Worker env without callers reading env directly (AOP m4). */
export function resolvePlatformIdFromEnv(env: { PLATFORM_ID?: string | null }): string {
  return resolvePlatformId(env.PLATFORM_ID);
}
