import { z } from "zod";

/**
 * One schema for nav-config.json — holistic, fail-closed (owner 2026-12-30).
 *
 * Every top-level key and every field of every entry is declared here;
 * unknown keys are rejected (strict objects), so a hand edit cannot add
 * an unvalidated field or drop a required one silently. Identity
 * (hub/product/feature/capability) is stated on routes and synthetic
 * items; sub-menu items, deep-link surfaces and platform-admin items
 * inherit it from their parent route — the refinement below proves the
 * parent exists, so inheritance always resolves. Actions are not stored
 * (that would duplicate addresses); `navActions()` derives the complete
 * action inventory from routes + sub-menus + surfaces + orphans.
 * The JSON Schema beside the config is generated from this schema
 * (`z.toJSONSchema`), never hand-maintained.
 */
const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const text = z.string().min(1);
const audience = z.enum(["consumer", "tenant", "platform", "admin"]);
const category = z.enum([
  "Execution",
  "Intelligence",
  "Marketing",
  "Billing",
  "Platform",
]);
const badgeType = z.enum(["pro", "live", "ai", "mcp", "new", "neutral"]);
const identity = {
  hub: z.enum([
    "InvHub",
    "OpsHub",
    "TekHub",
    "BizHub",
    "FinHub",
    "WisHub",
    "RSIHub",
    "GRCHub",
    "ExpHub",
    "SecHub",
  ]),
  product: text,
  feature: id,
  capability: z.string().regex(/^Supra[A-Z][A-Za-z]+$/),
};
const badge = { badge: text.optional(), badgeType: badgeType.optional() };

const routeSchema = z.strictObject({
  id,
  navGroup: id,
  crumb: text,
  category,
  icon: z.string().regex(/^[A-Za-z]+$/),
  description: text,
  navEntry: z
    .strictObject({
      label: text,
      shortLabel: text,
      navOrder: z.number().int().nonnegative(),
      defaultVisible: z.boolean(),
      badge: text,
      badgeType,
    })
    .optional(),
  url: z.string().regex(/^\?tab=[a-z0-9-]+$/),
  defaultView: id.optional(),
  surface: z.enum(["template", "hub", "shell", "exception"]),
  surfaceReason: text,
  surfaceFile: text.optional(),
  surfaceWave: text.optional(),
  retain: z.literal(true).optional(),
  shellRetain: z.literal(true).optional(),
  audience,
  ...identity,
});

const subMenuItemSchema = z.strictObject({
  // Bare id, or qualified `<group>:<id>` (platform-admin items).
  id: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?::[a-z0-9]+(?:-[a-z0-9]+)*)?$/),
  label: text,
  shortLabel: text,
  icon: z.string().regex(/^[A-Za-z]+$/),
  ...badge,
  description: text,
  url: text,
  audience,
  newTab: z.literal(true).optional(),
});

