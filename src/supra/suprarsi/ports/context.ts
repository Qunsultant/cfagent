/**
 * SupraRSI door execution context (#7793).
 *
 * The capability-owned replacement for the slice of the deprecated
 * command-registry McpToolContext these operations actually consume.
 * The v2 API route and the MCP registration both build this from the
 * verified caller (never from tool arguments): sessionId/actingLogin
 * carry the caller login, audit writes through the structured-logging
 * seam. orm/researchDispatch/scoped mode carriers are host-injected
 * seams: unset at the v2 doors, where the services resolve from env
 * (their orm parameters are optional) and research dispatch resolves
 * through the ORCHESTRATOR_AGENT binding or refuses by name.
 */
import type { Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import type { EtradeScopedModes } from "../../../config/etradeModes";
import type { GoalChainScopedModes } from "../../../config/goalChainModes";
import type { ResearchDispatchTarget } from "../../../workflows/researchScreenEngine";

export interface SupraRsiDoorContext {
  env: Env;
  orm?: DatabaseORM;
  sessionId: string;
  audit: (type: string, agent: string, payload: Record<string, unknown>) => void;
  actingLogin?: () => string | undefined;
  scopedEtradeModes?: EtradeScopedModes;
  scopedGoalChainModes?: GoalChainScopedModes;
  researchDispatch?: ResearchDispatchTarget;
}

/** Verified caller identity threaded into every SupraRSI door. */
export interface SupraRsiDoorCaller {
  userLogin: string;
}
