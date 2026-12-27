// superseded-by: docs/supra/suprareg.md (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7827 item 1 — seed consolidation singularity census pin.
 * One definition each; every other home is a derived projection.
 * Counts are the code census (2026-12-18), not examples.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import {
  PROVIDER_DEFINITIONS, BROKER_DEFINITIONS, DEFAULT_PROVIDER_SEEDS,
} from "../src/supra/supratap/seeds/providers";
import { UNIVERSE_DEFINITIONS } from "../src/supra/supratap/seeds/universes";
import { FEED_JOB_SEEDS } from "../src/supra/supratap/seeds/feedJobs";
import {
  BROKERS, PROVIDERS, UNIVERSES, INDEXES, SECTORS, JOBS, STRATEGIES,
  PATTERNS, CAPABILITY_ROUTES,
} from "../src/supra/suprareg/catalogue/index";
import { DEFAULT_CAPABILITY_ROUTES } from "../src/supra/suprareg/core/capabilityRoutes";
import { SEED_INDEX } from "../src/supra/suprareg/seeding/seedIndex.generated";
import { DATA_PROVIDER_IDS, DATA_PROVIDER_KINDS } from "../src/trading/dataProviders/contract";
import { BROKER_IDS, DATA_PROVIDER_IDENTITIES, BROKER_IDENTITIES } from "../src/services/tenantProviders";
import { INDEX_MIN_MEMBERS } from "../src/trading/indexMembership";
import { CATALOG_FILE_DEFINITIONS, listFileDefinitions } from "../src/supra/suprares/seeds/definitions";
import { axisEntries, universeValues } from "../src/supra/supraflo/seeds/vocabulary";

describe("#7827 item 1: providers/brokers defined once (SupraTap seeds)", () => {
  it("census: 9 providers, 5 brokers incl tastytrade/ibkr, seeds derived", () => {
    expect(PROVIDER_DEFINITIONS).toHaveLength(9);
    expect(BROKER_DEFINITIONS.map((d) => d.id)).toEqual([
      "alpaca", "etrade", "public", "tastytrade", "ibkr",
    ]);
    expect(DEFAULT_PROVIDER_SEEDS.map((s) => s.id)).toEqual(
      PROVIDER_DEFINITIONS.map((d) => d.id),
    );
    expect(DEFAULT_PROVIDER_SEEDS.every((s) => s.enabled === false)).toBe(true);
  });
  it("catalogue/contract/tenant/vocabulary are projections, not copies", () => {
    expect(PROVIDERS.map((p) => p.id)).toEqual(PROVIDER_DEFINITIONS.map((d) => d.id));
    expect(BROKERS.map((b) => b.id)).toEqual(BROKER_DEFINITIONS.map((d) => d.id));
    expect([...DATA_PROVIDER_IDS]).toEqual(
      PROVIDER_DEFINITIONS.filter((d) => d.adapterBacked).map((d) => d.id),
    );
    for (const id of DATA_PROVIDER_IDS) {
      expect(DATA_PROVIDER_KINDS[id]).toBe(
        PROVIDER_DEFINITIONS.find((d) => d.id === id)?.kind,
      );
    }
    expect([...BROKER_IDS]).toEqual(
      BROKER_DEFINITIONS.filter((d) => d.executionAdapter).map((d) => d.id),
    );
    expect(Object.keys(DATA_PROVIDER_IDENTITIES).sort()).toEqual([...DATA_PROVIDER_IDS].sort());
    expect(Object.keys(BROKER_IDENTITIES).sort()).toEqual([...BROKER_IDS].sort());
    expect(axisEntries("provider").map((e) => e.id).sort()).toEqual([...DATA_PROVIDER_IDS].sort());
    expect(axisEntries("broker").map((e) => e.id).sort()).toEqual([...BROKER_IDS].sort());
  });
});

describe("#7827 item 1: universes defined once, one picker", () => {
  it("census: 22 universes (11 index/listings + 11 sectors), metadata kind/source", () => {
    expect(UNIVERSE_DEFINITIONS).toHaveLength(22);
    expect(UNIVERSES).toHaveLength(23); // 22 definitions + ALL shard plan entry
    expect(INDEXES).toHaveLength(11);
    expect(SECTORS).toHaveLength(11);
    expect(UNIVERSES.every((u) => u.capability.includes(":"))).toBe(true);
    expect(Object.keys(INDEX_MIN_MEMBERS).sort()).toEqual(
      UNIVERSE_DEFINITIONS.map((d) => d.id).sort(),
    );
    const vocab = universeValues().filter((e) => e.indexList).map((e) => e.id);
    expect(vocab.sort()).toEqual(UNIVERSE_DEFINITIONS.map((d) => d.id).sort());
  });
});

