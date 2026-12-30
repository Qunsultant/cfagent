/**
 * #7469/#7829 — SupraVia catalogue contract leaf: the one zod
 * schema both surfaces (v2 Hono API + MCP tool) share, plus the
 * SupraReg registry entries. Dispatch groups themselves derive
 * from the handler references in routeDispatch.ts; the former
 * hand-listed doorCatalogue.ts is archived path-mirrored
 * (archive/src/supra/supravia/doorCatalogue.deprecated.ts).
 * This leaf imports nothing from the dispatch graph, so light
 * consumers (capability bindings, route registration) never pull
 * the handler estate in.
 */
import { z } from "zod";

export const SupraViaGatewayCatalogueSchema = z.object({
  capability: z.literal("supravia"),
  alias: z.literal("@supra/via"),
  surfaces: z.array(z.enum(["api", "mcp"])),
  dispatchGroups: z.array(z.string()),
  dispatchGroupCount: z.number(),
});
export type SupraViaGatewayCatalogue = z.infer<typeof SupraViaGatewayCatalogueSchema>;

/** SupraReg registry entry (name -> module binding). */
export const SUPRAVIA_REGISTRY_ENTRY = {
  name: "supravia",
  alias: "@supra/via",
  module: "src/supra/supravia/index.ts",
  surfaces: ["api", "mcp"],
} as const;

/**
 * SupraPub registry entry (#7579 slice 2, CTO confirmation
 * 2026-12-12): registered in the one door catalogue — no second
 * catalogue/registry. Operation schema lives with the capability
 * (src/supra/suprapub/doors/deliveryDoors.ts, supravia-SW-2).
 */
export const SUPRAPUB_REGISTRY_ENTRY = {
  name: "suprapub",
  alias: "@supra/pub",
  module: "src/supra/suprapub/index.ts",
  surfaces: ["api", "mcp", "generated-section"],
  // #7889: operations registered mechanically from the doors
  // registry (SUPRAPUB_OPERATION_REGISTRATIONS); the SupraExp
  // generated section renders this surface — no second generator.
  generatedSurface: "platform-admin:suprapub",
} as const;
