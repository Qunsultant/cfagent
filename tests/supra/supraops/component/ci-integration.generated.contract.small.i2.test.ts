// Generation: generated ci-integration contract retired equivalent manual test tests/preflight_impacted_proof_7903.test.ts deleted same PR
import { readFileSync } from "node:fs";
describe("CI integration wiring (SupraOps QA)", () => {
  it("run-all wires archive-census, gen-check, validator", () => {
    const src = readFileSync(
      new URL("../../../../scripts/supraops/run-all.mjs", import.meta.url),
      "utf8",
    );
    for (const s of ["archive-census", "gen-check", "validate-definitions"])
      expect(src).toContain(s);
  });
  it("SupraOps QA workflow names every mechanism step", () => {
    const y = readFileSync(
      new URL("../../../../.github/workflows/supraops-qa.yml", import.meta.url),
      "utf8",
    );
    for (const s of ["gen-check", "validate-definitions", "archive-census", "full-verification"])
      expect(y).toContain(s);
    const cfg = readFileSync(
      new URL("../../../../config/full-verification.json", import.meta.url),
      "utf8",
    );
    expect(cfg).toContain("pr-preflight");
  });
  it("quality-gates required", () => {
    const q = JSON.parse(
      readFileSync(new URL("../../../../config/quality-gates.json", import.meta.url), "utf8"),
    );
    for (const k of [
      "genCheck",
      "definitionValidator",
      "archiveCensus",
      "prPreflight",
      "fullVerification",
    ])
      expect(q.ci[k].required).toBe(true);
  });
});
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module
import { proofVerdict, PROOF_FILE } from "../../../../scripts/ci/preflight.mjs";

const expected = {
  head: "abc",
  base: "def",
  changed: ["src/a.ts"],
  mode: "affected",
  affected: ["tests/a.test.ts"],
};
const proof = { ...expected, result: "passed", recordedAt: "t" };

describe("impacted-test preflight proof (#7903)", () => {
  it("missing proof fails closed (preview-only is not proof)", () => {
    expect(proofVerdict(null, expected).ok).toBe(false);
  });
  it("exact proof passes", () => {
    expect(proofVerdict(proof, expected).ok).toBe(true);
  });
  it("stale head/base/changed/mode/affected each fail", () => {
    expect(proofVerdict({ ...proof, head: "x" }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, base: "x" }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, changed: [] }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, mode: "full" }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, affected: [] }, expected).ok).toBe(false);
    expect(proofVerdict({ ...proof, result: "failed" }, expected).ok).toBe(false);
  });
  it("preflight wires record + verify, preview writes nothing", () => {
    const src = readFileSync(
      new URL("../../../../scripts/ci/preflight.mjs", import.meta.url),
      "utf8",
    );
    expect(PROOF_FILE).toBe(".preflight-proof.json");
    expect(src).toContain("--verify-proof");
    expect(src).toContain("recordProof");
    expect(src).toContain("no proof recorded");
    const gitignore = readFileSync(new URL("../../../../.gitignore", import.meta.url), "utf8");
    expect(gitignore).toContain(".preflight-proof.json");
  });
});
// GENERATED contract (#8399): complete DB evolution wiring stays integrated.

const read = (p: string) => readFileSync(p, "utf8");

describe("db evolution generated contract", () => {
  it("entrypoint evolves with coded errors, CI proof wired", () => {
    expect(read("scripts/docker/docker-entrypoint.mjs")).toContain("db-evolution.mjs");
    expect(read("scripts/supraops/run-all.mjs")).toContain("db-evolution");
    expect(JSON.parse(read("package.json")).scripts["qa:db-evolution"]).toContain("--proof");
    const cfg = JSON.parse(read("config/db-evolution.json"));
    expect(cfg.codes.schemaDiverged).toBe("DB_EVOLUTION_SCHEMA_DIVERGED");
  });
  it("no comment-only migrations (drizzle-kit exit 1 RCA)", () => {
    const journal = JSON.parse(read("src/data/migrations/meta/_journal.json"));
    for (const e of journal.entries) {
      const sql = read(`src/data/migrations/${e.tag}.sql`);
      expect(sql.split("\n").some((l) => l.trim() && !l.trim().startsWith("--")), e.tag).toBe(true);
    }
  });
});

