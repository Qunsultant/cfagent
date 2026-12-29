/**
 * Issue #8483 — Worker composition for the voice / options
 * channel surfaces (OrchestratorAgent DO exit). Voice/options
 * only: the NLQ webhook leg is not preserved here — NLQ is
 * deprecated/archived (#8523), superseded by Copilot+MCP through
 * the Hono gateway (MCP protocol only), and the webhook's DO exit
 * rides the chat
 * terminus leg (#8480), sequenced before this slice files.
 *
 * The channel handlers themselves are already host-agnostic route
 * modules (handleTradingIntegrationsRoutes, handleEtradeOptionsRoutes);
 * what kept them on the per-login
 * OrchestratorAgent DO was the deps composition only the class
 * supplied: getOrm, the channel scheduling/stock-screen ports, the
 * per-login settings reader, screener doors, and the screener
 * follow-up bridge. This module composes exactly those deps
 * Worker-side, from the same D1 homes the Slack ingress slice
 * (#8479) proved:
 *
 * - getOrm: DatabaseORM over the D1 AGENT_DB binding
 *   (resolveAgentDbBinding) — the Slack slice's slackWorkerOrm shape.
 * - Channel ports: nlqSchedulingPort (@supra/tik barrel, #7406) /
 *   copilotStockScreenPort (src/supra/supravia/core/copilotPorts.ts) — the
 *   voice/options handlers' existing port contract — over
 *   CopilotPortsDeps whose schedule legs are the D1 worker schedules
 *   context (workerSchedulesContext.ts — SupraTik D1 alarms, no
 *   ScheduledAgent hop) and whose screener doors are
 *   createScreenerDoors(env, { userLogin }).
 * - readSettingRaw: per-login SupraSet D1 reader
 *   (resolveSupraSetSettings + readLoginSetting), the Worker form of
 *   the class's readSettingRawD1.
 * - followups: scheduleScreenerFollowups over the SupraTik Worker
 *   host's async-jobs context (#8473), with the follow-up
 *   report/delivery ports the host leaves unwired supplied here
 *   from createScreenerDoors + createFollowupDeliveryPort, and the
 *   session identity pinned to the caller's login (the per-login
 *   instance identity the DO composition recorded under).
 *
 * No agentCtx is supplied anywhere: the options handlers'
 * agentCtx.storage branches resolve their D1 homes in the handlers
 * (D1 artifact store for stage checkpoints; outcome-only capture
 * where the blob handle is absent — the documented #1661 contract).
 */
import { createSocialBriefStoreFromEnv } from "@supra/pub";
import { BusinessError } from "../../outcomes/outcomeAspects";
import { createFollowupDeliveryPort, type ScreenerRunOutcome } from "@supra/pub/delivery";
import { readLoginSetting, resolveSupraSetSettings } from "@supra/set";
import {
  copilotStockScreenPort,
  type CopilotPortsDeps,
} from "../../supra/supravia/core/copilotPorts";
// #7406 slice B: the scheduling port lives in SupraTik ports behind
// the @supra/tik Facade barrel (the orchestrator caller precedent).
import { nlqSchedulingPort } from "@supra/tik";
import type {
  NLQSchedulingPort,
  NLQStockScreenPort,
} from "../../agents/nlq";
import { resolveAgentDbBinding } from "../../data/d1RetentionAdapters";
import { DatabaseORM } from "../../orm";
import { createScreenerDoors } from "../../supra/suprares/doors/screenerDoors";
import type { Env, VoiceTradingTurnRequest, VoiceTradingTurnResponse } from "../../types";
import type { TradingMode } from "../../config/modeSwitch";
import { createWorkerSchedulesRouteContext } from "./workerSchedulesContext";
import { createWorkerAuditFn } from "./workerApiDispatch";
import {
  handleTradingIntegrationsRoutes,
  type TradingIntegrationsRouteDeps,
} from "./handlers/tradingIntegrations";
import type { EtradeOptionsRouteDeps } from "./handlers/etradeOptions";

