// Affected-test CI selection (#8168, Venus 2026-12-22): affected-only
// per PR via import graph. Full-suite fallbacks commented out; pin
// tests commented out (excluded from selection, not archived).
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs CI script, no types
import { classify, selectAffected, shardPartition, DOCUMENT_INDEX_PIN, CLIENT_GRAPH_GATE } from "../scripts/ci/select-affected-tests.mjs";

describe("classify: affected-only, no full fallback (#8168)", () => {
  it("src/tests/docs diff is affected", () => {
    expect(classify(["src/foo.ts", "tests/foo.test.ts", "docs/x.md"]).mode).toBe("affected");
  });
  it.each([
    ".github/workflows/ci.yml", "package.json", "package-lock.json",
    "tsconfig.json", "vite.config.ts", "config/quality-gates.json",
    "scripts/ci/policy_gate.py", "src/config/genesisConfig.ts",
    "drizzle/0001.sql", "public/app.js", "unknown/file.xyz",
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
  put("tsconfig.json", JSON.stringify({ compilerOptions: { paths: { "@supra/sec": ["./src/supra/suprasec/index.ts"] } } }));
  put("src/core.ts", "export const x = 1;");
  put("src/mid.ts", "import { x } from './core'; export const y = x;");
  put("src/far.ts", "import { y } from './mid'; export const z = y;");
  put("tests/far.test.ts", "import { z } from '../src/far';");
  put("src/supra/suprasec/index.ts", "export const s = 1;");
  put("tests/direct.test.ts", "import { x } from '../src/core';");
  put("tests/mid.test.ts", "import { y } from '../src/mid';");
  put("tests/alias.test.ts", "import { s } from '@supra/sec';");
  put("tests/census.test.ts", "import { readFileSync } from 'node:fs'; readFileSync('src/core.ts');");
  put("tests/unrelated.test.ts", "export {};");
  put("tests/changed.test.ts", "export {};");
  put(DOCUMENT_INDEX_PIN, "export {};");
  put(CLIENT_GRAPH_GATE, "export {};");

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
    const got = selectAffected(["src/supra/suprasec/index.ts", "tests/changed.test.ts"], root);
    expect(got).toContain("tests/alias.test.ts");
    expect(got).toContain("tests/changed.test.ts");
  });
  it("docs/ change selects the document index pin despite pin exclusion (#8051)", () => {
    expect(selectAffected(["docs/new-document.md"], root)).toContain(DOCUMENT_INDEX_PIN);
    expect(selectAffected(["scripts/generate/generate-document-index.mjs"], root)).toContain(DOCUMENT_INDEX_PIN);
    expect(selectAffected(["config/document-index.json"], root)).toContain(DOCUMENT_INDEX_PIN);
    expect(selectAffected(["src/core.ts"], root)).not.toContain(DOCUMENT_INDEX_PIN);
  });
  it("src/ change selects the client-graph gate; docs-only does not (#8328)", () => {
    expect(selectAffected(["src/core.ts"], root)).toContain(CLIENT_GRAPH_GATE);
    expect(selectAffected(["src/client/Chat.tsx"], root)).toContain(CLIENT_GRAPH_GATE);
    expect(selectAffected(["tsconfig.json"], root)).toContain(CLIENT_GRAPH_GATE);
    expect(selectAffected(["vite.config.ts"], root)).toContain(CLIENT_GRAPH_GATE);
    expect(selectAffected(["docs/new-document.md"], root)).not.toContain(CLIENT_GRAPH_GATE);
  });
  it("shard partition is disjoint and complete", () => {
    const all = ["a", "b", "c", "d", "e"];
    const parts = [1, 2, 3, 4].flatMap((i) => shardPartition(all, i, 4));
    expect(parts.sort()).toEqual(all);
  });
});
