// @vitest-environment node
/**
 * Feed registry move (#7412) — pins for the one home, one barrel, one registry.
 *
 * The server feed code lives under src/supra/supratap/feed/ (catalog/,
 * pipeline/, config/, ports/ + adapters/, commands/), addressed only through
 * the @supra/tap barrel; SupraReg maps the five stable logical names
 * (feed.catalog, feed.pipeline, feed.config, feed.datasetStore,
 * feed.commands) in FEED_REGISTRY. This slice is a pure move + import
 * rewiring (modelled on SupraVia, #7469): no behaviour change, no catalogue
 * collapse (#7414), no FEED codes (#7413), no externalization change
 * (#7416). Lint enforcement for this boundary is the #7188 feed-boundary
 * rule in eslint.config.mjs; this pin is the precise check (the #6933
 * pattern: AST/grep pin precise, ESLint the fast local signal).
 *
 * Runtime boundary: the barrel is client-safe — the browser build reaches
 * it through the trading boundary, so it exports only modules whose
 * transitive graph resolves in a browser. The MCP commands and the registry
 * are server-only entries (@supra/tap/commands, @supra/tap/registry): the
 * commands pull the Workers-only door graph (meshDoors → thinkAdapter →
 * @cloudflare/think → `cloudflare:workers`), and the registry binds the
 * commands namespace. Re-exporting either from the barrel breaks
 * `npm run build` (proven by bisection). Server code uses those two
 * aliases; every other consumer uses the barrel.
 *
 * Deliberately NOT moved here: the REST handler
 * (src/server/routes/handlers/dataProviders.ts) serves every pipeline
 * family's provider views, not feed alone — it is an outside consumer
 * importing feed through the barrel, not feed code. routes/ under the
 * feed home is a follow-up slice requiring a handler split.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, normalize, resolve } from "node:path";
import {
  FEED_PIPELINE_CATALOG,
  FeedJobRegistry,
  resolveFeedJobConfig,
  resolveFeedQuotesFromArtifact,
} from "@supra/tap";
import { FEED_REGISTRY, type FeedRegistryName } from "@supra/tap/registry";
import { RunFeedJobCommand } from "@supra/tap/commands";
import * as tapBarrel from "@supra/tap";

/** The 19 server feed files, at their one home (#7412). */
const NEW_HOME = [
  "src/supra/supratap/feed/index.ts",
  "src/supra/supratap/feed/registry.ts",
  "src/supra/supratap/feed/catalog/feedPipelineJobs.ts",
  "src/supra/supratap/feed/catalog/feedJobCodes.ts",
  "src/supra/supratap/feed/pipeline/feedDispatchShape.ts",
  "src/supra/supratap/feed/pipeline/feedJobs.ts",
  "src/supra/supratap/feed/pipeline/feedJobOutcomes.ts",
  "src/supra/supratap/feed/pipeline/feedOptionsChainSource.ts",
  "src/supra/supratap/feed/pipeline/feedProviderWiring.ts",
  "src/supra/supratap/feed/pipeline/feedRunSettledObserverWiring.ts",
  "src/supra/supratap/feed/config/feedJobConfig.ts",
  "src/supra/supratap/feed/config/feedJobTimeouts.ts",
  "src/supra/supratap/feed/config/feedJobResidency.ts",
  "src/supra/supratap/feed/ports/feedDatasetPorts.ts",
  "src/supra/supratap/feed/ports/feedJobConfigPorts.ts",
  "src/supra/supratap/feed/ports/createFeedDatasetPorts.ts",
  "src/supra/supratap/feed/ports/createFeedJobConfigPorts.ts",
  "src/supra/supratap/feed/adapters/d1FeedDatasetAdapter.ts",
  "src/supra/supratap/feed/adapters/d1FeedJobConfigAdapter.ts",
  "src/supra/supratap/feed/adapters/inMemoryFeedDatasetAdapter.ts",
  "src/supra/supratap/feed/commands/feedJobCommands.ts",
];

