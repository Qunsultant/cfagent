import { ROUTES, hasNavEntry, getNavGroup, type RouteCategory, type RouteBadgeType, type NavEntryMeta, type SurfaceAudience } from "./routes";
import { BusinessError } from "../outcomes/outcomeAspects";
import { PLATFORM_ADMIN_NAV_ITEMS } from "./platformAdminConfig";
import { navConfigData } from "@supra/exp/config";

export interface NavSubMenuItemConfig {
  id: string;
  label: string;
  shortLabel?: string;
  icon?: string;
  badge?: string;
  badgeType?: RouteBadgeType;
  description?: string;
  /**
   * The node's canonical address (#7320 S1), carried from the registry
   * (nav-config.json): `?tab=<id>&view=<id>` for a sub-view, `?tab=<id>`
   * for a standalone page, or an absolute path for an external page.
   * Optional in the type because synthetic test fixtures omit it; the
   * registry pin (`tests/nav_registry_7320.test.ts`) proves every
   * registry entry carries one. Nothing derives an address from an id.
   */
  url?: string;
  /** Open the address in a new tab (external pages only). */
  newTab?: boolean;
  /**
   * Persona composition this sub-item belongs to (#7838). Optional in
   * the type because synthetic test fixtures omit it; every registry
   * sub-menu entry carries one, and the built config stamps the
   * parent synthetic item's audience onto sub-items whose registry
   * home carries none (the platform-admin sections).
   */
  audience?: SurfaceAudience;
  subItems?: NavSubMenuItemConfig[];
}

export interface NavMenuItemConfig {
  id: string;
  label: string;
  shortLabel?: string;
  category: RouteCategory;
  icon: string;
  badge?: string;
  badgeType?: RouteBadgeType;
  description: string;
  /**
   * Persona composition this item belongs to (#7838). Optional in
   * the type because synthetic test fixtures omit it; the registry
   * always carries it — route-derived items take their route's
   * audience, synthetic items their registry entry's.
   */
  audience?: SurfaceAudience;
  subItems?: NavSubMenuItemConfig[];
}

export interface NavSectionConfig {
  id: string;
  title: string;
  category: RouteCategory;
  items: NavMenuItemConfig[];
}

export interface LeftNavConfig {
  sections: NavSectionConfig[];
}

/**
 * Sub-menu configuration map for navigation items that contain sub-menus.
 */
export const SUB_MENU_CONFIGS: Record<string, NavSubMenuItemConfig[]> =
  navConfigData.subMenus as unknown as Record<string, NavSubMenuItemConfig[]>;

const SECTION_METADATA: { category: RouteCategory; title: string; id: string }[] =
  navConfigData.sections as unknown as { category: RouteCategory; title: string; id: string }[];

/** Id of the left-nav item that hosts the Platform Admin sub-menu. */
export const PLATFORM_ADMIN_NAV_ID = "platform-admin";

/** Id of the left-nav item that links the demo checkout sandbox page. */
export const SANDBOX_NAV_ID = "sandbox-checkout";

/**
 * Returns the page path for sandbox nav ids, undefined for everything else.
 * The address lives in the registry (nav-config.json, the sandbox-checkout
 * sub-item's `url`); nothing here hard-codes it (#7320 S1).
 */
export function sandboxNavHrefFromNavId(id: string): string | undefined {
  if (id !== SANDBOX_NAV_ID) return undefined;
  const subMenus = navConfigData.subMenus as unknown as Record<
    string,
    { id?: unknown; url?: unknown }[]
  >;
  const item = (subMenus.sandbox ?? []).find((entry) => entry.id === SANDBOX_NAV_ID);
  return typeof item?.url === "string" ? item.url : undefined;
}

/** Items whose primary navigation home is inside a sub-menu, so they do not repeat as top-level main items */
const SUB_MENU_HOSTED_IDS = new Set<string>(
  navConfigData.hostedIds as unknown as string[],
);

/**
 * A synthetic (non-route) left-nav item, externalized in the nav
 * config data (nav-config.json `syntheticNavItems`, #7838): the
 * menu parents and standalone entries that have no route of their
 * own. `placement` says where the item lands — `section` plus one
 * of `insertBefore` (before that item id in the section, appended
 * when the anchor is absent), `insertAtStart`, `replaceSection`
 * (the section holds exactly the replaceSection items, in registry
 * order; route-derived items for the category do not repeat there),
 * or `pushSection` (a new trailing section, titled `sectionTitle`,
 * categorized by the item). `subItemsFrom` names the sub-menu
 * source: a `subMenus` key, or `platformAdminSections` for
 * PLATFORM_ADMIN_NAV_ITEMS. No synthetic label or description is
 * hard-coded here; the registry is the one home.
 */
