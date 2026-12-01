/**
 * Phase 5 of the universal env context programme (#6983) — the ONE
 * mode vocabulary.
 *
 * Before this module, the 17 true mode-switch families in
 * `src/config/*Modes.ts` each carried their own copies of the same
 * mechanism: a scope-carrier interface, a levels interface, a
 * `Resolved*` result interface (with a `level` field whose
 * vocabulary differed per family), a private `normalize*` copy,
 * and a private ordered-walk copy. The walks differed in length
 * (4 levels vs the full 7 vs 2 vs env-only) and the result shapes
 * differed (`level` vs `source` vs no level at all).
 *
 * This module is the one mechanism every family now resolves
 * through:
 *   - one cascade: `OtelResolutionSource` (run > session > user >
 *     runtime > env > file > builtin), defined in otelModes.ts and
 *     imported here as a type only (no runtime edge — otelModes
 *     imports this module for the walk, so a value import back
 *     would be a cycle).
 *   - one generic carrier: `ScopeLevels` + `ScopedModes<TValues>`.
 *   - one generic result: `ResolvedSwitch<TValue, TSource, TField>`
 *     (`{mode, invalid, raw?, source}` by default; see the TField
 *     note below). The `level` field is retired everywhere.
 *   - one normalizer protocol + one ordered walk:
 *     `normalizeSwitchString` for the common trim/lowercase/
 *     membership case, `resolveSwitchWalk` for the walk itself.
 *     Per-switch parsers stay as tiny `(raw) => T | "invalid" |
 *     null` functions the family passes in — the parser is the
 *     switch's value domain, the walk is the shared mechanism.
 *
 * Walk semantics (pinned by tests/mode_switch_6983.test.ts and by
 * the families' own suites, which keep passing unchanged):
 *   - the FIRST non-blank level wins; blank/unset falls through;
 *   - an unrecognized value at the winning level FAILS CLOSED to
 *     the builtin with `invalid: true` and does NOT fall through
 *     to a lower level;
 *   - every level blank resolves to the builtin with
 *     `invalid: false` and `source: "builtin"`.
 *
 * Shared words (the one mode vocabulary):
 *   - `SurfaceMode` ("mcp" | "rest") is the one surface pair —
 *     the ≥4 separate "mcp"|"rest" types merge into this one,
 *     and adsRevenue's "route"|"mcp" variant maps route→rest.
 *   - `BooleanMode` ("on" | "off") is the one boolean pair —
 *     the chatNlq + screener types merge into this one.
 *   - `TradingMode` ("paper" | "live") is the one trading-mode
 *     pair — TEST/PROD and sandbox|live are retired as values
 *     (the `environment.ts` mapping stays only as a
 *     display/compat shim at the E*TRADE boundary).
 * Domain-specific pairs ("hitl"|"immediate", "managed"|"legacy",
 * "auto"|"fresh", …) stay as values but resolve through this
 * same walk, with their builtin declared once per switch.
 *
 * TField note (deliberate, documented): OTEL's resolved values
 * name their value field after the switch (`enabled`, `exporter`,
 * `level`, `ratio`, `settings`) and ~200 call sites read those
 * names; the screener ND gate likewise reads `enabled`. Renaming
 * every such field to `mode` would be churn with no behaviour
 * benefit, so `ResolvedSwitch` carries the value-field name as
 * its third parameter (default `"mode"`). The carrier type, the
 * invalid/raw/source protocol, and the walk are still one. The
 * drift pin (tests/mode_vocabulary_drift_6983.test.ts) asserts
 * every `Resolved*` in `src/config/` is a `ResolvedSwitch` alias
 * — no `interface Resolved*` declaration may reappear.
 *
 * TSource note (deliberate, documented): the registry-backed
 * families (chatNlq, screener) resolve through
 * `agentConfigResolver`, whose layers name two sources the
 * cascade has no name for — "stored" (the tenant stored layer)
 * and "pin" (an operator pin freezing the choice). Those stay
 * as `AgentConfigSource` values on those families'
 * `ResolvedSwitch<T, AgentConfigSource>` results; the issue
 * renames only the registry's "default" → "builtin" to match
 * `OtelResolutionSource`. The field is `source` everywhere.
 */

import type { OtelResolutionSource } from "./otelModes";

/**
 * One level set of the resolution order. Blank/unset falls
 * through. This is the shape every family's `*ScopeLevels`
 * interface had (run/session/user/env), extended with the two
 * levels the 15 standard families were missing: `runtime`
 * (a platform-admin override, read at runtime without a
 * redeploy) and `file` (the extended environment.config.json).
 * OTEL already had all six; the rest gain them by aliasing
 * this type.
 */
