/** One-home extraction #7614: scheduledCallbacks -> src/supra/supratik/core/scheduledCallbackHandlers (Facade/Adapter/Strategy seams preserved, deps injected). */
import { screenerEventsQueue } from "../../../config/screenerEventsQueue";
import type { TradingMode } from "../../../config/modeSwitch";
import { ScheduledTasksService } from "../../../services/scheduledTasks";
import { buildOptionsDiscoveryPorts } from "../../../data/createOptionsDiscoveryPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import {
  auditCallbackDenial,
  resolveCallbackDispatch,
  type ScheduledCallbacksDeps,
} from "@supra/tik/callbacks";
import { structuredLog } from "@supra/exe/scheduled";
/**
 * Cloudflare Agents Scheduled Callback: Daily IV History Collection
 * (issue #15). Persists one ATM IV record per tracked name per day;
 * names whose chains fail are reported failed in the run's audit —
 * no record is ever fabricated for a missing day.
 */
export async function collectIvHistory(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload?: { symbols?: string[]; environment?: TradingMode; userLogin?: string },
): Promise<void> {
  void execution;
  void universal;
  try {
    await deps.waitUntilStable({ timeout: 30_000 });
  } catch {
    // Continue if timeout or unhandled
  }
  const runCollection = async () => {
    const context = await deps.getScreenerExecutionContext();
    const userLogin = context?.userLogin || payload?.userLogin;
    // #2331 slice 2: IV history is options-chain work, so a service
    // identity never collects it (broker legs fail closed downstream,
    // but denial at dispatch is explicit and audited). The unowned
    // case keeps its existing remove behavior, now audited.
    const dispatch = await resolveCallbackDispatch(execution, universal, deps, userLogin, true);
    if ("denied" in dispatch) {
      auditCallbackDenial(execution, universal, deps, "collectIvHistory", dispatch);
      if (dispatch.reason === "NO_IDENTITY") {
        await deps.removeUnownedBaselineSchedules();
        structuredLog.warn("scheduledCallbacks.iv_collection_skipped_no_owner", {
          message:
            "[OrchestratorAgent] Skipping IV collection without an authenticated account owner.",
        });
      }
      return;
    }
    const resolvedLogin = dispatch.login;
    const environment = context?.environment || payload?.environment;
    // Issue #2337 cutover (R-2): the collector writes through
    // the env-aware build's IV store — D1 when AGENT_DB is
    // bound — so collected days land in the post-cutover
    // store the read paths serve.
    const service = new ScheduledTasksService(
      deps.env,
      deps.getOrm(),
      resolvedLogin,
      (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
      (await buildOptionsDiscoveryPorts(deps.env)).ivHistory,
      undefined,
      undefined,
      deps.scheduleScreenerFollowups,
      undefined,
      undefined,
      screenerEventsQueue(deps.env),
    );
    const res = await service.collectDailyIvHistory({ symbols: payload?.symbols, environment });
    if (!res.success) {
      structuredLog.warn("scheduledCallbacks.iv_collection_failed", {
        message: "[OrchestratorAgent] collectIvHistory error:",
        error: res.error,
      });
    } else if (typeof (deps.self as any).broadcast === "function") {
      try {
        (deps.self as any).broadcast(
          JSON.stringify({
            type: "iv_collection",
            title: "Daily IV History Collection",
            date: res.data?.date,
            recorded: res.data?.recorded,
            alreadyRecorded: res.data?.alreadyRecorded,
            failed: res.data?.failed,
            tracked: res.data?.trackedCount,
            timestamp: res.timestamp,
          }),
        );
      } catch {
        // Non-critical broadcast error
      }
    }
  };

  if (typeof (deps.self as any).keepAliveWhile === "function") {
    await (deps.self as any).keepAliveWhile(runCollection);
  } else {
    await runCollection();
  }
}

/**
 * Cloudflare Agents Scheduled Callback: Auto-expires a stale unconfirmed order draft
 */
export async function expireStaleOrderDraft(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  payload: { orderId: string; userLogin?: string },
): Promise<void> {
  void execution;
  void universal;
  if (!payload?.orderId) return;
  // #2331 slice 2: dispatch enforcement, before construction. Order
  // state is owner-attached: a service identity never expires drafts,
  // and the shared address is never an identity.
  const dispatch = await resolveCallbackDispatch(
    execution,
    universal,
    deps,
    payload.userLogin || deps.sessionKey(),
    true,
  );
  if ("denied" in dispatch) {
    auditCallbackDenial(execution, universal, deps, "expireStaleOrderDraft", dispatch);
    return;
  }
  const service = new ScheduledTasksService(
    deps.env,
    deps.getOrm(),
    dispatch.login,
    (await buildOptionsDiscoveryPorts(deps.env)).scanRuns,
    undefined,
    undefined,
    undefined,
    deps.scheduleScreenerFollowups,
    undefined,
    undefined,
    screenerEventsQueue(deps.env),
  );
  await service.expireStaleOrderDraft(payload.orderId);
}
