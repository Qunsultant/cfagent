/**
 * Issue #1098 (Phase 0 of epic #1096): durable store for the epic's core
 * model — goals, scenarios, and recommendation outcomes.
 *
 * DO-exit (#7530): every function is async over the D1 adapter
 * (@supra/res D1GoalScenarioStore) resolved from the AGENT_DB binding via
 * resolveAgentDbBinding; without the binding it fails closed with
 * the catalogued BusinessError — no DO fallback. The leading sql
 * parameter is retained positionally for callers not yet migrated
 * and is ignored.
 *
 * Tenant scoping follows the #584 (EP-003) precedent in
 * scheduledReports.ts: every row carries `user_login` (default "default")
 * and every read/write is filtered by it, always as a bound parameter.
 * A goal, scenario, or outcome belonging to another tenant is invisible:
 * reads return null/[], status updates return false, and attaching a
 * scenario or outcome to another tenant's parent returns null instead of
 * writing an orphan (or cross-tenant) row.
 */

import { D1GoalScenarioStore } from "@supra/res";
import { resolveAgentDbBinding } from "../data/d1RetentionAdapters";
import { BusinessError } from "../outcomes/outcomeAspects";
import type {
  CreateGoalInput,
  CreateScenarioInput,
  RecordOutcomeInput,
} from "../data/goalScenarioPorts";
import type {
  GoalRecord,
  GoalStatus,
  OutcomeRecord,
  ScenarioRecord,
} from "../data/goalScenarioPorts";

export {
  GOAL_SCENARIO_TABLES,
  type CreateGoalInput,
  type CreateScenarioInput,
  type GoalKind,
  type GoalRecord,
  type GoalSource,
  type GoalStatus,
  type OutcomeKind,
  type OutcomeRecord,
  type RecordOutcomeInput,
  type ScenarioRecord,
} from "../data/goalScenarioPorts";

export type AgentDbEnv = { AGENT_DB?: unknown } | null | undefined;

function store(env?: AgentDbEnv): D1GoalScenarioStore {
  const db = resolveAgentDbBinding(env);
  if (!db) throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "goals/scenarios/outcomes require the D1 AGENT_DB binding (#7530)" });
  return new D1GoalScenarioStore(db);
}

export async function ensureGoalScenarioTables(_sql: any, env?: AgentDbEnv): Promise<void> {
  await store(env).ensureSchema();
}

export async function createGoal(
  _sql: any,
  input: CreateGoalInput,
  env?: AgentDbEnv,
): Promise<GoalRecord> {
  return store(env).createGoal(input);
}

export async function getGoal(_sql: any, userLogin: string, id: string, env?: AgentDbEnv): Promise<GoalRecord | null> {
  return store(env).getGoal(userLogin, id);
}

export async function listGoals(_sql: any, userLogin: string, status?: GoalStatus, env?: AgentDbEnv): Promise<GoalRecord[]> {
  return store(env).listGoals(userLogin, status);
}

export async function updateGoalStatus(_sql: any, userLogin: string, id: string, status: GoalStatus, env?: AgentDbEnv): Promise<boolean> {
  return store(env).updateGoalStatus(userLogin, id, status);
}

export async function createScenario(
  _sql: any,
  input: CreateScenarioInput,
  env?: AgentDbEnv,
): Promise<ScenarioRecord | null> {
  return store(env).createScenario(input);
}

export async function getScenario(_sql: any, userLogin: string, id: string, env?: AgentDbEnv): Promise<ScenarioRecord | null> {
  return store(env).getScenario(userLogin, id);
}

export async function listScenarios(_sql: any, userLogin: string, goalId: string, env?: AgentDbEnv): Promise<ScenarioRecord[]> {
  return store(env).listScenarios(userLogin, goalId);
}

export async function recordOutcome(
  _sql: any,
  input: RecordOutcomeInput,
  env?: AgentDbEnv,
): Promise<OutcomeRecord | null> {
  return store(env).recordOutcome(input);
}

export async function listOutcomes(
  _sql: any,
  userLogin: string,
  filter?: { scenarioId?: string; goalId?: string },
  env?: AgentDbEnv,
): Promise<OutcomeRecord[]> {
  return store(env).listOutcomes(userLogin, filter);
}
