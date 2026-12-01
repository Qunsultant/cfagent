import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { isPathExcluded } from "../scripts/ci/check-auto-merge-paths.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(join(here, "..", relative), "utf8").replace(/\r\n/g, "\n");
const config = JSON.parse(read("config/auto-merge.json")) as {
  excludedPaths: Array<{ type: string; path: string }>;
};
const enrollment = read(".github/workflows/auto-merge-trusted.yml");
const autoReady = read(".github/workflows/auto-ready-drafts.yml");

describe("6941 auto-merge path exclusions", () => {
  it("blocks automation and deployment policy paths plus pin tests", () => {
    for (const file of [
      ".github/workflows/deploy.yml",
      "scripts/ci/deploy-worker.mjs",
      "src/config/environment.config.json",
      "wrangler.jsonc",
      "config/auto-merge.json",
      "tests/flaky-quarantine.json",
      "tests/dependency_pinning.test.ts",
    ]) {
      expect(isPathExcluded(file, config.excludedPaths), file).toBe(true);
    }
  });

  it("leaves unrelated application and non-pin test changes eligible", () => {
    for (const file of [
      "src/server/routes/core.ts",
      "tests/options_scanner.test.ts",
      "scripts/generate-strategy-pages.mjs",
    ]) {
      expect(isPathExcluded(file, config.excludedPaths), file).toBe(false);
    }
  });

  it("checks paths in both automation halves using the trusted main-branch helper", () => {
    for (const workflow of [enrollment, autoReady]) {
      expect(workflow).toContain("ref: main");
      expect(workflow).toContain("sparse-checkout: scripts/ci/check-auto-merge-paths.mjs");
      expect(workflow).toContain('EXCLUDED_PATHS: ${{ steps.config.outputs.excluded_paths }}');
      expect(workflow).toContain('node scripts/ci/check-auto-merge-paths.mjs "$GITHUB_REPOSITORY"');
    }
    expect(enrollment).toContain('FAILED=1');
    expect(autoReady).toContain('FAILED=1');
  });
});
