// Generation: generated pr-preflight archive-pairing contract retired equivalent manual test tests/auto_merge_excluded_paths_6941.test.ts deleted same PR, no new manual pin/census
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
// @ts-expect-error script module has no types
import { isPathExcluded } from "../../../../scripts/ci/enrollment/check-paths.mjs";
// @ts-expect-error script module has no types
import { analyze, archiveCandidates } from "../../../../scripts/ci/pr-preflight.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(join(here, "..", "..", "..", "..", relative), "utf8").replace(/\r\n/g, "\n");
const config = JSON.parse(read("config/ci/enrollment.json")) as {
  excludedAuthors: string[];
  excludedPaths?: Array<{ type: string; path: string }>;
  gatingWorkflows: string[];
};
const enrollment =
  read(".github/workflows/auto-merge-trusted.yml") + read("scripts/ci/enrollment/queue.mjs");
const autoReady =
  read(".github/workflows/auto-ready-drafts.yml") + read("scripts/ci/enrollment/auto-ready.mjs");

describe("6941 auto-merge eligibility", () => {
  it("allows sensitive policy, CI, deployment and pin-test paths through automation", () => {
    expect(config).not.toHaveProperty("excludedPaths");
    for (const file of [
      ".github/workflows/deploy.yml",
      "scripts/ci/deploy/worker.mjs",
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

describe("pr-preflight (r) archive-rename retirement (#9172)", () => {
  it("counts a manual renamed to archive/ as retired, matching Policy Gate check (r)", () => {
    const result = analyze({
      title: "planted archive-rename retirement",
      labels: ["lane:cto-mbshr"],
      body: [
        "Agent attribution: #CTO-mbshr",
        "Part of Qunsultant/cfagent#9170",
        "Process documentation impact: none — planted fixture",
        "Out of scope: none",
        "Reuse class: enhancement",
        "Dependencies: none",
        "ADD.md conformance: planted fixture",
        "Generation: generated tests/supra/suprakit/component/planted.generated.contract.small.i2.test.ts retired equivalent manual test tests/manual_planted_9172.test.ts archived same PR, no new manual pin/census",
        "Decision documentation: none — planted fixture",
      ].join("\n"),
      entries: [
        { status: "A", path: "changelog.d/9170-planted.md", headContent: "planted" },
        {
          status: "A",
          path: "tests/supra/suprakit/component/planted.generated.contract.small.i2.test.ts",
          headContent: 'it("planted title", () => {});',
        },
        {
          status: "R062",
          oldPath: "tests/manual_planted_9172.test.ts",
          path: "archive/tests/manual_planted_9172.test.deprecated.ts",
          baseContent: 'it("planted title", () => {});',
          headContent: '// deprecated\nit("planted title", () => {});',
        },
      ],
      pairedRenames: [
        [
          "tests/manual_planted_9172.test.ts",
          "archive/tests/manual_planted_9172.test.deprecated.ts",
        ],
      ],
      census: {
        base: { total: 10, families: { flat: 10 } },
        head: { total: 9, families: { flat: 9 } },
      },
      docSyncMap: null,
      mergeTree: { ok: true, conflicts: [] },
    });
    expect(
      result.failures.filter((f: { check: string }) => f.check === "r"),
    ).toEqual([]);
    expect(result.summary.pairedRetired).toBe(1);
  });
});
