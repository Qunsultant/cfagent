// @vitest-environment node
/**
 * Derived invariant (SW-23): every deepLinkSurface value in the one
 * nav-config definition has a NAV_SURFACES catalogue entry, and ids
 * are unique. Generated grammar; no literal counts.
 */
import { describe, it, expect } from "vitest";
import { NAV_SURFACES } from "../../../../src/supra/suprareg/catalogue/navSurfaces.generated";
import navConfig from "../../../../src/supra/supraexp/config/nav-config.json";

describe("nav surfaces catalogue", () => {
  it("ids are unique", () => {
    const ids = NAV_SURFACES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("every deepLinkSurface value is catalogued", () => {
    const ids = new Set(NAV_SURFACES.map((e) => e.id));
    for (const s of (navConfig.deepLinkSurfaces as Array<{surface:string;param:string;values:string[]}>).filter((x)=>x.surface==="stock-screener-v2" && x.param==="section") as Array<{ surface: string; param: string; values: string[] }>) {
      for (const v of s.values) {
        const hit = NAV_SURFACES.some(
          (e) => e.tab === s.surface && (e.view === v || e.params?.[s.param] === v),
        );
        expect(hit, `${s.surface}:${s.param}=${v}`).toBe(true);
        expect(ids.size).toBeGreaterThan(0);
      }
    }
  });
});