interface SyntheticNavItemConfig {
  id: string;
  label: string;
  shortLabel?: string;
  category: RouteCategory;
  icon: string;
  badge?: string;
  badgeType?: RouteBadgeType;
  description: string;
  audience: SurfaceAudience;
  subItemsFrom?: string;
  placement: {
    section: string;
    insertBefore?: string;
    insertAtStart?: boolean;
    replaceSection?: boolean;
    pushSection?: boolean;
    sectionTitle?: string;
  };
}

const SYNTHETIC_NAV_ITEMS: SyntheticNavItemConfig[] =
  navConfigData.syntheticNavItems as unknown as SyntheticNavItemConfig[];

export function buildDefaultLeftNavConfig(): LeftNavConfig {
  const navRoutes = ROUTES.filter(hasNavEntry).sort(
    (a, b) => a.navEntry.navOrder - b.navEntry.navOrder
  );

  const sections: NavSectionConfig[] = SECTION_METADATA.map((sec) => {
    const items: NavMenuItemConfig[] = navRoutes
      .filter((r) => r.category === sec.category && !SUB_MENU_HOSTED_IDS.has(r.id))
      .map((r) => {
        const meta: NavEntryMeta = r.navEntry;
        const subItems = SUB_MENU_CONFIGS[r.id];
        return {
          id: r.id,
          label: meta.label,
          shortLabel: meta.shortLabel,
          category: r.category,
          icon: r.icon,
          badge: meta.badge,
          badgeType: meta.badgeType,
          description: r.description,
          audience: r.audience,
          ...(subItems ? { subItems } : {}),
        };
      });

    return {
      id: sec.id,
      title: sec.title,
      category: sec.category,
      items,
    };
  });

  // Synthetic items, in registry order, each placed by its
  // placement rule. Sequential application is what preserves the
  // historical order: two insertBefore items sharing one anchor
  // land in registry order before it, and a section's
  // replaceSection items replace the route-derived items once,
  // then append in registry order.
  const replacedSectionIds = new Set<string>();
  for (const synthetic of SYNTHETIC_NAV_ITEMS) {
    const subItems =
      synthetic.subItemsFrom === undefined
        ? undefined
        : synthetic.subItemsFrom === "platformAdminSections"
          ? // The platform-admin sections carry no audience of their
            // own in the registry; stamp the parent item's so every
            // built sub-item carries one.
            PLATFORM_ADMIN_NAV_ITEMS.map((sub) => ({
              ...sub,
              audience: synthetic.audience,
            }))
          : SUB_MENU_CONFIGS[synthetic.subItemsFrom];
    const item: NavMenuItemConfig = {
      id: synthetic.id,
      label: synthetic.label,
      shortLabel: synthetic.shortLabel,
      category: synthetic.category,
      icon: synthetic.icon,
      badge: synthetic.badge,
      badgeType: synthetic.badgeType,
      description: synthetic.description,
      audience: synthetic.audience,
      ...(synthetic.subItemsFrom !== undefined ? { subItems } : {}),
    };

    const { placement } = synthetic;
    if (placement.pushSection) {
      sections.push({
        id: placement.section,
        title: placement.sectionTitle ?? synthetic.label,
        category: synthetic.category,
        items: [item],
      });
      continue;
    }
    const section = sections.find((sec) => sec.id === placement.section);
    if (!section) {
      throw new BusinessError(
        `syntheticNavItems: item "${synthetic.id}" names unknown section "${placement.section}"`,
      );
    }
    if (placement.replaceSection) {
      if (!replacedSectionIds.has(section.id)) {
        section.items.splice(0, section.items.length);
        replacedSectionIds.add(section.id);
      }
      section.items.push(item);
    } else if (placement.insertAtStart) {
      section.items.unshift(item);
    } else if (placement.insertBefore !== undefined) {
      const anchorIndex = section.items.findIndex(
        (i) => i.id === placement.insertBefore,
      );
      section.items.splice(
        anchorIndex === -1 ? section.items.length : anchorIndex,
        0,
        item,
      );
    } else {
      section.items.push(item);
    }
  }

  return { sections };
}

