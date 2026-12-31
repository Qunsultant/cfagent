/** @deprecated superseded-by: src/supra/suprares/ports/createStrategyClusterPorts.ts (#7665 residency slice 3; consumers import @supra/res; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * #7530 DO-exit — composition root for the strategy-state cluster,
 * D1 only. One AGENT_DB handle serves every family: challenger,
 * weights, policy, reselection (SupraRes adapters barrel), the
 * adaptation audit (SupraLin barrel), the challenger promotion
 * unit (one guarded D1 batch per
 * transition), and the async settings port (mas_settings: budget
 * overrides + kill switch). Schema is pre-deploy in D1; there is
 * no DO leg, no sequential fallback, and no in-memory twin —
 * an unbound AGENT_DB fails closed.
 *
 * This module is SERVER-ONLY in effect (it wires the D1 stores);
 * client-reachable modules must import port TYPES only.
 */
import {
  D1ChallengerStore,
  D1ReselectionStore,
  D1StrategyPolicyStore,
  D1StrategyWeightsStore,
} from "../supra/suprares/adapters";
import { D1ChallengerPromotion } from "../supra/suprares/core/challengerPromotionD1";
// Direct file, not the core barrel: the barrel also re-exports the
// screener service/doors, whose import graph cycles back here
// (verified: optionsProviderContext undefined at load).
import { D1AdaptationAuditStore } from "@supra/lin";
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  createSettingsD1,
  createSettingsD1Db,
  type AsyncSettingsPort,
} from "./d1RetentionAdapters";

/** Host env carrying the D1 binding for the whole cluster. */
export interface StrategyClusterEnv {
  AGENT_DB?: D1Database;
}

/** The bound AGENT_DB, or a fail-closed throw — never a DO fallback. */
export function requireAgentDb(
  env: StrategyClusterEnv | null | undefined,
  capability: string,
): D1Database {
  if (!env?.AGENT_DB) {
    throw new BusinessError("FAILURE_COMMERCIAL_STORE_UNAVAILABLE", {
      binding: "AGENT_DB",
      capability,
      issue: 7530,
    });
  }
  return env.AGENT_DB;
}

export interface D1StrategyClusterPorts {
  challengers: D1ChallengerStore;
  weights: D1StrategyWeightsStore;
  policy: D1StrategyPolicyStore;
  reselection: D1ReselectionStore;
  adaptationAudit: D1AdaptationAuditStore;
  promotion: D1ChallengerPromotion;
  settings: AsyncSettingsPort;
}

/** Compose the family's D1 ports; unbound AGENT_DB fails closed. */
export function createD1StrategyClusterPorts(
  env: StrategyClusterEnv | null | undefined,
): D1StrategyClusterPorts {
  const db = requireAgentDb(env, "strategy-cluster");
  return {
    challengers: new D1ChallengerStore(db),
    weights: new D1StrategyWeightsStore(db),
    policy: new D1StrategyPolicyStore(db),
    reselection: new D1ReselectionStore(db),
    adaptationAudit: new D1AdaptationAuditStore(db),
    promotion: new D1ChallengerPromotion(db),
    settings: createSettingsD1(createSettingsD1Db(db)),
  };
}

/** #7530 DO-exit: async D1 adaptation-audit root (AGENT_DB). */
export function createD1AdaptationAuditPort(db: D1Database): D1AdaptationAuditStore {
  return new D1AdaptationAuditStore(db);
}
