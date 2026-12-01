/**
 * Issue #3827 — feature flags per user class.
 *
 * The flag layer resolves per user class (tier/status); free with
 * credits is the first class. The class is derived server-side by
 * the nav-availability endpoint (resolveUserClass, from the
 * effective tier + the account's credit balance) and reaches the
 * client through the ONE platform-context store — the client never
 * derives the class itself.
 *
 * Semantics (pinned by tests/feature_flag_classes_3827.test.ts):
 * - No class (context not loaded yet) or a class with no grant
 *   entry → the global flags unchanged: today's behaviour is the
 *   default, and the grant is an override, never a second default.
 * - A class WITH a grant entry sees exactly its granted products:
 *   for every product-surface flag, effective = global AND granted.
 *   A global OFF always wins (the kill-switch rule the flag layer
 *   already follows: an explicit OFF beats every parent), so a
 *   grant can only hide, never show.
 * - A grant names a product flag; its children follow it through
 *   the existing parent chain (getFeatureFlagParent): granting
 *   options_screener grants every options_* sub-product and the
 *   broker panel contract. A class entry that grants a parent never
 *   needs to re-list the children.
 * - Flags outside the product surface (monetization, goal_workflow,
 *   schedule_chat/nlq, research-engine cutovers, enrichment) are
 *   infrastructure gates, not products: they always follow the
 *   global flags. The surface set lives in the grants config
 *   (feature-flag-classes.json) and the scope pin proves it equals
 *   the computed union (tab-map values + options/surface parents).
 *
 * Grants are configuration, not code: changing a class's grants is
 * an edit to feature-flag-classes.json — no logic change, and the
 * grant-change pin proves the same class resolves differently
 * under a different config with no code touched.
 *
 * Wiring: getClientFeatureFlags() (featureFlags.tsx) applies this
 * resolver to the server-injected flags using the cached platform
 * context, so every existing gate (isTabFeatureEnabled,
 * isOptionsProductEnabled) becomes class-aware with no call-site
 * change. The server routes remain the enforcement point for the
 * GLOBAL flag; server-route class enforcement is a follow-on, not
 * this slice.
 */
import grantsConfig from "./feature-flag-classes.json";
import { getFeatureFlagParent } from "../features/featureFlagPorts";
import type { UserClass } from "../data/commercialPorts";

export interface FeatureFlagClassConfig {
  classes: Record<string, { grants: string[] }>;
  productSurfaceFlags: string[];
}

export const CLASS_GRANTS: FeatureFlagClassConfig = grantsConfig as FeatureFlagClassConfig;

/**
 * Whether a flag is granted — directly, or through an ancestor in
 * the existing parent chain (a granted parent grants its children).
 * The walk is bounded by a visited set: the parent maps are static
 * and acyclic, and a cycle (if one ever appears) reads as
 * ungranted rather than looping.
 */
export function isFlagGrantedThroughParents(
  flag: string,
  granted: ReadonlySet<string>,
): boolean {
  const seen = new Set<string>();
  let current: string | null = flag;
  while (current !== null && !seen.has(current)) {
    if (granted.has(current)) return true;
    seen.add(current);
    current = getFeatureFlagParent(current);
  }
  return false;
}

/**
 * The effective flags for one user class: the global flags, narrowed
 * by the class's grant where the class has one. Pure — the config
 * argument exists so tests can prove a grant change with no code
 * change; production callers omit it and read the shipped config.
 */
export function resolveEffectiveFlags(
  userClass: UserClass | null | undefined,
  globalFlags: Record<string, boolean>,
  config: FeatureFlagClassConfig = CLASS_GRANTS,
): Record<string, boolean> {
  const entry = userClass ? config.classes[userClass] : undefined;
  if (!entry) return { ...globalFlags };
  const granted = new Set(entry.grants);
  const surface = new Set(config.productSurfaceFlags);
  const effective: Record<string, boolean> = {};
  for (const [flag, value] of Object.entries(globalFlags)) {
    if (!surface.has(flag)) {
      effective[flag] = value;
      continue;
    }
    effective[flag] =
      value === true && isFlagGrantedThroughParents(flag, granted);
  }
  return effective;
}

/** The product-surface flags this slice's grants govern. */
export function getProductSurfaceFlags(
  config: FeatureFlagClassConfig = CLASS_GRANTS,
): string[] {
  return [...config.productSurfaceFlags];
}
