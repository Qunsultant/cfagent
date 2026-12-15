/**
 * Issue #3391: the Stock Copilot's Think scheduled-task declaration —
 * extracted from OrchestratorAgent in the #992/#2693 pattern (the
 * class owns storage, ORM and audit; this module owns the declaration
 * and the cycle invocation, through the explicit context below).
 *
 * The task is declared ONLY on instances where both gates hold:
 * - the STOCK_COPILOT_PAPER_ENABLED setting resolves to on
 *   (explicitly disabled instances declare nothing, run no cycles, place no orders), and
 * - the instance holds a screener execution context (the per-login
 *   instances that carry an acting identity; context-less instances
 *   declare nothing, exactly as the #2693 observe task gates).
 *
 * Cadence: "every 30 minutes" (Think's interval grammar) — aligned
 * with the fastest recurring cadence this platform's scheduling
 * already runs (the Workers cron set's finest trigger is the `*\/30`
 * tick; no new cron can be added, the account is at its trigger
 * ceiling — see wrangler.jsonc). The cycle
 * itself re-checks the flag, the trading-mode selection, and market
 * hours on every firing, so a declaration that outlives a config
 * change still cannot trade.
 *
 * Issue #3451: the cycle's trading mode comes from the panel menu's
 * selection model (../copilotTradingMode.ts) — the tenant's active
 * broker and this login's stored trade environment — resolved here
 * at firing time. The screener execution context contributes ONLY
 * the acting login: its environment snapshot is not a trading mode
 * and no longer reaches the platform or the cycle (that conflation
 * refused every cycle in a PROD context, whatever the menu said).
 *
 * Issue #3398: the cycle's enabled trading sessions are likewise
 * resolved here at firing time (../../services/stockCopilotSessions.ts)
 * from the login's stored session setting over the deployment env —
 * the cycle itself re-checks them on every firing, so a settings
 * change takes effect at the next cycle without any redeclaration.
 */

import type { AgentContext } from "agents";
import type { SettingsReader } from "../../data/settingsReadPorts";
import type { DatabaseORM, SqlStorage } from "../../orm";
import type {
  ThinkScheduledTaskContext,
  ThinkScheduledTasks,
} from "../../actors/thinkAdapter";
import type { Env } from "../../types";
import type { ScreenerExecutionContext } from "./scheduleMaintenance";
import { COPILOT_BROKER_ID, resolveCopilotTradingSelection } from "../copilotTradingMode";
import { brokerCopilotCapability, isCopilotBroker, type BrokerId } from "../../trading";
import type { CommercialStore } from "../../data/commercialPorts";
import {
  createStockCopilotActivityPort,
  createStockCopilotControlPort,
  createStockCopilotMemoryPort,
  createStockCopilotPositionPort,
} from "../../data/createStockCopilotStorePorts";
import { MarketDataResearchService } from "../../services/marketDataResearch";
import {
  copilotUniverseFromEnv,
  isStockCopilotPaperEnabled,
  runStockCopilotCycle,
} from "../../services/stockCopilot";
import { isAroundTheClock, resolveCopilotSessions } from "../../services/stockCopilotSessions";
import {
  DEFAULT_STOCK_COPILOT_SCHEDULE,
  resolveCopilotCadence,
} from "../../services/stockCopilotCadence";
import { resolveCopilotExecutionMode } from "../../services/stockCopilotExecutionMode";
import {
  resolveCopilotUniverseFull,
  resolveCopilotStrategies,
} from "../../services/stockCopilotConfiguration";
import { createD1IndexListStore } from "../../data/d1IndexListAdapter";
import {
  classifyCopilotNonDeclaration,
  copilotCycleErrorCode,
  copilotCycleLedgerOutcome,
  type CopilotNonDeclarationCause,
} from "../../services/scheduleWatchdog";
import { nameLedgerWriteFailure, recordScheduleCallbackRun } from "./scheduleCallbackRunRecords";
import type { ScheduledCallbackOutcome } from "./scheduledCallbacks";
import { createD1UnifiedSchedulePorts } from "../../data/createUnifiedSchedulePorts";
import {
  filterUndeclaredTasks,
  seedDeclaredTaskRecords,
} from "../../services/unifiedScheduleManagement";
import { TradingPlatformRegistry } from "../../trading";
import type { UniversalEnvContext } from "../../config/environment";

