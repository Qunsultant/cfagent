/**
 * #7577 (Thin Orchestrator slice 3, #7456) — IdP profile config
 * over D1. One responsibility: the IdP read/write over the D1
 * settings port.
 *
 * Moved off the Orchestrator stub (the admin route wrote through
 * the shared Orchestrator instance's DO mas_settings). The read
 * reuses the existing async loader (loadIdpProfileConfigAsync —
 * same defaults-then-overrides, same per-key fail-closed
 * validation); the write reuses the existing pure validator
 * (validateIdpProfileConfig — never forked) and writes the same
 * two D1 keys the loader reads. An invalid write is refused and
 * nothing is stored; retentionDays 0 keeps its meaning (retain
 * while the identity exists).
 */
import {
  IDP_PROFILE_ATTRIBUTE_SET_KEY,
  IDP_PROFILE_RETENTION_DAYS_KEY,
  loadIdpProfileConfigAsync,
  validateIdpProfileConfig,
  type IdpProfileConfig,
} from "../../../../security/idpProfileConfig";
import type { AsyncSettingsPort } from "../../../../data/d1RetentionAdapters";

/** Read the effective IdP profile config (defaults, then D1 overrides). */
export async function readIdpProfileConfigD1(
  settings: AsyncSettingsPort,
): Promise<IdpProfileConfig> {
  return loadIdpProfileConfigAsync((key) =>
    settings.get(key).catch(() => null),
  );
}

/**
 * Write the IdP profile config to D1 (both keys, validated first).
 * Returns the effective config and any errors; on error nothing
 * is written.
 */
export async function writeIdpProfileConfigD1(
  settings: AsyncSettingsPort,
  config: unknown,
): Promise<{ config: IdpProfileConfig; errors: string[] }> {
  const checked = validateIdpProfileConfig(config);
  if (!checked.ok) {
    return {
      config: await readIdpProfileConfigD1(settings),
      errors: [`idp_profile invalid: ${checked.reason}`],
    };
  }
  await settings.set(
    IDP_PROFILE_ATTRIBUTE_SET_KEY,
    JSON.stringify({
      storeAll: checked.value.storeAll,
      excludedAttributes: checked.value.excludedAttributes,
    }),
  );
  await settings.set(
    IDP_PROFILE_RETENTION_DAYS_KEY,
    String(checked.value.retentionDays),
  );
  return { config: checked.value, errors: [] };
}
