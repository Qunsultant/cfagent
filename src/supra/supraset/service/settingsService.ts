/**
 * #7577 (Thin Orchestrator slice 3, #7456) — SupraSet composition
 * root. One responsibility: composing the SupraSet services from a
 * bound environment (AGENT_DB). Callers get null when the store is
 * unbound and answer 503 with a named reason — never a TypeError,
 * never a silent fallback to the DO store.
 */
import { createResearchStorePortsFromD1 } from "../../../data/createResearchStoreD1Ports";
import { createStockCopilotActivityD1Db } from "../../../data/d1StockCopilotActivityAdapter";
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import {
  resolveAgentDbBinding,
  type AsyncSettingsPort,
} from "../../../data/d1RetentionAdapters";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import {
  getReportConfirmationTtlMsD1,
  setReportConfirmationTtlMsD1,
} from "../core/settings/confirmationTtl";
import {
  getReportDispatchHitlD1,
  setReportDispatchHitlD1,
} from "../core/settings/hitl";
import {
  readLoginSetting,
  resolveSupraSetSettings,
  writeLoginSetting,
  writeManagedSetting,
} from "../core/settings/settingsPort";
import {
  readResearchConfigD1,
  writeResearchConfigD1,
} from "../core/researchConfig/researchConfigDoor";
import { handleSettingsChangeNotification } from "../core/webhook/settingsWebhook";
import type { ResearchConfig } from "../../../services/researchConfig";
import type { Env } from "../../../types";
import type {
  SettingsChangeNotification,
} from "../config/notificationSchemas";
import type { SettingsChangeNotifier } from "@supra/pub";

export type EnvWithAgentDb = Env;

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraset/settingsService",
});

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
    audit?: (
      type: string,
      agent: "orchestrator",
      payload: Record<string, unknown>,
    ) => void,
  ): Promise<void>;
}

/** Compose the SupraSet services, or null when AGENT_DB is unbound. */
export function resolveSupraSet(
  env: EnvWithAgentDb,
): SupraSetServices | null {
  const settings = resolveSupraSetSettings(env);
  const agentDb = resolveAgentDbBinding(env);
  if (!settings || !agentDb) return null;
  const activityDb = createStockCopilotActivityD1Db(agentDb);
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
    handleSettingsChange: (notification, audit) =>
      handleSettingsChangeNotification(
        {
          env,
          login: notification.login,
          settings,
          activityDb,
          audit,
        },
        notification,
      ),
  };
}

/**
 * #7577 (f) — the direct-call settings-change notifier. Replaces the
 * webhook-channel delivery (#3471): after a selection write commits,
 * the host calls the SupraSet subscriber in-process instead of POSTing
 * to the login's Orchestrator DO stub. No secret, no namespace, no
 * timeout — there is no network hop to bound, so #6547's bound has
 * nothing to resolve (its resolver is retired with the channel).
 *
 * Best-effort by contract, like the delivery it replaces: the
 * subscriber never throws for payload/identity/resolution problems;
 * an unbound store or a D1 transport failure is caught, logged, and
 * dropped — the write stands, and #3473's observe floor bounds the
 * copilot's staleness. Deferred through the host's waitUntil when
 * one is provided (the DO entry point's, so the subscriber runs
 * after the write's own request completes rather than contending
 * with it). Never throws, never rejects into the host.
 */
export function createDirectSettingsChangeNotifier(
  env: EnvWithAgentDb,
  opts?: {
    audit?: (
      type: string,
      agent: "orchestrator",
      payload: Record<string, unknown>,
    ) => void;
    waitUntil?: (promise: Promise<unknown>) => void;
  },
): SettingsChangeNotifier {
  return (change) => {
    const work = (async () => {
      const services = resolveSupraSet(env);
      if (!services) {
        structuredLog.warn(
          "settingsChangeNotifier.store_unavailable",
          {
            message:
              `[SupraSet] settings change for "${change.login}" dropped: ` +
              "AGENT_DB is unbound, so the subscriber has no store — " +
              "the write stands; the observe floor bounds the copilot's staleness",
            login: change.login,
            kind: change.kind,
          },
        );
        return;
      }
      await services.handleSettingsChange(change, opts?.audit);
    })().catch((err) => {
      // The subscriber never throws for payload/identity/resolution
      // problems; this guard keeps a D1 transport failure (or a
      // future regression) from reaching a write path.
      structuredLog.warn("settingsChangeNotifier.delivery_failed", {
        message:
          "[SupraSet] settings-change subscriber failed; the write stands",
        login: change.login,
        kind: change.kind,
        error: err instanceof Error ? err.message : String(err),
      });
    });
    if (opts?.waitUntil) {
      try {
        opts.waitUntil(work);
        return;
      } catch {
        // A host whose waitUntil rejects the promise falls through
        // to the floating work — still best-effort, still logged.
      }
    }
    void work;
  };
}

/** The research D1 ports (null when AGENT_DB is unbound). */
export function resolveSupraSetResearchPorts(env: EnvWithAgentDb) {
  return createResearchStorePortsFromD1(env);
}

/**
 * #7577 — acting-login settings door. The deterministic logic (store
 * resolution, login scoping, fail-closed writes) lives here in the
 * SupraSet service; an agent/host supplies only its acting login and
 * delegates. Read is fail-soft null (absent key semantics); write
 * throws when the store is unbound or no login resolves — a settings
 * write that silently drops is worse than a 500.
 */
export async function readActingLoginSetting(
  env: EnvWithAgentDb,
  resolveLogin: () => Promise<string | undefined>,
  key: string,
  login?: string,
): Promise<string | null> {
  const services = resolveSupraSet(env);
  if (!services) return null;
  const owner = login ?? (await resolveLogin().catch(() => undefined));
  if (!owner) return null;
  return services.readLoginSetting(owner, key);
}

export async function writeActingLoginSetting(
  env: EnvWithAgentDb,
  resolveLogin: () => Promise<string | undefined>,
  key: string,
  value: string,
  login?: string,
): Promise<void> {
  const services = resolveSupraSet(env);
  if (!services) {
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", { key });
  }
  const owner = login ?? (await resolveLogin().catch(() => undefined));
  if (!owner) {
    throw new BusinessError("FAILURE_SETTINGS_LOGIN_UNRESOLVED", { key });
  }
  await services.writeLoginSetting(owner, key, value);
}