describe("#7827 item 1: jobs/strategies/routes derived; seed index registered", () => {
  it("job picker = feed job seeds; routes = seeded routes", () => {
    expect(JOBS.map((j) => j.id)).toEqual(FEED_JOB_SEEDS.map((s) => s.jobId));
    expect(CAPABILITY_ROUTES).toHaveLength(DEFAULT_CAPABILITY_ROUTES.length);
    expect(CAPABILITY_ROUTES.map((r) => r.capability)).toEqual(
      DEFAULT_CAPABILITY_ROUTES.map((r) => r.capability),
    );
  });
  it("strategy/pattern pickers = SupraRes seed definitions (99 total)", () => {
    expect(CATALOG_FILE_DEFINITIONS).toHaveLength(99);
    expect(STRATEGIES.map((s) => s.id)).toEqual(
      listFileDefinitions("strategy").map((d) => d.id),
    );
    expect(STRATEGIES).toHaveLength(75);
    expect(PATTERNS).toHaveLength(3);
  });
  it("generated index registers 17 capability seed sets (#7951), files exist", () => {
    expect(SEED_INDEX).toHaveLength(17);
    for (const e of SEED_INDEX) {
      expect(readFileSync(e.path, "utf8")).toContain("SEED_SET");
    }
  });
  it("derived catalogue files carry no literal picker lists", () => {
    for (const f of ["brokers", "providers", "universes", "indexes", "sectors", "jobs", "strategies", "patterns", "accountTypes", "assetTypes", "channels", "horizons", "modes", "reportFormats", "researchServices", "sessions", "tierPlans"]) {
      const text = readFileSync(`src/supra/suprareg/catalogue/${f}.ts`, "utf8");
      expect(text, f).not.toMatch(/picker\("[a-zA-Z]+", "/);
      expect(text, f).toMatch(/#(7827|795[345])/);
    }
  });
});

describe("#7952/#7956: duplicate homes eliminated/derived", () => {
  it("broker catalogue/presentation/registry derive from execution blocks", async () => {
    const { BROKER_CATALOG } = await import("../src/trading/brokerCatalog");
    const { brokerPresentation } = await import("../src/trading/brokerPresentation");
    const { buildDefaultBrokerRegistry } = await import("../src/config/brokerRegistry");
    const execution = PROVIDER_DEFINITIONS.filter((d) => d.execution);
    expect(Object.keys(BROKER_CATALOG)).toEqual(execution.map((d) => d.id));
    for (const d of execution) {
      expect(BROKER_CATALOG[d.id as keyof typeof BROKER_CATALOG].supports).toEqual(d.execution!.supports);
      expect(brokerPresentation(d.id).label).toBe(d.displayName);
      expect(brokerPresentation(d.id).icon).toBe(d.execution!.presentation.icon);
    }
    expect(buildDefaultBrokerRegistry().brokers.map((b) => b.id)).toEqual(
      BROKER_DEFINITIONS.map((d) => d.id),
    );
    // No literal broker definitions in the projection modules.
    for (const f of ["src/trading/brokerCatalog.ts", "src/trading/brokerPresentation.ts", "src/config/brokerRegistry.ts"]) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/supports: \{|PRESENTATIONS|CREDENTIAL_GUIDANCE/);
      expect(text, f).toContain("supratap/seeds/providers");
    }
  });
  it("vocabulary axes generated; JSON holds no provider/broker/universe/sector axis", () => {
    const vocabJson = JSON.parse(readFileSync("src/supra/supraflo/seeds/vocabulary.json", "utf8"));
    for (const axis of ["provider", "broker", "universe", "sector"]) {
      expect(vocabJson.axes[axis], axis).toBeUndefined();
    }
    expect(axisEntries("provider").map((e) => e.id)).toEqual(
      PROVIDER_DEFINITIONS.filter((d) => d.adapterBacked).map((d) => d.id),
    );
    expect(axisEntries("broker").map((e) => e.id)).toEqual(
      PROVIDER_DEFINITIONS.filter((d) => d.executionAdapter).map((d) => d.id),
    );
  });
  it("screener universes + copilot presets derive from the 22", async () => {
    const { UNIVERSES: screenerUniverses } = await import("../src/trading/universes");
    const { INDEX_PRESETS } = await import("../src/services/stockCopilotConfiguration");
    const screener = UNIVERSE_DEFINITIONS.filter((d) => d.screener);
    expect(Object.keys(screenerUniverses)).toEqual([...screener.map((d) => d.alias), "ALL"]);
    for (const [spelling, id] of Object.entries(INDEX_PRESETS)) {
      expect(UNIVERSE_DEFINITIONS.find((d) => d.alias === spelling)?.id).toBe(id);
    }
  });
  it("archived duplicates have zero callers in src", () => {
    expect(existsSync("src/config/channelBrokers.ts")).toBe(false);
    expect(existsSync("archive/src/config/channelBrokers.deprecated.ts")).toBe(true);
    expect(existsSync("archive/config/channel-brokers.deprecated.json")).toBe(true);
    expect(existsSync("archive/src/services/marketDataResearchUniverse.deprecated.ts")).toBe(true);
    expect(readFileSync("src/services/marketDataResearch.ts", "utf8")).not.toContain("MARKET_DATA_RESEARCH_UNIVERSE:");
    expect(readFileSync("src/config/curatedStockUniverse.ts", "utf8")).not.toContain("export const YFINANCE");
  });
});