/** Sub-item ids are `platform-admin:<section>`; the nav shell routes them to the drawer or tab view. */
export function platformAdminSectionFromNavId(id: string): string | undefined {
  if (id === PLATFORM_ADMIN_NAV_ID) return "ads";
  const prefix = `${PLATFORM_ADMIN_NAV_ID}:`;
  return id.startsWith(prefix) ? id.slice(prefix.length) : undefined;
}

/**
 * The four personas the nav-availability endpoint classifies
 * (#6151 S1, part 6). Admins see the entire menu; paid/non-paid
 * differ by the resolved tier fact.
 */
export type NavPersona = "platform-admin" | "tenant-admin" | "paid" | "non-paid";

/**
 * Persona defaults, externalized in the nav config data
 * (nav-config.json `personaDefaults`: persona → preset key, never
 * a map — the maps live in navPresets.ts, so no preset data is
 * duplicated). A saved preset overrides the default (S3); a
 * per-user allow-list caps it (S4). Since #7838 the defaults are
 * the persona compositions below: platform-admin → admin,
 * tenant-admin → tenant, paid/non-paid → consumer.
 */
const PERSONA_DEFAULTS = navConfigData.personaDefaults as unknown as Record<
  NavPersona,
  string
>;

export function personaDefaultPresetKey(persona: NavPersona): string {
  const key = PERSONA_DEFAULTS?.[persona];
  return typeof key === "string" && key.length > 0 ? key : "alltabs";
}

/**
 * The built-in preset keys (#6151 S1: the endpoint's
 * `availablePresets`). The keys live here, in the nav config data —
 * never a second literal in server code. The client owns the preset
 * MAPS (NAV_TAB_PRESETS); this list is the keys only, and the
 * endpoint test pins it equal to Object.keys(NAV_TAB_PRESETS), so
 * the two can never drift. Saved-preset ids join the list in S3.
 */
export function builtinPresetKeys(): string[] {
  const keys = navConfigData.presetKeys as unknown;
  return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string") : [];
}

/**
 * A persona profile key (#7838): persona is a profile driven by
 * roles — consumer role -> consumer (research and trading only),
 * tenant-admin -> tenant (everything except platform-specific),
 * platform-admin/admin -> admin (everything). See design doc
 * docs/architecture/solution/supraexp-solution.md and supraexp-SW-6.
 */
export type PersonaCompositionKey = SurfaceAudience;

export const PERSONA_PROFILE_ORDER: readonly PersonaCompositionKey[] = [
  "consumer",
  "tenant",
  "platform",
  "admin",
];

/**
 * Composition DERIVED by rule (suprahub-SW-23, owner 2026-12-23:
 * no hand lists, no manual pin management). Each surface declares
 * its minimum audience once in the registry; a profile sees every
 * built-nav availability id whose audience rank is at or below it.
 * There is no personaCompositions list anywhere to maintain.
 */
function derivePersonaCompositions(): Record<PersonaCompositionKey, string[]> {
  const rank = new Map(PERSONA_PROFILE_ORDER.map((key, i) => [key, i]));
  const compositions: Record<PersonaCompositionKey, string[]> = {
    consumer: [],
    tenant: [],
    platform: [],
    admin: [],
  };
  const seen = new Set<string>();
  for (const section of buildDefaultLeftNavConfig().sections) {
    for (const item of section.items) {
      const entries: [string, SurfaceAudience | undefined][] = [
        [item.id, item.audience],
        ...(item.subItems ?? []).map(
          (sub) =>
            [navSubItemAvailabilityKey(item.id, sub.id), sub.audience ?? item.audience] as [
              string,
              SurfaceAudience | undefined,
            ],
        ),
      ];
      for (const [id, audience] of entries) {
        if (seen.has(id) || audience === undefined) continue;
        seen.add(id);
        for (const profile of PERSONA_PROFILE_ORDER) {
          if (rank.get(audience)! <= rank.get(profile)!) compositions[profile].push(id);
        }
      }
    }
  }
  return compositions;
}

export const PERSONA_COMPOSITIONS: Record<PersonaCompositionKey, string[]> =
  derivePersonaCompositions();

export function isPersonaCompositionKey(
  value: unknown,
): value is PersonaCompositionKey {
  return (
    typeof value === "string" &&
    (PERSONA_PROFILE_ORDER as readonly string[]).includes(value)
  );
}

