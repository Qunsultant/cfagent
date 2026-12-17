/**
 * #7577 (Thin Orchestrator slice 3, #7456) — the governed halt,
 * single-leg D1. One responsibility: the halt write/read over the
 * D1 governance mirror.
 *
 * The replacement for the dual-write setGovernedHalt (#1548): the
 * DO leg is gone, so the mirror is the ONLY leg. The safety
 * ordering collapses to one write — the mirror IS the tick-facing
 * read, so a failed write throws and nothing changes, and a
 * successful write is immediately visible to the tick. There is no
 * partial-failure state to reconcile between two stores, and no
 * seed is needed for the new writer (the mirror starts from the
 * operator's first set; the deprecated seed bridged only the
 * pre-existing DO state).
 *
 * Fail-closed read: a mirror read error reports halted (the
 * adapter's own rule) — a halt switch that cannot be read is
 * treated as thrown, never silently ignored.
 */
import {
  D1GovernanceAdapter,
  createD1GovernanceDb,
  type GovernanceDb,
} from "../../../../data/d1GovernanceAdapter";
import type { GovernanceHaltRow } from "../../../../data/governancePorts";
import type { GovernedHaltState } from "../../config/governanceSchemas";

export interface SetGovernedHaltD1Input {
  db: GovernanceDb;
  tenantId: string;
  scope?: "global" | "chain";
  scopeId?: string | null;
  state: GovernedHaltState;
  setBy: string;
  reason: string;
  nowMs: number;
}

/** Set the governed halt — D1 mirror only. Throws on failure. */
export async function setGovernedHaltD1(
  input: SetGovernedHaltD1Input,
): Promise<GovernanceHaltRow> {
  const scope = input.scope ?? "global";
  const scopeId = input.scopeId ?? null;
  const row: GovernanceHaltRow = {
    eventId: `halt:${input.tenantId}:${scope}:${scopeId ?? "-"}:${input.nowMs}:${input.state}`,
    tenantId: input.tenantId,
    scope,
    scopeId,
    state: input.state,
    setBy: input.setBy,
    setAtMs: input.nowMs,
    reason: input.reason,
    version: 1,
    provenance: "governed-halt-setter-d1",
  };
  const adapter = new D1GovernanceAdapter(input.db);
  await adapter.recordHalt(row);
  return row;
}

/** The latest halt row for a tenant/scope, or null when none exists. */
export async function getGovernedHaltD1(
  db: GovernanceDb,
  tenantId: string,
  opts: { scope?: "global" | "chain"; scopeId?: string | null } = {},
): Promise<GovernanceHaltRow | null> {
  const adapter = new D1GovernanceAdapter(db);
  return adapter.latestHalt(tenantId, opts);
}

/** Whether the tenant is halted (fail-closed: a read error reads as halted). */
export async function isGovernedHaltedD1(
  db: GovernanceDb,
  tenantId: string,
  opts: { scope?: "global" | "chain"; scopeId?: string | null } = {},
): Promise<boolean> {
  const adapter = new D1GovernanceAdapter(db);
  return adapter.isHalted(tenantId, opts);
}

/** Build the D1 governance database object from a bound D1 client. */
export function createSupraSecGovernanceDb(d1: D1Database): GovernanceDb {
  return createD1GovernanceDb(d1);
}
