/**
 * Issue #7893 — the legacy onStart legs gate, externalized.
 *
 * Mars 2026-12-17: nothing in onStart, at all. Three legacy legs
 * had no zero-inventory proof at evacuation time (async-job alarm
 * retirement, system-schedule alarm retirement, legacy chat lift),
 * so they left onStart behind this managed setting instead of
 * being deleted unproven. Removal is tracked in #7897 (alarm
 * inventory proof via #7506; residual legacy-chat check).
 *
 * Precedence, in one place (the src/config/* idiom, mirroring
 * inMemoryProcessingMode.ts):
 *   managed setting (mas_settings
 *   `orchestrator.legacyOnStartLegsEnabled`, settable through the
 *   managed-settings write surface) > env carrier
 *   (`ORCHESTRATOR_LEGACY_ONSTART_LEGS_ENABLED`) > fail-closed
 *   default OFF (false).
 *
 * The default is OFF on purpose: with nothing configured, no
 * legacy leg ever runs — not on wake, not on request. An operator
 * who needs a leg (e.g. an instance still carrying pre-retirement
 * alarms) enables it explicitly; the legs then run once per
 * authenticated request on that instance, each best-effort. An
 * invalid managed/env value (anything other than the exact
 * strings "true"/"false") falls through to the next source
 * instead of enabling the legs — there is no value that turns
 * them on by accident.
 *
 * This module is pure (no imports).
 */

/** The env carrier for the legacy-legs gate. */
export const LEGACY_ONSTART_LEGS_ENV_VAR =
  "ORCHESTRATOR_LEGACY_ONSTART_LEGS_ENABLED";

/** The fail-closed default: legacy legs OFF unless explicitly enabled. */
export const DEFAULT_LEGACY_ONSTART_LEGS_ENABLED = false;

/** The managed-setting key (mas_settings), settable through the managed-settings write surface. */
export const LEGACY_ONSTART_LEGS_SETTING_KEY =
  "orchestrator.legacyOnStartLegsEnabled";

/** The exact strings "true"/"false" parse; anything else is undefined (falls through). */
export function parseLegacyOnStartLegsEnabled(
  value: unknown,
): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().toLowerCase();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  return undefined;
}

/** Where the effective gate value came from (named for the audit trail). */
export type LegacyOnStartLegsSource = "managed" | "env" | "default";

/** Resolve the gate from already-read sources: managed > env > default (OFF). */
export function resolveLegacyOnStartLegsEnabled(input: {
  managed?: unknown;
  env?: unknown;
}): boolean {
  return (
    parseLegacyOnStartLegsEnabled(input.managed) ??
    parseLegacyOnStartLegsEnabled(input.env) ??
    DEFAULT_LEGACY_ONSTART_LEGS_ENABLED
  );
}

/** Name the winning source for the same inputs. */
export function legacyOnStartLegsSource(input: {
  managed?: unknown;
  env?: unknown;
}): LegacyOnStartLegsSource {
  if (parseLegacyOnStartLegsEnabled(input.managed) !== undefined) {
    return "managed";
  }
  if (parseLegacyOnStartLegsEnabled(input.env) !== undefined) return "env";
  return "default";
}
