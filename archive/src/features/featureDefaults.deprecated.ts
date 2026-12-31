/** @deprecated superseded-by: src/supra/supraset/core/featureDefaults.ts (#7665 residency slice 1; consumers import @supra/set; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Shared externalized feature flag defaults reader (#7476).
 *
 * Reads `defaults.features` from `src/config/environment.config.json` once so
 * both Cloudflare Flagship (`CfFlagshipAdapter`) and env-based runtimes
 * (`EnvFeatureFlagAdapter`) resolve identical, configurable defaults across
 * production and local environments without hardcoded per-flag booleans.
 */

import environmentConfig from "../config/environment.config.json";
import {
  DEFAULT_MONETIZATION_FLAG_VALUE,
  DEFAULT_SCHEDULE_CHAT_FLAG_VALUE,
  DEFAULT_SCHEDULE_NLQ_FLAG_VALUE,
} from "./featureFlagPorts";

const FALLBACK_INTERFACE_DEFAULTS: Readonly<Record<string, boolean>> = {
  monetization: DEFAULT_MONETIZATION_FLAG_VALUE,
  schedule_chat: DEFAULT_SCHEDULE_CHAT_FLAG_VALUE,
  schedule_nlq: DEFAULT_SCHEDULE_NLQ_FLAG_VALUE,
};

function toCamelCaseKey(snakeKey: string): string {
  return snakeKey.replace(/_([a-z0-9])/g, (_match, char: string) => char.toUpperCase());
}

/**
 * Look up an explicit default boolean configured in `environment.config.json`
 * (`defaults.features`) for a canonical snake_case feature flag name.
 * Returns `undefined` when the flag has no explicit entry in config.
 */
export function getConfiguredFeatureDefault(flag: string): boolean | undefined {
  const features = (
    environmentConfig as { defaults?: { features?: Record<string, unknown> } }
  )?.defaults?.features;
  if (!features || typeof features !== "object") {
    return undefined;
  }

  const camelKey = toCamelCaseKey(flag);
  const candidate = camelKey in features ? features[camelKey] : features[flag];
  return typeof candidate === "boolean" ? candidate : undefined;
}

/**
 * Resolve the single consistent default value for a feature flag across both
 * Flagship fallback and env adapters.
 */
export function readConfiguredFeatureDefault(flag: string): boolean {
  const configured = getConfiguredFeatureDefault(flag);
  if (typeof configured === "boolean") {
    return configured;
  }
  return FALLBACK_INTERFACE_DEFAULTS[flag] ?? false;
}
