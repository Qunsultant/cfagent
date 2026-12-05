/**
 * Issue #2359 (#1976 step 4d, ADR 0022 D-I step 4) — the
 * orchestrator-owned table ports: FOUR ports, one per table
 * whose DDL lived in OrchestratorAgent.ensureTables
 * (step-4 audit §4d): mas_autopilot, mas_policy_verdicts,
 * mas_report_confirmations, mas_screener_presets.
 *
 * ADR D-0 residency: the four tables' residency is decided per table,
 * not per family. mas_autopilot + mas_policy_verdicts are D1-homed
 * (#7223, migration 0112): the D1 adapters are the primary
 * implementations and the DO adapters remain only as the lever-off
 * fallback (D1 is the only home for data; DO rows are legacy data being
 * vacated, never a second home). mas_report_confirmations is D1-homed
 * (#7146, migration 0110; the DO table is frozen and unread).
 * mas_screener_presets stays DO-resident (per-instance serialization,
 * colocated strongly-consistent storage, tenancy isolation by
 * construction — presets are user-scoped rows in the owner's instance).
 * This module carries the record types and the port interfaces ONLY
 * (ADR 0002 R1/R2). Adapters: doSqlite*Adapter.ts files (production DO
 * fallback), d1AutopilotStateAdapter.ts + d1PolicyVerdictAdapter.ts +
 * d1ReportConfirmationAdapter.ts (production D1),
 * inMemoryOrchestratorTableAdapters.ts (the ports' in-memory
 * implementation, in production code per #7224 — selected ONLY
 * through the in-memory-mode managed setting, OFF by default, read
 * only by the composition root). The legacy surfaces
 * (orchestrator/autopilot.ts, orchestrator/reportDispatch.ts,
 * routes/autopilot.ts, routes/screenerPresets.ts, routes/reports.ts,
 * services/screenerPresetResolution.ts) serve through these
 * ports; their domain logic (policy evaluation, criteria
 * validation, response shaping) stays where it lives.
 *
 * OUT OF THIS FAMILY (named, not silently absorbed):
 * mas_settings — its DDL stays in ensureTables and the
 * reportDispatch settings pair stays raw (owner gate G-7);
 * the legacy cf_ai_chat_agent_messages lift's logic stays in
 * the class (SDK-owned table, ADR-out per the audit); its SQL
 * moved to SqlLegacyChatStore (doSqliteLegacyChatAdapter.ts)
 * under #1776 (#1717 Adapter S2), so it is not a port here.
 *
 * TRANSACTION SEAM (ADR D-C): deliberately none. Every
 * operation is a single statement; the one multi-statement
 * sequence (createReportConfirmation's sweep-then-insert) is
 * a lazy TTL sweep followed by an insert — the sweep is
 * idempotent maintenance whose interleaving under the
 * instance's serialization cannot produce a wrong row, only
 * (at worst) sweep a row one create later. No wrap is claimed.
 */
import type { SqlStorage } from "./repositoryPorts";

export type OrchestratorTableSqlExecutor = SqlStorage;

// ---------------------------------------------------------------------------
// mas_autopilot — the server-owned autopilot envelope state (KV shape).
// ---------------------------------------------------------------------------