/** The one code-declared task this slice arms. */
export const STOCK_COPILOT_TASK_ID = "stock-copilot-paper-cycle";
/** 30 minutes — the platform's fastest existing scheduling cadence (default). */
export const STOCK_COPILOT_SCHEDULE = DEFAULT_STOCK_COPILOT_SCHEDULE;

/**
 * Issue #4001 (follow-up): the dispatch-boundary probe. The 11:05
 * slot ran under the #4008 fix and left zero trace, so the firing is
 * now marked in DO KV storage — a sink the sql write path cannot
 * swallow — before any cycle work runs. The marker is a single
 * latest-firing value (overwrite, not a ledger): the newest firing
 * is the one the status read must answer for.
 */
export const STOCK_COPILOT_CYCLE_FIRING_PROBE_KEY = "stock-copilot-cycle-last-firing";

/** One recorded handler entry for the copilot cycle task. */
export interface CopilotCycleFiringProbe {
  taskId: string;
  scheduledFor: number;
  occurrenceKey: string;
  receivedAt: string;
}

/** The dispatch evidence the status read surfaces for the cycle. */
export interface CopilotCycleDispatchProbe {
  /** The latest firing the handler actually entered, or null. */
  lastFiringAttempt: CopilotCycleFiringProbe | null;
  /** The last reason the task was not declared, or null. */
  lastNotDeclared: { cause: CopilotNonDeclarationCause; atMs: number } | null;
}

/** Narrow structural type for the DO storage KV surface the probe uses. */
export interface CopilotProbeStorage {
  get: (key: string) => Promise<unknown>;
  put: (key: string, value: unknown) => Promise<void>;
}

function readFiringProbeState(value: unknown): CopilotCycleFiringProbe | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.taskId !== "string" || !v.taskId) return null;
  if (typeof v.scheduledFor !== "number" || !Number.isFinite(v.scheduledFor)) {
    return null;
  }
  if (typeof v.occurrenceKey !== "string" || !v.occurrenceKey) return null;
  if (typeof v.receivedAt !== "string" || !v.receivedAt) return null;
  return {
    taskId: v.taskId,
    scheduledFor: v.scheduledFor,
    occurrenceKey: v.occurrenceKey,
    receivedAt: v.receivedAt,
  };
}

/**
 * Mark one handler entry in KV storage. Best-effort by design — a
 * storage handle without the KV surface, or a failed write, never
 * throws, so the probe cannot break the cycle it observes.
 */
export async function recordCopilotCycleFiringAttempt(
  storage: CopilotProbeStorage | undefined | null,
  probe: CopilotCycleFiringProbe,
): Promise<void> {
  if (!storage || typeof storage.put !== "function") return;
  try {
    await storage.put(STOCK_COPILOT_CYCLE_FIRING_PROBE_KEY, probe);
  } catch {
    // Best-effort: the probe is a discriminator, not the firing
    // itself — a failed write must never break the cycle.
  }
}

/**
 * Read the dispatch evidence for the status surface. Total: a
 * missing storage handle, a missing key, a malformed value, or a
 * failed read all report nulls, never throw.
 */
export async function readCopilotCycleDispatchProbe(
  storage: Pick<CopilotProbeStorage, "get"> | undefined | null,
): Promise<CopilotCycleDispatchProbe> {
  const empty: CopilotCycleDispatchProbe = {
    lastFiringAttempt: null,
    lastNotDeclared: null,
  };
  if (!storage || typeof storage.get !== "function") return empty;
  try {
    const [firing, notDeclared] = await Promise.all([
      storage.get(STOCK_COPILOT_CYCLE_FIRING_PROBE_KEY),
      storage.get(COPILOT_NOT_DECLARED_KEY),
    ]);
    return {
      lastFiringAttempt: readFiringProbeState(firing),
      lastNotDeclared: readNotDeclaredState(notDeclared),
    };
  } catch {
    return empty;
  }
}

/**
 * Issue #3788: dedup for the non-declaration audit — one audit per
 * cause class, re-emitted only when the cause changes or 24h pass, so
 * declaration reconciliation never spams audit. Durable in the
 * agent's storage when available (survives isolate restarts); a
 * module-level fallback covers contexts without storage (unit
 * harnesses). The stored value is { cause, atMs }.
 */
const COPILOT_NOT_DECLARED_KEY = "stockCopilotNotDeclared";
const COPILOT_NOT_DECLARED_DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;
let fallbackNotDeclared: { cause: CopilotNonDeclarationCause; atMs: number } | null = null;

