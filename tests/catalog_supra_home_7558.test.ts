/**
 * Conformance pin (#7558, owner-confirmed checklist 2026-12-11):
 * (a) catalog routes only as v2 routes in the OpenAPI contract,
 *     legacy handler deprecated in place, zero importers, no bridge;
 * (b) ORM-only data access — no inline SQL in suprareg/suprares;
 * (c) schema/data changes ship DrizzleKit-numbered migrations
 *     (0011 kind alignment; 0010 reserved for CDO S4);
 * (d) all catalog files under src/supra/suprareg/ +
 *     src/supra/suprares/ only (definitions included), barrel-only;
 * (e) zero DO in the catalog path;
 * (f) retired loser ids absent from live code and test fixtures.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  CATALOG_DEPRECATED_FILES,
  CATALOG_RETIRED_LOSER_IDS,
  listFileDefinitions,
} from "@supra/reg";
import { getPlatformOpenApiDocument } from "../src/api/v2/platformApp";

function walk(dir: string, ext: RegExp): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path, ext));
    else if (ext.test(name)) out.push(path);
  }
  return out;
}

const liveSrc = walk("src", /\.(ts|tsx)$/).filter((f) => !f.includes(".deprecated."));
const supraFiles = [
  ...walk("src/supra/suprareg", /\.(ts|tsx)$/),
  ...walk("src/supra/suprares", /\.(ts|tsx)$/),
].filter((f) => !f.includes(".deprecated."));
// #7530 DO-exit: src/supra/suprares/adapters/ holds the data-layer
// D1 adapters (portable ANSI SQL per the portable-SQL standard),
// not catalog code. The ORM-only / zero-DO catalog pins (b)/(e)
// scope to the catalog path, i.e. supraFiles minus adapters/.
const catalogPathFiles = supraFiles.filter(
  (f) =>
    !f.includes("/adapters/") &&
    // Non-catalog D1 legs sharing the capability homes: clean+reseed
    // table census (#8436) and challenger promotion batch (#7530).
    // The ORM-only pin scopes to the catalog path, not these.
    f !== "src/supra/suprareg/core/cleanReseed.ts" &&
    f !== "src/supra/suprares/core/challengerPromotionD1.ts" &&
    // Non-catalog scheduled/copilot legs extracted into
    // suprares/core by the #7614 one-home exit: they consume the
    // stored execution context through injected deps, which is
    // not DO execution in the catalog path. Enumerated exactly;
    // every other suprares/suprareg file stays pinned.
    !/^src\/supra\/suprares\/core\/(scheduled[A-Z]|stockCopilotCycle|strategyScanObserve|screenerBaselineBinding)/.test(
      f,
    ),
);

describe("catalog Supra home conformance (#7558)", () => {
  it("(d) homes exist with the confirmed folder names", () => {
    for (const dir of [
      "src/supra/suprareg/core",
      "src/supra/suprareg/store",
      "src/supra/suprareg/api",
      "src/supra/suprareg/usage",
      "src/supra/suprareg/mcp",
      "src/supra/suprareg/client",
      "src/supra/suprareg/seeding",
      "src/supra/suprareg/integrity",
      "src/supra/suprares/assets/equity/indicators",
      "src/supra/suprares/assets/equity/patterns",
      "src/supra/suprares/assets/equity/signals",
      "src/supra/suprares/assets/equity/strategies",
      "src/supra/suprares/assets/options/strategies",
      "src/supra/suprares/taxonomy",
      "src/supra/suprares/components",
    ]) {
      expect(existsSync(dir), dir).toBe(true);
    }
    expect(existsSync("src/supra/suprareg/index.ts")).toBe(true);
    expect(existsSync("src/supra/suprares/index.ts")).toBe(true);
  });

  it("(d) definitions live only under suprares/assets, asset-class kinds", () => {
    const json = walk("src/supra/suprares/assets", /\.json$/);
    expect(json).toHaveLength(99); // 99 live; 2 tombstones archived (#7955)
    const live = listFileDefinitions();
    expect(live).toHaveLength(99);
    expect(live.filter((d) => d.kind === "equity")).toHaveLength(26);
    expect(live.filter((d) => d.kind === "options")).toHaveLength(73);
    for (const file of liveSrc) {
      expect(readFileSync(file, "utf8"), file).not.toContain("config/catalog/");
    }
  });

  it("(a) catalog routes are v2 routes in the OpenAPI contract", () => {
    const doc = getPlatformOpenApiDocument() as {
      paths: Record<string, Record<string, unknown>>;
    };
    for (const [path, method] of [
      ["/api/catalog/entries", "get"],
      ["/api/catalog/entries", "post"],
      ["/api/catalog/entries/{id}", "get"],
      ["/api/catalog/entries/{id}", "put"],
      ["/api/catalog/entries/{id}/status", "post"],
      ["/api/catalog/definitions", "get"],
      ["/api/catalog/definitions/load", "post"],
      ["/api/trading/options/catalog", "get"],
      ["/trading/options/catalog", "get"],
    ] as const) {
      expect(doc.paths[path]?.[method], `${method} ${path}`).toBeDefined();
    }
  });

  it("(a) legacy handler deprecated in place, zero importers, no bridge", () => {
    for (const file of CATALOG_DEPRECATED_FILES) {
      expect(existsSync(file), file).toBe(true);
    }
    const offenders = liveSrc.filter((f) => {
      const text = readFileSync(f, "utf8");
      return (
        /from\s+"[^"]*routes\/handlers\/catalog/.test(text) ||
        /from\s+"[^"]*server\/catalog"/.test(text) ||
        /from\s+"(\.\/catalog|\.\.\/catalog)"/.test(text)
      );
    });
    expect(offenders).toEqual([]);
    // No dispatch branch points at the legacy handler.
    for (const file of ["src/server/routes/opsDataApi.ts", "src/server/routes/trading.ts"]) {
      expect(readFileSync(file, "utf8"), file).not.toContain("handleCatalogRoutes");
    }
  });

  it("(b) ORM-only: no inline SQL in suprareg/suprares", () => {
    const sqlPattern =
      /\b(SELECT|INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM|CREATE TABLE|ALTER TABLE)\b/;
    const offenders = catalogPathFiles.filter((f) => sqlPattern.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
    const adapter = readFileSync("src/supra/suprareg/store/d1CatalogAdapter.ts", "utf8");
    expect(adapter).toContain("drizzle-orm");
  });

  it("(c) baseline squash, no legacy tables/transforms (#9035)", () => {
    const sql = readFileSync("src/data/migrations/20261226214246_baseline_8399.sql", "utf8");
    expect(sql).toContain("final-schema, idempotent");
    expect(sql).not.toContain("_legacy");
    const journal = JSON.parse(readFileSync("src/data/migrations/meta/_journal.json", "utf8")) as {
      entries: Array<{ idx: number; tag: string }>;
    };
    expect(journal.entries).toEqual([
      expect.objectContaining({ idx: 0, tag: "20261226214246_baseline_8399" }),
    ]);
    expect(readFileSync("src/data/migrations/index.ts", "utf8")).toContain(
      "20261226214246_baseline_8399",
    );
  });

  it("(e) zero DO in the catalog path", () => {
    for (const file of catalogPathFiles) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toContain("DurableObject");
      expect(text, file).not.toContain("OrchestratorAgent");
      expect(text, file).not.toContain("ScreenerAgent");
      expect(text, file).not.toContain("getScreenerExecutionContext");
    }
  });

  it("(f) retired loser ids absent from live code and fixtures", () => {
    // Scoped to the catalog surface: unrelated domains reuse
    // "long_call" as a position type (portfolioRiskApi), which is
    // not a catalog id. Catalog files + catalog fixtures must
    // never carry a retired loser id.
    const fixtureFiles = walk("tests/fixtures", /\.(ts|tsx|json)$/).filter((f) =>
      f.toLowerCase().includes("catalog"),
    );
    const catalogSurface = supraFiles.filter((f) => !f.endsWith("integrity/index.ts"));
    for (const loser of CATALOG_RETIRED_LOSER_IDS) {
      const idPattern = new RegExp(`["']${loser}["']`);
      const offenders = [...catalogSurface, ...fixtureFiles].filter((f) =>
        idPattern.test(readFileSync(f, "utf8")),
      );
      expect(offenders, loser).toEqual([]);
    }
  });

  it("kind values are asset classes across the API surface", () => {
    for (const file of [
      "src/supra/suprareg/api/catalogRoutes.ts",
      "src/supra/suprareg/client/catalogApi.ts",
      "src/client/PatternsPanel.tsx",
    ]) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toContain("kind=stock");
      expect(text, file).not.toContain('"stock" | "options"');
    }
  });
});
