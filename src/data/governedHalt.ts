/**
 * Issue #1548 ([AGENTIC] Slice 0) — the canonical halt setter and
 * the one-time cutover seed.
 *
 * #7530 DO-exit: both legs are D1 (AGENT_DB) — the
 * `mas_settings` adaptation.killSwitch row and the governance
 * mirror row. No Durable Object storage is read or written;
 * a missing binding fails closed in the settings port.
 *
 * Safety-directed ordering (verified reasoning, see the ADR):
 * the ordering protects the TICK-FACING read path — the mirror —
 * on partial failure, because the tick is the safety-critical
 * firing path and the mirror is its source of truth.
 *  - SET (clear → halted): mirror FIRST, then the settings
 *    row. If the setting write then fails, the error surfaces
 *    to the caller (never silent) and the mirror already reads
 *    halted, so the tick refuses to fire while the operator
 *    reconciles the setting. If the mirror write fails first, the
 *    setting is untouched and the error surfaces; the system stays
 *    in its previous state and the caller retries.
 *  - CLEAR (halted → clear): setting FIRST, then the mirror. If
 *    the mirror write then fails, the error surfaces and the
 *    mirror still reads halted, so the tick stays halted (safe
 *    side) while the operator reconciles. If the setting write
 *    fails first, nothing changes and the error surfaces.
 * In both directions a partial failure leaves the tick-facing
 * read halted OR the system unchanged — never silently clear.
 * Full convergence after any partial failure is the R5
 * reconciliation step (re-project durable-object state), which is
 * why a mirror failure must surface as an error, not a log line.
 *
 * The seed is a deliberate one-time step, NOT boot logic: it
 * copies the CURRENT settings state into the mirror once,
 * so a pre-existing halt is not invisible to the new read path.
 * It never writes the durable-object setting, and a second run is
 * a no-op (a mirror row already exists for the tenant).
 */
import {
  ADAPTATION_KILL_SWITCH_KEY,
  isAdaptationHalted,
} from "../services/adaptationAudit";
import { createSettingsPort } from "./createSettingsPorts";
import type {
  GovernanceHaltRow,
  GovernanceProjectionWriter,
  GovernanceStore,
} from "./governancePorts";

export type GovernedHaltState = "halted" | "clear";

export interface SetGovernedHaltInput {
  db: D1Database | undefined;
  writer: GovernanceProjectionWriter;
  tenantId: string;
  scope?: "global" | "chain";
  scopeId?: string | null;
  state: GovernedHaltState;
  setBy: string;
  reason: string;
  nowMs: number;
}

async function writeKillSwitch(
  db: D1Database | undefined,
  halted: boolean,
  nowMs: number,
): Promise<void> {
  // The settings write routes through the D1 settings port
  // (fail-closed without AGENT_DB). The dual-write ORDERING
  // protocol in setGovernedHalt below is unchanged — the port
  // neither joins nor reorders the two legs.
  await createSettingsPort(db).set(
    ADAPTATION_KILL_SWITCH_KEY,
    halted ? "on" : "off",
    new Date(nowMs).toISOString(),
  );
}

/**
 * @deprecated #7577 (Thin Orchestrator slice 3) — the dual-write
 * setter (D1 mirror + D1 mas_settings) is superseded by the
 * single-leg D1 writer `setGovernedHaltD1`
 * (src/supra/suprasec/core/governance/governedHalt.ts). The
 * mirror is the single halt home and the tick
 * reads it. Kept in place per gitops §22 (rename, don't delete)
 * until its last callers are re-pointed and an owner decision
 * deletes it; new code must call setGovernedHaltD1.
 *
 * Set the governed halt, mirrored synchronously. Throws on any
 * partial failure (mirror or setting) — the caller must surface
 * it and reconcile; it is never swallowed.
 */
export async function setGovernedHalt(
  input: SetGovernedHaltInput,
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
    provenance: "governed-halt-setter",
  };
  if (input.state === "halted") {
    await input.writer.recordHalt(row);
    await writeKillSwitch(input.db, true, input.nowMs);
  } else {
    await writeKillSwitch(input.db, false, input.nowMs);
    await input.writer.recordHalt(row);
  }
  return row;
}

export interface SeedGovernanceHaltInput {
  db: D1Database | undefined;
  writer: GovernanceStore;
  tenantId: string;
  setBy: string;
  nowMs: number;
}

export interface SeedGovernanceHaltResult {
  seeded: boolean;
  state: GovernedHaltState;
}

/**
 * @deprecated #7577 (Thin Orchestrator slice 3) — the one-time
 * cutover seed is retired: the D1 mirror is the single halt home,
 * so there is no legacy state left to bridge. The seed route
 * (POST /api/governance/seed-halt) now reports mirror state and
 * writes nothing; the v2 replacement read is
 * GET /api/v2/sec/governance/halt. Kept in place per gitops §22
 * until an owner decision deletes it; new code must not call it.
 *
 * One-time cutover seed: mirror the CURRENT settings halt
 * state. Returns seeded:false when a mirror row already exists
 * for the tenant (a second run is a no-op). Never writes the
 * settings row. Never called on boot — the operator
 * runs it once at cutover (see the ADR for the procedure).
 */
export async function seedGovernanceHalt(
  input: SeedGovernanceHaltInput,
): Promise<SeedGovernanceHaltResult> {
  const existing = await input.writer.latestHalt(input.tenantId, {
    scope: "global",
  });
  if (existing !== null) {
    return { seeded: false, state: existing.state };
  }
  const halted = await isAdaptationHalted({ AGENT_DB: input.db });
  const state: GovernedHaltState = halted ? "halted" : "clear";
  await input.writer.recordHalt({
    eventId: `seed:${input.tenantId}:global:${input.nowMs}`,
    tenantId: input.tenantId,
    scope: "global",
    scopeId: null,
    state,
    setBy: input.setBy,
    setAtMs: input.nowMs,
    reason: "one-time cutover seed from mas_settings adaptation.killSwitch",
    version: 1,
    provenance: "seed:cutover",
  });
  return { seeded: true, state };
}
