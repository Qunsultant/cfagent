/** One-home extraction #7614: scheduledTasksCopilot -> src/supra/suprares/core/stockCopilotCycle (Facade/Adapter/Strategy seams preserved, deps injected). */
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { AgentContext } from "agents";
import type { SettingsReader } from "../../../data/settingsReadPorts";
import type { DatabaseORM } from "../../../orm";
import type {
  ThinkScheduledTaskContext,
  ThinkScheduledTasks,
} from "../../../actors/thinkAdapter";
import type { Env } from "../../../types";
import type { ScreenerExecutionContext } from "./screenerBaselineBinding";
import { COPILOT_BROKER_ID, resolveCopilotTradingSelection } from "../../../agents/copilotTradingMode";
import { brokerCopilotCapability, isCopilotBroker, type BrokerId } from "../../../trading";
import type { CommercialStore } from "../../../data/commercialPorts";
import {
  createStockCopilotActivityPort,
  createStockCopilotControlPort,
  createStockCopilotMemoryPort,
  createStockCopilotPositionPort,
} from "../../../data/createStockCopilotStorePorts";
import { MarketDataResearchService } from "../../../services/marketDataResearch";
import {
  copilotUniverseFromEnv,
  isStockCopilotPaperEnabled,
  runStockCopilotCycle,
} from "../../../services/stockCopilot";
import { isAroundTheClock, resolveCopilotSessions } from "../../../services/stockCopilotSessions";
import {
  DEFAULT_STOCK_COPILOT_SCHEDULE,
  resolveCopilotCadence,
} from "../../../services/stockCopilotCadence";
import { resolveCopilotExecutionMode } from "../../../services/stockCopilotExecutionMode";
import {
  resolveCopilotUniverseFull,
  resolveCopilotStrategies,
} from "../../../services/stockCopilotConfiguration";
import { createD1IndexListStore } from "../../../data/d1IndexListAdapter";
import {
  classifyCopilotNonDeclaration,
  copilotCycleErrorCode,
  copilotCycleLedgerOutcome,
  type CopilotNonDeclarationCause,
} from "../../../services/scheduleWatchdog";
import { nameLedgerWriteFailure, recordScheduleCallbackRun } from "../../supratik/core/scheduleCallbackRunRecords";
import type { ScheduledCallbackOutcome } from "../../supratik/core/scheduleCallbackTypes";
import { createD1UnifiedSchedulePorts } from "@supra/tik";
import {
  filterUndeclaredTasks,
  seedDeclaredTaskRecords,
} from "../../../services/unifiedScheduleManagement";
import { TradingPlatformRegistry } from "../../../trading";
import type { UniversalEnvContext } from "../../../config/environment";
import { ScheduledTasksCopilotDeps } from "./stockCopilotCyclePart2";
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

export function readFiringProbeState(value: unknown): CopilotCycleFiringProbe | null {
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
export const COPILOT_NOT_DECLARED_KEY = "stockCopilotNotDeclared";

export const COPILOT_NOT_DECLARED_DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;

export let fallbackNotDeclared: { cause: CopilotNonDeclarationCause; atMs: number } | null = null;

export function readNotDeclaredState(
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

export async function emitCopilotNotDeclared(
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
export interface CopilotExecutionStub {
  executeCopilotCycle(args: CopilotCycleExecutionArgs): Promise<ScheduledCallbackOutcome>;
}
