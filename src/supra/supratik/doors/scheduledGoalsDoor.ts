/**
 * SupraTik doors — scheduled-goal mesh door (#8306 move slice D).
 *
 * Extracted verbatim from src/agents/orchestrator/meshDoors.ts:
 * list/inspect the goal catalogue and trigger one goal. The
 * non-SupraTik meshDoors families stay in meshDoors for CBO
 * #8193 (6c-1+); no command/interaction layer is added here
 * (CPO #7793) — consumers import these doors via @supra/tik.
 *
 * Goal-store reconciliation gap (named in #8306, not swapped):
 * this door and the goal service read/write unified_schedules
 * kind='goal', while the api_tik_goal_* executor uses the
 * separate tikGoal store. Reconciling them is its own build.
 */
import type { ScheduledGoal, ScheduleTick } from "../../../schedule";
import type { Env } from "../../../types";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import { createGoalScheduleService } from "../core/goalScheduleService";

interface ScheduledAgentGoalDoorStub {
  triggerGoal(id: string, env?: unknown, actor?: string | null): Promise<ScheduleTick>;
}

function scheduledAgentGoalDoorStub(env: Env): ScheduledAgentGoalDoorStub {
  const { SCHEDULED_AGENT: namespace } = env;
  if (!namespace) {
    throw new MeshDoorError(
      "door_unavailable",
      "ScheduledAgent door is unavailable: its Durable Object binding is not configured in this deployment.",
    );
  }
  return namespace.get(
    namespace.idFromName("default"),
  ) as unknown as ScheduledAgentGoalDoorStub;
}

// ---------------------------------------------------------------------------
// ScheduledAgent door — list/inspect the goal catalogue, trigger one
// ---------------------------------------------------------------------------

export interface ScheduledGoalsDoorResult {
  goals: ScheduledGoal[];
}

/**
 * List the scheduled-goal catalogue, or inspect one goal when
 * goalId is given. The catalogue is the shared operator catalogue
 * the session-gated /api/schedule/* routes already expose to any
 * signed-in user (ScheduledGoal carries no owner field); the door
 * mirrors that authority for an identified chat user. An unknown
 * goalId is an honest goal_not_found error, never an empty success.
 */
export async function listScheduledGoalsViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  goalId?: string,
): Promise<ScheduledGoalsDoorResult> {
  requireActingLogin(actingLogin);
  // Issue #6935 slice 5 — the catalogue is read from D1 through the
  // Worker-side goal service, not the ScheduledAgent door: the
  // catalogue already lives in `unified_schedules` (`kind='goal'`
  // rows). A missing AGENT_DB binding fails honestly
  // (door_unavailable), never a fabricated result.
  const { AGENT_DB: agentDb } = env;
  if (!agentDb) {
    throw new MeshDoorError(
      "door_unavailable",
      "Scheduled-goal list is unavailable: AGENT_DB is not bound on this deployment.",
    );
  }
  const goals = await createGoalScheduleService({ env }).listGoals();
  if (goalId === undefined) return { goals };
  const goal = goals.find((g) => g.id === goalId);
  if (!goal) {
    throw new MeshDoorError(
      "goal_not_found",
      `No scheduled goal with id "${goalId}" exists in the catalogue.`,
    );
  }
  return { goals: [goal] };
}

export interface ScheduledGoalTriggerDoorResult {
  goalId: string;
  tick: ScheduleTick;
}

/**
 * Trigger one goal now. The returned tick is ScheduledAgent's own
 * outcome, verbatim: a budget-denied or skipped firing surfaces in
 * tick.errors / jobsSkipped — the door never converts it into a
 * success shape.
 */
export async function triggerScheduledGoalViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  goalId: string,
): Promise<ScheduledGoalTriggerDoorResult> {
  requireActingLogin(actingLogin);
  const door = scheduledAgentGoalDoorStub(env);
  // Issue #3121 S3 (#3312) — the mesh door is a third entry path
  // into the DO mutation methods, so it threads the identified chat
  // user as the lifecycle-audit actor (the DO funnel emits
  // `schedule.goal.triggered` with it when the goal fires).
  const tick = await door.triggerGoal(goalId, undefined, actingLogin);
  return { goalId, tick };
}
