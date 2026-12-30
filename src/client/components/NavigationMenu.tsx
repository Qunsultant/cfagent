import React, { useState, useEffect } from "react";
import type { ThemeMode } from "../theme";
import { StockSearchBar } from "./StockSearchBar";
import { Badge, Button, Flex, Menu, Notice, Stack, type BadgeTone, type MenuItem } from "./ui";
import {
  ROUTES,
  DEFAULT_VISIBLE_NAV_TABS,
  getNavGroup,
  getRoute,
  hasNavEntry,
  type RouteId,
  type NavEntryMeta,
  type RouteCategory,
} from "../routes";
import {
  DEFAULT_LEFT_NAV_CONFIG,
  SUB_MENU_CONFIGS,
  findNavItemConfig,
  isNavItemOrSubItemActive,
  navSubItemAvailabilityKey,
  type NavMenuItemConfig,
  type NavSubMenuItemConfig,
} from "../navConfig";

import {
  NAV_PRESET_KEYS,
  NAV_PRESET_LABELS,
  NAV_TAB_PRESETS,
  derivePresetKey,
  leftNavConfigIds,
  type NavPresetKey,
} from "../navPresets";
export { DEFAULT_VISIBLE_NAV_TABS };
import { MarketStatusPill } from "./MarketStatusPill";
import { adjustFontScale, getStoredFontScale } from "../typography";
import { BRAND } from "../branding";
import { LeftNavBar } from "./LeftNavBar";
import { PlatformAdminPanel } from "../PlatformAdminPanel";
import { deepLinkForNavNode, deepLinkHref, navigateToDeepLink } from "../deepLinks";
export { LeftNavBar };
import { isTabFeatureEnabled } from "../featureFlags";

export type NavTabId = RouteId;

export type NavLayoutMode = "left" | "top";

export function isTabActive(itemTabId: NavTabId, currentTab: NavTabId): boolean {
  // Nav groups come from the route table (routes.ts): alias ids highlight
  // their group (trading -> autopilot, orders -> order, the four hub
  // children -> screeners). This replaces the hand-coded groups.
  return getNavGroup(currentTab) === itemTabId;
}

export interface NavItemDef {
  id: NavTabId;
  label: string;
  shortLabel: string;
  category: RouteCategory;
  badge?: string;
  badgeType?: "pro" | "live" | "ai" | "mcp" | "new" | "neutral";

  icon: (props: { active?: boolean; className?: string }) => React.ReactNode;
  description: string;
}

/** Nav item badge kinds -> Badge tones (#492). */
export const NAV_BADGE_TONES: Record<string, BadgeTone> = {
  live: "danger",
  pro: "success",
  ai: "purple",
  mcp: "info",
  new: "accent",
  neutral: "neutral",
  default: "neutral",
};

export interface NavigationMenuProps {
  layout: NavLayoutMode;
  onToggleLayout: (newLayout: NavLayoutMode) => void;
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  user: {
    login: string;
    name: string;
    avatar: string;
  };
  agentStatus?: {
    dotClass: string;
    label: string;
  };
  accountMode?: "paper" | "live";
  onToggleAccountMode?: () => void;
  headerChildren?: React.ReactNode;
  theme?: ThemeMode;
  onCycleTheme?: () => void;
  onAskAgent?: (query: string) => void;
  visibleTabs?: Record<string, boolean>;
  /**
   * Issues 3696/3697: applying a preset from the top strip's empty
   * state. The preset key travels with the map so the selection
   * survives reload as the named preset, not a bare map.
   */
  onSetVisibleTabs?: (tabs: Record<string, boolean>, presetKey?: NavPresetKey | null) => void;
  /** Issue #69: unread broker-alert count badged on the Portfolio item. */
  alertBadgeCount?: number;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  lastRefreshedAt?: string;
}

/**
 * The left-nav parent a route-only nav id follows. Route-only ids have
 * a navEntry but no config entry (checkout, docs, endpoints, ledger,
 * payment-assurance, revenue, workflows); each is a sub-menu entry of
 * its parent in the nav config. Derived, not hand-listed: the parent is
 * the sub-menu key that lists the id AND is itself a config item —
 * `workflows` is listed under workflow-runs and workflow-catalog, and
 * only workflow-runs is a config item, so it wins. Self-entries
 * (agents and payments list themselves as their own first sub-item)
 * are not parents.
 */
