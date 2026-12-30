/**
 * #1768 (parent #1717): ONE runtime config switch for the unified
 * API/MCP ingress layer — API_INGRESS_MODE ("legacy" | "unified").
 *
 * NEVER EITHER/OR, ALWAYS CONFIGURABLE: both paths stay in the code.
 * "legacy" is the current public-route behavior (uncapped WS upgrades,
 * per-consumer webhook header spellings); "unified" enables the WS
 * burst cap in src/api/ingress.ts. No endpoint is removed, no code
 * path is deleted, and no switch value widens access.
 *
 * Resolution order (owner directive 2026-10-26):
 *   run > session > user > global env > built-in (surface legacy).
 * First non-blank level wins; an unrecognized winning value FAILS
 * CLOSED to the surface legacy, logged via the structured logger, with NO
 * fall-through.
 *
 * SECURITY GUARD (mandatory): this switch is admin/platform-controlled
 * ONLY. The Worker wiring passes the env level alone — never a request
 * header, query parameter, or body field. A caller must never be able
 * to select "legacy" for their own request and dodge the burst cap:
 * the run/session/user levels exist for server-side callers that hold
 * verified context (the quote-mode pattern), not for request input.
 * The defect fixes in this slice (IP-keyed throttle buckets,
 * identity-header stripping on unauthenticated forwarders) are NOT
 * switched: they remove attacker-controlled input from trust
 * boundaries and do not change any legitimate outcome.
 *
 * Production value: an owner action. This slice never sets it.
 */

import { createStructuredLogger } from "../supra/supraobs/core/structuredLogger";
import { createObservabilitySink } from "../supra/supraobs/ports/createObservabilityPorts";
import {
  levelsForSwitch,
  normalizeSwitchString,
  resolveSwitchWalk,
  type ResolvedSwitch,
  type ScopeLevels,
  type ScopedModes,
} from "./modeSwitch";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "config/apiIngressModes",
});

export type ApiIngressMode = "legacy" | "unified";

export const API_INGRESS_MODE_VALUES: readonly ApiIngressMode[] = ["legacy", "unified"];

/** Phase 5 (#6983) — the one generic level set: this is now an alias of the generic type, not a separate interface. */
export type ApiIngressLevels = ScopeLevels;


/** Phase 5 (#6983) — the one generic result: this is now an alias of the generic type, not a separate interface. */
export type ResolvedApiIngressMode = ResolvedSwitch<ApiIngressMode>;

/** One switch value, as carried at session/user level. */
export interface ApiIngressModeValues {
  mode?: unknown;
}

/** Phase 5 (#6983) — apiIngress gains a *ScopedModes carrier: the session/user carriers are `ScopedModes<ApiIngressModeValues>`, not a separate interface. */
export type ApiIngressScopedModes = ScopedModes<ApiIngressModeValues>;

/**
 * Phase 5 (#6983) — the private normalizer copy is retired: the one
 * normalizer is `normalizeSwitchString` in modeSwitch.ts.
 */
function normalizeSwitchValue(raw: unknown): ApiIngressMode | "invalid" | null {
  return normalizeSwitchString(raw, API_INGRESS_MODE_VALUES) as
    | ApiIngressMode
    | "invalid"
    | null;
}

/**
 * Builds the level set from server-side values + env. Callers MUST NOT
 * pass request-derived values here (see the SECURITY GUARD above);
 * src/server.ts passes env only.
 */
export function levelsForApiIngressMode(
  serverRun: unknown,
  serverSession: unknown,
  serverUser: unknown,
  envValue: unknown,
): ApiIngressLevels {
  return { run: serverRun, session: serverSession, user: serverUser, env: envValue };
}

/** Builds the level set from the scoped carrier + run + env. */
export function levelsForApiIngressModeFromScoped(
  scoped: ApiIngressScopedModes | undefined,
  run: unknown,
  envValue: unknown,
): ApiIngressLevels {
  return levelsForSwitch(scoped, "mode", run, envValue);
}

/**
 * Phase 5 (#6983) — the private walk copy is retired: the one ordered
 * walk is `resolveSwitchWalk` in modeSwitch.ts. The invalid log line
 * is unchanged (same event, same message).
 */
export function resolveApiIngressMode(
  levels: ApiIngressLevels,
  legacy: ApiIngressMode = "legacy",
): ResolvedApiIngressMode {
  return resolveSwitchWalk(levels, normalizeSwitchValue, legacy, (source, raw) => {
    structuredLog.warn("api.config_error", {
      message: `[api.config_error] API_INGRESS_MODE unrecognized value at ${source}; failing closed to surface legacy`,
      switch: "API_INGRESS_MODE",
      level: source,
      raw,
    });
  });
}
