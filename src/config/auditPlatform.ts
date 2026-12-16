/** #7790: audit platform-id resolution through the config home (AOP env-read rule). */
import { resolvePlatformId } from "./platformId";

export function resolveAuditPlatformId(env: { PLATFORM_ID?: string }): string {
  return resolvePlatformId(env.PLATFORM_ID);
}