export function routeOnlyNavParent(id: string): string | undefined {
  const configIds = leftNavConfigIds();
  const parents = Object.entries(SUB_MENU_CONFIGS)
    .filter(([key, items]) => key !== id)
    .filter(([, items]) => items.some((item) => item.id === id))
    .map(([key]) => key)
    .filter((key) => configIds.includes(key));
  return parents[0];
}

/**
 * The one visibility lookup for every nav id, in both nav modes.
 * Feature flags still gate first (a preset never bypasses them). A
 * config id reads the map; a route-only id reads its parent. Absent
 * from the map means hidden — never visible by default. No map at all
 * (tests, unmounted shell) means everything is visible, as before.
 * The optional flags override exists so tests can pin the parent
 * following with the flags on, instead of through the test-env
 * defaults (which gate autopilot, order, orders, voice, payments off).
 */
export function isNavIdVisible(
  id: string,
  visibleTabs?: Record<string, boolean>,
  flags?: Record<string, boolean>,
): boolean {
  if (!isTabFeatureEnabled(id as NavTabId, flags)) return false;
  if (!visibleTabs) return true;
  // A route-only id follows its left-nav parent wholesale — the
  // parent's flag gate and map entry decide, so a hidden parent hides
  // the child even when the child itself is ungated. The direct map
  // entry applies only to config ids (the completed map never carries
  // route-only keys; a legacy map's stale ones must not override the
  // parent).
  const parent = routeOnlyNavParent(id);
  if (parent) return isNavIdVisible(parent, visibleTabs, flags);
  if (id in visibleTabs) return visibleTabs[id] === true;
  return false;
}

/**
 * The preset buttons, shared by the Navigation Settings page and the
 * top strip's empty state. No bespoke classes: Button variant + tone
 * carry the active state, with aria-pressed for assistive tech.
 */
export function NavPresetButtons({
  activePreset,
  onApplyPreset,
}: {
  activePreset: NavPresetKey | null;
  onApplyPreset: (key: NavPresetKey) => void;
}) {
  return (
    <Flex gap="2" wrap>
      {NAV_PRESET_KEYS.map((key) => (
        <Button
          key={key}
          type="button"
          variant={activePreset === key ? "primary" : "secondary"}
          size="sm"
          onClick={() => onApplyPreset(key)}
          aria-pressed={activePreset === key}
          data-preset={key}
          title={
            key === "none" ? "Hide every navigation tab" : `Show the ${NAV_PRESET_LABELS[key]} tabs`
          }
        >
          {activePreset === key ? "✓ " : ""}
          {NAV_PRESET_LABELS[key]}
        </Button>
      ))}
    </Flex>
  );
}

