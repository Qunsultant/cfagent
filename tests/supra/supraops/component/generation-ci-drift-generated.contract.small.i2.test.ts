// @vitest-environment node
/**
 * #8645 (pipeline #8163, owner #8116) — generated from the one
 * definition: CI generation drift gate invariant.
 *
 * Derived, no manual pin list: the generator set is read from
 * package.json itself. gen:all (regenerate) and gen:check (drift
 * gate) must name exactly the same generators, every gen:check
 * segment must run in --check mode, and the required CI path
 * (ci.yml Fast gates -> npm run build) must run gen:check before
 * bundling, so stale REST/MCP/OpenAPI/catalogue/client/generated
 * test outputs fail the required check instead of being silently
 * regenerated and discarded in the CI workspace (#8631 runner
 * existed; no gen:all script and no CI gen:check step did).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
  scripts: Record<string, string>;
};
const ci = readFileSync(".github/workflows/ci.yml", "utf8");

function generatorSegments(script: string | undefined): string[] {
  return (script ?? "")
    .split("&&")
    .map((segment) => segment.trim())
    .filter((segment) => segment.includes("scripts/"));
}
function generatorPaths(script: string | undefined): string[] {
  return generatorSegments(script)
    .map((segment) => segment.match(/scripts\/[\w./-]+\.mjs/)?.[0])
    .filter((path): path is string => Boolean(path))
    .sort();
}

describe("CI generation drift gate (#8645)", () => {
  it("gen:all and gen:check name exactly the same generator set", () => {
    const all = generatorPaths(pkg.scripts["gen:all"]);
    const check = generatorPaths(pkg.scripts["gen:check"]);
    expect(all.length).toBeGreaterThan(0);
    expect(check).toEqual(all);
    // The two gaps #8631 left: Ctrl+K/nav catalogue and the
    // generated operation-contract test artifact.
    expect(check).toContain("scripts/generate/generate-ctrlk-index.mjs");
    expect(check).toContain("scripts/generate/generate-operation-contract-tests.mjs");
  });

  it("every gen:check segment checks; no gen:all segment does", () => {
    for (const segment of generatorSegments(pkg.scripts["gen:check"])) {
      expect(segment, segment).toContain("--check");
    }
    for (const segment of generatorSegments(pkg.scripts["gen:all"])) {
      expect(segment, segment).not.toContain("--check");
    }
  });

  it("required CI build path fails on drift before bundling", () => {
    // Fast gates is the required-check job; it runs npm run build.
    expect(ci).toContain("run: npm run build");
    const build = pkg.scripts.build ?? "";
    expect(build.indexOf("gen:check")).toBeGreaterThanOrEqual(0);
    expect(build.indexOf("gen:check")).toBeLessThan(build.indexOf("vite build"));
    // No write-mode regeneration may mask drift before the check:
    // prebuild/pretest must not regenerate generated outputs.
    for (const hook of ["prebuild", "pretest"]) {
      const script = pkg.scripts[hook] ?? "";
      for (const segment of generatorSegments(script)) {
        expect(segment, `${hook}: ${segment}`).toContain("--check");
      }
    }
  });
});
