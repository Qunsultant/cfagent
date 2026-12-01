/**
 * #1765 (parent #1717, F-41): the ONE privacy/DSAR mode switch,
 * PRIVACY_DSAR_MODE — "standard" | "strict", case-insensitive,
 * blank/unset -> "standard", unrecognized -> "standard"
 * FAIL-CLOSED with a privacy.config_error audit.
 *
 * Resolution order (program rule): run > session > user >
 * global env > built-in (standard). The FIRST non-blank level
 * wins; an unrecognized value at the winning level fails
 * closed and does NOT fall through to a lower level.
 * Callers must log + audit privacy.config_error on invalid.
 *
 * What the modes change (NEVER-EITHER/OR: both paths stay):
 *  - standard: today's behavior — ADMT decision paths run,
 *    retention uses the registry's stated bounds, export and
 *    erasure are available on request.
 *  - strict: the privacy-maximal variant — ADMT routes to the
 *    deterministic static path unless the subject explicitly
 *    opted in, and the export payload includes the full
 *    preference + notice record. No endpoint is removed and
 *    no enforcement gate is weakened in either mode.
 *
 * SECURITY GUARD: the mode is execution-owner-set only.
 * Carriers are populated by the execution-context owner,
 * never by the request caller: a request-supplied mode
 * (body/query) is ignored, because a subject flipping their
 * own execution to a weaker mode would be a caller disabling
 * their own enforcement. Session/user carriers are honored
 * only when populated by the execution-context owner. This
 * slice sets NO production value — unset = standard.
 *
 * Pure module: no Cloudflare imports, no I/O, no network.
 * Follows the paymentsFlowModes.ts (#1735) resolver shape.
 */

import {
  levelsForSwitch,
  normalizeSwitchString,
  resolveSwitchWalk,
  type ResolvedSwitch,
  type ScopeLevels,
  type ScopedModes,
} from "./modeSwitch";

export type PrivacyDsarMode = "standard" | "strict";

export interface PrivacyDsarModeValues {
  mode?: unknown;
}

/** Phase 5 (#6983) — the one generic carrier: this is now an alias of the generic type, not a separate interface. */
export type PrivacyDsarScopedModes = ScopedModes<PrivacyDsarModeValues>;


/** Phase 5 (#6983) — the one generic level set: this is now an alias of the generic type, not a separate interface. */
export type PrivacyDsarModeScopeLevels = ScopeLevels;


/** Phase 5 (#6983) — the one generic result: this is now an alias of the generic type, not a separate interface. */
export type ResolvedPrivacyDsarModeScoped = ResolvedSwitch<PrivacyDsarMode>;


export const PRIVACY_DSAR_MODE_SWITCH = "PRIVACY_DSAR_MODE" as const;

export function privacyDsarConfigErrorEvent(): string {
  return "privacy.config_error";
}

/**
 * Phase 5 (#6983) — the private normalizer copy is retired: the one
 * normalizer is `normalizeSwitchString` in modeSwitch.ts.
 */
function normalizePrivacyModeValue(raw: unknown): PrivacyDsarMode | "invalid" | null {
  return normalizeSwitchString(raw, ["standard", "strict"]) as PrivacyDsarMode | "invalid" | null;
}

export function resolvePrivacyModeScoped(
  levels: PrivacyDsarModeScopeLevels,
): ResolvedPrivacyDsarModeScoped {
  return resolveSwitchWalk(levels, normalizePrivacyModeValue, "standard");
}