export interface ScopeLevels {
  run?: unknown;
  session?: unknown;
  user?: unknown;
  /**
   * The runtime override level: the value a platform admin set
   * through the config port, read at runtime without a redeploy.
   * It sits between user and env: the execution-owner carriers
   * (run/session/user) still win, and the runtime store replaces
   * the deploy-time env/file source.
   */
  runtime?: unknown;
  env?: unknown;
  file?: unknown;
}

/**
 * Session/user carriers for one family's switches, as carried
 * by an execution context (or, after Phase 5, resolved into a
 * `UniversalEnvContext` mode section). `TValues` is the family's
 * per-switch values object (each key one switch's raw value).
 */
export interface ScopedModes<TValues> {
  session?: TValues;
  user?: TValues;
}

/**
 * The one generic switch result. `TValue` is the switch's value
 * domain; `TSource` is the source vocabulary (the cascade's
 * `OtelResolutionSource` by default; `AgentConfigSource` for the
 * registry-backed families); `TField` is the value-field name
 * (`"mode"` by default — see the header note for the OTEL /
 * screener `enabled` / `exporter` / `level` / `ratio` /
 * `settings` variants).
 */
export type ResolvedSwitch<
  TValue,
  TSource extends string = OtelResolutionSource,
  TField extends string = "mode",
> = {
  [K in TField]: TValue;
} & {
  /** True only when the winning level held an unrecognized value. */
  invalid: boolean;
  /** The raw winning value, when it was a string (preserved for audit). */
  raw?: string;
  /** Which level won, or "builtin" when every level was blank. */
  source: TSource;
};

/** The one surface pair: "mcp" | "rest". */
export type SurfaceMode = "mcp" | "rest";

/** The one boolean pair: "on" | "off". */
export type BooleanMode = "on" | "off";

/** The one trading-mode pair: "paper" | "live". */
export type TradingMode = "paper" | "live";

/** The one cascade, in resolution order. */
export const MODE_CASCADE: readonly OtelResolutionSource[] = [
  "run",
  "session",
  "user",
  "runtime",
  "env",
  "file",
  "builtin",
] as const;

/**
 * A per-switch value parser: the switch's value domain as a
 * function of one raw level value. `null` = blank/unset (fall
 * through); `"invalid"` = unrecognized (fail closed, no
 * fall-through); otherwise the parsed value.
 */
export type SwitchNormalizer<T> = (raw: unknown) => T | "invalid" | null;

/**
 * The common string normalizer: trim + lowercase, blank → null,
 * non-string → "invalid", membership in `allowed` → the value,
 * anything else → "invalid". The ~20 private `normalize*` copies
 * across the families were this shape with different `allowed`
 * sets; they now call this (or a per-switch parser for the
 * non-string domains — booleans, numbers, aliased values).
 */
export function normalizeSwitchString(
  raw: unknown,
  allowed: readonly string[],
): string | "invalid" | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") return "invalid";
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return null;
  if ((allowed as readonly string[]).includes(normalized)) return normalized;
  return "invalid";
}

/**
 * The one ordered walk: run > session > user > runtime > env >
 * file > builtin. First non-blank level wins; an invalid winner
 * fails closed to `builtin` with `invalid: true` and no
 * fall-through; every level blank resolves to `builtin` with
 * `invalid: false` and `source: "builtin"`. The `raw` is the
 * winning level's raw string when it was a string (preserved
 * for audit), exactly as the families' private walks recorded
 * it. `onInvalid` is an optional hook for the caller's log +
 * audit on fail-closed (the families' resolvers keep owning
 * their own log/audit, as before — this walk never logs).
 */
