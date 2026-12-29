// superseded-by: src/supra/supratik/core/scheduleMaintenance.ts (one-home extraction #7614); zero callers, archived proof-based.
/**
 * Product schedule maintenance (#7406 split) — what stays with the
 * orchestrator: the screener execution context and its storage
 * keys, the strategy-scan cron alias, and broker binding.
 *
 * The generic maintenance lifecycle (legacy migration sweep,
 * unowned-baseline removal, unified-store adoption/record saving,
 * IV record ensure, blank-broker repair, strategy-scan arm/adopt)
 * lives in SupraTik behind its barrel Facade
 * (src/supra/supratik/core/scheduleMaintenance.ts, re-exported by
 * @supra/tik). This module delegates to it and supplies the
 * product variance through GoF Strategy:
 * `screenerBaselineBindingStrategy` resolves the tenant's broker
 * selection + validated account binding and builds the armed
 * payload; SupraTik's Template Method lifecycle decides when.
 *
 * Behaviour unchanged: stored callback strings, storage keys, log
 * events, audit types, and payload/record shapes are identical.
 */

import type { TradingMode } from "../../config/modeSwitch";
import type { Schedule } from "agents";
import type { Env } from "../../types";
import { defaultAccountTypeForCallback } from "../../config/accountBindings";
import { resolveValidatedExecutionAccountContext } from "../../services/accountBindings";
import { stampScheduleProvenance, systemProvenance } from "../../services/consolidatedScheduling";
import { getStrategyScanBaseline } from "@supra/tik/config";
import { STRATEGY_SCAN_BASELINE_ORIGIN } from "../../services/unifiedScheduleManagement";
import { buildSchedulePayload } from "../../trading";
import type { UniversalEnvContext } from "../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import {
  ensureStrategyScanSchedule as ensureStrategyScanScheduleCore,
  getStoredExecutionContext,
  repairBlankBrokerSchedules as repairBlankBrokerSchedulesCore,
  type BaselineBindingStrategy,
  type ScheduleMaintenanceDeps,
} from "@supra/tik";

export {
  ensureIvHistoryCollectionRecord,
  migrateLegacyScreenSchedules,
  removeUnownedBaselineSchedules,
  resolveScheduledLogin,
  type ScheduleMaintenanceDeps,
} from "@supra/tik";

/** The screener identity a scheduled run executes as (stored per DO). */
export type ScreenerExecutionContext = { userLogin: string; environment?: TradingMode };

/**
 * Issue #3121 (SupraTik phase 1, item 1) — the two storage keys the
 * maintenance functions address, so the one definition serves both
 * hosts: the orchestrator's context builder and ScheduledAgent's,
 * which stores and reads the same keys on its own storage now that
 * the schedules routes live there. Values unchanged.
 */
export const SCREENER_EXECUTION_CONTEXT_KEY = "screener:execution-context";
export const LEGACY_SCHEDULE_MIGRATION_KEY = "screener:legacy-baseline-migration:v3";

/**
 * Issue #275: the hourly full-catalog Strategy/Symbol Scanner run.
 * Minute :35 staggers it off the equity screens (commonly armed at
 * :05) and the :15/:22 system jobs, so the E*TRADE budget is not hit
 * by every job in the same minute.
 *
 * Issue #7420 — derived alias of the config value
 * (`src/supra/supratik/config/system-schedules.json`, strategy-scan-baseline entry),
 * kept so existing importers keep compiling. The config is the
 * source of truth; the "35 * * * *" fallback only covers a config
 * read failure, and the #7420 pin test asserts the two agree.
 */
export const STRATEGY_SCAN_CRON =
  getStrategyScanBaseline()?.cron ?? "35 * * * *";

/**
 * Issue #3121 (SupraTik phase 1, item 6) — the RPC surface the
 * orchestrator's deprecated maintenance shim calls on ScheduledAgent
 * (the item-2 stub pattern): the strategy-scan arm moved there with
 * the dispatch, so the old host forwards instead of arming.
 */
export interface ScheduledAgentMaintenanceStub {
  ensureStrategyScanSchedule(context: ScreenerExecutionContext): Promise<void>;
}

