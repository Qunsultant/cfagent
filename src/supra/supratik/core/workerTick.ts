/**
 * SupraTik core — the Worker-cron tick riders, direct (#7734).
 *
 * The Worker tick (`runTickEntryPoint`, src/services/
 * consolidatedCronEntries.ts) used to POST all five riders to the
 * shared Orchestrator stub. This factory builds the SAME direct
 * fetch door the alarm tick already uses (`createDirectTickFetch`,
 * core/tick.ts — no second dispatch list, no re-implementation)
 * from Worker-available legs, so reflection, adaptation,
 * reports-index-backfill, the lifecycle digest, and the outcome
 * recorder run in process on the Worker. Only corpus-sync falls
 * through to `legacyFetch` (the Orchestrator stub), named residue:
 * corpus-sync meta lives in Orchestrator storage with no D1 home
 * yet (blocker in core/orchestratorExecution.ts).
 *
 * Residue named plainly: the reflection handler's ORM leg has no
 * Worker home yet — `runReflection` is synchronous over DO
 * SqlStorage (mas_learnings + strategy reviews), and the D1
 * learnings adapter (SupraKno) is async, so no honest Worker ORM
 * exists to hand it today. The leg therefore resolves to
 * undefined (the Worker broker-route precedent,
 * src/server/routes/tradingBrokerApi.ts): the weekly guard's
 * non-Sunday skip runs clean in process, and a Sunday run's
 * store sections fail counted in the run result (never silent,
 * never fabricated) until reflection gets an async D1 port.
 * The schedule/cancel legs likewise refuse by name: there is no
 * SDK scheduler in the Worker (SupraTik D1 schedules are the
 * home), and the reflection handler never calls them.
 */
import type { Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import { agentDbBinding } from "../../../config/envBindings";
import { readScheduleSetting, writeScheduleSetting } from "../../../data/d1ScheduleSettings";
import { researchAgentForLogin } from "./research";
import { createScreenerDoors } from "../../suprares/doors/screenerDoors";
import { persistScreenerReportCanonicalFromEnv } from "@supra/pub/research";
import {
  AUTOPILOT_STATE_KEY,
  getAutopilotState,
  incrementAutopilotOrdersToday,
} from "../../../services/autopilotPolicy";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { postScheduleAuditEventDirect } from "./audit";
import { createDirectTickFetch, type TickFetch } from "./tick";

/**
 * Build the Worker tick's rider fetch. `legacyFetch` is the
 * Orchestrator stub fetch, superseded by createDirectTickFetch — the named fallthrough for
 * adaptation and corpus-sync only.
 */
export function createWorkerTickFetch(
  env: Env,
  userLogin: string,
  legacyFetch: (request: Request) => Promise<unknown>,
): TickFetch {
  const audit = (
    type: string,
    agent: string,
    payload: Record<string, unknown>,
  ): void => {
    // Best-effort D1 audit write (core/audit.ts); the writing
    // boundary's own key is the service identity this tick runs as.
    void postScheduleAuditEventDirect(
      { env, sessionKey: () => userLogin },
      { type, agent, payload },
    );
  };
  const autopilotDeps = { env, audit };
  return createDirectTickFetch({
    env,
    userLogin,
    // No Worker ORM home yet (see header): undefined, never a stub
    // store pretending to hold the reflection tables.
    getOrm: () => undefined as unknown as DatabaseORM,
    readSettingRaw: async (key) => {
      try {
        const db = agentDbBinding(env);
        return db ? await readScheduleSetting(db, key) : null;
      } catch {
        return null;
      }
    },
    audit,
    getResearchAgent: (login) =>
      researchAgentForLogin(
        (env as { RESEARCH_AGENT?: unknown }).RESEARCH_AGENT,
        login,
      ),
    writeSetting: async (key, value) => {
      const db = agentDbBinding(env);
      if (db) await writeScheduleSetting(db, key, value);
    },
    getScreenerDoors: (login) =>
      createScreenerDoors(env as never, { userLogin: login ?? userLogin }),
    persistScreenerReportCanonical: (result) =>
      persistScreenerReportCanonicalFromEnv(env, result),
    getAutopilotState: () =>
      getAutopilotState(undefined, undefined, autopilotDeps, AUTOPILOT_STATE_KEY),
    incrementAutopilotOrdersToday: () =>
      incrementAutopilotOrdersToday(
        undefined,
        undefined,
        autopilotDeps,
        AUTOPILOT_STATE_KEY,
      ),
    schedule: async () => {
      throw new BusinessError("FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE", {
        detail:
          "Worker tick host has no SDK scheduler leg (#7734): scheduling lives in SupraTik D1 schedules; the reflection handler never calls this leg.",
      });
    },
    cancelSchedule: async () => {
      throw new BusinessError("FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE", {
        detail:
          "Worker tick host has no SDK scheduler leg (#7734): scheduling lives in SupraTik D1 schedules; the reflection handler never calls this leg.",
      });
    },
    legacyFetch,
  });
}
