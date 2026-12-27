// superseded-by: docs/supra/suprareg.md (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7953/#7954/#7955 — job/catalogue/strategy singularity pins.
 * Job definitions are capability seeds; catalogue pickers derive;
 * deprecated catalog sources archived; one dispatch table.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { CATALOG_DEPRECATED_FILES } from "../src/supra/suprareg/integrity/index";
import { SUPRAVIA_DISPATCH_TABLE, SUPRAVIA_DISPATCH_HANDLERS } from "@supra/via";
import { listSetups } from "../src/supra/suprares/seeds/setups";
import { RESEARCH_SERVICE_DEFINITIONS } from "../src/supra/suprares/seeds/researchServices";
import { RESEARCH_SERVICES, SERVICE_DEFAULTS } from "../src/supra/suprareg/catalogue/index";

describe("#7955 deprecated catalog sources archived, zero in src", () => {
  it("13 archived path-mirrored, none live in place", () => {
    expect(CATALOG_DEPRECATED_FILES).toHaveLength(13);
    for (const f of CATALOG_DEPRECATED_FILES) {
      expect(f.startsWith("archive/"), f).toBe(true);
      expect(existsSync(f), f).toBe(true);
      expect(existsSync(f.slice("archive/".length)), f).toBe(false);
    }
  });
  it("setups derive from SupraRes pattern seeds; trading copy deleted", () => {
    expect(existsSync("src/trading/setupCatalog.ts")).toBe(false);
    expect(listSetups().map((s) => s.id)).toEqual(["trend_breakout", "pullback_reversion"]);
    expect(listSetups()[0].signature.guardrails).toEqual({ volumeRatioMin: 1.2 });
    expect(listSetups()[1].pairedStrategies).toContain("cash_secured_put");
  });
});

describe("#7954 catalogue pickers derived, no literal lists", () => {
  it("research services/defaults = SupraRes seed definitions", () => {
    expect(RESEARCH_SERVICES.map((s) => s.id)).toEqual(
      RESEARCH_SERVICE_DEFINITIONS.map((s) => s.id),
    );
    expect(SERVICE_DEFAULTS.map((s) => s.serviceId)).toEqual(
      RESEARCH_SERVICE_DEFINITIONS.map((s) => s.id),
    );
  });
  it("no catalogue file carries a literal picker list", () => {
    for (const f of ["accountTypes", "assetTypes", "channels", "horizons", "modes",
      "reportFormats", "researchServices", "sessions", "tierPlans", "brokers",
      "providers", "universes", "indexes", "sectors", "jobs", "strategies", "patterns"]) {
      const text = readFileSync(`src/supra/suprareg/catalogue/${f}.ts`, "utf8");
      expect(text, f).not.toMatch(/picker\("[a-zA-Z]+", "/);
    }
  });
});

describe("#7953 job definitions are SupraFlo seeds; config homes gone", () => {
  it("vocabulary + job catalogues live in supraflo/seeds only", () => {
    for (const f of ["vocabulary", "jobCatalogue", "jobDefinitionCatalog",
      "jobDefinitionParamRegistry", "jobDefinitionScheduling"]) {
      expect(existsSync(`src/supra/supraflo/seeds/${f}.ts`), f).toBe(true);
      expect(existsSync(`src/config/${f}.ts`), f).toBe(false);
    }
    expect(existsSync("config/vocabulary.json")).toBe(false);
    expect(existsSync("config/job-catalogue.json")).toBe(false);
  });
});

describe("SupraVia one execution table", () => {
  it("handlers derive from the table routeRequest executes", () => {
    expect(SUPRAVIA_DISPATCH_TABLE.length).toBeGreaterThan(40);
    expect(SUPRAVIA_DISPATCH_HANDLERS).toEqual(
      SUPRAVIA_DISPATCH_TABLE.map((e) => e.handler),
    );
    const src = readFileSync("src/supra/supravia/routeDispatch.ts", "utf8");
    expect(src).toContain("for (const entry of SUPRAVIA_DISPATCH_TABLE)");
    expect(src).not.toMatch(/SUPRAVIA_DISPATCH_HANDLERS = \[/);
  });
});
