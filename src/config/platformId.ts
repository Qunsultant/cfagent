/** Deployment platform identity (#7666): config leaf, no imports. */
export const DEFAULT_PLATFORM_ID = "cfagent";

/** Resolve the deployment platform id: the configured value, else the platform's own name. */
export function resolvePlatformId(envValue?: string | null): string {
  const trimmed = typeof envValue === "string" ? envValue.trim() : "";
  return trimmed.length > 0 ? trimmed : DEFAULT_PLATFORM_ID;
}
