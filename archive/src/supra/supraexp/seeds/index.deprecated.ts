// superseded-by: src/supra/supraexp/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraExp seed set (#7951): navigation reference data —
 * `../config/nav-config.json` (47 routes, 5 sections, 4 persona
 * defaults, 8 preset keys), the one home every surface URL
 * derives from (read through the @supra/exp barrel). Reference
 * data, not D1 rows (persona defaults may be operator-overridden
 * in agent_nav_persona_defaults): provisioning count-verifies.
 */
import navConfigData from "../config/nav-config.json";

export { default as navConfigData } from "../config/nav-config.json";

export interface SeedAreaCount { name: string; table: string; expected: number; }

export const SEED_AREAS: readonly SeedAreaCount[] = [
  { name: "navRoutes", table: "supraexp/config/nav-config.json", expected: navConfigData.routes.length },
  { name: "navSections", table: "supraexp/config/nav-config.json", expected: navConfigData.sections.length },
  { name: "navPersonaDefaults", table: "agent_nav_persona_defaults", expected: Object.keys(navConfigData.personaDefaults).length },
  { name: "navPresetKeys", table: "supraexp/config/nav-config.json", expected: navConfigData.presetKeys.length },
];

/** #7951 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supraexp-seeds",
  owner: "supraexp",
  dependencies: ["suprareg"],
  version: 1,
} as const;
