/** Stock Copilot non-declaration audit with cause-class deduplication. */
import { type CopilotNonDeclarationCause } from "../../../services/scheduleWatchdog";
import type { UniversalEnvContext } from "../../../config/environment";
import { STOCK_COPILOT_TASK_ID, type ScheduledTasksCopilotDeps } from "./stockCopilotCycleContract";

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
      | {
          storage?: {
            get: (key: string) => Promise<unknown>;
            put: (key: string, value: unknown) => Promise<void>;
          };
        }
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