/** D1 ORM for Worker channel mounts (the #8479 Slack shape). */
export function workerChannelOrm(env: Env): DatabaseORM {
  return new DatabaseORM(resolveAgentDbBinding(env));
}

/**
 * Per-login SupraSet settings reader (Worker form of the class's
 * readSettingRawD1): stored layer from D1 mas_settings under the
 * caller's login; unbound AGENT_DB resolves null so env > code
 * default still applies, exactly as a host omitting the reader.
 */
export function workerReadSettingRaw(
  env: Env,
  userLogin: string,
): (key: string) => Promise<string | null> {
  const settings = resolveSupraSetSettings(env);
  return async (key: string) =>
    settings ? readLoginSetting(settings, userLogin, key) : null;
}

/**
 * The channel-ports deps composition Worker-side: schedule legs from the
 * D1 worker schedules context, screener doors from
 * createScreenerDoors, social brief store from env. This replaces
 * the class-bound nlqPortsContext() (which armed through the
 * ScheduledAgent schedule shim) for Worker mounts.
 */
export function workerChannelPortsDeps(env: Env, userLogin: string): CopilotPortsDeps {
  const schedules = createWorkerSchedulesRouteContext({
    env,
    userLogin,
    audit: createWorkerAuditFn(env, userLogin),
  });
  return {
    schedule: (when, callback, payload, options) =>
      schedules.schedule(when, callback, payload, options),
    scheduleEvery: (intervalSeconds, callback, payload) =>
      schedules.scheduleEvery(intervalSeconds, callback, payload),
    cancelSchedule: (id) => schedules.cancelSchedule(id),
    listSchedules: () => schedules.listSchedules(),
    getScreenerDoors: (login?: string) =>
      createScreenerDoors(env as never, { userLogin: login ?? userLogin }),
    getSocialBriefStore: () => createSocialBriefStoreFromEnv(env),
    env,
  };
}

export function workerChannelSchedulingPort(env: Env, userLogin: string): NLQSchedulingPort {
  return nlqSchedulingPort(undefined, undefined, workerChannelPortsDeps(env, userLogin));
}

export function workerChannelStockScreenPort(env: Env, userLogin: string): NLQStockScreenPort {
  return copilotStockScreenPort(undefined, undefined, workerChannelPortsDeps(env, userLogin));
}


/** Deps for the voice turn/greeting Worker mount. */
export function workerTradingIntegrationsDeps(
  env: Env,
  userLogin: string,
): TradingIntegrationsRouteDeps {
  return {
    env,
    getOrm: () => workerChannelOrm(env),
    audit: createWorkerAuditFn(env, userLogin),
    nlqSchedulingPort: () => workerChannelSchedulingPort(env, userLogin),
    readSettingRaw: workerReadSettingRaw(env, userLogin),
  };
}

/**
 * The voice WebSocket per-turn forwarder, Worker-served: each turn
 * runs the shared voice desk handler in this isolate over D1 deps
 * instead of forwarding to the session user's OrchestratorAgent DO
 * (the retired createOrchestratorVoiceTurnForwarder). Identity is
 * the worker-verified session login the caller passes in — never
 * caller-asserted input. A non-OK desk response throws, so a broken
 * voice path fails loud instead of falling back to an ORM-less
 * local turn (the #781 contract).
 */
