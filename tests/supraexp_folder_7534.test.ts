// @vitest-environment node
/**
 * SupraExp folder (#7534) — pins for the one home, one barrel, one registry.
 *
 * SupraExp is the fifteenth SupraHub capability (named #6947, docs only).
 * It had no code home; the navigation registry (nav-config.json) lived
 * in src/client/ and was addressed by path from ~20 files. This slice
 * creates src/supra/supraexp/ with the standard layout (config/ first
 * occupant + the index.ts barrel, SW-45: the barrel is the only
 * importable entry), the @supra/exp alias in tsconfig + both vite alias
 * blocks, and moves the registry to src/supra/supraexp/config/. The
 * move is a pure move + import rewiring, modelled on the feed move
 * (#7412): no behaviour change. Lint enforcement for this boundary is
 * the #7534 rule in eslint.config.mjs; this pin is the precise check
 * (the #6933 pattern: AST/grep pin precise, ESLint the fast local
 * signal).
 *
 * Deliberately NOT moved here: the rest of src/client/ (primitives,
 * panels) — the registry is the first occupant only; further moves
 * follow the incremental migration (suprahub §4 principle 5).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { navConfigData } from "@supra/exp";
import * as expBarrel from "@supra/exp";

const SUPRAEXP_HOME = "src/supra/supraexp/";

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

describe("SupraExp folder (#7534)", () => {
  it("one home: the navigation registry and the barrel live under src/supra/supraexp/", () => {
    expect(existsSync("src/supra/supraexp/config/nav-config.json")).toBe(true);
    expect(existsSync("src/supra/supraexp/index.ts")).toBe(true);
  });

  it("one home: the old location is gone", () => {
    expect(existsSync("src/client/nav-config.json")).toBe(false);
  });

  it("one barrel: the alias map points @supra/exp at the SupraExp barrel", () => {
    const tsconfig = JSON.parse(readFileSync("tsconfig.json", "utf8")) as {
      compilerOptions: { paths: Record<string, string[]> };
    };
    expect(tsconfig.compilerOptions.paths["@supra/exp"]).toEqual([
      "./src/supra/supraexp/index.ts",
    ]);
    const vite = readFileSync("vite.config.ts", "utf8");
    // The alias once in resolve.alias (build) and once in test.alias (vitest).
    expect(vite.split('"@supra/exp"').length - 1).toBe(2);
    expect(vite).toContain(
      '"@supra/exp": configPath("./src/supra/supraexp/index.ts")',
    );
  });

  it("one barrel: the registry is importable through @supra/exp", () => {
    const data = navConfigData as { routes: unknown[] };
    expect(Array.isArray(data.routes)).toBe(true);
    expect(data.routes.length).toBeGreaterThan(0);
    expect("navConfigData" in expBarrel).toBe(true);
  });

  it("no deep imports: no file outside the capability imports a SupraExp internal by path", () => {
    const files: string[] = [];
    walk("src", files);
    walk("tests", files);
    const violations: string[] = [];
    for (const file of files) {
      if (file.startsWith(SUPRAEXP_HOME)) continue;
      const text = readFileSync(file, "utf8");
      if (!text.includes("supraexp")) continue;
      for (const m of text.matchAll(SPECIFIER)) {
        const spec = m[1];
        if (!spec.startsWith(".")) continue;
        const target = normalize(join(dirname(file), spec)).replace(/\\/g, "/");
        const noExt = target.replace(/\.(ts|tsx|js|jsx)$/, "");
        if (target.startsWith(SUPRAEXP_HOME) || noExt.startsWith(SUPRAEXP_HOME)) {
          violations.push(`${file}: deep import ${spec}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("no deep imports: no file reaches a SupraExp internal through an alias subpath", () => {
    const files: string[] = [];
    walk("src", files);
    walk("tests", files);
    const violations: string[] = [];
    for (const file of files) {
      if (file.startsWith(SUPRAEXP_HOME)) continue;
      const text = readFileSync(file, "utf8");
      if (!text.includes("@supra/exp/")) continue;
      for (const m of text.matchAll(SPECIFIER)) {
        const spec = m[1];
        if (spec.startsWith("@supra/exp/") && spec !== "@supra/exp/config") {
          violations.push(`${file}: deep alias import ${spec}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
