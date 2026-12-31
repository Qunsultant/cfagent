/**
 * Issue #653: persistence for strategy candidate reviews.
 * Stores LLM-ranked candidates with quant verification status; approve/reject
 * decisions feed back into ranking (stored as feedback for future runs).
 *
 * DO-exit (#7530): every function is async over the D1 adapter
 * (@supra/res D1StrategyReviewStore) resolved from the AGENT_DB binding
 * via resolveAgentDbBinding; without the binding it fails closed
 * with the catalogued BusinessError — no DO fallback. The leading
 * sql parameter is retained positionally for callers not yet
 * migrated and is ignored.
 */

import { D1StrategyReviewStore } from "@supra/res";
import { resolveAgentDbBinding } from "../data/d1RetentionAdapters";
import { BusinessError } from "../outcomes/outcomeAspects";
import type {
  StrategyCandidateInput,
  StrategyCandidateReview  } from "@supra/res/data/ports/strategyReviewPorts";

export type { StrategyCandidateReview  } from "@supra/res/data/ports/strategyReviewPorts";

export type AgentDbEnv = { AGENT_DB?: unknown } | null | undefined;

function store(env?: AgentDbEnv): D1StrategyReviewStore {
  const db = resolveAgentDbBinding(env);
  if (!db) throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { reason: "strategy reviews require the D1 AGENT_DB binding (#7530)" });
  return new D1StrategyReviewStore(db);
}

export async function ensureStrategyReviewsTable(_sql: any, env?: AgentDbEnv): Promise<void> {
  await store(env).ensureSchema();
}

export async function recordStrategyCandidates(
  _sql: any,
  symbol: string,
  candidates: StrategyCandidateInput[],
  env?: AgentDbEnv,
): Promise<void> {
  return store(env).recordCandidates(symbol, candidates);
}

export async function listStrategyReviews(_sql: any, decision?: string, env?: AgentDbEnv): Promise<StrategyCandidateReview[]> {
  return store(env).list(decision);
}

export async function decideStrategyReview(
  _sql: any,
  id: string,
  decision: "approved" | "rejected",
  env?: AgentDbEnv,
): Promise<boolean> {
  return store(env).decide(id, decision);
}
