// superseded-by: src/supra/suprareg/catalogue/routes.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7827 item 1 — capability routes DERIVED from the one seeded
 * registry binding list (core/capabilityRoutes). The former 10-row
 * literal claimed routes (ishares/wikipedia/news) that seeding never
 * writes; resolution for unseeded capabilities fails explicitly. */
import { DEFAULT_CAPABILITY_ROUTES } from "../core/capabilityRoutes";

export interface CapabilityRoute {
  capability: string;
  primaryProviderId: string;
  gapFillProviderId: string | null;
}

export const CAPABILITY_ROUTES: readonly CapabilityRoute[] =
  DEFAULT_CAPABILITY_ROUTES.map((r) => ({
    capability: r.capability,
    primaryProviderId: r.primaryProviderId,
    gapFillProviderId: r.gapFillProviderId ?? null,
  }));

export function capabilityRoute(capability: string): CapabilityRoute | null {
  return CAPABILITY_ROUTES.find((r) => r.capability === capability) ?? null;
}
