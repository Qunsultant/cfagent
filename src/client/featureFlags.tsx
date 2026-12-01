/**
 * Issue #1806: Client-side Feature Flag Registry & Helpers.
 */
import React from "react";
import type { FeatureFlag } from "../config/featureFlags";
import type { NavTabId } from "./components/NavigationMenu";
import { Badge, Card, CardHeader } from "./components/ui";
import { getCachedPlatformContext } from "./platformContextStore";
import { resolveEffectiveFlags } from "./featureFlagClasses";

declare global {
  interface Window {
    __FEATURES__?: Record<string, boolean>;
  }
}

/**
 * Maps Navigation tabs to their controlling feature flags.
 * If a tab has no entry, it is considered core/always accessible.
 */
export const TAB_TO_FEATURE_MAP: Partial<Record<NavTabId, FeatureFlag>> = {
  screeners: "screener",
  // Issue #4626: the screeners address retired onto the Assets Hub, so
  // the hub carries the screener gate now (the screeners entry stays
  // for the redirect source's fallback check).
  "assets-hub": "screener",
  scanner: "screener",
  reports: "screener",
  docs: "screener",
  schedules: "schedules",
  // Issue #2596: the options tab and the new top-level Options
  // Screener page are gated by the options parent flag, which
  // inherits options_research when absent (server-side, in the
  // adapters). The per-product flags gate their server routes and
  // the Options Screener page cards, not these tabs — hub tabs host
  // several products, so a tab map entry cannot express one product.
  options: "options_screener",
  "options-screener": "options_screener",
  "options-flows": "options_flows",
  research: "screener",
  autopilot: "autopilot",
  trading: "autopilot",
  order: "trading_orders",
  orders: "trading_orders",
  voice: "voice_trading",
  social: "social_publishing",
  nlq: "nlq",
  payments: "payments",
  // Issue #2049: assurance page, own flag, default OFF fail-closed.
  "payment-assurance": "payment_assurance",
};

/**
 * Reads initial feature flags injected by the server on page load (window.__FEATURES__),
 * falling back to screener-enabled default if not injected (e.g. dev server).
 *
 * Issue #3827: the injected flags are then narrowed by the caller's
 * user class — the platform context (fetched once at Chat.tsx
 * bootstrap) carries the class, and the class's grant from
 * configuration decides which products the class sees. No class yet
 * (context not loaded) or a class with no grant entry means the
 * global flags unchanged: today's behaviour is the default. Every
 * gate below reads through this function, so the class applies to
 * tabs and product surfaces alike with no call-site change. The
 * server routes remain the enforcement point for the global flag.
 */
export function getClientFeatureFlags(): Record<string, boolean> {
  const globalFlags =
    typeof window !== "undefined" && window.__FEATURES__ && typeof window.__FEATURES__ === "object"
      ? window.__FEATURES__
      : {
          screener: true,
          options_screener: true,
          schedules: true,
        };
  const userClass = getCachedPlatformContext()?.userClass ?? null;
  return resolveEffectiveFlags(userClass, globalFlags);
}

/**
 * Checks whether a given tab is enabled according to the feature flags.
 */
export function isTabFeatureEnabled(
  tabId: NavTabId,
  flags: Record<string, boolean> = getClientFeatureFlags()
): boolean {
  const feature = TAB_TO_FEATURE_MAP[tabId];
  if (!feature) return true; // core tab (not gated)
  return flags[feature] === true;
}

/**
 * Issue #2596: per-product flag check for the Options Screener page
 * and for hub-internal surfaces (e.g. the LLM evaluate modal) that
 * have no tab of their own. Strict, like isTabFeatureEnabled: the
 * injected flag map must read true. The server is authoritative —
 * its adapters resolve inheritance and fail closed — so this is a
 * discovery/UX gate, and the product's server route is the
 * enforcement point (404 FEATURE_DISABLED when disabled).
 */
export function isOptionsProductEnabled(
  flag: string,
  flags: Record<string, boolean> = getClientFeatureFlags()
): boolean {
  return flags[flag] === true;
}

/**
 * Card displayed when navigating directly to a disabled feature tab.
 */
export function FeatureDisabledNotice({
  featureName,
  tabLabel,
}: {
  featureName?: string;
  tabLabel?: string;
}) {
  return (
    <div
      role="region"
      aria-label="Feature Disabled"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "360px",
        padding: "var(--space-8, 2rem)",
      }}
    >
      <div style={{ maxWidth: "560px", width: "100%", textAlign: "center" }}>
        <Card>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "var(--space-3, 0.75rem)",
            }}
          >
            <div style={{ fontSize: "var(--font-size-display)" }}>🔒</div>
            <CardHeader title={<>
              {tabLabel ? `${tabLabel} is Disabled` : "Feature Disabled"}
            </>} />
            <p
              style={{
                margin: 0,
                fontSize: "var(--font-size-body)",
                color: "var(--color-text-muted)",
                lineHeight: 1.5,
              }}
            >
              This capability {featureName ? `(${featureName}) ` : ""}is currently disabled by Cloudflare feature flag configuration. Only approved and enabled features are exposed.
            </p>
            <Badge tone="neutral" size="sm">
              Flag: {featureName ?? "FEATURE_DISABLED"} • Status: OFF
            </Badge>
          </div>
        </Card>
      </div>
    </div>
  );
}