// Crisp, modern SVG icons designed for institutional UI
export const NavIcons = {
  Autopilot: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
      <circle cx="12" cy="12" r="4" fill={active ? "currentColor" : "none"} fillOpacity={0.2} />
    </svg>
  ),
  Agents: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="5" r="2.5" fill={active ? "currentColor" : "none"} fillOpacity={0.2} />
      <circle cx="5" cy="19" r="2.5" fill={active ? "currentColor" : "none"} fillOpacity={0.2} />
      <circle cx="19" cy="19" r="2.5" fill={active ? "currentColor" : "none"} fillOpacity={0.2} />
      <path d="M12 7.5 5.9 16.6M12 7.5l6.1 9.1M7.5 19h9" />
    </svg>
  ),
  Order: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.2}
      />
    </svg>
  ),
  Portfolio: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
      <path
        d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
    </svg>
  ),
  Ledger: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path
        d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.12}
      />
      <line x1="8" y1="7" x2="16" y2="7" />
    </svg>
  ),
  Options: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
      <circle cx="15" cy="21" r="1.5" fill={active ? "currentColor" : "none"} />
      <circle cx="9" cy="3" r="1.5" fill={active ? "currentColor" : "none"} />
    </svg>
  ),
  Bot: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="11" width="18" height="10" rx="2" />
      <circle cx="12" cy="5" r="2" />
      <path d="M12 7v4" />
      <line x1="8" y1="16" x2="8.01" y2="16" strokeWidth="2.5" />
      <line x1="16" y1="16" x2="16.01" y2="16" strokeWidth="2.5" />
    </svg>
  ),
  Screeners: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polygon
        points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
    </svg>
  ),
  Scanner: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <line x1="18" y1="20" x2="18" y2="10" />
      <line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" />
    </svg>
  ),
  FluentScreener: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <path d="M17 15l4 4M21 15l-4 4" />
    </svg>
  ),
  Research: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
      <path d="M11 8v6M8 11h6" />
    </svg>
  ),
  Voice: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.2}
      />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="23" />
      <line x1="8" y1="23" x2="16" y2="23" />
    </svg>
  ),
  Omnichannel: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
      <polyline points="22,6 12,13 2,6" />
    </svg>
  ),
  Workflows: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polygon
        points="12 2 19 21 12 17 5 21 12 2"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
    </svg>
  ),
  Endpoints: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
      <line x1="14" y1="4" x2="10" y2="20" />
    </svg>
  ),
  Copilot: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      <path d="M9 10h.01M15 10h.01M12 14c1.5 0 2-.8 2-.8" strokeWidth="2.5" />
    </svg>
  ),
  Database: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
    </svg>
  ),
  Audit: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <path d="m9 12 2 2 4-4" />
    </svg>
  ),
  Payments: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="1" y="4" width="22" height="16" rx="3" ry="3" />
      <line x1="1" y1="10" x2="23" y2="10" />
      <line x1="5" y1="15" x2="9" y2="15" strokeWidth="2.5" />
    </svg>
  ),
  Billing: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M6 2h12v20l-2-1.5L14 22l-2-1.5L10 22l-2-1.5L6 22V2z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.12}
      />
      <line x1="9" y1="7" x2="15" y2="7" />
      <line x1="9" y1="11" x2="15" y2="11" />
      <line x1="9" y1="15" x2="13" y2="15" strokeWidth="2.5" />
    </svg>
  ),
  Referrals: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="20 12 20 22 4 22 4 12" />
      <rect x="2" y="7" width="20" height="5" />
      <line x1="12" y1="22" x2="12" y2="7" />
      <path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" />
      <path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" />
    </svg>
  ),
  Ads: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m3 11 18-5v12L3 14v-3z" />
      <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
    </svg>
  ),
  Revenue: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <line x1="12" y1="1" x2="12" y2="23" />
      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </svg>
  ),
  Social: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="6" cy="12" r="3" fill={active ? "currentColor" : "none"} fillOpacity={0.2} />
      <circle cx="17" cy="6" r="3" fill={active ? "currentColor" : "none"} fillOpacity={0.2} />
      <circle cx="17" cy="18" r="3" fill={active ? "currentColor" : "none"} fillOpacity={0.2} />
      <line x1="8.5" y1="10.5" x2="14.5" y2="7.5" />
      <line x1="8.5" y1="13.5" x2="14.5" y2="16.5" />
    </svg>
  ),
  Approvals: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path
        d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.12}
      />
    </svg>
  ),
  Docs: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.12}
      />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  ),
  Runs: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="18" cy="18" r="3" fill={active ? "currentColor" : "none"} fillOpacity={0.15} />
      <circle cx="6" cy="6" r="3" fill={active ? "currentColor" : "none"} fillOpacity={0.15} />
      <path d="M6 21V9a9 9 0 0 0 9 9" />
    </svg>
  ),
  Guides: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.1}
      />
      <path
        d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.1}
      />
    </svg>
  ),
  Search: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" fill={active ? "currentColor" : "none"} fillOpacity={0.1} />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  ),
  Checkout: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9" cy="21" r="1" fill={active ? "currentColor" : "none"} />
      <circle cx="20" cy="21" r="1" fill={active ? "currentColor" : "none"} />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  ),
  Sandbox: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
      <line x1="12" y1="22.08" x2="12" y2="12" />
    </svg>
  ),
  Schedules: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <circle cx="12" cy="16" r="3" fill={active ? "currentColor" : "none"} fillOpacity={0.2} />
      <polyline points="12 14.5 12 16 13.5 16" />
    </svg>
  ),
  Assurance: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 3h6" />
      <path
        d="M10 3v6L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V3"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.1}
      />
      <line x1="7" y1="15" x2="17" y2="15" />
    </svg>
  ),
  Contracts: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.12}
      />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="13" y2="17" />
    </svg>
  ),
  StrategyScan: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9" fill={active ? "currentColor" : "none"} fillOpacity={0.1} />
      <line x1="12" y1="3" x2="12" y2="7" />
      <line x1="12" y1="17" x2="12" y2="21" />
      <line x1="3" y1="12" x2="7" y2="12" />
      <line x1="17" y1="12" x2="21" y2="12" />
    </svg>
  ),
  Flows: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 17h6l3-8 4 12 3-6h4" fill={active ? "currentColor" : "none"} fillOpacity={0.1} />
    </svg>
  ),
  Volatility: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M3 18c3-1 4-12 9-12s6 12 9 12"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <line x1="2" y1="18" x2="22" y2="18" />
    </svg>
  ),
  Goal: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" fill={active ? "currentColor" : "none"} fillOpacity={0.1} />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
    </svg>
  ),
  Reports: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="2"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.1}
      />
      <line x1="7" y1="16" x2="7" y2="12" strokeWidth="2.5" />
      <line x1="12" y1="16" x2="12" y2="8" strokeWidth="2.5" />
      <line x1="17" y1="16" x2="17" y2="10" strokeWidth="2.5" />
    </svg>
  ),
  Review: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 11l3 3L22 4" />
      <path
        d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.1}
      />
    </svg>
  ),
  TrackRecord: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="8" r="6" fill={active ? "currentColor" : "none"} fillOpacity={0.15} />
      <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88" />
    </svg>
  ),
  LayoutSidebar: () => (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <line x1="9" y1="3" x2="9" y2="21" />
    </svg>
  ),
  LayoutTop: () => (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <line x1="3" y1="9" x2="21" y2="9" />
    </svg>
  ),
  ChevronLeft: () => (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="15 18 9 12 15 6" />
    </svg>
  ),
  ChevronRight: () => (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  ),
  SupraMark: () => (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
      <rect
        width="32"
        height="32"
        rx="8"
        fill="var(--color-surface-sunken)"
        stroke="var(--color-success)"
        strokeWidth="1.5"
      />
      <path
        d="M15.5 10 C13 8 9 8.5 8 11 C7 13.5 9.5 15 12 16 C14.5 17 16.5 18.5 15.5 21 C14.5 23.5 10.5 24 8 22.5"
        stroke="var(--color-success)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20.5 9 V23 M27 9 V23 M20.5 16 H27"
        stroke="var(--color-success)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  ),
  Sun: () => (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  ),
  Moon: () => (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  ),
  System: () => (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  ),
  Logout: () => (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  ),
  Banners: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect
        x="3"
        y="3"
        width="18"
        height="12"
        rx="2"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <line x1="8" y1="21" x2="8" y2="15" />
      <line x1="16" y1="21" x2="16" y2="15" />
      <line x1="4" y1="21" x2="20" y2="21" />
    </svg>
  ),
  Tasks: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect
        x="3"
        y="4"
        width="18"
        height="18"
        rx="2"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <path d="M7 10h2" />
      <path d="M7 14h2" />
      <path d="M7 18h2" />
      <path d="M12 10h5" />
      <path d="M12 14h5" />
      <path d="M12 18h5" />
      <polyline points="7 6 9 8 13 4" strokeWidth="2" />
    </svg>
  ),
  ScheduledGoals: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9" fill={active ? "currentColor" : "none"} fillOpacity={0.15} />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" />
      <line x1="12" y1="2" x2="12" y2="5" />
      <line x1="12" y1="19" x2="12" y2="22" />
      <line x1="2" y1="12" x2="5" y2="12" />
      <line x1="19" y1="12" x2="22" y2="12" />
    </svg>
  ),
  Jobs: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect
        x="3"
        y="4"
        width="18"
        height="18"
        rx="2"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <circle cx="15.5" cy="9.5" r="3.5" />
      <polyline points="15.5 7.5 15.5 9.5 17 10.5" />
      <line x1="7" y1="9" x2="10" y2="9" />
      <line x1="7" y1="14" x2="12" y2="14" />
      <line x1="7" y1="18" x2="12" y2="18" />
    </svg>
  ),
  Provenance: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2v4" />
      <path d="m4.93 4.93 2.83 2.83" />
      <path d="M2 12h4" />
      <path d="m4.93 19.07 2.83-2.83" />
      <path d="M12 18v4" />
      <path d="m19.07 19.07-2.83-2.83" />
      <path d="M18 12h4" />
      <path d="m19.07 4.93-2.83 2.83" />
      <circle cx="12" cy="12" r="4" fill={active ? "currentColor" : "none"} fillOpacity={0.2} />
    </svg>
  ),
  ApiKeys: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle
        cx="7.5"
        cy="15.5"
        r="5.5"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <path d="m21 2-9.6 9.6" />
      <path d="m15.5 7.5 3 3L22 7l-1.5-1.5 1.5-1.5-1-1" />
    </svg>
  ),
  DataProviders: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect
        x="2"
        y="3"
        width="20"
        height="7"
        rx="2"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <rect
        x="2"
        y="14"
        width="20"
        height="7"
        rx="2"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <line x1="6" y1="6.5" x2="6.01" y2="6.5" strokeWidth="2.5" />
      <line x1="6" y1="17.5" x2="6.01" y2="17.5" strokeWidth="2.5" />
      <line x1="10" y1="6.5" x2="18" y2="6.5" />
      <line x1="10" y1="17.5" x2="18" y2="17.5" />
    </svg>
  ),
  IaaaAdmin: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
        fill={active ? "currentColor" : "none"}
        fillOpacity={0.15}
      />
      <circle cx="12" cy="11" r="2.5" />
      <path d="M12 13.5V17" strokeWidth="2" />
    </svg>
  ),
  AdminAccess: ({ active }: { active?: boolean; className?: string }) => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" fill={active ? "currentColor" : "none"} fillOpacity={0.15} />
      <path d="M19 11v6" strokeWidth="2.5" />
      <path d="M16 14h6" strokeWidth="2.5" />
    </svg>
  ),

  Settings: () => (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
};