// Generation: generated ci-integration contract retired equivalent manual test tests/ci_playwright_aggregator_advisory_8168.test.ts deleted same PR, titles preserved
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
/**
 * Playwright aggregator advisory behaviour (#8168, owner direction
 * 2026-12-23).
 *
 * The playwright-gate job header in ci.yml declares Playwright advisory /
 * never blocking (#3837), but the test-and-verify aggregator introduced by
 * #8260 exited 1 when playwright-gate failed or was cancelled, so a
 * Playwright job timeout blocked PRs whose fast gates passed (#8271).
 *
 * This is a behaviour test, not a pin: it extracts the aggregator step's
 * shell from ci.yml, substitutes the GitHub Actions expressions with
 * concrete gate results, executes the shell, and asserts the exit code.
 * It passes only while the aggregator decision itself is advisory for
 * Playwright and still blocking for the real gates.
 */

const ciYml = readFileSync(
  new URL("../../../../.github/workflows/ci.yml", import.meta.url),
  "utf-8"
);

/** Extract the `run: |` shell block of the aggregator decision step. */
function aggregatorShell(): string {
  const lines = ciYml.split("\n");
  const stepIdx = lines.findIndex((l) =>
    l.includes("Fail unless fast-gates succeeded")
  );
  if (stepIdx < 0) throw new Error("aggregator step not found in ci.yml");
  const runIdx = lines.findIndex(
    (l, i) => i > stepIdx && /^\s*run: \|\s*$/.test(l)
  );
  if (runIdx < 0) throw new Error("aggregator run block not found in ci.yml");
  const block: string[] = [];
  for (let i = runIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") {
      block.push("");
      continue;
    }
    if (!line.startsWith("          ")) break;
    block.push(line.slice(10));
  }
  return block.join("\n");
}

type GateResults = Record<string, string>;

function runAggregator(overrides: GateResults): number {
  const values: GateResults = {
    "needs.load-environment.result": "success",
    "needs.load-environment.outputs.docs_only": "false",
    "needs.load-environment.outputs.tree_already_verified": "false",
    "needs.load-environment.outputs.verified_by_run_id": "",
    "needs.fast-gates.result": "success",
    "needs.coverage-gate.result": "skipped",
    "needs.test-shard.result": "skipped",
    "needs.playwright-gate.result": "success",
    "github.event_name": "pull_request",
    ...overrides,
  };
  const shell = aggregatorShell().replace(
    /\$\{\{\s*([^}]+?)\s*\}\}/g,
    (_m, expr: string) => values[expr] ?? ""
  );
  const summary = join(mkdtempSync(join(tmpdir(), "agg-")), "summary.md");
  const res = spawnSync("bash", ["-c", shell], {
    encoding: "utf-8",
    env: {
      ...process.env,
      GITHUB_STEP_SUMMARY: summary,
      GITHUB_REPOSITORY: "Qunsultant/cfagent",
    },
  });
  return res.status ?? 1;
}

describe("ci.yml aggregator: Playwright advisory (#8168)", () => {
  it("does not block when Playwright fails but fast gates pass", () => {
    expect(
      runAggregator({ "needs.playwright-gate.result": "failure" })
    ).toBe(0);
  });

  it("does not block when Playwright is cancelled (job timeout) but fast gates pass", () => {
    expect(
      runAggregator({ "needs.playwright-gate.result": "cancelled" })
    ).toBe(0);
  });

  it("passes when Playwright succeeds and fast gates pass", () => {
    expect(
      runAggregator({ "needs.playwright-gate.result": "success" })
    ).toBe(0);
  });

  it("still blocks when fast gates fail, whatever Playwright did", () => {
    expect(
      runAggregator({
        "needs.fast-gates.result": "failure",
        "needs.playwright-gate.result": "success",
      })
    ).toBe(1);
    expect(
      runAggregator({
        "needs.fast-gates.result": "failure",
        "needs.playwright-gate.result": "cancelled",
      })
    ).toBe(1);
  });

  it("still blocks on nightly shard failure/cancellation", () => {
    expect(runAggregator({ "needs.test-shard.result": "failure" })).toBe(1);
    expect(runAggregator({ "needs.test-shard.result": "cancelled" })).toBe(1);
  });

  it("still blocks a schedule run whose shards did not succeed", () => {
    expect(
      runAggregator({
        "github.event_name": "schedule",
        "needs.test-shard.result": "skipped",
        "needs.playwright-gate.result": "cancelled",
      })
    ).toBe(1);
  });

  it("still blocks when load-environment did not succeed", () => {
    expect(
      runAggregator({ "needs.load-environment.result": "failure" })
    ).toBe(1);
  });
});