export const navConfigSchema = z
  .strictObject({
    $schema: z.literal("./nav-config.schema.json"),
    routes: z.array(routeSchema).min(1),
    sections: z
      .array(
        z.strictObject({
          category,
          title: text,
          id: z.string().regex(/^section-[a-z-]+$/),
        }),
      )
      .min(1),
    subMenus: z.record(id, z.array(subMenuItemSchema).min(1)),
    deepLinks: z.record(
      text,
      z.strictObject({
        tab: id,
        view: id.optional(),
        params: z.record(text, text).optional(),
      }),
    ),
    deepLinkSurfaces: z
      .array(
        z.strictObject({
          surface: id,
          page: id,
          pageView: id.optional(),
          param: z.string().regex(/^[A-Za-z]+$/),
          values: z.array(id).min(1),
          audience,
        }),
      )
      .min(1),
    hostedIds: z.array(id),
    platformAdminSections: z.array(
      z.strictObject({
        id: z.string().regex(/^section-[a-z-]+$/),
        title: text,
        items: z
          .array(
            z.strictObject({
              id,
              label: text,
              description: text,
              icon: z.string().regex(/^[A-Za-z]+$/),
              url: text,
            }),
          )
          .min(1),
      }),
    ),
    personaDefaults: z.record(id, id),
    presetKeys: z.array(id).min(1),
    // Operator data: ships empty by design (no product id is fixed in
    // code); when populated, every navId must resolve (refinement).
    productMenuMapping: z.array(
      z.strictObject({ productId: text, navIds: z.array(text).min(1) }),
    ),
    syntheticNavItems: z.array(
      z.strictObject({
        id,
        label: text,
        shortLabel: text,
        category,
        icon: z.string().regex(/^[A-Za-z]+$/),
        ...badge,
        description: text,
        audience,
        placement: z.strictObject({
          section: z.string().regex(/^section-[a-z-]+$/),
          insertBefore: id.optional(),
          insertAtStart: z.literal(true).optional(),
          replaceSection: z.literal(true).optional(),
          sectionTitle: text.optional(),
          pushSection: z.literal(true).optional(),
        }),
        subItemsFrom: text.optional(),
        ...identity,
      }),
    ),
  })
  .superRefine((cfg, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    const routeIds = new Set(cfg.routes.map((r) => r.id));
    const unique = (label: string, values: string[]) => {
      if (new Set(values).size !== values.length)
        issue(`${label} must be unique`);
    };
    unique("route ids", [...routeIds]);
    unique(
      "route urls",
      cfg.routes.map((r) => r.url),
    );
    unique(
      "route features",
      cfg.routes.map((r) => r.feature),
    );
    unique(
      "section ids",
      cfg.sections.map((s) => s.id),
    );
    unique(
      "section categories",
      cfg.sections.map((s) => s.category),
    );
    unique("presetKeys", cfg.presetKeys);
    unique("hostedIds", cfg.hostedIds);
    unique(
      "synthetic ids",
      cfg.syntheticNavItems.map((s) => s.id),
    );
    unique(
      "surface keys",
      cfg.deepLinkSurfaces.map((s) => `${s.surface}:${s.param}`),
    );
    for (const r of cfg.routes) {
      if (r.url !== `?tab=${r.id}`)
        issue(`route ${r.id} url must be its canonical ?tab= address`);
      if (!routeIds.has(r.navGroup))
        issue(`route ${r.id} navGroup ${r.navGroup} is not a route`);
      if (!cfg.sections.some((s) => s.category === r.category))
        issue(`route ${r.id} category ${r.category} has no section`);
      if (r.surface !== "exception" && !r.surfaceFile)
        issue(`route ${r.id} surfaceFile required unless exception`);
    }
    const orders = cfg.routes
      .flatMap((r) => (r.navEntry ? [r.navEntry.navOrder] : []))
      .sort((a, b) => a - b);
    if (!orders.every((o, i) => o === i))
      issue("navEntry navOrders must be the contiguous 0..n-1 run");
    const addressed = new Set<string>();
    for (const s of cfg.deepLinkSurfaces) {
      if (!routeIds.has(s.page))
        issue(`surface ${s.surface} page ${s.page} is not a route`);
      unique(`surface ${s.surface} values`, s.values);
      for (const v of s.values) addressed.add(`${s.page}:${s.param}=${v}`);
    }
    const syntheticIds = new Set(cfg.syntheticNavItems.map((s) => s.id));
    for (const [group, items] of Object.entries(cfg.subMenus)) {
      if (!routeIds.has(group) && !syntheticIds.has(group))
        issue(`subMenus group ${group} is neither route nor synthetic item`);
      unique(
        `subMenus.${group} item ids`,
        items.map((i) => i.id),
      );
      for (const item of items) {
        if ((item.badge === undefined) !== (item.badgeType === undefined))
          issue(`sub-menu ${group}:${item.id} badge/badgeType must pair`);
        if (item.url.startsWith("/")) continue;
        const q = new URLSearchParams(item.url.replace(/^\?/, ""));
        const tab = q.get("tab");
        const view = q.get("view");
        if (!tab || !routeIds.has(tab))
          issue(`sub-menu ${group}:${item.id} url tab is not a route`);
        else if (view && view !== tab && !addressed.has(`${tab}:view=${view}`))
          issue(
            `sub-menu ${group}:${item.id} view ${tab}/${view} has no deepLinkSurface value`,
          );
      }
    }
    for (const [key, link] of Object.entries(cfg.deepLinks))
      if (!routeIds.has(link.tab))
        issue(`deepLink ${key} tab ${link.tab} is not a route`);
    for (const hosted of cfg.hostedIds)
      if (!routeIds.has(hosted)) issue(`hostedId ${hosted} is not a route`);
    for (const section of cfg.platformAdminSections) {
      unique(
        `platformAdminSections.${section.id} item ids`,
        section.items.map((i) => i.id),
      );
      for (const item of section.items) {
        const q = new URLSearchParams(item.url.replace(/^\?/, ""));
        if (q.get("tab") !== "platform-admin" || q.get("view") !== item.id)
          issue(`platform-admin item ${item.id} url must address its view`);
        if (!addressed.has(`platform-admin:view=${item.id}`))
          issue(`platform-admin item ${item.id} has no surface value`);
      }
    }
    for (const [persona, preset] of Object.entries(cfg.personaDefaults))
      if (!cfg.presetKeys.includes(preset))
        issue(`personaDefault ${persona} preset ${preset} not in presetKeys`);
    const sectionIds = new Set(cfg.sections.map((s) => s.id));
    for (const s of cfg.syntheticNavItems) {
      if (!sectionIds.has(s.placement.section) && !s.placement.pushSection)
        issue(`synthetic ${s.id} placement section does not exist`);
      if ((s.badge === undefined) !== (s.badgeType === undefined))
        issue(`synthetic ${s.id} badge/badgeType must pair`);
      if (
        s.subItemsFrom &&
        s.subItemsFrom !== "platformAdminSections" &&
        !(s.subItemsFrom in cfg.subMenus)
      )
        issue(`synthetic ${s.id} subItemsFrom ${s.subItemsFrom} unknown`);
    }
    const navIds = new Set<string>([
      ...routeIds,
      ...syntheticIds,
      ...Object.entries(cfg.subMenus).flatMap(([g, items]) =>
        items.map((i) => `${g}:${i.id}`),
      ),
    ]);
    for (const entry of cfg.productMenuMapping)
      for (const navId of entry.navIds)
        if (!navIds.has(navId))
          issue(`productMenuMapping ${entry.productId} navId ${navId} unknown`);
  });
