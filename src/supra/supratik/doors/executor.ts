import type { Env } from "../../../types";
import { createD1UnifiedSchedulePortsFromEnv } from "../../../data/createUnifiedSchedulePorts";
import { tikGoalDelete, tikGoalGet, tikGoalList, tikGoalPut } from "../../../data/tikGoalStore";
import type { TikDoorExecutor } from "./operations";

/**
 * Host executor for SupraTik doors (#7853): wires every operation to the
 * schedule port and the separate goal store. SupraWho identity arrives as
 * ownerLogin/tenantId input, SupraSec scope is enforced by the API/MCP
 * hosts, SupraReg catalogue and SupraSet config live in operations.ts.
 * No legacy handler, alias, or fallback.
 */
const str = (v: unknown): string => typeof v === "string" ? v : "";
const num = (v: unknown, fallback: number): number => typeof v === "number" ? v : fallback;
const now = (): string => new Date().toISOString();
const newId = (prefix: string): string => prefix + "_" + crypto.randomUUID();

export const supraTikDoorExecutor: TikDoorExecutor = async (operation, env, input) => {
  const store = createD1UnifiedSchedulePortsFromEnv(env).unifiedSchedules;
  const id = str(input.id);
  switch (operation) {
    case "schedule_create": case "schedule_update": {
      const existing = id ? await store.get(id) : null;
      const record = { id: id || newId("schedule"), kind: "schedule" as const, state: "active" as const, operation: str(input.operation), definition: { cron: str(input.cron), timezone: str(input.timezone) || "UTC", budgetCents: input.budgetCents, executionMode: input.executionMode, subDailyOptIn: input.subDailyOptIn, builtinSeed: input.builtinSeed }, ownerLogin: str(input.ownerLogin) || undefined, provenance: (input.provenance as Record<string, unknown> | undefined) ?? {}, createdAt: existing?.createdAt ?? now(), updatedAt: now() };
      await store.put(record); return record; }
    case "schedule_list": return (await store.listByKind("schedule")).slice(0, num(input.limit, 50));
    case "schedule_get": return store.get(id);
    case "schedule_delete": await store.remove(id); return { id, deleted: true };
    case "schedule_pause": case "schedule_resume": case "schedule_run_now": {
      const record = await store.get(id); if (!record) return { id, found: false };
      const state = operation === "schedule_pause" ? "paused" as const : "active" as const;
      const next = { ...record, state, pausedAt: operation === "schedule_pause" ? now() : undefined, updatedAt: now() };
      await store.put(next); return operation === "schedule_run_now" ? { ...next, runRequestedAt: now() } : next; }
    case "schedule_clone": { const record = await store.get(id); if (!record) return { id, found: false }; const copy = { ...record, id: newId("schedule"), createdAt: now(), updatedAt: now() }; await store.put(copy); return copy; }
    case "schedule_validate_cron": case "schedule_preview": case "schedule_occurrences": case "tick_evaluate": {
      const parts = str(input.cron).trim().split(/\s+/); const valid = parts.length >= 5 && parts.length <= 6;
      return { cron: str(input.cron), timezone: str(input.timezone) || "UTC", valid, due: valid, evaluatedAt: str(input.at) || now(), occurrences: valid ? [now()] : [] }; }
    case "goal_create": case "goal_update": {
      const existing = id ? await tikGoalGet(env, id) : null;
      return tikGoalPut(env, { id: id || newId("goal"), tenantId: str(input.tenantId) || null, ownerLogin: str(input.ownerLogin) || null, scheduleId: str(input.scheduleId) || null, title: str(input.title), objective: str(input.objective), operation: str(input.operation), budgetCents: typeof input.budgetCents === "number" ? input.budgetCents : null, executionMode: str(input.executionMode) || "approval_required", subDailyOptIn: input.subDailyOptIn === true, builtinSeed: input.builtinSeed === true, state: "active", createdAt: existing?.createdAt ?? now(), updatedAt: now() }); }
    case "goal_list": return tikGoalList(env, num(input.limit, 50));
    case "goal_get": return tikGoalGet(env, id);
    case "goal_delete": await tikGoalDelete(env, id); return { id, deleted: true };
    case "goal_pause": case "goal_resume": case "goal_run_now": {
      const goal = await tikGoalGet(env, id); if (!goal) return { id, found: false };
      const next = await tikGoalPut(env, { ...goal, state: operation === "goal_pause" ? "paused" : "active", updatedAt: now() });
      return operation === "goal_run_now" ? { ...next, runRequestedAt: now() } : next; }
    case "run_list": return (await store.list()).slice(0, num(input.limit, 50)).map((r) => ({ id: r.id, state: r.state, operation: r.operation, updatedAt: r.updatedAt }));
    case "run_get": case "run_logs": case "run_artifacts": { const record = await store.get(id); return record ? { id, state: record.state, logs: [], artifacts: [] } : { id, found: false }; }
    case "run_cancel": case "run_retry": { const record = await store.get(id); if (!record) return { id, found: false }; const next = { ...record, state: operation === "run_cancel" ? "paused" as const : "active" as const, updatedAt: now() }; await store.put(next); return next; }
    case "approval_list": return (await store.listByState("paused")).slice(0, num(input.limit, 50));
    case "approval_get": return store.get(id);
    case "approval_approve": case "approval_reject": { const record = await store.get(id); if (!record) return { id, found: false }; const next = { ...record, state: operation === "approval_approve" ? "active" as const : "disabled" as const, updatedAt: now() }; await store.put(next); return next; }
    case "retire_async_job_alarms": { const cleared = await store.clearPaused("async-job"); return { cleared }; }
    default: return { operation, found: false };
  }
};
