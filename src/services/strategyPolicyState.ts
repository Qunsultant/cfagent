/**
 * Issue #760 (P2-5.4): per-strategy policy state owned by staged
 * promotion — weight-cap overrides and strategy gates.
 *
 * These are the two pieces of live state a promoted candidate
 * changes: a strategy's weight cap (default: the global
 * STRATEGY_WEIGHT_BOUNDS.max) and its gate (gated-off strategies are
 * skipped by the #754 weight job). Both stores are separate from
 * mas_strategy_weights so a rollback can restore the pre-promotion
 * state exactly — including "no row existed", which is why the
 * writers accept null (delete).
 *
 * Writers are only called inside #755-seam applications by the
 * staged-promotion service; readers are used by the weight job and
 * the evaluation/promotion services.
 *
 * #7530 DO-exit: every function delegates to the D1 store
 * (SupraRes adapters barrel) over the host's AGENT_DB binding;
 * unbound AGENT_DB fails closed. Schema is pre-deploy in D1.
 */

import { D1StrategyPolicyStore } from "../supra/suprares/adapters";
import {
  requireAgentDb,
  type StrategyClusterEnv  } from "@supra/res/data/ports/createStrategyClusterPorts";

export type { StrategyClusterEnv };

function store(env: StrategyClusterEnv): D1StrategyPolicyStore {
  return new D1StrategyPolicyStore(requireAgentDb(env, "strategy-policy"));
}

export async function ensureStrategyPolicyTables(
  env: StrategyClusterEnv,
): Promise<void> {
  await store(env).ensureSchema(); // D1 schema pre-deploy (#7530)
}

/** The strategy's cap override, or null when the global bound applies. */
export async function getStrategyWeightCap(
  env: StrategyClusterEnv,
  strategy: string,
): Promise<number | null> {
  return store(env).getCap(strategy);
}

/** All cap overrides as a strategy → cap record (for the policy fn). */
export async function getStrategyWeightCaps(
  env: StrategyClusterEnv,
): Promise<Record<string, number>> {
  return store(env).getCaps();
}

/** Set a cap override; null deletes the row (exact-restore semantics). */
export async function setStrategyWeightCap(
  env: StrategyClusterEnv,
  strategy: string,
  cap: number | null,
  now: Date = new Date(),
): Promise<void> {
  await store(env).setCap(strategy, cap, now);
}

export async function isStrategyGatedOff(
  env: StrategyClusterEnv,
  strategy: string,
): Promise<boolean> {
  return store(env).isGatedOff(strategy);
}

/** Whether a gate ROW exists at all (snapshot fidelity for rollback). */
export async function hasStrategyGateRow(
  env: StrategyClusterEnv,
  strategy: string,
): Promise<boolean> {
  return store(env).hasGateRow(strategy);
}

export async function getStrategyGates(
  env: StrategyClusterEnv,
): Promise<Record<string, boolean>> {
  return store(env).getGates();
}

/** Set the gate; null deletes the row (exact-restore semantics). */
export async function setStrategyGate(
  env: StrategyClusterEnv,
  strategy: string,
  gatedOff: boolean | null,
  now: Date = new Date(),
): Promise<void> {
  await store(env).setGate(strategy, gatedOff, now);
}
