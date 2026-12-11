/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSet composition
 * root. One responsibility: composing the SupraSet services from a
 * bound environment (AGENT_DB). Callers get null when the store is
 * unbound and answer 503 with a named reason — never a TypeError,
 * never a silent fallback to the DO store.
 */
import { createResearchStorePortsFromD1 } from "../../../data/createResearchStoreD1Ports";
import { createStockCopilotActivityD1Db } from "../../../data/d1StockCopilotActivityAdapter";
import type { AsyncSettingsPort } from "../../../data/d1RetentionAdapters";
import {
  getReportConfirmationTtlMsD1,
  setReportConfirmationTtlMsD1,
} from "./settings/confirmationTtl";
import {
  getReportDispatchHitlD1,
  setReportDispatchHitlD1,
} from "./settings/hitl";
import {
  readLoginSetting,
  resolveSupraSetSettings,
  writeLoginSetting,
  writeManagedSetting,
} from "./settings/settingsPort";
import {
  readResearchConfigD1,
  writeResearchConfigD1,
} from "../core/researchConfig/researchConfigDoor";
import { handleSettingsChangeNotification } from "../core/webhook/settingsWebhook";
import type { ResearchConfig } from "../../../services/researchConfig";
import type { Env } from "../../../types";
import type { SettingsChangeNotification } from "../config/notificationSchemas";

export type EnvWithAgentDb = Env;

export interface SupraSetServices {
  /** The global D1 settings port. */
  settings: AsyncSettingsPort;
  /** Write one global key (refuses the kill-switch key). */
  writeManagedSetting(key: string, value: string): Promise<void>;
  /** Read one login-scoped key (fail-soft null). */
  readLoginSetting(login: string, key: string): Promise<string | null>;
  /** Write one login-scoped key (refuses the kill-switch key). */
  writeLoginSetting(
    login: string,
    key: string,
    value: string,
  ): Promise<void>;
  /** Report-dispatch HITL flag (default ON). */
  getReportDispatchHitl(): Promise<boolean>;
  setReportDispatchHitl(enabled: boolean): Promise<void>;
  /** Report-confirmation TTL in ms (default 24h). */
  getReportConfirmationTtlMs(): Promise<number>;
  setReportConfirmationTtlMs(ttlMs: number): Promise<void>;
  /** Research config read/write over D1. */
  readResearchConfig(): Promise<ResearchConfig>;
  writeResearchConfig(
    patch: Partial<ResearchConfig>,
  ): Promise<{ config: ResearchConfig; errors: string[] }>;
  /** React to a settings-change notification for one login. */
  handleSettingsChange(
    notification: SettingsChangeNotification,
  ): Promise<void>;
}

/** Compose the SupraSet services, or null when AGENT_DB is unbound. */
export function resolveSupraSet(
  env: EnvWithAgentDb,
): SupraSetServices | null {
  const settings = resolveSupraSetSettings(env);
  if (!settings || !env.AGENT_DB) return null;
  const activityDb = createStockCopilotActivityD1Db(env.AGENT_DB as D1Database);
  return {
    settings,
    writeManagedSetting: (key, value) =>
      writeManagedSetting(settings, key, value),
    readLoginSetting: (login, key) => readLoginSetting(settings, login, key),
    writeLoginSetting: (login, key, value) =>
      writeLoginSetting(settings, login, key, value),
    getReportDispatchHitl: () => getReportDispatchHitlD1(settings),
    setReportDispatchHitl: (enabled) =>
      setReportDispatchHitlD1(settings, enabled),
    getReportConfirmationTtlMs: () => getReportConfirmationTtlMsD1(settings),
    setReportConfirmationTtlMs: (ttlMs) =>
      setReportConfirmationTtlMsD1(settings, ttlMs),
    readResearchConfig: () => readResearchConfigD1(env),
    writeResearchConfig: (patch) => writeResearchConfigD1(env, patch),
    handleSettingsChange: (notification) =>
      handleSettingsChangeNotification(
        {
          env,
          login: notification.login,
          settings,
          activityDb,
        },
        notification,
      ),
  };
}

/** The research D1 ports (null when AGENT_DB is unbound). */
export function resolveSupraSetResearchPorts(env: EnvWithAgentDb) {
  return createResearchStorePortsFromD1(env);
}
