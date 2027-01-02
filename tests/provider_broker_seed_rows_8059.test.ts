import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ALL_PROVIDER_SEEDS, DEFAULT_PROVIDER_SEEDS } from "../src/supra/supratap/seeds/providers";
import { BROKER_SEEDS } from "../src/supra/supraexe/seeds/brokers";
import { SEED_INDEX } from "../src/supra/suprareg/seeding/seedIndex.generated";
import { DataProviderRegistry, DataProviderNotFoundError } from "@supra/tap";

const root = process.cwd();
const dirs = (p: string) =>
  existsSync(join(root, p))
    ? readdirSync(join(root, p), { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
    : [];

describe("#8059 complete provider + broker seed rows", () => {
  it("nine provider rows, existing five unchanged, precedence unique", () => {
    expect(ALL_PROVIDER_SEEDS.map((s) => s.id).sort()).toEqual([
      "alpaca",
      "etrade",
      "ibkr",
      "ishares",
      "nasdaq",
      "public",
      "tastytrade",
      "wikipedia",
      "yahoo",
    ]);
    expect(new Set(ALL_PROVIDER_SEEDS.map((s) => s.precedence)).size).toBe(9);
    for (const s of DEFAULT_PROVIDER_SEEDS) {
      expect(ALL_PROVIDER_SEEDS.find((a) => a.id === s.id)).toEqual(s);
    }
    // #8547 owner ruling: configured + adapter providers seed enabled;
    // descriptor-only rows stay registered + disabled.
    const enabledIds = ["alpaca", "etrade", "ishares", "nasdaq", "wikipedia", "yahoo"];
    for (const s of ALL_PROVIDER_SEEDS) {
      if (enabledIds.includes(s.id)) {
        expect(s.enabled, s.id).toBe(true);
        expect(s.lifecycleState, s.id).toBe("enabled");
      } else {
        expect(s.enabled, s.id).toBe(false);
        expect(s.lifecycleState, s.id).toBe("registered");
      }
    }
  });

  it("five broker rows, human approval, modes evidenced", () => {
    expect(BROKER_SEEDS.map((s) => s.id).sort()).toEqual([
      "alpaca",
      "etrade",
      "ibkr",
      "public",
      "tastytrade",
    ]);
    expect(BROKER_SEEDS.every((s) => s.humanApprovalBeforeTrade === true)).toBe(true);
    expect(BROKER_SEEDS.find((s) => s.id === "public")?.modes).toEqual(["live"]);
    expect(BROKER_SEEDS.find((s) => s.id === "alpaca")?.modes).toEqual(["paper", "live"]);
  });

  it("every existing provider/broker folder has exactly one row; no row without folder home", () => {
    const providerIds = new Set(ALL_PROVIDER_SEEDS.map((s) => s.id));
    const brokerIds = new Set(BROKER_SEEDS.map((s) => s.id));
    for (const cap of ["supratap", "suprares", "supraexe"]) {
      for (const d of dirs(`src/supra/${cap}/adapters/providers`))
        expect(providerIds.has(d), `${cap}/${d}`).toBe(true);
      for (const d of dirs(`src/supra/${cap}/adapters/brokers`))
        expect(brokerIds.has(d), `${cap}/${d}`).toBe(true);
    }
    for (const id of providerIds)
      expect(existsSync(join(root, `src/supra/supratap/adapters/providers/${id}`)), id).toBe(true);
    for (const id of brokerIds)
      expect(existsSync(join(root, `src/supra/supraexe/adapters/brokers/${id}`)), id).toBe(true);
  });

  it("#8547 fresh-DB seed configs resolve in the registry; descriptors never do", () => {
    // Seeded rows as the config store returns them on a fresh DB.
    const configs = DEFAULT_PROVIDER_SEEDS.map((s) => ({
      ...s,
      lifecycleState: s.lifecycleState ?? "registered",
      enabled: s.enabled ?? false,
      credentialRef: s.credentialRef ?? null,
      config: s.config ?? {},
      createdAt: "2026-12-25T00:00:00.000Z",
      updatedAt: "2026-12-25T00:00:00.000Z",
    })) as never[];
    const registry = new DataProviderRegistry();
    const stub = (id: string, capabilities: string[]) =>
      registry.register({ id, name: id, capabilities, isConfigured: () => true } as never);
    stub("alpaca", ["quotes", "optionsChains", "historicalBars"]);
    stub("etrade", ["quotes", "optionsChains"]);
    stub("public", ["quotes"]);
    stub("yahoo", ["historicalBars", "fundamentals", "news"]);
    stub("nasdaq", ["screenUniverse"]);
    // No manual lifecycle act: seed alone resolves (precedence order).
    expect(registry.resolve("quotes" as never, configs).id).toBe("alpaca");
    expect(registry.resolve("historicalBars" as never, configs).id).toBe("alpaca");
    expect(registry.resolve("fundamentals" as never, configs).id).toBe("yahoo");
    expect(registry.resolve("screenUniverse" as never, configs).id).toBe("nasdaq");
    // Descriptor-only public stays unservable even with an adapter stub:
    // disable the enabled quote providers and resolution must fail, not
    // fall through to public.
    const withoutEnabled = (configs as { id: string }[]).filter(
      (c) => c.id === "public",
    ) as never[];
    expect(() => registry.resolve("quotes" as never, withoutEnabled)).toThrow(
      DataProviderNotFoundError,
    );
  });

  it("both seed sets registered in generated index", () => {
    expect(SEED_INDEX.map((s) => s.id)).toContain("supratap-seeds");
    expect(SEED_INDEX.map((s) => s.id)).toContain("supraexe-seeds");
  });
});
