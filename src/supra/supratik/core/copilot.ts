/**
 * SupraTik core — the Stock Copilot loop, direct (#7215).
 *
 * The one Stock Copilot loop service (SupraWay SW-25/SW-26: same
 * loop, not two systems) runs IN PROCESS on the firing host
 * through `runStockCopilotCycleCore` — no `executeCopilotCycle`
 * RPC to the orchestrator. The firing probe is written on THIS
 * host's storage first (boundary 1 — the status route reads the
 * probe from the host that fired the cycle), then the core runs
 * against this host's ports: positions/activity/memory/index-list/
 * settings all resolve from this host's sql + settings, and the
 * per-firing ledger row lands in D1 through the caller's
 * `recordScheduleCallbackRun` wrapper, exactly as before.
 *
 * Known follow-up (recorded in the #7215 PR body, not hidden):
 * the orchestrator-served Stock Copilot status route reads its
 * dispatch probe from the ORCHESTRATOR instance's storage, so
 * after this move that read returns nulls until the status route
 * reads the ScheduledAgent host's storage (or the probe moves to
 * D1). The status's "live" decision is unaffected — it already
 * reads the D1 ledger row, not the probe.
 */
import type { AgentContext } from "agents";
import type { DatabaseORM } from "../../../orm";
import type { Env } from "../../../types";
import type { ScreenerExecutionContext } from "../../../agents/orchestrator/scheduleMaintenance";
import type { ScheduledCallbackOutcome } from "../../../agents/orchestrator/scheduledCallbacks";
import {
  recordCopilotCycleFiringAttempt,
  runStockCopilotCycleCore,
  STOCK_COPILOT_SCHEDULE,
  type CopilotCycleExecutionArgs,
  type ScheduledTasksCopilotDeps,
} from "../../../agents/orchestrator/scheduledTasksCopilot";
import type { ThinkScheduledTaskContext } from "../../../actors/thinkAdapter";

export type { CopilotCycleExecutionArgs, ScheduledTasksCopilotDeps };

/** The host surface the direct copilot cycle executes against. */
export interface DirectCopilotCycleHost {
  env: Env;
  agentCtx: AgentContext;
  /** This host's KV storage (the firing-probe home). */
  storage: {
    get: (key: string) => Promise<unknown>;
    put: (key: string, value: unknown) => Promise<void>;
  };
  getScreenerExecutionContext: () => Promise<ScreenerExecutionContext | undefined>;
  getOrm: () => DatabaseORM | undefined;
  readSettingRaw: (key: string) => Promise<string | null>;
  audit: (
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
}

/** The core deps without the execute port (the executor builds them; no recursion). */
function directCopilotCoreDeps(
  host: DirectCopilotCycleHost,
): ScheduledTasksCopilotDeps {
  return {
    env: host.env,
    agentCtx: host.agentCtx,
    getScreenerExecutionContext: host.getScreenerExecutionContext,
    getOrm: host.getOrm,
    readSettingRaw: host.readSettingRaw,
    audit: host.audit,
  };
}

/**
 * Run one copilot cycle directly on this host. Deliberately NOT a
 * recording wrapper: the caller already recorded; recording here
 * would double-record every firing. The firing probe is written
 * here FIRST (boundary 1); a no-sql host audits
 * `stock_copilot.no_sql_storage` and returns a skip instead of
 * throwing, so the caller's wrapper records the skip rather than
 * a failure.
 */
export async function executeCopilotCycleDirect(
  host: DirectCopilotCycleHost,
  args: CopilotCycleExecutionArgs,
): Promise<ScheduledCallbackOutcome> {
  await recordCopilotCycleFiringAttempt(host.storage, {
    taskId: args.taskId,
    scheduledFor: args.scheduledFor,
    occurrenceKey: args.occurrenceKey,
    receivedAt: new Date().toISOString(),
  });
  const sql = (host.agentCtx?.storage as unknown as { sql?: unknown } | undefined)?.sql;
  if (!sql) {
    host.audit("stock_copilot.no_sql_storage", "orchestrator", {
      code: "no_sql_storage",
      taskId: args.taskId,
      userLogin: args.userLogin,
    });
    return { outcome: "skipped", detail: "no_sql_storage" };
  }
  // The core only reads taskId/scheduledFor/occurrenceKey/
  // idempotencyKey; the remaining Think context fields are carried
  // for the type (the declared schedule is the copilot default —
  // the effective cadence is resolved from settings at declaration).
  const taskCtx: ThinkScheduledTaskContext = {
    taskId: args.taskId,
    scheduledFor: args.scheduledFor,
    scheduledForDate: new Date(args.scheduledFor),
    occurrenceKey: args.occurrenceKey,
    idempotencyKey: args.idempotencyKey,
    schedule: STOCK_COPILOT_SCHEDULE,
    scheduleKind: "interval",
  };
  return runStockCopilotCycleCore(
    undefined,
    undefined,
    directCopilotCoreDeps(host),
    { userLogin: args.userLogin },
    taskCtx,
  );
}

/**
 * The copilot declaration deps for the firing host: the same
 * shape as before, except the `executeCopilotCycle` port now
 * points at the direct in-process executor above instead of the
 * orchestrator RPC. The Think-task wrapper
 * (`runStockCopilotCycleForInstance`) is unchanged — it still
 * records the firing here and dispatches the cycle through the
 * port; only the port's transport changed.
 */
export function createDirectCopilotDeps(
  host: DirectCopilotCycleHost,
): ScheduledTasksCopilotDeps {
  return {
    ...directCopilotCoreDeps(host),
    executeCopilotCycle: (args) => executeCopilotCycleDirect(host, args),
  };
}
