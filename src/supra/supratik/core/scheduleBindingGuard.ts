/**
 * Issue #3121 (SupraTik phase 1, item 2) — the fire-time account-binding
 * guard for the account-scoped schedule callbacks, as a module over
 * explicit deps so BOTH schedule hosts use the one implementation.
 *
 * Extracted verbatim from OrchestratorAgent (`enforceScheduleBinding` /
 * `outcomeWithBinding`, orchestrator.ts) when the callback methods moved
 * to ScheduledAgent: the guard is host-independent (tokens come from env,
 * account enumeration is a broker-API call, the ORM is only the
 * platform's trade store), so it runs on whichever host owns the
 * dispatch. The orchestrator's private methods remain as @deprecated delegating wrappers, superseded by the module functions in this file; ScheduledAgent's screen/options/discovery methods
 * call these module functions directly.
 *
 * Issue #5100 (F3 of #5094): fire-time binding enforcement — the one
 * enforcement point for the four account-scoped schedule callbacks.
 * The stamped tuple on the firing payload is re-validated against
 * the broker's current account list before the service runs:
 *
 * - no stamped tuple (a pre-F3 schedule) → refused, skipped with
 *   FAILURE_ACCOUNT_BINDING_MISSING as the detail reason;
 * - a stamped account that no longer resolves (closed, re-bound,
 *   wrong asset class, another broker) → refused, skipped with the
 *   mapped failure code as the detail reason;
 * - the broker's account list cannot be enumerated → the guard
 *   THROWS, so the run records a failure (not a skip) and the SDK
 *   retry policy applies — an unverifiable run is not a refusal.
 *
 * Callers return `{ outcome: "skipped", detail: code }` on a
 * refusal and never call the service. `runPipelineJobSchedule` is
 * deliberately NOT guarded here: pipeline jobs carry no broker
 * targeting (see the note at CREATABLE_SCHEDULE_CALLBACKS).
 */