/** Derived availability ids of one persona profile (a copy). */
export function compositionAvailabilityIds(
  key: PersonaCompositionKey,
): string[] {
  const ids = PERSONA_COMPOSITIONS?.[key];
  return Array.isArray(ids) ? [...ids] : [];
}

/**
 * #6151 S2 — the product→menu mapping (part 3), externalized in
 * the nav config data (nav-config.json `productMenuMapping`).
 *
 * One entry per product: the product id (as the product catalog
 * records it — subscription products are `prod-sub-<plan-name-slug>`
 * via subscriptionProductIdForName; per-run products are
 * `prod-per-run-<family>`) and the nav ids that product's
 * subscription enables (top-level ids and/or `<parentId>:<subId>`
 * sub-item keys from S1). A nav id in the mapping is product-gated:
 * the endpoint shows it only while the caller holds an active
 * subscription for a product that enables it; a nav id in NO entry
 * is governed by the persona default alone. A product with no entry
 * enables nothing. Admin allow-lists (S4) narrow on top; they never
 * widen beyond the entitlement.
 *
 * The mapping ships EMPTY: products are operator data (plans are
 * created through Admin Products; no subscription-product id is
 * fixed in code), so no entry can be written without inventing a
 * product. Operators add entries as products are created; the
 * endpoint + pins prove the mechanism with the mapping injected.
 * Per-run products (`prod-per-run-*`) have no subscription rows,
 * so mapping one can never enable its menus — do not add them.
 */
export interface ProductMenuMappingEntry {
  productId: string;
  navIds: string[];
}

/**
 * Normalize raw mapping data into validated entries. Unknown nav
 * ids are dropped (they name no menu); an entry left with no nav
 * ids is dropped; duplicate product ids merge (nav-id union).
 * Pure — the endpoint test pins the filtering through this
 * function, and productMenuMapping() below is this over the
 * shipped config.
 */
export function normalizeProductMenuMapping(
  raw: unknown,
): ProductMenuMappingEntry[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(enumerateNavAvailabilityIds());
  const byProduct = new Map<string, Set<string>>();
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const productId = (entry as { productId?: unknown }).productId;
    const navIds = (entry as { navIds?: unknown }).navIds;
    if (typeof productId !== "string" || productId.trim().length === 0) continue;
    if (!Array.isArray(navIds)) continue;
    const kept = navIds.filter(
      (id): id is string => typeof id === "string" && known.has(id),
    );
    if (kept.length === 0) continue;
    const set = byProduct.get(productId) ?? new Set<string>();
    for (const id of kept) set.add(id);
    byProduct.set(productId, set);
  }
  return [...byProduct.entries()].map(([productId, navIds]) => ({
    productId,
    navIds: [...navIds],
  }));
}

/** The shipped product→menu mapping, normalized. */
export function productMenuMapping(): ProductMenuMappingEntry[] {
  return normalizeProductMenuMapping(
    (navConfigData as { productMenuMapping?: unknown }).productMenuMapping,
  );
}

/**
 * The availability key for a sub-item of a nav parent. Most sub
 * items carry a bare id (`data-providers` under `data-hub`), so the
 * key is `<parentId>:<subId>`; a sub item whose id is already
 * qualified (`platform-admin:ads` — PLATFORM_ADMIN_NAV_ITEMS
 * prefixes its ids) keeps its id as-is, so the key never
 * double-prefixes. One derivation, shared by the server enumeration
 * and the client's sub-item consults.
 */
export function navSubItemAvailabilityKey(parentId: string, subId: string): string {
  return subId.startsWith(`${parentId}:`) ? subId : `${parentId}:${subId}`;
}

/**
 * Every nav id the availability map covers, in config order: each
 * top-level id, then each of its sub-items as `<parentId>:<subId>`
 * (the #6151 S1 sub-item key format — the one format #6147 item 10's
 * settings UI edits). The server endpoint and the client both
 * enumerate from this one function, so the two can never drift: the
 * endpoint's visibleTabs covers exactly these ids, and the client's
 * merge consults exactly these sub-item keys.
 */
export function enumerateNavAvailabilityIds(): string[] {
  const ids: string[] = [];
  for (const section of DEFAULT_LEFT_NAV_CONFIG.sections) {
    for (const item of section.items) {
      ids.push(item.id);
      for (const sub of item.subItems ?? []) {
        ids.push(navSubItemAvailabilityKey(item.id, sub.id));
      }
    }
  }
  return ids;
}

