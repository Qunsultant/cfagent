/**
 * User request quota policy configuration (issue #7322, SupraSet;
 * home: #7627 under CAIO #7313, moved from
 * src/supra/supraflo/config/quotaPolicy.ts).
 *
 * The one canonical definition of the per-user report-run quota
 * values (enabled, daily, weekly, monthly) — the #2842 policy that
 * used to resolve from env vars with code-literal defaults in
 * src/supra/suprasec/core/throttle/userRequestQuota.ts. The policy logic (UTC windows,
 * the gate, the D1 counter port, the audited admin override) stays
 * in src/supra/suprasec/core/throttle/userRequestQuota.ts; this module owns the VALUES:
 * one key list, one validator, one defaults record, one reader.
 *
 * Resolution precedence (the SupraSet reference pattern, mirroring
 * resolvePipelinePolicy): settings (quota.*) > env
 * (USER_REQUEST_QUOTA_*) > recorded default. The recorded default
 * is the initial value set for all tiers, PENDING CBO/owner
 * decision — no tiers, prices, or commercial terms are built, and
 * the tier → quota mapping comes from the CBO plan / owner
 * decision (#2842). Effective limits are unchanged (10/70/300).
 *
 * A missing required value refuses by name: resolveUserRequestQuota
 * throws `Missing quota config: quota.<key>` when no layer provides
 * a value (the recorded default is the last layer, so this fires
 * only when the canonical definition itself is incomplete).
 */
import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";

/** Issue #7322 — module logger on the structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraset/core/quotaPolicy",
});

/**
 * Issue #2842 — the initial value set, ALL TIERS, PENDING
 * CBO/owner decision. Moved here from
 * src/supra/suprasec/core/throttle/userRequestQuota.ts (#7322) so the config layer is
 * the one canonical definition; that module re-exports this
 * constant so existing importers keep working.
 */
export const DEFAULT_USER_REQUEST_QUOTA = {
  enabled: true,
  daily: 10,
  weekly: 70,
  monthly: 300,
} as const;

/**
 * Issue #7322 — every `quota.*` key the resolver reads, in one
 * list. The single source for which settings exist: the settings
 * reader, the settings route's validation, and the UI all enumerate
 * these keys — never a second list.
 */
export const QUOTA_POLICY_SETTING_KEYS: ReadonlyArray<string> = [
  "quota.enabled",
  "quota.daily",
  "quota.weekly",
  "quota.monthly",
];

/**
 * Issue #7322 — the resolver's defaults as stored-setting strings,
 * for the settings route + UI: a field with no stored value renders
 * this. Derived from {@link DEFAULT_USER_REQUEST_QUOTA} — never a
 * second literal set, so a default change lands in the UI with no
 * edit here.
 */
export const QUOTA_POLICY_DEFAULTS: Record<string, string> = {
  "quota.enabled": DEFAULT_USER_REQUEST_QUOTA.enabled ? "1" : "0",
  "quota.daily": String(DEFAULT_USER_REQUEST_QUOTA.daily),
  "quota.weekly": String(DEFAULT_USER_REQUEST_QUOTA.weekly),
  "quota.monthly": String(DEFAULT_USER_REQUEST_QUOTA.monthly),
};

/**
 * Issue #7322 — build the settings map the resolver takes from any
 * per-user settings reader (the D1 settings store, scoped to the
 * run owner). Only keys the resolver reads are ever asked for, and
 * only non-null values are carried — an absent key stays env-only,
 * never an empty string.
 */
export function readUserRequestQuotaSettings(
  read: (key: string) => string | null,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const key of QUOTA_POLICY_SETTING_KEYS) {
    const value = read(key);
    if (value !== null && value !== undefined) out[key] = value;
  }
  return out;
}

/** Minimal shape of the D1 settings store (createD1McpStore). */
export interface QuotaSettingsStore {
  listSettings(scopeId: string): Promise<Record<string, string>>;
}

/**
 * Issue #7322 — read the quota settings for one user from the D1
 * settings store, the same store the quota settings route writes
 * (per-user scope, mirroring the pipeline-policy route). A store
 * failure reads as no settings (env/default resolution still
 * enforces a complete policy); it is logged, never silent, and
 * never fails the gate — the counter-store failure is the
 * fail-closed path, not the settings read.
 */
export async function readUserRequestQuotaSettingsFromStore(
  store: QuotaSettingsStore,
  userLogin: string,
): Promise<Record<string, string | undefined>> {
  let all: Record<string, string>;
  try {
    all = await store.listSettings(userLogin);
  } catch (err) {
    structuredLog.warn("quota_policy.settings_read_failed", {
      message: `[quotaPolicy] quota settings read failed for ${userLogin} — resolving env/default only`,
      userLogin,
      error: err instanceof Error ? err.message : String(err),
    });
    return {};
  }
  return readUserRequestQuotaSettings((key) => all[key] ?? null);
}

/**
 * Issue #7322 — validate one settings write by name, for the
 * settings route (and any other writer). Returns an error message
 * or null when the value is acceptable. Refused by name, never
 * clamped: a write that reads back differently from what the
 * operator asked for is a lie, so out-of-range values are errors
 * here even though the resolver falls back at read time.
 */
export function validateUserRequestQuotaSetting(key: string, value: string): string | null {
  if (!QUOTA_POLICY_SETTING_KEYS.includes(key)) return `unknown quota setting: ${key}`;
  const v = String(value).trim();
  if (v === "") return `${key} must not be empty`;
  if (key === "quota.enabled") {
    if (!["1", "true", "on", "yes", "0", "false", "off", "no"].includes(v.toLowerCase())) {
      return `${key} must be true or false`;
    }
    return null;
  }
  // quota.daily / quota.weekly / quota.monthly: a whole number of
  // runs, >= 1. No upper bound: today's env resolution accepts any
  // integer >= 1, and a bound would be a behavior change.
  const n = Number(v);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return `${key} must be a whole number`;
  if (n < 1) return `${key} must be 1 or more`;
  return null;
}
