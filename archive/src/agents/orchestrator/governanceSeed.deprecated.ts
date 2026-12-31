/**
 * @deprecated (gitops section 22) — superseded by
 * src/supra/suprasec/core/governance/governedHalt.ts (Qunsultant/cfagent#8128, 6c-0 of #7466).
 * Zero production consumers; retained path-mirrored for audit only.
 * Do not import.
 */
/** @deprecated #7577 §22 rename. Superseded by `src/supra/suprasec/core/governance/governedHalt.ts`. Frozen, zero consumers. */
/**
 * Issue #1559 ([AGENTIC] slice-0 cutover) — the governance halt
 * seed's execution, extracted from OrchestratorAgent following
 * the #992 decomposition pattern (thin delegating wrapper on the
 * class, execution here). This keeps orchestrator.ts within its
 * standing size budget.
 *
 * This function must run on the Orchestrator instance's storage:
 * the seed reads that instance's mas_settings adaptation.killSwitch
 * (the existing read path) and mirrors it into AgentDB. It never
 * writes the DO setting (mirror row only), and a second run is a
 * no-op. Throws when AGENT_DB is unbound — the caller surfaces
 * the error, never a fabricated result.
 */
import { createGovernanceAdapter } from "../../../../src/data/createGovernancePorts";
import { BusinessError } from "../../../../src/outcomes/outcomeAspects";
import { ensureGovernanceSchema } from "../../../../src/data/d1GovernanceAdapter";
import {
  seedGovernanceHalt,
  type GovernedHaltState,
} from "../../../../src/data/governedHalt";
import type { UniversalEnvContext } from "../../../../src/config/environment";
import type { ExecutionContext } from "@supra/sec/gateway/executionContext";

/** #6983: the subset of OrchestratorAgent surface the governance seed needs. */
export interface GovernanceSeedDeps {
  db: D1Database | undefined;
  /** #6983: raw Worker env, the boundary raw-env seam — the AGENT_DB binding has no UniversalEnvContext field. */
  env: { AGENT_DB?: unknown };
}

export async function runGovernanceSeed(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here; the caller passes no pair (env-only fallback).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: GovernanceSeedDeps,
  setBy: string,
  tenantId: string,
): Promise<{ seeded: boolean; state: GovernedHaltState }> {
  void execution;
  void universal;
  const adapter = createGovernanceAdapter(deps.env);
  if (!adapter) {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE");
  }
  await ensureGovernanceSchema(adapter.db);
  return seedGovernanceHalt({
    db: deps.db,
    writer: adapter,
    tenantId,
    setBy,
    nowMs: Date.now(),
  });
}
