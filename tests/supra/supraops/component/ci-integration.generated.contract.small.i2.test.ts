// Generation: generated ci-integration contract retired equivalent manual tests tests/preflight_impacted_proof_7903.test.ts and tests/affected_test_selection_ci.test.ts deleted same PR, titles preserved
import { readFileSync } from "node:fs";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error plain .mjs CI script, no types
import {
  classify,
  selectAffected,
  shardPartition,
  DOCUMENT_INDEX_PIN,
} from "../../../../scripts/supraops/build/select-affected-tests.mjs";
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
    for (const s of [
      "gen:check",
      "validate-definitions",
      "archive-census",
      "full-verification",
    ])
      expect(y).toContain(s);
    const cfg = readFileSync(
      new URL("../../../../config/full-verification.json", import.meta.url),
      "utf8",
    );
    expect(cfg).toContain("pr-preflight");
  });
  it("quality-gates required", () => {
    const q = JSON.parse(
      readFileSync(
        new URL("../../../../config/quality-gates.json", import.meta.url),
        "utf8",
      ),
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
import { proofVerdict, PROOF_FILE } from "../../../../scripts/supraops/deliver/preflight.mjs";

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
    expect(proofVerdict({ ...proof, result: "failed" }, expected).ok).toBe(
      false,
    );
  });
  it("preflight wires record + verify, preview writes nothing", () => {
    const src = readFileSync(
      new URL("../../../../scripts/supraops/deliver/preflight.mjs", import.meta.url),
      "utf8",
    );
    expect(PROOF_FILE).toBe(".preflight-proof.json");
    expect(src).toContain("--verify-proof");
    expect(src).toContain("recordProof");
    expect(src).toContain("no proof recorded");
    const gitignore = readFileSync(
      new URL("../../../../.gitignore", import.meta.url),
      "utf8",
    );
    expect(gitignore).toContain(".preflight-proof.json");
  });
});
// GENERATED contract (#8399): complete DB evolution wiring stays integrated.

const read = (p: string) => readFileSync(p, "utf8");

describe("db evolution generated contract", () => {
  it("entrypoint evolves with coded errors, CI proof wired", () => {
    expect(read("scripts/docker/docker-entrypoint.mjs")).toContain(
      "db-evolution.mjs",
    );
    expect(read("scripts/supraops/run-all.mjs")).toContain("db-evolution");
    expect(
      JSON.parse(read("package.json")).scripts["qa:db-evolution"],
    ).toContain("--proof");
    const cfg = JSON.parse(read("config/db-evolution.json"));
    expect(cfg.codes.schemaDiverged).toBe("DB_EVOLUTION_SCHEMA_DIVERGED");
  });
  it("no comment-only migrations (drizzle-kit exit 1 RCA)", () => {
    const journal = JSON.parse(read("src/data/migrations/meta/_journal.json"));
    for (const e of journal.entries) {
      const sql = read(`src/data/migrations/${e.tag}.sql`);
      expect(
        sql.split("\n").some((l) => l.trim() && !l.trim().startsWith("--")),
        e.tag,
      ).toBe(true);
    }
  });
});

// Affected-test CI selection (#8168) migrated title-preserved from
// tests/affected_test_selection_ci.test.ts (manual census shrink).
describe("classify: affected-only, no full fallback (#8168)", () => {
  it("src/tests/docs diff is affected", () => {
    expect(
      classify(["src/foo.ts", "tests/foo.test.ts", "docs/x.md"]).mode,
    ).toBe("affected");
  });
  it.each([
    ".github/workflows/ci.yml",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "vite.config.ts",
    "config/quality-gates.json",
    "scripts/supraops/verify/policy_gate.py",
    "src/config/genesisConfig.ts",
    "drizzle/0001.sql",
    "public/app.js",
    "unknown/file.xyz",
  ])("cross-cutting/unknown %s still affected-only", (p) => {
    expect(classify(["src/foo.ts", p]).mode).toBe("affected");
  });
  it("schedule/dispatch/empty diff never force full", () => {
    expect(classify(["src/foo.ts"], "schedule").mode).toBe("affected");
    expect(classify(["src/foo.ts"], "workflow_dispatch").mode).toBe("affected");
    expect(classify([]).mode).toBe("affected");
  });
});

describe("selectAffected: depth-bounded importers + changed tests, pins excluded", () => {
  const root = mkdtempSync(join(tmpdir(), "affected-ci-"));
  const put = (rel: string, body: string) => {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), body);
  };
  put(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: {
        paths: { "@supra/sec": ["./src/supra/suprasec/index.ts"] },
      },
    }),
  );
  put("src/core.ts", "export const x = 1;");
  put("src/mid.ts", "import { x } from './core'; export const y = x;");
  put("src/far.ts", "import { y } from './mid'; export const z = y;");
  put("tests/far.test.ts", "import { z } from '../src/far';");
  put("src/supra/suprasec/index.ts", "export const s = 1;");
  put("tests/direct.test.ts", "import { x } from '../src/core';");
  put("tests/mid.test.ts", "import { y } from '../src/mid';");
  put("tests/alias.test.ts", "import { s } from '@supra/sec';");
  put(
    "tests/census.test.ts",
    "import { readFileSync } from 'node:fs'; readFileSync('src/core.ts');",
  );
  put("tests/unrelated.test.ts", "export {};");
  put("tests/changed.test.ts", "export {};");
  put(DOCUMENT_INDEX_PIN, "export {};");

  it("selects direct importers only, excludes pin/census tests and unrelated", () => {
    const got = selectAffected(["src/core.ts"], root);
    expect(got).toContain("tests/direct.test.ts");
    expect(got).not.toContain("tests/mid.test.ts");
    expect(got).not.toContain("tests/census.test.ts");
    expect(got).not.toContain("tests/unrelated.test.ts");
    expect(got).not.toContain("tests/alias.test.ts");
  });
  it("no transitive closure through non-barrel modules (full suite in disguise, #8168)", () => {
    // Owner ruling 2026-12-23: PRs run related tests only — direct
    // importers plus one barrel pass-through. core -> mid -> mid.test
    // and core -> mid -> far -> far.test are not selected.
    const got = selectAffected(["src/core.ts"], root);
    expect(got).toContain("tests/direct.test.ts");
    expect(got).not.toContain("tests/mid.test.ts");
    expect(got).not.toContain("tests/far.test.ts");
  });
  it("resolves tsconfig aliases and includes changed test files", () => {
    const got = selectAffected(
      ["src/supra/suprasec/index.ts", "tests/changed.test.ts"],
      root,
    );
    expect(got).toContain("tests/alias.test.ts");
    expect(got).toContain("tests/changed.test.ts");
  });
  it("docs/ change selects the document index pin despite pin exclusion (#8051)", () => {
    expect(selectAffected(["docs/new-document.md"], root)).toContain(
      DOCUMENT_INDEX_PIN,
    );
    expect(
      selectAffected(["scripts/generate/generate-document-index.mjs"], root),
    ).toContain(DOCUMENT_INDEX_PIN);
    expect(selectAffected(["config/document-index.json"], root)).toContain(
      DOCUMENT_INDEX_PIN,
    );
    expect(selectAffected(["src/core.ts"], root)).not.toContain(
      DOCUMENT_INDEX_PIN,
    );
  });
  it("shard partition is disjoint and complete", () => {
    const all = ["a", "b", "c", "d", "e"];
    const parts = [1, 2, 3, 4].flatMap((i) => shardPartition(all, i, 4));
    expect(parts.sort()).toEqual(all);
  });
});
