// @vitest-environment node
/**
 * Issue #3827 — feature flags per user class.
 *
 * Pins:
 * - Class resolution: effective tier + credit balance → the class
 *   (free-with-credits is Free with credits > 0; nothing else
 *   changes the class — the unlimited-free grant does not).
 * - Default: no class, or a class with no grant entry, means the
 *   global flags unchanged — today's behaviour is the default.
 * - Grant exactness: a free-with-credits user sees exactly the
 *   products their class is granted, and no others; a global OFF
 *   always wins; non-surface flags always follow global.
 * - Grant change: the same class under a different grants config
 *   resolves differently — a grant change needs no code change.
 * - Config shape: every grant names a known flag inside the
 *   product surface, and the surface set equals the computed union
 *   (tab-map values + options/surface parents) — a new product
 *   flag must update the config, or this pin fails.
 */
import { describe, expect, it } from "vitest";
import { resolveUserClass } from "../src/data/commercialPorts";
import {
  CLASS_GRANTS,
  isFlagGrantedThroughParents,
  resolveEffectiveFlags,
} from "../src/client/featureFlagClasses";
import {
  getClientFeatureFlags,
  isTabFeatureEnabled,
  TAB_TO_FEATURE_MAP,
} from "../src/client/featureFlags";
import {
  ALL_FEATURE_FLAGS,
  isKnownFeatureFlag,
  OPTIONS_PRODUCT_FLAG_PARENTS,
  SURFACE_FLAG_PARENTS,
} from "../src/features/featureFlagPorts";

/** Every known flag ON — the global map a fully-enabled tenant sees. */
function allOn(): Record<string, boolean> {
  return Object.fromEntries(ALL_FEATURE_FLAGS.map((flag) => [flag, true]));
}

describe("user class resolution (#3827)", () => {
  it("derives free-with-credits from Free + credits", () => {
    expect(resolveUserClass("Free", 0)).toBe("free");
    expect(resolveUserClass("Free", 0.01)).toBe("free-with-credits");
    expect(resolveUserClass("Free", 25)).toBe("free-with-credits");
  });

  it("derives pay-per-use and subscribed from tier alone", () => {
    expect(resolveUserClass("PayPerUse", 0)).toBe("pay-per-use");
    expect(resolveUserClass("PayPerUse", 100)).toBe("pay-per-use");
    expect(resolveUserClass("Subscribed", 0)).toBe("subscribed");
    expect(resolveUserClass("Subscribed", 100)).toBe("subscribed");
  });

  it("falls back to free on a negative balance (a record that should never exist)", () => {
    expect(resolveUserClass("Free", -5)).toBe("free");
  });
});

