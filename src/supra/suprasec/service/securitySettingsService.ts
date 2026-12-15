/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSec composition
 * root. One responsibility: composing the SupraSec services from a
 * bound environment (AGENT_DB). Callers get null when the store is
 * unbound and answer 503 with a named reason — never a TypeError,
 * never a silent fallback to the DO store.
 *
 * The tenant is server-resolved from env (resolveIaaaTenant) —
 * never taken from a request header or body.
 */
import { resolveSupraSetSettings } from "../../supraset/core/settings/settingsPort";
import {
  resolveAgentDbBinding,
  type AsyncSettingsPort,
} from "../../../data/d1RetentionAdapters";
import { resolveIaaaTenant } from "../doors/iaaaGithubEndToEnd";
import type { Env } from "../../../types";
import type { IdpProfileConfig } from "../config/idpProfileConfig";
import {
  readIdpProfileConfigD1,
  writeIdpProfileConfigD1,
} from "../core/idpProfile/idpProfileConfig";
import {
  createSupraSecGovernanceDb,
  getGovernedHaltD1,
  isGovernedHaltedD1,
  setGovernedHaltD1,
} from "../core/governance/governedHalt";
import type { GovernanceHaltRow } from "../../../data/governancePorts";
import type { GovernedHaltState } from "../config/governanceSchemas";

export type EnvWithAgentDb = Env;

export interface SupraSecServices {
  /** The global D1 settings port (the IdP keys live in mas_settings). */
  settings: AsyncSettingsPort;
  /** The server-resolved tenant (never client-supplied). */
  tenantId: string;
  /** IdP profile config read/write over D1. */
  readIdpProfileConfig(): Promise<IdpProfileConfig>;
  writeIdpProfileConfig(
    config: unknown,
  ): Promise<{ config: IdpProfileConfig; errors: string[] }>;
  /** Governed halt — D1 mirror only (single leg). */
  setGovernedHalt(input: {
    state: GovernedHaltState;
    setBy: string;
    reason: string;
    scope?: "global" | "chain";
    scopeId?: string | null;
    nowMs?: number;
  }): Promise<GovernanceHaltRow>;
  getGovernedHalt(opts?: {
    scope?: "global" | "chain";
    scopeId?: string | null;
  }): Promise<GovernanceHaltRow | null>;
  isGovernedHalted(opts?: {
    scope?: "global" | "chain";
    scopeId?: string | null;
  }): Promise<boolean>;
}

/** Compose the SupraSec services, or null when AGENT_DB is unbound. */
export function resolveSupraSec(
  env: EnvWithAgentDb,
): SupraSecServices | null {
  const settings = resolveSupraSetSettings(env);
  const agentDb = resolveAgentDbBinding(env);
  if (!settings || !agentDb) return null;
  const db = createSupraSecGovernanceDb(agentDb);
  const tenantId = resolveIaaaTenant(env);
  return {
    settings,
    tenantId,
    readIdpProfileConfig: () => readIdpProfileConfigD1(settings),
    writeIdpProfileConfig: (config) =>
      writeIdpProfileConfigD1(settings, config),
    setGovernedHalt: (input) =>
      setGovernedHaltD1({
        db,
        tenantId,
        state: input.state,
        setBy: input.setBy,
        reason: input.reason,
        scope: input.scope,
        scopeId: input.scopeId,
        nowMs: input.nowMs ?? Date.now(),
      }),
    getGovernedHalt: (opts) => getGovernedHaltD1(db, tenantId, opts),
    isGovernedHalted: (opts) => isGovernedHaltedD1(db, tenantId, opts),
  };
}