/** NavIcons key -> component (the route table carries keys, not components). */
export const NAV_ICON_MAP: Record<string, NavItemDef["icon"]> = {
  Agents: NavIcons.Agents,
  Autopilot: NavIcons.Autopilot,
  Order: NavIcons.Order,
  Portfolio: NavIcons.Portfolio,
  Ledger: NavIcons.Ledger,
  Options: NavIcons.Options,
  Screeners: NavIcons.Screeners,
  Scanner: NavIcons.Scanner,
  FluentScreener: NavIcons.FluentScreener,
  Research: NavIcons.Research,
  Copilot: NavIcons.Copilot,
  Voice: NavIcons.Voice,
  Omnichannel: NavIcons.Omnichannel,
  Workflows: NavIcons.Workflows,
  Endpoints: NavIcons.Endpoints,
  Database: NavIcons.Database,
  Audit: NavIcons.Audit,
  Payments: NavIcons.Payments,
  Billing: NavIcons.Billing,
  Referrals: NavIcons.Referrals,
  Ads: NavIcons.Ads,
  Revenue: NavIcons.Revenue,
  Social: NavIcons.Social,
  Approvals: NavIcons.Approvals,
  Docs: NavIcons.Docs,
  Runs: NavIcons.Runs,
  Guides: NavIcons.Guides,
  Search: NavIcons.Search,
  Checkout: NavIcons.Checkout,
  Sandbox: NavIcons.Sandbox,
  Schedules: NavIcons.Schedules,
  Assurance: NavIcons.Assurance,
  Settings: NavIcons.Settings,
  Contracts: NavIcons.Contracts,
  StrategyScan: NavIcons.StrategyScan,
  Flows: NavIcons.Flows,
  Volatility: NavIcons.Volatility,
  Goal: NavIcons.Goal,
  Reports: NavIcons.Reports,
  Review: NavIcons.Review,
  TrackRecord: NavIcons.TrackRecord,
  Banners: NavIcons.Banners,
  Tasks: NavIcons.Tasks,
  ScheduledGoals: NavIcons.ScheduledGoals,
  Jobs: NavIcons.Jobs,
  Provenance: NavIcons.Provenance,
  ApiKeys: NavIcons.ApiKeys,
  DataProviders: NavIcons.DataProviders,
  IaaaAdmin: NavIcons.IaaaAdmin,
  AdminAccess: NavIcons.AdminAccess,
};

