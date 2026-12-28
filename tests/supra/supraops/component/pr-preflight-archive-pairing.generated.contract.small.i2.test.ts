// Generation: generated pr-preflight archive-pairing contract retired equivalent manual test tests/auto_merge_excluded_paths_6941.test.ts deleted same PR, no new manual pin/census
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
// @ts-expect-error script module has no types
import { isPathExcluded } from "../../../../scripts/supraops/deliver/enrollment/check-paths.mjs";
// @ts-expect-error script module has no types
import { archiveCandidates } from "../../../../scripts/supraops/deliver/pr-preflight.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(join(here, "..", "..", "..", "..", relative), "utf8").replace(/\r\n/g, "\n");
const config = JSON.parse(read("config/ci/enrollment.json")) as {
  excludedAuthors: string[];
  excludedPaths?: Array<{ type: string; path: string }>;
  gatingWorkflows: string[];
};
const enrollment =
  read(".github/workflows/auto-merge-trusted.yml") + read("scripts/supraops/deliver/enrollment/queue.mjs");
const autoReady =
  read(".github/workflows/auto-ready-drafts.yml") + read("scripts/supraops/deliver/enrollment/auto-ready.mjs");

describe("6941 auto-merge eligibility", () => {
  it("allows sensitive policy, CI, deployment and pin-test paths through automation", () => {
    expect(config).not.toHaveProperty("excludedPaths");
    for (const file of [
      ".github/workflows/deploy.yml",
      "scripts/supraops/release/deploy/worker.mjs",
      "src/config/environment.config.json",
      "wrangler.jsonc",
      "config/ci/enrollment.json",
      "tests/flaky-quarantine.json",
      "tests/dependency_pinning.test.ts",
    ]) {
      expect(isPathExcluded(file, config.excludedPaths ?? []), file).toBe(false);
    }
    for (const workflow of [enrollment, autoReady]) {
      expect(workflow).not.toContain("check-auto-merge-paths.mjs");
      expect(workflow).not.toContain("EXCLUDED_PATHS");
    }
  });

  it("retains Dependabot's owner-directed exemption and checks for all other authors", () => {
    expect(config.excludedAuthors).toEqual(["app/dependabot", "dependabot[bot]"]);
    expect(config.gatingWorkflows).toEqual(
      expect.arrayContaining([
        "Continuous Integration & Test Verification",
        "Policy Gate",
        "CodeQL",
        "Secret Scanning",
      ]),
    );
    for (const workflow of [enrollment, autoReady]) {
      expect(workflow).toContain("excludedAuthors");
    }
  });
});

describe("pr-preflight double-archive pairing (#7827)", () => {
  it("pairs archive/archive/X deletion with the single-archive home archive/X", () => {
    expect(archiveCandidates("archive/archive/src/client/StockHub.deprecated.tsx")).toContain(
      "archive/src/client/StockHub.deprecated.tsx",
    );
  });

  it("keeps ordinary archive candidates for live deletions", () => {
    expect(archiveCandidates("src/client/StockHub.tsx")).toEqual([
      "archive/src/client/StockHub.tsx",
      "archive/src/client/StockHub.deprecated.tsx",
      "src/client/StockHub.deprecated.tsx",
    ]);
  });
});
