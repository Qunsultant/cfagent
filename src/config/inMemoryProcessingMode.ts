/**
 * Issue #7224 (in-memory processing mode, first consumer #7223) —
 * the in-memory processing mode, externalized.
 *
 * The mode is "run processing in-memory": when ON, the composition
 * root serves the autopilot ports (and, once #7224 consolidates the
 * other roots, every port) from the in-memory adapters instead of
 * the durable stores. Precedence, in one place (see
 * src/data/createAutopilotPorts.ts for the root read):
 *   managed setting (mas_settings `processing.inMemoryEnabled`,
 *   settable through the managed-settings write surface) >
 *   env carrier (`PROCESSING_IN_MEMORY_ENABLED`) >
 *   fail-closed default OFF (false).
 *
 * The default is fail-closed on purpose: with nothing configured,
 * processing is durable (D1 when the lever is on and AGENT_DB is
 * bound, DO otherwise) — an in-memory store is never selected
 * silently or by default. An invalid managed/env value (anything
 * other than the exact strings "true"/"false") falls through to
 * the next source instead of enabling the mode — there is no value
 * that turns the mode on by accident. The mode is an explicit
 * operator choice: in-memory state is lost on isolate restart, so
 * it must never serve live traffic unless the operator asked for it.
 *
 * This module is pure (no imports): the src/config/*Modes.ts idiom
 * (a documented env var, a named built-in default, no magic value
 * in the read path).
 */

/** The pre-existing carrier shape (#3122-style env var). */
export const IN_MEMORY_MODE_ENV_VAR = "PROCESSING_IN_MEMORY_ENABLED";

/** The fail-closed default: in-memory processing is OFF unless explicitly enabled. */
export const DEFAULT_IN_MEMORY_MODE_ENABLED = false;

/** The managed-setting key (mas_settings), settable through the managed-settings write surface. */
export const IN_MEMORY_MODE_SETTING_KEY = "processing.inMemoryEnabled";

/** The exact strings "true"/"false" parse; anything else is undefined (falls through). */
export function parseInMemoryMode(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().toLowerCase();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  return undefined;
}

/** Where the effective mode came from (named for the audit trail). */
export type InMemoryModeSource = "managed" | "env" | "default";

/** Resolve the mode from already-read sources: managed > env > default (OFF). */
export function resolveInMemoryMode(input: {
  managed?: unknown;
  env?: unknown;
}): boolean {
  return (
    parseInMemoryMode(input.managed) ??
    parseInMemoryMode(input.env) ??
    DEFAULT_IN_MEMORY_MODE_ENABLED
  );
}

/** Name the winning source for the same inputs. */
export function inMemoryModeSource(input: {
  managed?: unknown;
  env?: unknown;
}): InMemoryModeSource {
  if (parseInMemoryMode(input.managed) !== undefined) return "managed";
  if (parseInMemoryMode(input.env) !== undefined) return "env";
  return "default";
}
