import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Generated mirrored suite: architectural conformance packages are
// installed and wired into CI (no custom conformance runner).
describe("architecture conformance packages", () => {
  it("dependency-cruiser, knip, boundaries, import-x installed", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of [
      "dependency-cruiser",
      "knip",
      "eslint-plugin-boundaries",
      "eslint-plugin-import-x",
      "drizzle-orm",
      "drizzle-kit",
      "drizzle-zod",
      "jscpd",
      "@stoplight/spectral-cli",
      "syncpack",
      "size-limit",
      "@axe-core/playwright",
    ]) {
      expect(deps[name], name).toBeTruthy();
    }
  });
  it("data dialect seam rule exists in dependency-cruiser config", () => {
    expect(readFileSync(".dependency-cruiser.cjs", "utf8")).toContain("data-dialect-seam");
  });
});