/** The 19 scattered locations the move vacated — all must be gone. */
const OLD_HOME = [
  "src/services/feedPipelineJobs.ts",
  "src/services/feedJobCodes.ts",
  "src/services/feedDispatchShape.ts",
  "src/services/feedJobs.ts",
  "src/services/feedJobOutcomes.ts",
  "src/services/feedOptionsChainSource.ts",
  "src/services/feedProviderWiring.ts",
  "src/services/feedRunSettledObserverWiring.ts",
  "src/services/feedJobConfig.ts",
  "src/supra/supraflo/config/feedJobTimeouts.ts",
  "src/supra/supraflo/config/feedJobResidency.ts",
  "src/data/feedDatasetPorts.ts",
  "src/data/feedJobConfigPorts.ts",
  "src/data/createFeedDatasetPorts.ts",
  "src/data/createFeedJobConfigPorts.ts",
  "src/data/d1FeedDatasetAdapter.ts",
  "src/data/d1FeedJobConfigAdapter.ts",
  "src/data/inMemoryFeedDatasetAdapter.ts",
  "src/mcps/openaimp/feedJobCommands.ts",
];

const FEED_HOME = "src/supra/supratap/feed/";
/** #7523: the capability home — Tap internals (root barrel, seeds/) may
 * address feed/ relatively; SW-45 bans deep imports from OUTSIDE. */
const TAP_HOME = "src/supra/supratap/";

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) walk(path, out);
    else if (path.endsWith(".ts") || path.endsWith(".tsx")) out.push(path);
  }
}