/** Nav items, derived from the route table in display order (#1804 S1). */
export const NAVIGATION_ITEMS: NavItemDef[] = ROUTES.filter(hasNavEntry)
  .sort((a, b) => a.navEntry.navOrder - b.navEntry.navOrder)
  .map((r) => {
    // Widen the literal entry meta so optional badge fields read cleanly.
    const meta: NavEntryMeta = r.navEntry;
    return {
      id: r.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      category: r.category,
      badge: meta.badge,
      badgeType: meta.badgeType,
      icon: NAV_ICON_MAP[r.icon],
      description: r.description,
    };
  });

/**
 * Sub-menu items for a top-strip entry, mirroring the sidebar (#2996):
 * the entry's left-nav config item, gated by the sidebar's own sub
 * visibility rule. #6151 S1: when the effective visibleTabs map is
 * passed, a sub-item it marks unavailable
 * (`<parentId>:<subId>` → false) is hidden too; without the map the
 * feature flag alone decides, as before. A strip id that is itself
 * a sub (e.g. docs) resolves to a synthetic item without subItems,
 * so it yields [].
 */
export function topStripSubItems(
  itemId: string,
  visibleTabs?: Record<string, boolean>,
): NavSubMenuItemConfig[] {
  const item = findNavItemConfig(DEFAULT_LEFT_NAV_CONFIG, itemId);
  if (!item?.subItems) return [];
  return item.subItems.filter((sub) => {
    if (visibleTabs && visibleTabs[navSubItemAvailabilityKey(itemId, sub.id)] === false) {
      return false;
    }
    return isTabFeatureEnabled(sub.id as NavTabId);
  });
}

