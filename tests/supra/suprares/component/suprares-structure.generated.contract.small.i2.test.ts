/**
 * Generated mirrored suite (#7665 residency, check (r)): flat manual test
 * tests/suprares_structure_7743.test.ts retired into this mirrored generated home title-preserved.
 */
// @vitest-environment node
/**
 * #7743 structure pin — standard folder structure complete for
 * every capability this slice touches (SupraRes, SupraSet,
 * SupraReg): {core,ports,adapters,doors,seeds,index.ts}.
 * Non-standard folders are dispositioned exactly below; a new
 * one fails. Remainder move-in is filed, not claimed complete:
 *  - suprares assets/client/components/taxonomy: catalog
 *    content homes (#7558), owning slice SupraRes reorg.
 *  - supraset config/mcp/service + doorCatalogue.ts: SupraSet
 *    owner slice.
 *  - suprareg api/client/integrity/mcp/seeding/store/usage/
 *    catalogue: catalogue is the picker home (#7743);
 *    seeding is the one engine; rest SupraReg owner slice.
 * Outside OODA/hunt code inventory (move-in remainder):
 *  src/services/opportunityHunt.ts, researchPipelineJobs.ts,
 *  discreteJobExecutors.ts (hunt/OODA execution bodies),
 *  src/api/v2/routes/opportunityHuntRoutes.ts (route host),
 *  src/server/routes/handlers/opportunityHunt.ts (holdings).
 * This slice moves the context/catalogue consumption into
 * src/supra/suprares/doors/; consumers delegate via barrel.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const STANDARD = ["core", "ports", "adapters", "doors", "seeds"];
const DISPOSITIONED: Record<string, string[]> = {
  suprares: ["assets", "client", "components", "taxonomy"],
  supraset: ["config", "mcp", "service"],
  suprareg: ["api", "catalogue", "client", "integrity", "mcp", "seeding", "store", "usage"],
};

describe("#7743 standard Supra structure (touched capabilities)", () => {
  for (const cap of Object.keys(DISPOSITIONED)) {
    it(`${cap} has complete standard structure, no new non-standard folders`, () => {
      for (const dir of STANDARD)
        expect(existsSync(`src/supra/${cap}/${dir}`), `${cap}/${dir}`).toBe(true);
      expect(existsSync(`src/supra/${cap}/index.ts`)).toBe(true);
      const dirs = readdirSync(`src/supra/${cap}`, { withFileTypes: true })
        .filter((e) => e.isDirectory()).map((e) => e.name).sort();
      expect(dirs).toEqual([...STANDARD, ...DISPOSITIONED[cap]].sort());
    });
  }

  it("OODA/hunt consumers import the doors barrel only, no deep imports", () => {
    for (const file of [
      "src/api/v2/routes/opportunityHuntRoutes.ts",
      "src/supra/supraflo/core/discreteJobExecutors.ts",
      "src/supra/supraflo/adapters/researchPipelineJobs.ts",
    ]) {
      const text = readFileSync(file, "utf8");
      expect(text).toContain("@supra/res/doors");
      expect(text).not.toMatch(/suprares\/doors\/researchPlatformContext/);
    }
  });
});