describe("per-class flag resolution (#3827)", () => {
  it("returns the global flags unchanged with no class (the default)", () => {
    const global = allOn();
    expect(resolveEffectiveFlags(null, global)).toEqual(global);
    expect(resolveEffectiveFlags(undefined, global)).toEqual(global);
  });

  it("returns the global flags unchanged for a class with no grant entry", () => {
    const global = allOn();
    expect(resolveEffectiveFlags("free", global)).toEqual(global);
    expect(resolveEffectiveFlags("subscribed", global)).toEqual(global);
    expect(resolveEffectiveFlags("pay-per-use", global)).toEqual(global);
  });

  it("grants free-with-credits exactly its configured products, and no others", () => {
    const effective = resolveEffectiveFlags("free-with-credits", allOn());
    // Granted directly.
    expect(effective.screener).toBe(true);
    expect(effective.options_screener).toBe(true);
    expect(effective.payment_assurance).toBe(true);
    // Granted through the options_screener parent chain.
    for (const flag of Object.keys(OPTIONS_PRODUCT_FLAG_PARENTS)) {
      expect(effective[flag]).toBe(true);
    }
    expect(effective.broker_panel_contract).toBe(true);
    // In scope but not granted: hidden even though globally ON.
    for (const flag of [
      "schedules",
      "autopilot",
      "trading_orders",
      "voice_trading",
      "social_publishing",
      "nlq",
      "payments",
    ]) {
      expect(effective[flag]).toBe(false);
    }
    // Outside the product surface: always the global value.
    for (const flag of [
      "options_research",
      "monetization",
      "goal_workflow",
      "enrichment_alpaca",
      "research_engine_cutover",
      "research_engine_direct_rollback",
      "schedule_chat",
      "schedule_nlq",
    ]) {
      expect(effective[flag]).toBe(true);
    }
  });

  it("a global OFF always wins over a grant (kill-switch semantics)", () => {
    const global = { ...allOn(), screener: false, options_screener: false };
    const effective = resolveEffectiveFlags("free-with-credits", global);
    expect(effective.screener).toBe(false);
    expect(effective.options_screener).toBe(false);
    // The child's own global value rules: an explicitly-ON child is
    // not hidden by its parent's OFF — the same rule the server
    // adapters follow (an explicit flag never consults its parent).
    // The client receives the already-inherited map, so it applies
    // the grant per flag, never re-derives inheritance.
    expect(effective.options_best_trade).toBe(true);
    expect(effective.payment_assurance).toBe(true);
  });

  it("a grant change is reflected with no code change (the config path)", () => {
    const global = allOn();
    const changed = {
      classes: {
        "free-with-credits": { grants: ["autopilot"] },
      },
      productSurfaceFlags: CLASS_GRANTS.productSurfaceFlags,
    };
    const effective = resolveEffectiveFlags("free-with-credits", global, changed);
    expect(effective.autopilot).toBe(true);
    expect(effective.screener).toBe(false);
    expect(effective.options_screener).toBe(false);
  });

  it("grants a parent's children but never a parent's siblings", () => {
    const granted = new Set(["options_screener"]);
    expect(isFlagGrantedThroughParents("options_best_trade", granted)).toBe(true);
    expect(isFlagGrantedThroughParents("options_screener", granted)).toBe(true);
    expect(isFlagGrantedThroughParents("screener", granted)).toBe(false);
    expect(isFlagGrantedThroughParents("autopilot", granted)).toBe(false);
  });

  it("the shipped config grants only known product-surface flags", () => {
    const surface = new Set(CLASS_GRANTS.productSurfaceFlags);
    for (const [userClass, entry] of Object.entries(CLASS_GRANTS.classes)) {
      expect(["free", "free-with-credits", "pay-per-use", "subscribed"]).toContain(userClass);
      for (const flag of entry.grants) {
        expect(isKnownFeatureFlag(flag)).toBe(true);
        expect(surface.has(flag)).toBe(true);
      }
    }
  });

  it("the product surface equals the computed union (tab values + parents)", () => {
    const expected = new Set<string>([
      ...Object.values(TAB_TO_FEATURE_MAP).filter(
        (flag): flag is string => typeof flag === "string",
      ),
      ...Object.keys(OPTIONS_PRODUCT_FLAG_PARENTS),
      ...Object.keys(SURFACE_FLAG_PARENTS),
    ]);
    expect(new Set(CLASS_GRANTS.productSurfaceFlags)).toEqual(expected);
  });
});

describe("class-aware tab gating (#3827)", () => {
  it("a free-with-credits user sees exactly the granted tabs", () => {
    const effective = resolveEffectiveFlags("free-with-credits", allOn());
    expect(isTabFeatureEnabled("screeners", effective)).toBe(true);
    expect(isTabFeatureEnabled("options", effective)).toBe(true);
    expect(isTabFeatureEnabled("options-screener", effective)).toBe(true);
    expect(isTabFeatureEnabled("payment-assurance", effective)).toBe(true);
    expect(isTabFeatureEnabled("autopilot", effective)).toBe(false);
    expect(isTabFeatureEnabled("order", effective)).toBe(false);
    expect(isTabFeatureEnabled("schedules", effective)).toBe(false);
    expect(isTabFeatureEnabled("voice", effective)).toBe(false);
    expect(isTabFeatureEnabled("payments", effective)).toBe(false);
    // Core ungated tabs stay accessible for every class.
    expect(isTabFeatureEnabled("chat", effective)).toBe(true);
  });

  it("getClientFeatureFlags falls back to the global defaults with no class loaded", () => {
    // Node env: no window, no cached platform context — the dev
    // fallback, un-narrowed. The class can only narrow once the
    // store has loaded (Chat bootstrap); until then this is today.
    expect(getClientFeatureFlags()).toEqual({
      screener: true,
      options_screener: true,
      schedules: true,
    });
  });
});