function readNotDeclaredState(
  value: unknown,
): { cause: CopilotNonDeclarationCause; atMs: number } | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (v.cause !== "flag_off" && v.cause !== "no_login_context" && v.cause !== "context_error") {
    return null;
  }
  if (typeof v.atMs !== "number" || !Number.isFinite(v.atMs)) return null;
  return { cause: v.cause, atMs: v.atMs };
}

async function emitCopilotNotDeclared(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksCopilotDeps,
  cause: CopilotNonDeclarationCause,
  nowMs: number = Date.now(),
): Promise<void> {
  void execution;
  void universal;
  const storage = (
    deps.agentCtx as unknown as
      | { storage?: { get: (key: string) => Promise<unknown>; put: (key: string, value: unknown) => Promise<void> } }
      | undefined
  )?.storage;
  let last: { cause: CopilotNonDeclarationCause; atMs: number } | null = null;
  let useStorage = false;
  try {
    if (storage && typeof storage.get === "function") {
      last = readNotDeclaredState(await storage.get(COPILOT_NOT_DECLARED_KEY));
      useStorage = true;
    }
  } catch {
    last = null;
  }
  if (!useStorage) last = fallbackNotDeclared;
  if (last && last.cause === cause && nowMs - last.atMs < COPILOT_NOT_DECLARED_DEDUP_WINDOW_MS) {
    return;
  }
  const next = { cause, atMs: nowMs };
  try {
    if (useStorage) await storage!.put(COPILOT_NOT_DECLARED_KEY, next);
    else fallbackNotDeclared = next;
  } catch {
    // Dedup is best-effort; the audit below is the signal.
  }
  deps.audit("stock_copilot.not_declared", "orchestrator", {
    code: cause,
    taskId: STOCK_COPILOT_TASK_ID,
  });
}

/** Issue #3121 (SupraTik phase 1, item 4) — the args crossing the dispatch boundary for one copilot cycle execution. */
export interface CopilotCycleExecutionArgs {
  userLogin: string;
  taskId: string;
  scheduledFor: number;
  occurrenceKey: string;
  idempotencyKey: string;
}

/** Issue #3121 (SupraTik phase 1, item 4) — the typed RPC stub for the orchestrator's copilot-cycle execution entry point (`executeCopilotCycle`). */
export interface OrchestratorCopilotExecutionStub {
  executeCopilotCycle(args: CopilotCycleExecutionArgs): Promise<ScheduledCallbackOutcome>;
}

/**
 * Ports the copilot declaration receives from the class. Storage, ORM
 * and audit ownership stay in OrchestratorAgent; these are bound
 * views of the class's own members.
 */
