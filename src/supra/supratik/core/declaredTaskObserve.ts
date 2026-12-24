/**
 * SupraTik declared-task observe mechanics (#7406 folder move,
 * split from src/agents/orchestrator/scheduledTasksObserve.ts).
 *
 * SupraTik owns WHEN: seeding the stored D1 row for a code-declared
 * task, filtering out tasks the user paused/deleted, and recording
 * each observed firing in a capped ledger. The product owns WHAT:
 * which task is declared, its schedule, and its execution context
 * stay with the product module that calls these functions.
 */

import type { AgentContext } from "agents";
import { createD1UnifiedSchedulePorts } from "../adapters/createUnifiedSchedulePorts";
import {
  filterUndeclaredTasks,
  seedDeclaredTaskRecords,
} from "../../../services/unifiedScheduleManagement";
import type {
  ThinkScheduledTaskContext,
  ThinkScheduledTasks,
} from "../../../actors/thinkAdapter";

/** One recorded firing of a declared observe task. */
export interface DeclaredTaskObserveOccurrence {
  taskId: string;
  scheduledFor: number;
  occurrenceKey: string;
  idempotencyKey: string;
  /** Minute of the hour (UTC) the occurrence was scheduled for. */
  phaseMinuteUtc: number;
  recordedAt: string;
}

/**
 * Record one firing of a declared observe task: append to the
 * capped storage ledger (newest first) and return the occurrence
 * for the caller's audit record. Best-effort by design — never
 * throws (a thrown handler invites engine retries that would
 * double-record).
 */
export async function recordDeclaredTaskObserveOccurrence(
  agentCtx: AgentContext,
  ledgerKey: string,
  ledgerCap: number,
  taskCtx: ThinkScheduledTaskContext,
): Promise<DeclaredTaskObserveOccurrence> {
  const occurrence: DeclaredTaskObserveOccurrence = {
    taskId: taskCtx.taskId,
    scheduledFor: taskCtx.scheduledFor,
    occurrenceKey: taskCtx.occurrenceKey,
    idempotencyKey: taskCtx.idempotencyKey,
    phaseMinuteUtc: new Date(taskCtx.scheduledFor).getUTCMinutes(),
    recordedAt: new Date().toISOString(),
  };
  const storage = agentCtx?.storage;
  if (storage && typeof storage.get === "function" && typeof storage.put === "function") {
    try {
      const existing =
        (await storage.get<DeclaredTaskObserveOccurrence[]>(ledgerKey)) ?? [];
      await storage.put(ledgerKey, [occurrence, ...existing].slice(0, ledgerCap));
    } catch {
      // Ledger write failed: the caller's audit record is the
      // second evidence surface for the same firing.
    }
  }
  return occurrence;
}

/**
 * Seed the stored D1 rows for declared tasks, then drop any task
 * the user paused or deleted (issue #4351/#6503): the stored row,
 * not the declaration, is the source of truth for firing, and the
 * seed never overwrites an existing row. No store (AGENT_DB
 * unbound) declares as before.
 */
export async function seedAndFilterDeclaredTasks(
  d1: D1Database | undefined,
  tasks: ThinkScheduledTasks,
  seeds: { taskId: string; schedule: string; ownerLogin: string }[],
): Promise<ThinkScheduledTasks> {
  if (!d1) return tasks;
  const { unifiedSchedules } = createD1UnifiedSchedulePorts({ d1 });
  await seedDeclaredTaskRecords(unifiedSchedules, seeds, new Date().toISOString());
  return filterUndeclaredTasks(unifiedSchedules, tasks);
}