export const DEFAULT_LEFT_NAV_CONFIG: LeftNavConfig = buildDefaultLeftNavConfig();

/**
 * The audience of one availability id (a top-level id or a
 * `<parentId>:<subId>` sub-item key) in the built default config,
 * or undefined when the id names no built item. A sub-item with
 * no audience of its own reads as its parent's.
 */
export function navAudienceForAvailabilityId(
  id: string,
): SurfaceAudience | undefined {
  for (const section of DEFAULT_LEFT_NAV_CONFIG.sections) {
    for (const item of section.items) {
      if (item.id === id) return item.audience;
      for (const sub of item.subItems ?? []) {
        if (navSubItemAvailabilityKey(item.id, sub.id) === id) {
          return sub.audience ?? item.audience;
        }
      }
    }
  }
  return undefined;
}

/**
 * Find a menu item within a LeftNavConfig by id.
 */
export function findNavItemConfig(
  config: LeftNavConfig,
  id: string
): NavMenuItemConfig | undefined {
  for (const section of config.sections) {
    for (const item of section.items) {
      if (item.id === id) return item;
      if (item.subItems) {
        for (const sub of item.subItems) {
          if (sub.id === id) {
            return {
              id: sub.id,
              label: sub.label,
              shortLabel: sub.shortLabel,
              category: section.category,
              icon: sub.icon || item.icon,
              badge: sub.badge,
              badgeType: sub.badgeType,
              description: sub.description || "",
              audience: sub.audience ?? item.audience,
            };
          }
        }
      }
    }
  }
  return undefined;
}

/**
 * Check if a menu item or any of its sub-items matches the current active tab.
 */
export function isNavItemOrSubItemActive(
  item: NavMenuItemConfig,
  currentTab: string
): boolean {
  if (item.id === currentTab) return true;
  if (item.id === "goal-screen") {
    if (typeof window !== "undefined") {
      const view = new URLSearchParams(window.location.search).get("view");
      return currentTab === "screeners" && view === "goal-screen";
    }
    return false;
  }
  if (item.id === "schedules") {
    // Issue #3121 S2: the schedules item is active exactly when the
    // schedules home is open. The old dual address
    // (`?tab=screeners&view=schedules`, and `view=schemas` with it)
    // is retired — that URL now redirects to `?tab=schedules`, so no
    // screeners address may activate this item anymore.
    return currentTab === "schedules";
  }
  if (getNavGroup(currentTab) === item.id) return true;
  if (item.subItems) {
    return item.subItems.some((sub) => {
      if (sub.id === currentTab) return true;
      if (getNavGroup(currentTab) === sub.id) return true;
      if (typeof window !== "undefined") {
        const view = new URLSearchParams(window.location.search).get("view");
        // Issue #4530: the Product Hub's sub-menu items are views of
        // the hub tab, like the stock-screener-v2 precedent above. Issue #4575
        // adds the Audit & Vault host: its two entries are the audit
        // and nlq views of `?tab=audit-vault`. Issue #4638 adds the
        // Billing page the same way: its sub-menu items are the
        // section tabs of `?tab=billing&view=<id>`. Issue 4682 adds
        // the Marketing Hub the same way: its three entries are the
        // referrals, ads, and social views of `?tab=marketing-hub`.
        // #6147 S2 (#4681) adds Assets Hub the same way: its four
        // entries are the forex, futures, commodities, and bonds
        // views of `?tab=assets-hub`. (#6248 removed the registry
        // and binding views — binding lives in Settings only.)
        // #6147 S3 adds Data Hub the same way: its five entries are
        // the data-providers, feeds, data-lifecycle, downloads, and
        // pipeline-policy views of `?tab=data-hub`.
        if (
          (currentTab === "screeners" ||
            currentTab === "stock-hub" ||
            currentTab === "stock-screener-v2" ||
            currentTab === "product-hub" ||
            currentTab === "audit-vault" ||
            currentTab === "marketing-hub" ||
            currentTab === "observability" ||
            currentTab === "assets-hub" ||
            currentTab === "data-hub" ||
            currentTab === "billing") &&
          view === sub.id
        )
          return true;
      }
      return false;
    });
  }
  return false;
}