import { ACCOUNT_BINDING_CONFIG } from "../../../config/accountBindings";
import { codedMessage } from "../../../outcomes/outcomeAspects";
import {
  getBrokerAssetAccountRegistry,
  resolveScheduleBindingDefaults,
  resolveValidatedExecutionAccountContext,
} from "../../../services/accountBindings";
import {
  isBrokerId,
  TradingPlatformRegistry,
  validateAccountAgainstBroker,
  type AccountBindingTuple,
} from "../../../trading";
import type { BrokerAccount, Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import type { ScheduledCallbackBroker, ScheduledCallbackOutcome } from "./scheduleCallbackTypes";
import { resolveScheduledLogin } from "../../../agents/orchestrator/scheduleMaintenance";

/** The host surface the guard reads: env, the ORM (trade store), and the saved screener context. */
export interface ScheduleBindingGuardDeps {
  env: Env;
  getOrm: () => DatabaseORM;
  getScreenerExecutionContext: () => Promise<{ userLogin: string } | undefined>;
}

export type ScheduleBindingPayload = {
  brokerId?: unknown;
  mode?: unknown;
  accountType?: unknown;
  accountId?: unknown;
  userLogin?: unknown;
  environment?: unknown;
} | undefined;

/** Issue #6301 — stamp the guard's resolved binding onto a callback outcome so the runs ledger records the run's broker/mode. */
export function outcomeWithBinding(
  outcome: ScheduledCallbackOutcome,
  binding: ScheduledCallbackBroker,
): ScheduledCallbackOutcome {
  return {
    ...outcome,
    brokerId: binding.brokerId,
    mode: binding.mode,
    ...(binding.modeSource ? { modeSource: binding.modeSource } : {}),
  };
}

export async function enforceScheduleBinding(
  deps: ScheduleBindingGuardDeps,
  payload: ScheduleBindingPayload,
  /** The firing callback — selects the callback's asset-class default for a blank accountType. */
  callback?: string,
): Promise<
  | { ok: true; tuple: AccountBindingTuple; modeSource?: ScheduledCallbackBroker["modeSource"] }
  | {
      ok: false;
      code: string;
      error: string;
      /** The broker/mode resolved before the failure, when known — so a refused run still records which broker it tried. */
      resolved?: ScheduledCallbackBroker;
    }
> {
  const p = (payload ?? {}) as Record<string, unknown>;
  const accountId = typeof p.accountId === "string" ? p.accountId : "";
  // Issue #6301 — a pre-F3 unstamped payload is RESOLVED from the
  // one defaults home instead of refused: the broker, mode, and
  // account type each fall back to the existing default
  // (resolveScheduleBindingDefaults), and a missing accountId
  // resolves through the validated-account resolution. A stamped,
  // registered broker is never overridden, and a present-but-unknown
  // broker is still refused by name. The account validation below
  // is unchanged: an unresolvable account is a named refusal, and
  // an unverifiable enumeration still throws (a failure row, never
  // a silent refusal).
  const resolved = await resolveScheduleBindingDefaults({
    env: deps.env,
    brokerId: p.brokerId,
    mode: p.mode,
    accountType: p.accountType,
    environment: p.environment,
    callback,
  });
  const resolvedForLedger: ScheduledCallbackBroker = {
    brokerId: resolved.brokerId,
    mode: resolved.mode,
    ...(resolved.modeSource ? { modeSource: resolved.modeSource } : {}),
  };
  if (!isBrokerId(resolved.brokerId)) {
    const code = ACCOUNT_BINDING_CONFIG.failureCodes.bindingMissing;
    return {
      ok: false,
      code,
      error: codedMessage(
        code,
        `Schedule payload names unknown broker "${resolved.brokerId}"; re-create the schedule to bind it to an account.`,
      ),
      resolved: resolvedForLedger,
    };
  }
  const savedContext = await deps.getScreenerExecutionContext();
  const userLogin = resolveScheduledLogin(typeof p.userLogin === "string" ? p.userLogin : undefined, savedContext?.userLogin) || "";
  if (!userLogin) {
    const code = ACCOUNT_BINDING_CONFIG.failureCodes.bindingMissing;
    return {
      ok: false,
      code,
      error: codedMessage(code, "Schedule payload carries no owner login, so its bound account cannot be resolved."),
      resolved: resolvedForLedger,
    };
  }
  const brokerId = resolved.brokerId;
  const mode = resolved.mode;
  const accountType = resolved.accountType;
  let effectiveAccountId = accountId;
  if (!effectiveAccountId) {
    const accountRes = await resolveValidatedExecutionAccountContext(deps.env, userLogin, {
      broker: brokerId,
      mode,
      accountType,
      scope: "schedule",
    });
    if (!accountRes.ok) {
      return { ok: false, code: accountRes.code, error: accountRes.error, resolved: resolvedForLedger };
    }
    effectiveAccountId = accountRes.context.accountId ?? "";
    if (!effectiveAccountId) {
      const code = ACCOUNT_BINDING_CONFIG.failureCodes.bindingMissing;
      return {
        ok: false,
        code,
        error: codedMessage(
          code,
          `No bound account resolves for ${brokerId}:${mode}:${accountType}; bind the account before scheduling runs.`,
        ),
        resolved: resolvedForLedger,
      };
    }
  }
  let accounts: readonly BrokerAccount[];
  try {
    accounts = await TradingPlatformRegistry.getPlatform(
      brokerId,
      deps.env,
      deps.getOrm(),
      userLogin,
      mode,
    ).getAccounts();
  } catch (err) {
    throw new Error(
      `Could not enumerate ${brokerId} accounts to validate the schedule's bound account: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const registry = await getBrokerAssetAccountRegistry(deps.env, userLogin);
  const valRes = validateAccountAgainstBroker({
    broker: brokerId,
    mode,
    accountType,
    accountId: effectiveAccountId,
    availableAccounts: accounts,
    registry,
    updatedBy: userLogin,
  });
  if (!valRes.ok) return { ok: false, code: valRes.code, error: valRes.error, resolved: resolvedForLedger };
  return { ok: true, tuple: valRes.tuple, ...(resolved.modeSource ? { modeSource: resolved.modeSource } : {}) };
}