/**
 * GoF Strategy (concrete) — product broker binding for the
 * strategy-scan baseline. Resolves exactly as the pre-split arm
 * path did: tenant selection (resolveScreenSelection), tenant
 * data provider, then the validated execution account context
 * with the callback's class-default account type (#6301: the one
 * home, shared with the creation route and the fire-time guard).
 * A stamped payload is the record of truth (#5100 F3 of #5094).
 */
export const screenerBaselineBindingStrategy: BaselineBindingStrategy = {
  async bindingFor(env: Env, userLogin: string, callback: string) {
    const { resolveScreenSelection } = await import("../../services/providerConnections");
    const selection = await resolveScreenSelection({ env, userLogin });
    if (!selection.resolved) {
      return { ok: false, stage: "selection", error: selection.error };
    }
    const { resolveTenantProviders } = await import("../../services/tenantProviders");
    const tenantProviders = await resolveTenantProviders(env);
    const bindingRes = await resolveValidatedExecutionAccountContext(env, userLogin, {
      broker: selection.selection.brokerId,
      mode: selection.selection.mode,
      accountType: defaultAccountTypeForCallback(callback),
      scope: "schedule",
    });
    if (!bindingRes.ok) {
      return { ok: false, stage: "binding", code: bindingRes.code, error: bindingRes.error };
    }
    return {
      ok: true,
      tuple: {
        brokerId: selection.selection.brokerId,
        dataProviderId: tenantProviders.dataProviderId,
        mode: selection.selection.mode,
        accountType: bindingRes.context.accountType,
        accountId: bindingRes.context.accountId ?? undefined,
      },
    };
  },

  buildArmedPayload({ userLogin, environment, universe, tuple }) {
    // Consolidation C3 (#1277): the baseline arm builds its payload
    // through the one shared schedule builder, like every other
    // creation path.
    const built = buildSchedulePayload(
      "autonomousOptionsAnalysis",
      { universe },
      {
        userLogin,
        environment,
        trigger: "scheduled",
        ...(tuple.brokerId ? { brokerId: tuple.brokerId } : {}),
        ...(tuple.dataProviderId ? { dataProviderId: tuple.dataProviderId } : {}),
        ...(tuple.mode ? { mode: tuple.mode } : {}),
        ...(tuple.accountType ? { accountType: tuple.accountType } : {}),
        ...(tuple.accountId ? { accountId: tuple.accountId } : {}),
      },
    );
    if (!built.ok) return { ok: false, error: built.error };
    // Issue #3121 #4236 — the armed payload carries the system
    // provenance the Schedules home badges on. The run reads its
    // known fields, so the extra key is inert at fire time.
    return {
      ok: true,
      value: stampScheduleProvenance(
        built.value,
        systemProvenance(STRATEGY_SCAN_BASELINE_ORIGIN),
      ),
    };
  },
};

/** Read the stored screener execution context (SupraTik generic reader). */
export async function getScreenerExecutionContext(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduleMaintenanceDeps,
  screenerExecutionContextKey: string,
): Promise<ScreenerExecutionContext | undefined> {
  const stored = await getStoredExecutionContext(
    execution,
    universal,
    deps,
    screenerExecutionContextKey,
  );
  return stored as ScreenerExecutionContext | undefined;
}

/** Blank-broker repair sweep (SupraTik lifecycle + product binding Strategy). */
export async function repairBlankBrokerSchedules(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduleMaintenanceDeps,
  context: ScreenerExecutionContext,
  existing: Schedule<unknown>[],
): Promise<Schedule<unknown>[]> {
  return repairBlankBrokerSchedulesCore(
    execution,
    universal,
    deps,
    context,
    existing,
    screenerBaselineBindingStrategy,
  );
}

/** Strategy-scan arm/adopt (SupraTik Template Method + product binding Strategy). */
export async function ensureStrategyScanSchedule(
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduleMaintenanceDeps,
  strategyScanCron: string,
  context: ScreenerExecutionContext,
): Promise<void> {
  return ensureStrategyScanScheduleCore(
    execution,
    universal,
    deps,
    strategyScanCron,
    context,
    screenerBaselineBindingStrategy,
  );
}
