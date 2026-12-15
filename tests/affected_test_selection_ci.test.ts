// Affected-test CI selection (SupraPod, owner directive 2026-12-14):
// only necessary tests per PR, full suite fail-safe. Pins classify()
// fallback rules and selectAffected() union semantics on a fixture tree.
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs CI script, no types
import { classify, selectAffected, shardPartition } from "../scripts/ci/select-affected-tests.mjs";

describe("classify: fail-safe full fallback", () => {
  it("src/tests/docs diff is affected", () => {
    expect(classify(["src/foo.ts", "tests/foo.test.ts", "docs/x.md"]).mode).toBe("affected");
  });
  it.each([
    ".github/workflows/ci.yml", "package.json", "package-lock.json",
    "tsconfig.json", "vite.config.ts", "config/quality-gates.json",
    "scripts/ci/policy_gate.py", "src/config/genesisConfig.ts",
    "drizzle/0001.sql", "public/app.js", "unknown/file.xyz",
  ])("cross-cutting/unknown %s forces full", (p) => {
    expect(classify(["src/foo.ts", p]).mode).toBe("full");
  });
  it("schedule and dispatch are always full; empty diff is full", () => {
    expect(classify(["src/foo.ts"], "schedule").mode).toBe("full");
    expect(classify(["src/foo.ts"], "workflow_dispatch").mode).toBe("full");
    expect(classify([]).mode).toBe("full");
  });
});

describe("selectAffected: importers + textual census refs + changed tests", () => {
  const root = mkdtempSync(join(tmpdir(), "affected-ci-"));
  const put = (rel: string, body: string) => {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), body);
  };
  put("tsconfig.json", JSON.stringify({ compilerOptions: { paths: { "@supra/sec": ["./src/supra/suprasec/index.ts"] } } }));
  put("src/core.ts", "export const x = 1;");
  put("src/mid.ts", "import { x } from './core'; export const y = x;");
  put("src/supra/suprasec/index.ts", "export const s = 1;");
  put("tests/direct.test.ts", "import { y } from '../src/mid';");
  put("tests/alias.test.ts", "import { s } from '@supra/sec';");
  put("tests/census.test.ts", "import { readFileSync } from 'node:fs'; readFileSync('src/core.ts');");
  put("tests/unrelated.test.ts", "export {};");
  put("tests/changed.test.ts", "export {};");

  it("selects transitive importers and fs-reference census tests, not unrelated", () => {
    const got = selectAffected(["src/core.ts"], root);
    expect(got).toContain("tests/direct.test.ts");
    expect(got).toContain("tests/census.test.ts");
    expect(got).not.toContain("tests/unrelated.test.ts");
    expect(got).not.toContain("tests/alias.test.ts");
  });
  it("resolves tsconfig aliases and includes changed test files", () => {
    const got = selectAffected(["src/supra/suprasec/index.ts", "tests/changed.test.ts"], root);
    expect(got).toContain("tests/alias.test.ts");
    expect(got).toContain("tests/changed.test.ts");
  });
  it("shard partition is disjoint and complete", () => {
    const all = ["a", "b", "c", "d", "e"];
    const parts = [1, 2, 3, 4].flatMap((i) => shardPartition(all, i, 4));
    expect(parts.sort()).toEqual(all);
  });
});
