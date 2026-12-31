/** Tenant resolution leaf: IAAA_TENANT_ID when set, else deployment default. */
import { DEPLOYMENT_DEFAULT_TENANT_ID } from "../../../../config/tenantDefaults";
import type { Env } from "../../../../types";

export const IAAA_DEFAULT_TENANT_ID = DEPLOYMENT_DEFAULT_TENANT_ID;

export function resolveIaaaTenant(env: Partial<Env> | null | undefined): string {
  const raw = env?.IAAA_TENANT_ID;
  if (typeof raw === "string" && raw.trim() !== "") return raw.trim();
  return IAAA_DEFAULT_TENANT_ID;
}
