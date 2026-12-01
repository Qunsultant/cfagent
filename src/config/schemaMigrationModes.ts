/**
 * #1767 (parent #1717, slice F-37/F-38): the ONE runtime config
 * switch for the DO SQLite schema-migration framework.
 *
 * SCHEMA_MIGRATION_MODE: "managed" | "legacy" (Worker env var,
 * non-secret, owner-set; this slice sets NO production value —
 * production values are an owner action).
 *
 *  - "managed": a store's ensureSchema applies its declared,
 *    versioned migrations through src/data/doSchemaMigrations.ts
 *    and records each one in the mas_schema_migrations ledger
 *    (marker-LAST: the ledger row is written only after the
 *    migration's statements succeed).
 *  - "legacy": the store's existing inline table-creation
 *    path, byte-identical to current behavior.
 *
 * Built-in default is "legacy" (current behavior — unset changes
 * nothing). Resolution order (owner directive 2026-10-26):
 *   run > session > user > global env > built-in (legacy).
 * Carriers: run = the per-run value on the execution context
 * (set by the execution owner for that run, never by the request
 * caller — the switch governs schema writes, and a caller-supplied
 * run value must never flip their own execution's DDL path);
 * session / user = the optional scopedSchemaMigrationModes carrier
 * on the execution context (populated by the execution-context
 * owner); global env = the Worker env var. A blank/unset level
 * falls through to the next level. The FIRST non-blank level wins;
 * if that value is unrecognized, resolution FAILS CLOSED to
 * legacy (invalid=true, level = the winning level) and does NOT
 * fall through to a lower level. Callers must log + audit
 * schema.config_error on invalid.
 *
 * Pure module: no Cloudflare imports, no I/O, no network — the
 * port is the resolver, and the data layer consumes it
 * (port-first, cloud-native but cloud-agnostic blueprint
 * #1795/#1798). The resolver is a pure function of its levels:
 * no module state, so two runs resolving different modes can
 * never confuse each other through shared mutable state.
 *
 * SECURITY GUARD: this switch governs a schema-write mechanism,
 * not an enforcement gate, but the guard still applies in full —
 * no scoped carrier is ever populated from request input, so no
 * caller can flip their own execution between managed and legacy
 * DDL. IAAA gates are untouched by this switch in every mode.
 *
 * Boundary, stated honestly: in production today only global env
 * is settable — the run/session/user carriers are honored in
 * resolution order and unit-pinned, but no production caller
 * populates them yet (the same boundary as #1721–#1728/#1735).
 * The one production wiring in this slice is the screener's
 * run-lock composition root, which resolves from Worker env.
 */

import {
  levelsForSwitch,
  normalizeSwitchString,
  resolveSwitchWalk,
  type ResolvedSwitch,
  type ScopeLevels,
  type ScopedModes,
} from "./modeSwitch";

export type SchemaMigrationMode = "managed" | "legacy";

/** One switch value, as carried at session/user level. */
export interface SchemaMigrationModeValues {
  mode?: unknown;
}

/** Session/user carriers for the schema-migration switch. */
/** Phase 5 (#6983) — the one generic carrier: this is now an alias of the generic type, not a separate interface. */
export type SchemaMigrationScopedModes = ScopedModes<SchemaMigrationModeValues>;

/** One level set of the resolution order. Blank/unset falls through. */
/** Phase 5 (#6983) — the one generic level set: this is now an alias of the generic type, not a separate interface. */
export type SchemaMigrationModeScopeLevels = ScopeLevels;

/** Phase 5 (#6983) — the one generic result: this is now an alias of the generic type, not a separate interface. */
export type ResolvedSchemaMigrationMode = ResolvedSwitch<SchemaMigrationMode>;

export const SCHEMA_MIGRATION_MODE_SWITCH = "SCHEMA_MIGRATION_MODE" as const;

/** Audit event emitted when a switch value fails closed. */
export function schemaMigrationConfigErrorEvent(): string {
  return "schema.config_error";
}

/**
 * Phase 5 (#6983) — the private normalizer copy is retired: the one
 * normalizer is `normalizeSwitchString` in modeSwitch.ts.
 */
function normalizeModeValue(raw: unknown): SchemaMigrationMode | "invalid" | null {
  return normalizeSwitchString(raw, ["managed", "legacy"]) as SchemaMigrationMode | "invalid" | null;
}

/**
 * Resolves SCHEMA_MIGRATION_MODE over run > session > user > env >
 * builtin (legacy). First non-blank level wins; an unrecognized
 * winning value fails closed to legacy (invalid=true) without
 * falling through to a lower level.
 */
export function resolveSchemaMigrationMode(
  levels: SchemaMigrationModeScopeLevels,
): ResolvedSchemaMigrationMode {
  return resolveSwitchWalk(levels, normalizeModeValue, "legacy");
}

