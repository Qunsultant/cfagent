/**
 * Issue #8481 — Orchestrator A2A Worker executor.
 *
 * The five orchestrator-family A2A surfaces (orchestrator, search,
 * tasks, memory, nlq) dispatch here in the Worker instead of
 * resolving an OrchestratorAgent Durable Object instance. This is
 * the same composition OrchestratorAgent.handleA2A built, with the
 * DO-bound inputs replaced by their Worker/D1 equivalents:
 *
 * - sessionId is the shared orchestrator address
 *   (SHARED_ORCHESTRATOR_INSTANCE) — the one session identity the
 *   five surfaces shared on the DO, so MAS memory/transactions/
 *   reports state does not fragment per surface name.
 * - audit writes through the SupraLin audit door
 *   (recordSupraLinAudit, D1 mas_events), attributed to the
 *   configured service login as principal; fire-and-forget, a
 *   failed audit write never fails the dispatch.
 * - the agent-schedule capability is built by
 *   createOrchestratorAgentScheduleExecutorDeps over a lazy
 *   SupraTik Worker runtime (#8473): construction is lazy, so
 *   operations that never touch scheduling never build it; a
 *   schedule operation still fails closed at first use.
 * - NLQ runs planNLQ + executeNLQQueryAsync over a DatabaseORM on
 *   the D1 binding (resolveAgentDbBinding, fail-closed), with the
 *   same scheduling/stock-screen/social-brief ports the DO bound.
 *
 * Fail-closed identity: without a configured service login the
 * executor refuses (the edge in src/a2a/index.ts refuses first;
 * this guard keeps direct callers honest too). No new operation
 * implementations — dispatchOrchestratorA2A serves the operations,
 * exactly as it did behind the DO door.
 */
import {
  SHARED_ORCHESTRATOR_INSTANCE,
  getServiceUserLogin,
} from "@supra/sec/identity/serviceIdentity";
import { recordSupraLinAudit } from "@supra/lin";
import { createSocialBriefStoreFromEnv } from "@supra/pub";
import {
  AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
  createD1AgentScheduleLoopSettingsAdapter,
  createWorkerScheduledRuntime,
  makeRunScheduleCallback,
  makeScheduleAlarmsPort,
  type AgentScheduleLoopSettingsResolution,
} from "@supra/tik";
import type { Env } from "../types";
import { resolveAgentDbBinding } from "../data/d1RetentionAdapters";
import { agentDbBinding } from "../config/envBindings";
import { DatabaseORM } from "../orm";
import {
  dispatchOrchestratorA2A,
  orchestratorA2AOutcome,
  type OrchestratorA2AOutcome,
} from "../agents/orchestrator/a2aDispatch";
import { planNLQ, executeNLQQueryAsync } from "../agents/nlq";
import { createETradeService } from "../services/etrade";
import {
  nlqSocialBriefPort,
  nlqStockScreenPort,
  type NlqPortsDeps,
} from "../agents/orchestrator/nlqPorts";
import { nlqSchedulingPort, type ScheduledAgentScheduleStub } from "@supra/tik";
import type { ScheduledAgentScheduleCallbackStub } from "../supra/supratik/core/scheduleCallbackTypes";
import { createScreenerDoors } from "../supra/suprares/doors/screenerDoors";
import { createOrchestratorAgentScheduleExecutorDeps } from "../supra/supratik/core/agentScheduleExecutor";
import { executeAgentScheduleAction } from "../services/agentScheduleCapability";
import { resolveAgentConfigAsync } from "../services/agentConfigResolver";
import { resolveEffectiveScheduleFloor } from "../services/scheduleControls";

/** Per-login agentic-loop settings from D1 (#7481), Worker-side. */
async function getAgentScheduleLoopSettings(
  env: Env,
  login: string,
): Promise<AgentScheduleLoopSettingsResolution> {
  try {
    const adapter = createD1AgentScheduleLoopSettingsAdapter({
      d1: agentDbBinding(env),
    });
    const resolution = await resolveAgentConfigAsync(
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      { className: "ScheduledAgent" },
      {
        readSettingRawAsync: () => adapter.getRaw(login),
        env,
      },
    );
    return {
      settings: resolution.value as AgentScheduleLoopSettingsResolution["settings"],
      issues: resolution.issues,
    };
  } catch (error) {
    return {
      settings: null,
      issues: [
        `Unable to read owner-managed agentic-loop settings: ${
          error instanceof Error ? error.message : String(error)
        }`,
      ],
    };
  }
}