/**
 * Menu-only parents appended to the top strip (#2996): left-nav items
 * with sub-menus whose id has no route entry (orders, sandbox today).
 * They never appear in NAVIGATION_ITEMS, so without this their
 * sub-menus would stay unreachable in top mode.
 */
export function topStripMenuOnlyParents(): NavMenuItemConfig[] {
  const parents: NavMenuItemConfig[] = [];
  for (const section of DEFAULT_LEFT_NAV_CONFIG.sections) {
    for (const item of section.items) {
      if (!item.subItems || item.subItems.length === 0) continue;
      const route = getRoute(item.id);
      if (route && hasNavEntry(route)) continue;
      parents.push(item);
    }
  }
  return parents;
}

export function NavigationMenu({
  layout,
  onToggleLayout,
  activeTab,
  onSelectTab,
  collapsed = false,
  onToggleCollapse,
  user,
  agentStatus,
  accountMode = "paper",
  onToggleAccountMode,
  headerChildren,
  theme,
  onCycleTheme,
  onAskAgent,
  visibleTabs,
  onSetVisibleTabs,
  alertBadgeCount,
  onRefresh,
  isRefreshing,
  lastRefreshedAt,
}: NavigationMenuProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  // Issue #2624: the Platform Admin drawer is owned by the nav shell so the
  // left-nav item works on every page, not only where settings is mounted.
  const [platformAdminOpen, setPlatformAdminOpen] = useState(false);
  const [platformAdminSection, setPlatformAdminSection] = useState<string | undefined>(undefined);
  const [navFontScale, setNavFontScale] = useState<number>(getStoredFontScale);

  useEffect(() => {
    function handleTypo(e: Event) {
      const detail = (e as CustomEvent).detail;
      if (detail?.scale !== undefined) setNavFontScale(detail.scale);
    }
    window.addEventListener("typography-changed", handleTypo);
    return () => window.removeEventListener("typography-changed", handleTypo);
  }, []);

  // Nav ids resolve through the deep-link catalog (#2776): it subsumes
  // the old admin-prefix and sandbox specials (platform-admin:<section>
  // → platform-admin + view; sandbox ids → /checkout/sandbox, new tab).
  const handleSelectNavId = (id: string) => {
    navigateToDeepLink(deepLinkForNavNode(null, id));
  };

  const isTabVisible = (id: string) => isNavIdVisible(id, visibleTabs);

  const filteredNavItems = NAVIGATION_ITEMS.filter((i) => isTabVisible(i.id));

  // Issue 3696: no silent fallback. When the filter empties the strip,
  // the strip says so and offers the presets instead of re-showing
  // items the user hid.
  const handleApplyPreset = (key: NavPresetKey) => {
    onSetVisibleTabs?.(NAV_TAB_PRESETS[key], key);
  };

  // Group items by category for sidebar navigation
  const executionItems = filteredNavItems.filter((i) => i.category === "Execution");
  const intelligenceItems = filteredNavItems.filter((i) => i.category === "Intelligence");
  const playbookItems = filteredNavItems.filter((i) => i.category === "Playbooks");
  const platformItems = filteredNavItems.filter((i) => i.category === "Platform");

  // 1. LEFT SIDEBAR LAYOUT
  if (layout === "left") {
    return (
      <>
        <LeftNavBar
          activeTab={activeTab}
          onSelectTab={handleSelectNavId}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          visibleTabs={visibleTabs}
          alertBadgeCount={alertBadgeCount}
          // Issue #6147 S4a: the footer settings trigger calls the
          // shell's tab selection directly (nav-settings), not the
          // deep-link catalog — same call the old fixed button made.
          onOpenSettings={() => onSelectTab("nav-settings")}
        />
        <PlatformAdminPanel
          open={platformAdminOpen}
          onClose={() => setPlatformAdminOpen(false)}
          initialSection={platformAdminSection}
          user={{ login: user.login, name: user.name, avatar: user.avatar }}
        />
      </>
    );
  }

  // 2. TOP NAV BAR LAYOUT (Two-tier institutional layout with dedicated full menu bar)
  return (
    <div className="app-top-header nextgentp-top-nav-container" aria-label="Top Navigation">
      {/* Tier 1: Brand, Status Badges, Stock Search, Quick Trade & Profile Controls */}
      <div className="top-nav-utility-bar">
        {/* Brand & Market Badges */}
        <div className="top-nav-brand-section">
          <div className="top-brand" onClick={() => onSelectTab("autopilot")}>
            <NavIcons.SupraMark />
            <span className="top-brand-name">{BRAND.name}</span>
            <span className="brand-badge-pill">{BRAND.badge}</span>
          </div>

          {/* Institutional Market Status */}
          <div className="top-status-pills">
            <MarketStatusPill variant="pill" />
          </div>
        </div>

        {/* Right Controls: Stock Search, Universal Top Refresh, Quick Trade, Settings Menu */}
        <div className="top-nav-right-controls">
          {/* Global Stock Search Bar */}
          <StockSearchBar onSelectTab={onSelectTab} onAskAgent={onAskAgent} />

          {/* Universal Top Bar Refresh Button */}
          {onRefresh && (
            <Button
              variant="secondary"
              className={`nav-refresh-btn top-nav-control ${isRefreshing ? "refreshing" : ""}`}
              onClick={onRefresh}
              disabled={isRefreshing}
              title={`Refresh active workspace & market data feeds${lastRefreshedAt ? ` (last refreshed: ${lastRefreshedAt})` : ""}`}
              aria-label="Refresh workspace data"
            >
              <span className={`nav-refresh-icon ${isRefreshing ? "spin" : ""}`}>↻</span>
              <span className="nav-refresh-text">Refresh</span>
              {lastRefreshedAt && <span className="nav-refresh-time">{lastRefreshedAt}</span>}
            </Button>
          )}

          {/* Quick Font Size Controls */}
          <div
            className="nav-font-size-ctrl top-nav-control"
            title="Adjust application font size throughout the app"
          >
            <Button
              variant="secondary"
              className="nav-font-btn"
              onClick={() => {
                const next = adjustFontScale(-0.05);
                setNavFontScale(next);
              }}
              aria-label="Decrease font size"
              title="Decrease font size (A-)"
              disabled={navFontScale <= 0.75}
            >
              A-
            </Button>
            <span
              className="nav-font-scale-text"
              title={`Current font zoom: ${Math.round(navFontScale * 100)}%`}
            >
              {Math.round(navFontScale * 100)}%
            </span>
            <Button
              variant="secondary"
              className="nav-font-btn"
              onClick={() => {
                const next = adjustFontScale(0.05);
                setNavFontScale(next);
              }}
              aria-label="Increase font size"
              title="Increase font size (A+)"
              disabled={navFontScale >= 1.5}
            >
              A+
            </Button>
          </div>

          {/* Quick Trade Button */}
          <Button
            variant="secondary"
            className="nav-trade-btn top-nav-control"
            onClick={() => onSelectTab("autopilot")}
            title="Open Autopilot & Trading execution center"
          >
            Trade
          </Button>

          {/* Issue #6147 S4a: top-mode settings trigger. The fixed
              bottom-left button is gone and the left-nav footer does
              not exist in top layout, so the top bar carries the
              trigger — without it, top-mode users would have no entry
              point to the settings page at all. */}
          <Button
            variant="secondary"
            className="top-nav-control"
            onClick={() => onSelectTab("nav-settings")}
            title="Settings"
            aria-label="Settings"
          >
            <NavIcons.Settings /> Settings
          </Button>

          {headerChildren}

          {/* Fixed Top-Right Sign Out Icon */}
          {user && (
            <a
              href="/auth/logout"
              className="top-nav-logout-btn icon-only-logout"
              title={`Sign Out (@${user.login} · ${user.name})`}
              aria-label="Sign out"
            >
              <span className="top-nav-logout-icon">
                <NavIcons.Logout />
              </span>
            </a>
          )}
        </div>
      </div>

      {/* Tier 2: Dedicated Top Navigation Menu Bar with all items */}
      <nav className="top-nav-menu-strip" aria-label="Top Navigation Menu">
        <div className="top-menu-strip-inner">
          {filteredNavItems.length === 0 ? (
            <Stack gap="2">
              <Notice tone="info" title="No navigation tabs selected">
                Nothing is selected — pick a preset below, or open Navigation settings to choose the
                tabs shown here.
              </Notice>
              <NavPresetButtons
                activePreset={derivePresetKey(visibleTabs ?? NAV_TAB_PRESETS.alltabs)}
                onApplyPreset={handleApplyPreset}
              />
            </Stack>
          ) : (
            filteredNavItems.map((item) => {
              const active = isTabActive(item.id, activeTab);
              const Icon = item.icon;
              const itemLink = deepLinkForNavNode(null, item.id);
              // Issue #2996: entries with sub-menus render a dropdown
              // sourced from the left-nav config, not a flat button. The
              // trigger toggles only (the Menu primitive calls the
              // trigger's onClick and then toggles, so a navigating
              // trigger would never show the menu); the parent page
              // itself is the first menu item, so every destination
              // stays one click away. Issue #3163: the dropdown also
              // opens on hover (hoverOpen on the Menu primitive).
              const subs = topStripSubItems(item.id, visibleTabs);
              if (subs.length > 0) {
                const configItem = findNavItemConfig(DEFAULT_LEFT_NAV_CONFIG, item.id);
                const menuActive = configItem
                  ? isNavItemOrSubItemActive(configItem, activeTab)
                  : active;
                const menuItems: MenuItem[] = [
                  {
                    id: item.id,
                    label: item.label,
                    onSelect: () => handleSelectNavId(item.id),
                  },
                  ...subs.map((sub) => ({
                    id: sub.id,
                    label: sub.label,
                    onSelect: () => navigateToDeepLink(deepLinkForNavNode(item.id, sub.id)),
                  })),
                ];
                return (
                  <Menu
                    key={item.id}
                    hoverOpen
                    trigger={
                      <Button
                        variant="secondary"
                        className={`top-menu-item-btn ${menuActive ? "active" : ""}`}
                        title={item.description}
                      >
                        <Icon active={menuActive} />
                        <span className="top-menu-label">{item.label}</span>
                        {item.badge && (
                          <Badge size="sm" tone={NAV_BADGE_TONES[item.badgeType || "default"]}>
                            {item.badge}
                          </Badge>
                        )}
                      </Button>
                    }
                    items={menuItems}
                    ariaLabel={`${item.label} sub-menu`}
                  />
                );
              }
              return (
                <Button
                  variant="secondary"
                  key={item.id}
                  className={`top-menu-item-btn ${active ? "active" : ""}`}
                  href={deepLinkHref(itemLink)}
                  target={"href" in itemLink && itemLink.newTab ? "_blank" : undefined}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                      return;
                    }
                    e.preventDefault();
                    handleSelectNavId(item.id);
                  }}
                  title={item.description}
                >
                  <Icon active={active} />
                  <span className="top-menu-label">{item.label}</span>
                  {item.badge && (
                    <Badge size="sm" tone={NAV_BADGE_TONES[item.badgeType || "default"]}>
                      {item.badge}
                    </Badge>
                  )}
                </Button>
              );
            })
          )}
          {/* Issue #2996: menu-only parents (no route entry) are not
              route items, so they need their own strip entries or
              their sub-menus stay unreachable in top mode. Their
              triggers toggle without navigating, as in the sidebar;
              visibility matches the sidebar's item rule. */}
          {topStripMenuOnlyParents()
            .filter(
              (parent) =>
                isTabVisible(parent.id) && topStripSubItems(parent.id, visibleTabs).length > 0,
            )
            .map((parent) => {
              const Icon = NAV_ICON_MAP[parent.icon] || NavIcons.Screeners;
              const menuActive = isNavItemOrSubItemActive(parent, activeTab);
              return (
                <Menu
                  key={parent.id}
                  hoverOpen
                  trigger={
                    <Button
                      variant="secondary"
                      className={`top-menu-item-btn ${menuActive ? "active" : ""}`}
                      title={parent.description}
                    >
                      <Icon active={menuActive} />
                      <span className="top-menu-label">{parent.label}</span>
                      {parent.badge && (
                        <Badge size="sm" tone={NAV_BADGE_TONES[parent.badgeType || "default"]}>
                          {parent.badge}
                        </Badge>
                      )}
                    </Button>
                  }
                  items={topStripSubItems(parent.id, visibleTabs).map((sub) => ({
                    id: sub.id,
                    label: sub.label,
                    onSelect: () => navigateToDeepLink(deepLinkForNavNode(parent.id, sub.id)),
                  }))}
                  ariaLabel={`${parent.label} sub-menu`}
                />
              );
            })}
        </div>
      </nav>
    </div>
  );
}
