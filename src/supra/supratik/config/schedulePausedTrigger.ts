/**
 * Issue #6722 — the paused-trigger switch, externalized.
 *
 * One switch gates running a paused schedule through run-now: when
 * the switch is off, the trigger verb refuses a paused record with
 * 409, exactly as today; when it is on, the verb dispatches the
 * record's own callback directly (a paused record is not armed, so
 * the alarm lookup would 404). Precedence, in one place (see
 * src/services/scheduleControls.ts for the managed-setting read):
 *   managed setting (mas_settings `schedule.allowPausedTrigger`,
 *   settable like the other schedule controls) >
 *   env carrier (`SCHEDULE_ALLOW_PAUSED_TRIGGER`) >
 *   default OFF (paused run-now refused).
 *
 * The default is OFF on purpose: deploying this slice changes no
 * trigger behaviour. The switch is separate from the schedule-firing
 * kill-switch (#6482): that switch stops scheduled firings, never an
 * operator's explicit run-now; this switch gates the run-now of a
 * paused record only. It does not resume the record and does not
 * arm anything — the next scheduled firing still cannot happen
 * while the record stays paused.
 *
 * This module is pure (no imports): the src/config/*Modes.ts idiom.
 */

/** The env carrier for the paused-trigger switch. */
export const SCHEDULE_ALLOW_PAUSED_TRIGGER_ENV_VAR = "SCHEDULE_ALLOW_PAUSED_TRIGGER";

/** The managed-setting key (mas_settings). */
export const SCHEDULE_ALLOW_PAUSED_TRIGGER_SETTING_KEY = "schedule.allowPausedTrigger";

/** The default: paused run-now refused (today's 409 stands). */
export const DEFAULT_SCHEDULE_ALLOW_PAUSED_TRIGGER = false;

/**
 * Parse a paused-trigger value: "on"/"true"/"1" → true,
 * "off"/"false"/"0" → false (case-insensitive, trimmed);
 * booleans pass through; anything else is undefined (falls
 * through to the next source).
 */
export function parseScheduleAllowPausedTrigger(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === "on" || normalized === "true" || normalized === "1") return true;
  if (normalized === "off" || normalized === "false" || normalized === "0") return false;
  return undefined;
}

/** Where the effective paused-trigger state came from (named for the home + the audit trail). */
export type ScheduleAllowPausedTriggerSource = "managed" | "env" | "default";

/** Resolve paused-trigger from already-read sources: managed > env > default OFF. */
export function resolveScheduleAllowPausedTrigger(input: {
  managed?: unknown;
  env?: unknown;
}): boolean {
  return (
    parseScheduleAllowPausedTrigger(input.managed) ??
    parseScheduleAllowPausedTrigger(input.env) ??
    DEFAULT_SCHEDULE_ALLOW_PAUSED_TRIGGER
  );
}

/** Name the winning source for the same inputs. */
export function scheduleAllowPausedTriggerSource(input: {
  managed?: unknown;
  env?: unknown;
}): ScheduleAllowPausedTriggerSource {
  if (parseScheduleAllowPausedTrigger(input.managed) !== undefined) return "managed";
  if (parseScheduleAllowPausedTrigger(input.env) !== undefined) return "env";
  return "default";
}