/**
 * Serve one orchestrator-family A2A dispatch in the Worker.
 * Returns the collected { text, data } outcome the edge wraps.
 */
export async function handleOrchestratorA2A(
  env: Env,
  body: unknown,
): Promise<OrchestratorA2AOutcome> {
  const serviceLogin = getServiceUserLogin(env);
  if (!serviceLogin) {
    // Fail closed: runs and reads are attributed to the service
    // identity; without one there is no honest principal.
    return {
      text: "Agent is not configured: orchestrator",
      data: {
        ok: false,
        code: "internal_error",
        correlationId: crypto.randomUUID(),
        error: "Agent is not configured: orchestrator",
      },
    };
  }
  const sessionId = SHARED_ORCHESTRATOR_INSTANCE;
  const audit = (type: string, agent: string, payload: Record<string, unknown>): void => {
    void recordSupraLinAudit(
      env,
      { sessionId, principalId: serviceLogin },
      type,
      agent,
      payload,
    ).catch(() => undefined);
  };

  // Lazy SupraTik Worker runtime (#8473): constructed on first
  // schedule use only, never for operations that never touch
  // scheduling. One runtime per dispatch; durable state is D1.
  let runtime: ReturnType<typeof createWorkerScheduledRuntime> | undefined;
  const lazyStub = <T>(): T => (runtime ??= createWorkerScheduledRuntime(env)) as unknown as T;
  const scheduleStub = () => lazyStub<ScheduledAgentScheduleStub>();
  const callbacksStub = () => lazyStub<ScheduledAgentScheduleCallbackStub>();

  const nlqPortsContext = (): NlqPortsDeps => {
    const schedule = scheduleStub();
    return {
      schedule: (when, callback, payload, options) =>
        schedule.schedule(when, callback, payload, options),
      scheduleEvery: (intervalSeconds, callback, payload) =>
        schedule.scheduleEvery(intervalSeconds, callback, payload),
      cancelSchedule: (id) => schedule.cancelSchedule(id),
      listSchedules: () => schedule.listSchedules(),
      getSocialBriefStore: () => createSocialBriefStoreFromEnv(env),
      getScreenerDoors: (userLogin?: string) => createScreenerDoors(env as never, { userLogin }),
      env,
    };
  };

  // Built lazily on first schedule/NLQ use: construction reads the
  // D1 schedule store (fail-closed when AGENT_DB is unbound), and
  // operations that never touch scheduling must not fail with it.
  let agentScheduleCapabilityPromise:
    ReturnType<typeof createOrchestratorAgentScheduleExecutorDeps> | undefined;
  const agentScheduleCapability = () =>
    (agentScheduleCapabilityPromise ??= createOrchestratorAgentScheduleExecutorDeps({
      env,
      audit: (type, payload) => audit(type, "orchestrator", payload),
      schedulingPort: nlqSchedulingPort(undefined, undefined, nlqPortsContext()),
      alarms: makeScheduleAlarmsPort(scheduleStub(), {
        resolveFloor: async () => (await resolveEffectiveScheduleFloor(env)).seconds,
      }),
      runCallback: makeRunScheduleCallback(callbacksStub()),
      resolveAgentScheduleLoopSettings: async (login) =>
        (await getAgentScheduleLoopSettings(env, login)).settings,
    }));

  const data = await dispatchOrchestratorA2A(env, body, {
    sessionId,
    audit,
    agentScheduleExecute: async (request) =>
      executeAgentScheduleAction(await agentScheduleCapability(), request),
    nlqExecute: async (query: string) => {
      const plan = await planNLQ(env, query);
      return executeNLQQueryAsync(
        new DatabaseORM(resolveAgentDbBinding(env)),
        sessionId,
        plan,
        env,
        undefined,
        undefined,
        {
          schedulingPort: nlqSchedulingPort(undefined, undefined, nlqPortsContext()),
          agentScheduleCapability: await agentScheduleCapability(),
          stockScreenPort: nlqStockScreenPort(undefined, undefined, nlqPortsContext()),
          socialBriefPort: nlqSocialBriefPort(undefined, undefined, nlqPortsContext()) ?? undefined,
          etradeServiceFactory: createETradeService,
        },
      );
    },
  });
  return orchestratorA2AOutcome(data);
}