export function resolveSwitchWalk<T, TField extends string = "mode">(
  levels: ScopeLevels,
  normalize: SwitchNormalizer<T>,
  builtin: T,
  onInvalid?: (source: OtelResolutionSource, raw: string | undefined) => void,
  field: TField = "mode" as TField,
): ResolvedSwitch<T, OtelResolutionSource, TField> {
  const ordered: Array<[OtelResolutionSource, unknown]> = [
    ["run", levels.run],
    ["session", levels.session],
    ["user", levels.user],
    ["runtime", levels.runtime],
    ["env", levels.env],
    ["file", levels.file],
  ];
  for (const [source, value] of ordered) {
    const normalized = normalize(value);
    if (normalized === null) continue;
    if (normalized === "invalid") {
      const raw = typeof value === "string" ? value : undefined;
      onInvalid?.(source, raw);
      return {
        [field]: builtin,
        invalid: true,
        raw,
        source,
      } as unknown as ResolvedSwitch<T, OtelResolutionSource, TField>;
    }
    return {
      [field]: normalized,
      invalid: false,
      raw: typeof value === "string" ? value : undefined,
      source,
    } as unknown as ResolvedSwitch<T, OtelResolutionSource, TField>;
  }
  return {
    [field]: builtin,
    invalid: false,
    raw: undefined,
    source: "builtin",
  } as unknown as ResolvedSwitch<T, OtelResolutionSource, TField>;
}

/**
 * Re-resolve a boundary-resolved switch with a run-level
 * override: the `UniversalEnvContext` mode sections carry the
 * run-less resolution (session > user > runtime > env > file >
 * builtin); a handler holding an execution-owner run value
 * applies it on top without re-running the whole cascade. A
 * blank run value keeps the section's answer; an invalid run
 * value fails closed to the builtin; a valid run value wins
 * with `source: "run"`.
 */
export function resolveSwitchWithRun<T, TField extends string = "mode">(
  base: ResolvedSwitch<T, OtelResolutionSource, TField>,
  run: unknown,
  normalize: SwitchNormalizer<T>,
  builtin: T,
  onInvalid?: (source: OtelResolutionSource, raw: string | undefined) => void,
  field: TField = "mode" as TField,
): ResolvedSwitch<T, OtelResolutionSource, TField> {
  const normalized = normalize(run);
  if (normalized === null) return base;
  if (normalized === "invalid") {
    const raw = typeof run === "string" ? run : undefined;
    onInvalid?.("run", raw);
    return {
      [field]: builtin,
      invalid: true,
      raw,
      source: "run",
    } as unknown as ResolvedSwitch<T, OtelResolutionSource, TField>;
  }
  return {
    [field]: normalized,
    invalid: false,
    raw: typeof run === "string" ? run : undefined,
    source: "run",
  } as unknown as ResolvedSwitch<T, OtelResolutionSource, TField>;
}

/**
 * Builds the level set for one switch from a scoped carrier +
 * the run / runtime / env / file values. `key` is the switch's
 * key in the family's values object. The 15 standard families'
 * `levelsFor*` builders were this shape (without runtime/file);
 * they now call this.
 */
export function levelsForSwitch<TValues>(
  scoped: ScopedModes<TValues> | undefined,
  key: keyof TValues,
  run: unknown,
  envValue: unknown,
  extra?: { runtime?: unknown; file?: unknown },
): ScopeLevels {
  return {
    run,
    session: scoped?.session?.[key],
    user: scoped?.user?.[key],
    runtime: extra?.runtime,
    env: envValue,
    file: extra?.file,
  };
}

/**
 * Rebuilds the level set for one switch from a composed section
 * value plus a per-request run value. The section records the
 * run-less cascade outcome (winning level + winning raw); the
 * rebuild puts that raw back at its winning level, so the
 * family's resolver re-walks to the identical answer with the
 * caller's own legacy — the section's builtin never leaks into a
 * handler whose legacy differs (reads "none" vs "rest", order
 * "trading" vs "market-data", quote's per-route legacies). The
 * one-builtin-per-switch reconciliation is a follow-up under
 * #6983; until it lands, handlers keep passing their legacy.
 *
 * Exactness: a valid outcome re-walks to the same value, raw,
 * and source; an invalid outcome with a STRING raw re-walks to
 * the same invalid + raw. ONE limitation, test-only in practice:
 * an invalid outcome whose winning raw was NOT a string (a
 * non-string carrier/env value — Worker env vars are strings,
 * so this reaches production only through a malformed file
 * value) re-walks to the builtin instead of invalid, because the
 * offending value itself is not preserved — only its audit raw
 * (undefined for non-strings) is. The family resolvers' own
 * invalid tests keep pinning that path directly.
 */
export function levelsFromOutcome<T, TField extends string = "mode">(
  resolved: ResolvedSwitch<T, OtelResolutionSource, TField>,
  run: unknown,
  field: TField = "mode" as TField,
): ScopeLevels {
  const levels: ScopeLevels = { run };
  const source = resolved.source;
  if (source === "builtin") return levels;
  levels[source] = resolved.raw ?? resolved[field];
  return levels;
}