export interface ScheduledTasksCopilotDeps {
  env: Env;
  agentCtx: AgentContext;
  getScreenerExecutionContext: () => Promise<ScreenerExecutionContext | undefined>;
  getOrm: () => DatabaseORM | undefined;
  /** The instance's settings reader (#3451: the stored trade
   *  environment the mode selection reads, #2482/#3382). */
  readSettingRaw: SettingsReader;
  /** #3451 composition seam for the broker-selection read: when
   *  omitted, the resolver composes the commercial store from env;
   *  tests inject the store directly. */
  commercial?: CommercialStore | null;
  /**
   * Issue #3121 (SupraTik phase 1, item 4) — dispatch seam: when
   * present, the cycle execution runs through this port instead of
   * locally — ScheduledAgent's handler supplies the RPC to the
   * orchestrator's `executeCopilotCycle` entry point, where the
   * cycle state lives. When absent, the wrapper runs the core
   * locally (direct callers and the module tests).
   */
  executeCopilotCycle?: (args: CopilotCycleExecutionArgs) => Promise<ScheduledCallbackOutcome>;
  audit: (
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
}

/**
 * Issue #3121 (SupraTik phase 1, item 4) — the cycle body, split out
 * of the wrapper below so it can run on the host that owns the cycle
 * state (the orchestrator) while the wrapper runs on the dispatch
 * host (ScheduledAgent). The cycle itself already collects
 * per-symbol failures into its result instead of throwing.
 */
export async function runStockCopilotCycleCore(
  // #6983: the composed pair leads every handler signature (see emitCopilotNotDeclared).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksCopilotDeps,
  executionContext: ScreenerExecutionContext,
  taskCtx: ThinkScheduledTaskContext,
): Promise<ScheduledCallbackOutcome> {
  void execution;
  void universal;
  // The entry point guards the no-sql case before calling here; this
  // throw is the defensive backstop — the core's ports all read the
  // sql of the ctx it runs against, so a missing handle cannot run.
  const sql = (deps.agentCtx?.storage as unknown as { sql?: SqlStorage } | undefined)?.sql;
  if (!sql) {
    throw new Error("Stock Copilot cycle execution has no SQL storage");
  }
  const userLogin = executionContext.userLogin;
      // #3451: resolve the active broker + mode for this login from the
      // panel menu's selection model. The platform is constructed under
      // the SELECTED environment, so its own credential pair and base
      // URL follow the mode; an unresolved selection constructs it
      // unselected and the cycle refuses before touching it.
      const selection = await resolveCopilotTradingSelection({
        env: deps.env,
        readSettingRaw: deps.readSettingRaw,
        commercial: deps.commercial,
      });
      // Issue #3839: the platform follows the SELECTED broker; the catalog's
      // copilot capability supplies the bars provider. No broker is hardcoded.
      const selectedBroker: BrokerId =
        selection.resolved && isCopilotBroker(selection.selection.brokerId)
          ? selection.selection.brokerId
          : COPILOT_BROKER_ID;
      const copilotCapability = brokerCopilotCapability(selectedBroker);
      const platform = TradingPlatformRegistry.getPlatform(
        selectedBroker,
        deps.env,
        deps.getOrm(),
        userLogin,
        selection.resolved ? selection.selection.environment : undefined,
      );
      const marketData = new MarketDataResearchService(deps.env);
      // #3398: the user's enabled trading sessions, resolved at firing
      // time from the same settings the status route reports — the
      // per-login stored choice wins, the deployment env is the
      // default, regular-only when neither speaks.
      const enabledSessions = await resolveCopilotSessions({
        readSettingRaw: deps.readSettingRaw,
        env: deps.env,
      });
      // Issue #3899 (RC4): the cycle runs the FULL universe — when the
      // configured preset is NASDAQ100 the member list resolves from
      // the stored nasdaq100 membership (weekly refresh), with the
      // 12-symbol preset as the labelled fallback only. The resolution
      // (source, symbol count, fallback reason) rides the cycle audit
      // below, so every firing names the universe it actually ran.
      const universeResolution = await resolveCopilotUniverseFull({
        readSettingRaw: deps.readSettingRaw,
        env: deps.env,
        indexListStore: deps.env?.AGENT_DB ? createD1IndexListStore(deps.env.AGENT_DB) : null,
      });
      const result = await runStockCopilotCycle({
        env: deps.env,
        positions: createStockCopilotPositionPort(sql),
        // #3422: the chat-tab surface's ports over the same storage —
        // the pause control the cycle reads at firing, and the
        // activity log the panel reads back.
        control: createStockCopilotControlPort(sql),
        activity: createStockCopilotActivityPort(sql),
        userLogin,
        triggerSource: "scheduled_task",
        taskId: taskCtx.taskId,
        runId: taskCtx.occurrenceKey,
        platform,
        selection,
        enabledSessions,
        aroundTheClock: await isAroundTheClock({
          readSettingRaw: deps.readSettingRaw,
          env: deps.env,
        }),
        universe: universeResolution.symbols,
        strategies: await resolveCopilotStrategies({
          readSettingRaw: deps.readSettingRaw,
          env: deps.env,
        }),
        executionMode: await resolveCopilotExecutionMode({
          readSettingRaw: deps.readSettingRaw,
          env: deps.env,
        }),
        memory: createStockCopilotMemoryPort(sql),
        loadBars: async (symbol: string) => {
          // The facade's provider order with explicit-unavailable failure
          // (#923): no synthetic bars are ever substituted, so a data
          // outage surfaces as a cycle error entry, never a trade on
          // invented prices. The provider is the broker catalog's
          // declared copilot bars provider (#3839).
          const bars = await marketData.getHistoricalBars(symbol, "1D", 60, copilotCapability.barsProvider);
          return bars
            .map((b) => b.close)
            .filter((c) => Number.isFinite(c) && c > 0);
        },
      });
      deps.audit("stock_copilot.cycle", "orchestrator", {
        taskId: taskCtx.taskId,
        userLogin,
        // Issue #5191: the broker context this firing executed under, recorded
        // beside the outcome so a replay/retry can be compared with what ran.
        broker: selectedBroker,
        mode: selection.resolved ? selection.selection.environment ?? "resolved" : "unresolved",
        status: result.status,
        session: result.session,
        enabledSessions: result.enabledSessions,
        entriesPlaced: result.entriesPlaced,
        exitsPlaced: result.exitsPlaced,
        rejections: result.rejections.length,
        errors: result.errors.length,
        // Issue #3899 (RC4): the universe this firing actually ran.
        universeSource: universeResolution.source,
        universeSymbols: universeResolution.symbols.length,
        ...(universeResolution.reason
          ? { universeFallbackReason: universeResolution.reason }
          : {}),
      });
      // Issue #5085 (S6): the outcome class rides the ledger row —
      // the descriptor names traded vs no trade so the Loop status
      // can render the panel badge from the ledger row alone.
      return copilotCycleLedgerOutcome(result.status, result.refusal, {
        entriesPlaced: result.entriesPlaced,
        exitsPlaced: result.exitsPlaced,
      });
}

/**
 * Run one cycle for the instance's login. Best-effort by design — the
 * handler must never throw (a thrown handler invites engine retries
 * that could double-fire a cycle), and the cycle itself already
 * collects per-symbol failures into its result instead of throwing.
 *
 * Issue #3121 (SupraTik phase 1, item 4) — the wrapper runs on the
 * dispatch host (ScheduledAgent): the kill-switch + firing-rate reads
 * land on ITS sql, and the D1 ledger row is written from there. The
 * cycle itself runs where its state lives — through the
 * `executeCopilotCycle` port (the orchestrator entry point) when the
 * caller supplies it, or locally via `runStockCopilotCycleCore` when
 * it does not (direct callers and the module tests).
 */
export async function runStockCopilotCycleForInstance(
  // #6983: the composed pair leads every handler signature (see emitCopilotNotDeclared).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksCopilotDeps,
  executionContext: ScreenerExecutionContext,
  taskCtx: ThinkScheduledTaskContext,
): Promise<void> {
  void execution;
  void universal;
  const sql = (deps.agentCtx?.storage as unknown as { sql?: SqlStorage } | undefined)?.sql;
  if (!sql) {
    // Issue #3788: the silent early return is now an auditable signal
    // with a cause code, so "copilot never ran" is distinguishable
    // from "copilot ran and did nothing".
    deps.audit("stock_copilot.no_sql_storage", "orchestrator", {
      code: "no_sql_storage",
      taskId: taskCtx.taskId,
      userLogin: executionContext.userLogin,
    });
    return;
  }
  const userLogin = executionContext.userLogin;
  // Issue #3788: Think task firings are recorded in the runs ledger
  // (recordScheduleCallbackRun, the orchestrator-schedule seam) with
  // the cycle result's status mapped to the ledger outcome — "ok" is
  // the only success, every refusal state is a skip. The per-firing
  // stock_copilot.cycle audit still fires inside, unchanged. A cycle
  // that throws records a failure and rethrows to the handler, whose
  // catch audits it with a code.
  // Issue #4001: ALL firing setup happens INSIDE the recorded
  // callback below. Before this fix the selection / platform /
  // sessions / universe resolution ran before the wrapper, so a
  // throw in any of them skipped the ledger entirely and the firing
  // died with zero trace (the 9:05 slot). Inside the wrapper, any
  // such throw records a named failure ledger row.
  await recordScheduleCallbackRun(
    sql,
    "stock-copilot-paper-cycle",
    { scheduleId: STOCK_COPILOT_TASK_ID, trigger: "scheduled" },
    { id: taskCtx.taskId },
    async () => {
      if (deps.executeCopilotCycle) {
        return deps.executeCopilotCycle({
          userLogin,
          taskId: taskCtx.taskId,
          scheduledFor: taskCtx.scheduledFor,
          occurrenceKey: taskCtx.occurrenceKey,
          idempotencyKey: taskCtx.idempotencyKey,
        });
      }
      return runStockCopilotCycleCore(execution, universal, deps, executionContext, taskCtx);
    },
    {
      // Issue #4001 (follow-up): the 13:05/14:05 firings ran cleanly
      // and left no ledger row, and the ledger store swallows its own
      // failures — so a production-only write failure is named here as
      // an audit event instead of vanishing. The next firing either
      // leaves the row or names the error.
      // Issue #5085 (S6): the shared namer replaces the inline
      // audit-only hook — same event name and payload shape (taskId
      // included), plus the coded OBS-1020 log line.
      onRecordFailure: nameLedgerWriteFailure(
        deps.audit,
        "stock_copilot.ledger_write_failed",
        { taskId: taskCtx.taskId },
      ),
      // Issue #6482 — the Worker env for the kill-switch + firing-rate
      // resolution at the one choke point.
      env: deps.env,
    },
  );
}

/**
 * The getScheduledTasks() contribution for OrchestratorAgent: exactly
 * one copilot cycle task, and only on flag-enabled instances holding
 * a login context. Re-declaring is a no-op shape-wise (Think
 * reconciles by task id + schedule hash).
 */
export async function declareStockCopilotTasks(
  // #6983: the composed pair leads every handler signature (see emitCopilotNotDeclared).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksCopilotDeps,
): Promise<ThinkScheduledTasks> {
  void execution;
  void universal;
  // Issue #3788: every non-declaration path emits an auditable signal
  // with its cause class, so "copilot never ran" is distinguishable
  // from "copilot ran and did nothing". The signal is deduped on
  // change of cause class (or 24h) so declaration reconciliation
  // never spams audit.
  if (!isStockCopilotPaperEnabled(deps.env)) {
    await emitCopilotNotDeclared(execution, universal, deps, "flag_off");
    return {};
  }
  let executionContext: ScreenerExecutionContext | undefined;
  let contextError = false;
  try {
    executionContext = await deps.getScreenerExecutionContext();
  } catch {
    contextError = true;
  }
  const cause = classifyCopilotNonDeclaration({
    flagEnabled: true,
    contextError,
    hasLogin: Boolean(executionContext?.userLogin),
  });
  if (cause) {
    await emitCopilotNotDeclared(execution, universal, deps, cause);
    return {};
  }
  if (!executionContext?.userLogin) {
    // Unreachable in practice: the classifier returns
    // "no_login_context" for this case and we returned above. Kept
    // as a type-level guard so the handler below receives a defined
    // context with a login.
    return {};
  }
  const cadence = await resolveCopilotCadence({
    env: deps.env,
    readSettingRaw: deps.readSettingRaw,
  });
  const tasks: ThinkScheduledTasks = {
    [STOCK_COPILOT_TASK_ID]: {
      schedule: cadence.effective as any,
      handler: async (taskCtx: ThinkScheduledTaskContext): Promise<void> => {
        // Issue #4001 (follow-up): the dispatch-boundary probe. The
        // 11:05 slot ran under the #4008 fix and left zero trace, so
        // the firing is marked in DO KV storage — a sink the sql
        // write path cannot swallow — before any cycle work runs. A
        // later firing with a probe but no ledger row names the sql
        // write path; a firing with no probe names the
        // declaration/dispatch path. Best-effort: the write never
        // throws, so it cannot break the cycle.
        await recordCopilotCycleFiringAttempt(
          deps.agentCtx?.storage as unknown as CopilotProbeStorage | undefined,
          {
            taskId: taskCtx.taskId,
            scheduledFor: taskCtx.scheduledFor,
            occurrenceKey: taskCtx.occurrenceKey,
            receivedAt: new Date().toISOString(),
          },
        );
        await runStockCopilotCycleForInstance(execution, universal, deps, executionContext, taskCtx).catch(
          (err: unknown) => {
            // Issue #3788: best-effort still — a throw here would invite
            // a retry double-fire — but no longer silent: the failure
            // is audited with an error CODE, never a swallowed message.
            deps.audit("stock_copilot.cycle_failed", "orchestrator", {
              code: copilotCycleErrorCode(err),
              taskId: taskCtx.taskId,
              userLogin: executionContext!.userLogin,
            });
          },
        );
      },
    },
  };
  // Issue #6503 (step 11) — the declaration seeds exactly one stored
  // D1 row first (id = task id, active), then goes through the one
  // declaration filter (#4351) this declarer previously skipped: a
  // paused or deleted copilot row is NOT declared, so the operator's
  // decision survives every restart and a deleted task never
  // resurrects. The seed never overwrites an existing row. No store
  // (AGENT_DB unbound) declares as before. Flag-off instances never
  // reach here, so no row is seeded while the flag is off; the row
  // seeds on the first reconcile after the flag flips on.
  const d1 = deps.env?.AGENT_DB;
  if (!d1) return tasks;
  const { unifiedSchedules } = createD1UnifiedSchedulePorts({ d1 });
  await seedDeclaredTaskRecords(
    unifiedSchedules,
    [
      {
        taskId: STOCK_COPILOT_TASK_ID,
        schedule: cadence.effective,
        ownerLogin: executionContext.userLogin,
      },
    ],
    new Date().toISOString(),
  );
  return filterUndeclaredTasks(unifiedSchedules, tasks);
}
