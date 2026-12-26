/**
 * Issue #1140 (epic #1096 Phase 5) — outcomes tracking to expiry:
 * ONE append-only outcomes path for recommendations.
 *
 * DO-exit (#7530): every function is async over the D1 adapter
 * (@supra/lin D1OutcomeTrackingStore, composed over the D1
 * goal/scenario store for the mas_outcomes join) resolved from
 * the AGENT_DB binding via resolveAgentDbBinding; without the binding it
 * fails closed with the catalogued BusinessError — no DO
 * fallback. The leading sql parameter is retained positionally
 * for callers not yet migrated and is ignored. Terminal events
 * are APPENDED; prior events are never updated. A recommendation
 * whose final price never arrives stays open, and a terminal
 * recorded without a price is labeled Unverified with a null
 * P&L — an outcome is never fabricated.
 *
 * Tenant scoping follows the Phase 0 pattern: every event
 * carries user_login and every read/write is filtered by it
 * as a bound parameter. Tracking another tenant's
 * mas_outcomes row is refused.
 */

import { D1OutcomeTrackingStore } from "@supra/lin";
import { D1GoalScenarioStore } from "@supra/res";
import { resolveAgentDbBinding } from "../data/d1RetentionAdapters";
import { BusinessError } from "../outcomes/outcomeAspects";
import type {
  OutcomeTrackingSummary,
  OutcomesPathEntry,
  RecordOutcomeTerminalInput,
  StartOutcomeTrackingInput,
} from "../data/outcomeTrackingPorts";
import type { TrackRecord } from "./researchTrackRecord";

export {
  OUTCOME_TRACKING_TABLE,
  type OutcomeProvenance,
  type OutcomeTrackingSummary,
  type OutcomesPathEntry,
  type TrackingQuality,
  type TrackingStatus,
} from "../data/outcomeTrackingPorts";

export type AgentDbEnv = { AGENT_DB?: unknown } | null | undefined;

function store(env?: AgentDbEnv): D1OutcomeTrackingStore {
  const db = resolveAgentDbBinding(env);
  if (!db) throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "outcome tracking requires the D1 AGENT_DB binding (#7530)" });
  return new D1OutcomeTrackingStore(db, new D1GoalScenarioStore(db));
}

export async function ensureOutcomeTrackingTable(_sql: any, env?: AgentDbEnv): Promise<void> {
  await store(env).ensureSchema();
}

export async function startOutcomeTracking(
  _sql: any,
  userLogin: string,
  input: StartOutcomeTrackingInput,
  env?: AgentDbEnv,
): Promise<OutcomeTrackingSummary | null> {
  return store(env).start(userLogin, input);
}

export async function recordOutcomeTerminal(
  _sql: any,
  userLogin: string,
  recommendationRef: string,
  input: RecordOutcomeTerminalInput,
  env?: AgentDbEnv,
): Promise<{ appended: boolean; reason?: string }> {
  return store(env).recordTerminal(userLogin, recommendationRef, input);
}

export async function listOutcomeTracking(
  _sql: any,
  userLogin: string,
  env?: AgentDbEnv,
): Promise<OutcomeTrackingSummary[]> {
  return store(env).list(userLogin);
}

export async function expireDueOutcomes(
  _sql: any,
  userLogin: string,
  input: { now: Date; finalPnlByRef: Record<string, number> },
  env?: AgentDbEnv,
): Promise<{ expired: string[]; awaitingPrice: string[] }> {
  return store(env).expireDue(userLogin, input);
}

export async function buildOutcomesPath(
  _sql: any,
  userLogin: string,
  track: TrackRecord,
  env?: AgentDbEnv,
): Promise<OutcomesPathEntry[]> {
  return store(env).buildPath(userLogin, track);
}
