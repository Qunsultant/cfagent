/**
 * Issue #7224 (corrected 2026-12-05 ~08:46 EST, Mars) / #7221 —
 * the trades in-memory mode, externalized.
 *
 * The TradePort in-memory twin stays part of production code
 * under src/ (alongside the D1 adapter), as the port's
 * in-memory implementation. What changed is how it is
 * selected: ONLY through this externalized managed setting,
 * OFF by default — never silently, never by default, never by
 * a code path. The composition root (createTradePorts.ts) is
 * the one place that reads the setting; no other code path may
 * select in-memory.
 *
 * Precedence, in one place (the #6482 schedule-floor idiom —
 * src/supra/supratik/config/scheduleFrequencyFloor.ts):
 *   managed setting (mas_settings `trades.inMemoryEnabled`,
 *   settable from the settings surface) >
 *   env carrier (`TRADES_IN_MEMORY_ENABLED`) >
 *   fail-closed default OFF (false).
 *
 * Only an explicit true enables the mode: the strings "true"
 * (case-insensitive) and the boolean true. Anything else —
 * "1", "yes", "on", "false", empty, unparsable — is OFF.
 * There is no value that enables the mode by accident, and
 * with nothing configured the D1/DO resolution runs as
 * before. A dedicated UX toggle panel for this key is
 * outstanding under #7224 (file only, no build directed);
 * the key, the carrier, and the default live here so the
 * mode is externalized from the first PR that carries the
 * twin.
 *
 * This module is pure (no imports): the src/config/*Modes.ts
 * idiom (a documented env var, a named built-in default, no
 * magic value in the read path).
 */

/** The managed-setting key (mas_settings). */
export const TRADES_IN_MEMORY_SETTING_KEY = "trades.inMemoryEnabled";

/** The env carrier. */
export const TRADES_IN_MEMORY_ENV_VAR = "TRADES_IN_MEMORY_ENABLED";

/** The fail-closed default (Mars 2026-12-05 ~08:46 EST): OFF. */
export const DEFAULT_TRADES_IN_MEMORY_ENABLED = false;

/** Only an explicit true enables; anything else is undefined (falls through). */
export function parseTradesInMemoryEnabled(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().toLowerCase();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  return undefined;
}

/** Resolve the mode from already-read sources: managed > env > default (OFF). */
export function resolveTradesInMemoryEnabled(input: {
  managed?: unknown;
  env?: unknown;
}): boolean {
  return (
    parseTradesInMemoryEnabled(input.managed) ??
    parseTradesInMemoryEnabled(input.env) ??
    DEFAULT_TRADES_IN_MEMORY_ENABLED
  );
}
