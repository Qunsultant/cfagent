/**
 * #1334 + #7543: the D1-served options catalog emits both name
 * and label for every strategy, exactly one catalog handler
 * exists (Worker-native catalog route), and the Scanner label
 * backstop resolves from the cached catalog view.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { MockD1Database } from "./mock-d1";
import { handleCatalogRoutes } from "../src/server/catalog";
import { defaultRegistry } from "../src/trading";
import { resolveCatalogStrategyLabels } from "../src/client/catalog";
import { STRATEGY_LIBRARY } from "./strategyCatalogFixture";

async function loadedDeps() {
  const deps = {
    env: { AGENT_DB: new MockD1Database() } as never,
    userLogin: "tester",
  };
  const load = await handleCatalogRoutes(
    deps,
    new Request("https://agent.internal/api/catalog/definitions/load", {
      method: "POST",
      body: JSON.stringify({ kind: "options", activate: true }),
    }),
    new URL("https://agent.internal/api/catalog/definitions/load"),
    "/api/catalog/definitions/load",
  );
  expect(load?.status).toBe(200);
  return deps;
}

describe("options catalog name/label (#1334/#7543)", () => {
  it("every catalog strategy carries both name and label", async () => {
    const deps = await loadedDeps();
    const res = await handleCatalogRoutes(
      deps,
      new Request("https://agent.internal/api/trading/options/catalog"),
      new URL("https://agent.internal/api/trading/options/catalog"),
      "/api/trading/options/catalog",
    );
    expect(res?.status).toBe(200);
    const data = (await res!.json()) as {
      strategies: Array<{ id: string; name?: string; label?: string }>;
    };
    expect(data.strategies).toHaveLength(73);
    const byId = new Map(defaultRegistry.list().map((s) => [s.id, s.label]));
    for (const st of data.strategies) {
      expect(st.label?.length, st.id).toBeGreaterThan(0);
      expect(st.name).toBe(st.label);
      expect(st.label).toBe(byId.get(st.id));
    }
  });

  it("no catalog handler remains in the etrade options module", () => {
    const moduleSrc = readFileSync(
      "src/server/routes/handlers/etradeOptions.ts",
      "utf8",
    );
    expect(
      moduleSrc.split('path.endsWith("/trading/options/catalog")').length - 1,
    ).toBe(0);
  });

  it("the Scanner backstop resolves labels by id from the cached view", () => {
    const resolved = resolveCatalogStrategyLabels(
      [
        { id: "leaps_call", label: "Keep Me" },
        { id: "covered_call" },
        { id: "no_such_strategy", name: "Server Name" },
        { id: "bare_id" },
      ],
      STRATEGY_LIBRARY,
    );
    expect(resolved[0].label).toBe("Keep Me");
    expect(resolved[1].label).toBe("Covered Call");
    expect(resolved[2].label).toBe("Server Name");
    expect(resolved[3].label).toBe("bare_id");
  });
});