export interface AutopilotStatePort {
  /** The table's ONE DDL home. Ensure-style; idempotent. */
  ensureSchema(): Promise<void>;
  /** The stored value for a key, or null when absent. */
  getValue(key: string): Promise<string | null>;
  /** INSERT OR REPLACE the key's value (the legacy upsert). */
  putValue(key: string, value: string, updatedAt: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// mas_policy_verdicts — the append-only signed verdict ledger.
// ---------------------------------------------------------------------------

/** One verdict row as the evaluator records it (booleans map
 *  to the 0/1 columns in the adapter, per D-E convention). */
export interface PolicyVerdictInsert {
  id: string;
  sessionId: string;
  symbol: string;
  action: string;
  quantity: number;
  notional: number | null;
  mode: string;
  dryRun: boolean;
  passed: boolean;
  executionAllowed: boolean;
  requiresApproval: boolean;
  bindingRule: string | null;
  detail: string;
  limitsJson: string;
  projectionsJson: string;
  findingsJson: string;
  signature: string;
  signingKeyId: string;
  proposerDid: string;
  authorizerDid: string;
  createdAt: string;
  /** Issue #5100 (F3 of #5094): the validated binding resolution the
   *  evaluation ran against. Absent on rows recorded before F3. */
  broker?: string | null;
  accountType?: string | null;
  accountId?: string | null;
  bindingScope?: string | null;
  bindingSource?: string | null;
}

/** The control-center projection (the route's exact column set). */
export interface PolicyVerdictRecentRow {
  id: string;
  symbol: string;
  action: string;
  quantity: number;
  notional: number | null;
  mode: string;
  dry_run: number;
  passed: number;
  execution_allowed: number;
  requires_approval: number;
  binding_rule: string | null;
  detail: string;
  signature: string;
  proposer_did: string;
  authorizer_did: string;
  created_at: string;
  /** Issue #5100 (F3 of #5094): the binding the verdict ran against. */
  broker?: string | null;
  account_type?: string | null;
  account_id?: string | null;
  binding_scope?: string | null;
  binding_source?: string | null;
}

export interface PolicyVerdictPort {
  /** Base table + the created-at index. Idempotent. */
  ensureSchema(): Promise<void>;
  /** Append one signed verdict (insert-or-throw on the id). */
  insertVerdict(row: PolicyVerdictInsert): Promise<void>;
  /** Newest-first verdicts in the control-center projection. */
  listRecent(limit: number): Promise<PolicyVerdictRecentRow[]>;
}

// ---------------------------------------------------------------------------
// mas_report_confirmations — pending HITL dispatch confirmations.
// ---------------------------------------------------------------------------

/** The full stored row, exactly as the table holds it. */
export interface ReportConfirmationRow {
  id: string;
  kind: string;
  payload_json: string;
  status: string;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  report_id: string | null;
  /** Issue #2664: creator login; null for rows created before this slice. */
  created_by: string | null;
}

/** The pending-list projection (id, kind, payload_json, created_at). */
export type ReportConfirmationPendingRow = Pick<
  ReportConfirmationRow,
  "id" | "kind" | "payload_json" | "created_at"
>;

/** The per-report projection (the run-confirmations route's set). */
export type ReportConfirmationForReportRow = Pick<
  ReportConfirmationRow,
  "id" | "kind" | "status" | "created_at" | "decided_at" | "decided_by" | "payload_json"
>;

export interface InsertConfirmationInput {
  id: string;
  kind: string;
  payloadJson: string;
  status: string;
  createdAt: string;
  reportId: string | null;
  /** Issue #2664: the login that created the hold. Null for legacy rows. */
  createdBy?: string | null;
}

export interface ReportConfirmationPort {
  /** Base table + the probed report_id migration (#308).
   *  Ensure-style additive; idempotent. */
  ensureSchema(): void;
  /** The lazy TTL sweep: drop still-pending rows created
   *  before the cutoff. Runs at confirmation creation. */
  sweepExpiredPending(cutoffIso: string): void;
  /** Insert one pending confirmation (insert-or-throw). */
  insertConfirmation(input: InsertConfirmationInput): void;
  /** The full row for an id, or null. */
  getById(id: string): ReportConfirmationRow | null;
  /** Record a decision (approved / rejected / expired). */
  decide(id: string, status: string, decidedAt: string, decidedBy: string | null): void;
  /** Every pending row, newest first (the pending queue). */
  listPending(): ReportConfirmationPendingRow[];
  /** Every row for one canonical report, newest first. */
  listByReportId(reportId: string): ReportConfirmationForReportRow[];
}

// ---------------------------------------------------------------------------
// mas_screener_presets — user-scoped screener presets (#1495).
// ---------------------------------------------------------------------------

/** The full stored row, exactly as the table holds it. */
export interface ScreenerPresetRow {
  id: string;
  user_login: string;
  name: string;
  asset_class: string;
  criteria_json: string;
  created_at: string;
  updated_at: string;
}

export interface ScreenerPresetPort {
  /** The table's ONE DDL home. Ensure-style; idempotent. */
  ensureSchema(): void;
  /** One user's presets, most recently updated first. */
  listByUser(userLogin: string): ScreenerPresetRow[];
  /** Insert one preset (insert-or-throw on the id). */
  insertPreset(row: ScreenerPresetRow): void;
  /** True when the id exists FOR THIS USER (no existence
   *  oracle across users — the delete path's 404 discipline). */
  existsForUser(id: string, userLogin: string): boolean;
  /** Delete one preset scoped to its owner. */
  deleteForUser(id: string, userLogin: string): void;
  /** The run-time resolution projection (asset class + stored
   *  criteria) for (id, user), or null. */
  getResolutionRow(
    id: string,
    userLogin: string
  ): { asset_class: unknown; criteria_json: unknown } | null;
}