export type NavConfig = z.infer<typeof navConfigSchema>;

/** Complete derived action inventory: one addressable action per route,
 * sub-menu item, surface value and orphan deep link. Generated, never
 * stored — storing it would duplicate every address in the config. */
export function navActions(cfg: NavConfig) {
  const routeById = new Map(cfg.routes.map((r) => [r.id, r]));
  const inherit = (routeId: string) => {
    const r =
      routeById.get(routeId) ??
      cfg.syntheticNavItems.find((s) => s.id === routeId);
    return r
      ? {
          hub: r.hub,
          product: r.product,
          feature: r.feature,
          capability: r.capability,
        }
      : undefined;
  };
  return [
    ...cfg.routes.map((r) => ({
      id: `route:${r.id}`,
      kind: "route" as const,
      url: r.url,
      audience: r.audience,
      ...inherit(r.id),
    })),
    ...Object.entries(cfg.subMenus).flatMap(([group, items]) =>
      items.map((i) => ({
        id: `sub-menu:${group}:${i.id}`,
        kind: "sub-menu" as const,
        url: i.url,
        audience: i.audience,
        ...inherit(group),
      })),
    ),
    ...cfg.deepLinkSurfaces.flatMap((s) =>
      s.values.map((v) => ({
        id: `surface:${s.surface}:${s.param}=${v}`,
        kind: "tab" as const,
        url: `?tab=${s.page}${s.pageView ? `&view=${s.pageView}` : ""}&${s.param}=${v}`,
        audience: s.audience,
        ...inherit(s.page),
      })),
    ),
    ...Object.entries(cfg.deepLinks).map(([key, link]) => ({
      id: `deep-link:${key}`,
      kind: "deep-link" as const,
      url: `?tab=${link.tab}${link.view ? `&view=${link.view}` : ""}`,
      audience: routeById.get(link.tab)?.audience,
      ...inherit(link.tab),
    })),
  ];
}