export function createWorkerVoiceTurnForwarder(
  env: Env,
  userLogin: string,
): (request: VoiceTradingTurnRequest) => Promise<VoiceTradingTurnResponse> {
  return async (request: VoiceTradingTurnRequest): Promise<VoiceTradingTurnResponse> => {
    const targetUrl = new URL("/trading/voice/turn", "https://agent.internal");
    const forwardReq = new Request(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-login": userLogin,
      },
      body: JSON.stringify({
        transcript: request.transcript ?? request.rawTranscript ?? "",
        // Issue #3720: the copilot-context carrier rides the turn,
        // so the desk route resolves the voice activation.
        // Broker facts are never forwarded — resolved server-side.
        ...(request.sourceTab ? { sourceTab: request.sourceTab } : {}),
      }),
    });
    const response =
      (await handleTradingIntegrationsRoutes(
        undefined,
        undefined,
        workerTradingIntegrationsDeps(env, userLogin),
        forwardReq,
        targetUrl,
        "/trading/voice/turn",
        userLogin,
      )) ?? Response.json({ error: "Voice turn handler unavailable" }, { status: 500 });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new BusinessError("FAILURE_CHANNEL_FULFIL_FAILED", {
        detail: `Voice desk rejected the turn (HTTP ${response.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`,
      });
    }
    return (await response.json()) as VoiceTradingTurnResponse;
  };
}

/**
 * The screener follow-up bridge Worker-side: scheduleScreenerFollowups
 * over the SupraTik Worker host async-jobs context, with the
 * follow-up report/delivery ports supplied from createScreenerDoors
 * (the host context leaves them fail-closed; the orchestrator
 * composition supplied them from its own doors). Session identity
 * is the caller's login, as the per-login instance recorded.
 */
export async function workerScheduleScreenerFollowups(
  env: Env,
  userLogin: string,
  outcome: ScreenerRunOutcome,
  chainReport?: boolean,
): Promise<void> {
  // Dynamic imports: the SupraTik worker host cycles through
  // SupraTik doors/nlq -> SupraPub adapters -> channel handlers
  // (the slackSchedulingPort precedent); the follow-up bridge is
  // a failure-path leg, never ingress construction.
  const [{ createWorkerScheduledRuntime }, { scheduleScreenerFollowups }] =
    await Promise.all([
      import("../../supra/supratik/adapters/workerHost"),
      import("../../supra/supraflo/core/asyncJobs"),
    ]);
  const base = createWorkerScheduledRuntime(env).asyncJobsContext();
  const getScreenerDoors = (login?: string) =>
    createScreenerDoors(env as never, { userLogin: login ?? userLogin });
  await scheduleScreenerFollowups(
    undefined,
    undefined,
    {
      ...base,
      sessionKey: () => userLogin,
      audit: createWorkerAuditFn(env, userLogin),
      getOrm: () => workerChannelOrm(env),
      readSettingRaw: workerReadSettingRaw(env, userLogin),
      nlqSchedulingPort: () => workerChannelSchedulingPort(env, userLogin),
      copilotStockScreenPort: () => workerChannelStockScreenPort(env, userLogin),
      followupReportPort: () => ({
        getStockPdf: async (login: string, key: string) => {
          const pdf = await getScreenerDoors(login).getPdfByKey(key);
          return pdf ? { fileName: pdf.fileName } : null;
        },
        getOptionsPdf: async (login: string, key: string) => {
          const pdf = await getScreenerDoors(login).getOptionsPdfByKey(key);
          return pdf ? { fileName: pdf.fileName } : null;
        },
      }),
      followupDeliveryPort: () =>
        createFollowupDeliveryPort({
          env,
          getOrm: () => workerChannelOrm(env),
          getScreenerDoors,
        }),
    },
    outcome,
    userLogin,
    chainReport,
  );
}

/** Deps for the options blanket Worker mount. No agentCtx: the
 * handlers' storage branches resolve D1 homes (see module header). */
export function workerEtradeOptionsDeps(
  env: Env,
  userLogin: string,
  requestedEnv?: TradingMode,
): EtradeOptionsRouteDeps {
  return {
    env,
    getOrm: () => workerChannelOrm(env),
    requestedEnv,
    getScreenerDoors: (login?: string) =>
      createScreenerDoors(env as never, { userLogin: login ?? userLogin }),
    scheduleScreenerFollowups: (outcome, login) =>
      workerScheduleScreenerFollowups(env, login, outcome),
  };
}
