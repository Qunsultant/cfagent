import { z } from "zod";

/** One schema for nav-config.json: every existing key, hub/product/feature/capability required, completeness fail-closed. */
const identity = {
  hub: z.string().min(1),
  product: z.string().min(1),
  feature: z.string().min(1),
  capability: z.string().regex(/^Supra[A-Z][A-Za-z]+$/),
};
export const navConfigSchema = z
  .object({
    $schema: z.string(),
    routes: z.array(
      z.looseObject({
        id: z.string().min(1),
        category: z.string().min(1),
        url: z.string().min(1),
        audience: z.string().min(1),
        ...identity,
      }),
    ),
    sections: z.array(
      z.looseObject({
        id: z.string(),
        category: z.string(),
        title: z.string(),
      }),
    ),
    subMenus: z.record(
      z.string(),
      z.array(
        z.looseObject({ id: z.string(), label: z.string(), url: z.string() }),
      ),
    ),
    deepLinks: z.record(z.string(), z.looseObject({ tab: z.string() })),
    deepLinkSurfaces: z.array(
      z.looseObject({
        surface: z.string(),
        page: z.string().min(1),
        param: z.string(),
        values: z.array(z.string()).min(1),
      }),
    ),
    hostedIds: z.array(z.string()),
    platformAdminSections: z.array(
      z.looseObject({
        id: z.string(),
        items: z.array(z.looseObject({ id: z.string(), label: z.string() })),
      }),
    ),
    personaDefaults: z.record(z.string(), z.string()),
    presetKeys: z.array(z.string()),
    productMenuMapping: z.array(z.unknown()),
    syntheticNavItems: z.array(
      z.looseObject({
        id: z.string(),
        label: z.string(),
        category: z.string(),
        ...identity,
      }),
    ),
  })
  .superRefine((cfg, ctx) => {
    const routeIds = new Set(cfg.routes.map((r) => r.id));
    if (routeIds.size !== cfg.routes.length)
      ctx.addIssue({ code: "custom", message: "route ids must be unique" });
    for (const id of cfg.hostedIds)
      if (!routeIds.has(id))
        ctx.addIssue({
          code: "custom",
          message: `hostedId ${id} is not a route`,
        });
    for (const s of cfg.deepLinkSurfaces)
      if (!routeIds.has(s.page))
        ctx.addIssue({
          code: "custom",
          message: `surface ${s.surface} page ${s.page} is not a route`,
        });
    const addressed = new Set<string>();
    for (const s of cfg.deepLinkSurfaces)
      for (const v of s.values) addressed.add(`${s.page}:${s.param}=${v}`);
    for (const items of Object.values(cfg.subMenus))
      for (const item of items) {
        const q = new URLSearchParams(item.url.replace(/^\?/, ""));
        const tab = q.get("tab");
        const view = q.get("view");
        if (
          tab &&
          view &&
          tab !== view &&
          !addressed.has(`${tab}:view=${view}`)
        )
          ctx.addIssue({
            code: "custom",
            message: `sub-menu ${item.id} view ${tab}/${view} has no deepLinkSurface value`,
          });
      }
  });
export type NavConfig = z.infer<typeof navConfigSchema>;