/** Module specifiers in import/export/dynamic-import/vi.mock position. */
const SPECIFIER =
  /(?:\bfrom\s+|\bimport\s*\(\s*|\bvi\.mock\(\s*|\brequire\(\s*|\bimport\s+(?:type\s+)?[^'";]*?|\bexport\s+(?:type\s+)?[^'";]*?)["']([^"']+)["']/g;

describe("feed registry move (#7412)", () => {
  it("one home: the 19 feed files live under src/supra/supratap/feed/", () => {
    for (const file of NEW_HOME) expect(existsSync(file), file).toBe(true);
  });

  it("one home: the 19 scattered locations are gone", () => {
    for (const file of OLD_HOME) expect(existsSync(file), file).toBe(false);
  });

  it("one barrel: the alias map points @supra/tap at the capability barrel (#7523), plus the two server-only entries", () => {
    const tsconfig = JSON.parse(readFileSync("tsconfig.json", "utf8")) as {
      compilerOptions: { paths: Record<string, string[]> };
    };
    expect(tsconfig.compilerOptions.paths["@supra/tap"]).toEqual([
      "./src/supra/supratap/index.ts",
    ]);
    // #7523: the capability barrel re-exports the client-safe feed
    // surface unchanged; #7553 folds feed/ in behind this same barrel.
    expect(readFileSync("src/supra/supratap/index.ts", "utf8")).toContain(
      'export * from "./feed/index";',
    );
    expect(tsconfig.compilerOptions.paths["@supra/tap/commands"]).toEqual([
      "./src/supra/supratap/feed/commands/feedJobCommands.ts",
    ]);
    expect(tsconfig.compilerOptions.paths["@supra/tap/registry"]).toEqual([
      "./src/supra/supratap/feed/registry.ts",
    ]);
    expect(tsconfig.compilerOptions.paths["@supra/tap/doors"]).toEqual([
      "src/supra/supratap/doors/index.ts",
    ]);
    const vite = readFileSync("vite.config.ts", "utf8");
    // Each alias once in resolve.alias (build) and once in test.alias (vitest).
    for (const alias of ["@supra/tap", "@supra/tap/commands", "@supra/tap/registry", "@supra/tap/doors"]) {
      expect(vite.split(`"${alias}"`).length - 1).toBe(2);
    }
    expect(vite).toContain('"@supra/tap": configPath("./src/supra/supratap/index.ts")');
    expect(vite).toContain(
      '"@supra/tap/commands": configPath("./src/supra/supratap/feed/commands/feedJobCommands.ts")',
    );
    expect(vite).toContain(
      '"@supra/tap/registry": configPath("./src/supra/supratap/feed/registry.ts")',
    );
  });

  it("one barrel: the public surface is importable through @supra/tap", () => {
    expect(Array.isArray(FEED_PIPELINE_CATALOG)).toBe(true);
    // #7523: 15 fixed-universe quotes jobs retired, 13 parameterized remain.
    expect(FEED_PIPELINE_CATALOG).toHaveLength(13);
    expect(typeof FeedJobRegistry).toBe("function");
    expect(typeof resolveFeedJobConfig).toBe("function");
    expect(typeof resolveFeedQuotesFromArtifact).toBe("function");
  });

  it("one barrel: the client-safe barrel does NOT export the server-only entries", () => {
    // The commands pull the Workers-only door graph; the registry binds
    // them. Either in the barrel breaks `npm run build` (see the barrel
    // header). They live behind @supra/tap/commands and @supra/tap/registry.
    expect("RunFeedJobCommand" in tapBarrel).toBe(false);
    expect("FEED_REGISTRY" in tapBarrel).toBe(false);
    expect(typeof RunFeedJobCommand).toBe("function");
  });

  it("one registry: SupraReg maps exactly the five feed logical names", () => {
    const names = Object.keys(FEED_REGISTRY).sort();
    expect(names).toEqual([
      "feed.catalog",
      "feed.commands",
      "feed.config",
      "feed.datasetStore",
      "feed.pipeline",
    ]);
    const catalog = FEED_REGISTRY["feed.catalog" satisfies FeedRegistryName];
    expect(Array.isArray(catalog.FEED_PIPELINE_CATALOG)).toBe(true);
    expect(catalog.FEED_PIPELINE_CATALOG).toHaveLength(13); // #7523 collapse
    expect(typeof FEED_REGISTRY["feed.pipeline"].FeedJobRegistry).toBe("function");
    expect(typeof FEED_REGISTRY["feed.config"].resolveFeedJobConfig).toBe("function");
    expect(typeof FEED_REGISTRY["feed.datasetStore"].resolveFeedQuotesFromArtifact).toBe("function");
    expect(typeof FEED_REGISTRY["feed.commands"].RunFeedJobCommand).toBe("function");
  });

  it("no deep imports: no file outside the capability imports a feed internal by path", () => {
    const files: string[] = [];
    walk("src", files);
    walk("tests", files);
    const violations: string[] = [];
    for (const file of files) {
      if (file.startsWith(TAP_HOME)) continue;
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(SPECIFIER)) {
        const spec = m[1];
        if (!spec.startsWith(".")) continue;
        const target = normalize(join(dirname(file), spec)).replace(/\\/g, "/");
        const noExt = target.replace(/\.(ts|tsx|js|jsx)$/, "");
        if (target.startsWith(FEED_HOME) || noExt.startsWith(FEED_HOME)) {
          violations.push(`${file}: deep import ${spec}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("no deep imports: no file reaches a feed internal through an alias subpath", () => {
    // Only the three alias entries are sanctioned: the barrel, the
    // server-only commands, and the server-only registry. A specifier of
    // the form @supra/tap/<directory>/… is a deep import through the alias.
    const files: string[] = [];
    walk("src", files);
    walk("tests", files);
    const violations: string[] = [];
    for (const file of files) {
      if (file.startsWith(TAP_HOME)) continue;
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(SPECIFIER)) {
        const spec = m[1];
        if (!spec.startsWith("@supra/tap/")) continue;
        if (spec === "@supra/tap/commands" || spec === "@supra/tap/registry") continue;
        // #7523: @supra/tap/seeds is the third sanctioned entry, with
        // cycle evidence (supratik/core/feedSchedules.ts header): the
        // barrel graph cycles through the schedule services, the seed
        // files are leaves.
        if (spec === "@supra/tap/seeds") continue;
        // #8045: @supra/tap/doors is the sanctioned server-only door
        // entry (MCP SDK graph; client-safe barrel must not export it).
        if (spec === "@supra/tap/doors") continue;
        // #8043: @supra/tap/brokers/alpaca is the sanctioned
        // server-only broker entry (Alpaca is a broker, never a provider; owner correction 2026-12-22) (alpaca/index.ts header: not
        // re-exported from the client-safe barrel).
        if (spec === "@supra/tap/brokers/alpaca") continue;
        violations.push(`${file}: deep alias import ${spec}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("no deep imports: every feed import outside the capability uses @supra/tap", () => {
    const files: string[] = [];
    walk("src", files);
    walk("tests", files);
    let tapImports = 0;
    for (const file of files) {
      if (file.startsWith(TAP_HOME)) continue;
      const text = readFileSync(file, "utf8");
      tapImports += (text.match(/["']@supra\/tap["']/g) ?? []).length;
      tapImports += (text.match(/["']@supra\/tap\/commands["']/g) ?? []).length;
      tapImports += (text.match(/["']@supra\/tap\/registry["']/g) ?? []).length;
    }
    expect(tapImports).toBeGreaterThan(0);
  });
});
