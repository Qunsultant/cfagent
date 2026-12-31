/**
 * @deprecated (gitops section 22) — superseded by
 * src/supra/suprasec/core/idpProfile/idpProfileConfig.ts (Qunsultant/cfagent#8128, 6c-0 of #7466).
 * Zero production consumers; retained path-mirrored for audit only.
 * Do not import.
 */
/** @deprecated #7577 §22 rename. Superseded by `src/supra/suprasec/core/idpProfile/idpProfileConfig.ts`. Frozen, zero consumers. */
/**
 * Issue #5160 — the IDP profile config's orchestrator-side
 * execution, extracted from OrchestratorAgent following the #992
 * decomposition pattern (thin delegating wrapper on the class,
 * execution here). This keeps orchestrator.ts within its standing
 * size budget.
 *
 * This function must run on the Orchestrator instance's storage:
 * the runtime config values live in that instance's mas_settings
 * (SettingsPort) under `idp_profile.attribute_set` (JSON) and
 * `idp_profile.retention_days` (integer days). The worker-side
 * sign-in path has no SettingsPort, so the admin config surface
 * reaches the values through these RPC methods on the shared
 * orchestrator stub — the same precedent as seedGovernanceHalt.
 * Shipped defaults live in config/idp-profile.json and are the
 * fallback whenever no runtime value is set or a stored value is
 * invalid (fail closed: an operator typo can never silently stop
 * attribute storage or delete profiles).
 */
import { BusinessError } from "../../../../src/outcomes/outcomeAspects";
import { createOrmPorts } from "../../../../src/data/createOrmPorts";
import {
  IDP_PROFILE_ATTRIBUTE_SET_KEY,
  IDP_PROFILE_RETENTION_DAYS_KEY,
  loadIdpProfileConfigAsync,
  validateIdpProfileConfig,
  type IdpProfileConfig,
} from "@supra/sec/config/idpProfileConfig";
import type { UniversalEnvContext } from "../../../../src/config/environment";
import type { ExecutionContext } from "@supra/sec/gateway/executionContext";

/** #6983: the subset of OrchestratorAgent surface the IDP profile config needs. */
export interface IdpProfileConfigDeps {
  /** #7530 DO-exit: D1 (AGENT_DB); frozen deprecated copy, zero consumers — archive candidate. */
  db: Parameters<typeof createOrmPorts>[0];
}

/** Read the effective IDP profile config (runtime overrides over shipped defaults). */
export async function runGetIdpProfileConfig(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here; the caller passes no pair.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: IdpProfileConfigDeps,
): Promise<IdpProfileConfig> {
  void execution;
  void universal;
  const settings = createOrmPorts(deps.db).settings;
  await settings.ensureSchema();
  return loadIdpProfileConfigAsync((key) => settings.get(key));
}

/**
 * Write the IDP profile config (platform-admin only — the caller
 * enforces the gate). Re-validates before writing: an invalid value
 * is refused with an Error, never stored. Returns the effective
 * config after the write.
 */
export async function runSetIdpProfileConfig(
  // #6983: the composed pair leads every handler signature (see runGetIdpProfileConfig).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: IdpProfileConfigDeps,
  value: unknown,
): Promise<IdpProfileConfig> {
  void execution;
  void universal;
  const checked = validateIdpProfileConfig(value);
  if (!checked.ok) {
    throw new BusinessError("FAILURE_IDP_PROFILE_CONFIG_INVALID", { reason: checked.reason });
  }
  const settings = createOrmPorts(deps.db).settings;
  await settings.ensureSchema();
  await settings.set(
    IDP_PROFILE_ATTRIBUTE_SET_KEY,
    JSON.stringify({
      storeAll: checked.value.storeAll,
      excludedAttributes: checked.value.excludedAttributes,
    }),
  );
  await settings.set(IDP_PROFILE_RETENTION_DAYS_KEY, String(checked.value.retentionDays));
  return loadIdpProfileConfigAsync((key) => settings.get(key));
}
