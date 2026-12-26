/**
 * Generated contract (#8478 clause 6): whitespace mutations derived
 * deterministically from seed token streams — every split/join of a
 * seed line must classify successor-evolved, every token deletion
 * must fail closed. No hand-enumerated cases beyond seeds.
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const classifyPath = path.resolve(__dirname, "../../../../scripts/ci/superseded_classify.py");
const run = (patch: string, merge: string) =>
  JSON.parse(
    execFileSync("python3", [classifyPath], {
      input: JSON.stringify({
        path: "src/x.tsx",
        patch,
        merge_texts: [merge],
        base_text: "",
      }),
      encoding: "utf-8",
    }),
  );

const seeds = [
  "const reportUrl = result.reportUrl || (result.pdfKey",
  "const xlsxUrl = result.xlsxUrl || (result.xlsxKey",
  "export const screenerConfig = buildScreenerConfig(defaults);",
];

// Deterministic mutations: split at every space, join with newline+indent.
const splits = (line: string) =>
  line
    .split(" ")
    .map((_, i, parts) =>
      i === 0 ? line : `${parts.slice(0, i).join(" ")}\n    ${parts.slice(i).join(" ")}`,
    );

describe("closure whitespace-normalized generated contract (#8478)", () => {
  it("every whitespace split of a seed line is absorbed", () => {
    for (const seed of seeds) {
      for (const mutated of splits(seed)) {
        const out = run(`@@ -1 +1 @@\n+${seed}\n`, `${mutated}\n`);
        expect(out.kind).toBe("successor-evolved");
      }
    }
  });
  it("every token deletion fails closed", () => {
    for (const seed of seeds) {
      const parts = seed.split(" ");
      for (let i = 0; i < parts.length; i++) {
        const deleted = parts.filter((_, j) => j !== i).join(" ");
        expect(run(`@@ -1 +1 @@\n+${seed}\n`, `${deleted}\n`)).toEqual({});
      }
    }
  });
  it("planted false-PASS mutations fail closed (CBO review)", () => {
    const line = "const alphaValue = betaValue + gammaValue;";
    const cases: Array<[string, string]> = [
      ['@@ -1 +1 @@\n+const labelText = "a b" + suffixValue;\n', 'const labelText = "ab" + suffixValue;'],
      ["@@ -1 +1 @@\n+return xValue + otherValue;\n", "returnxValue + otherValue;"],
      [`@@ -1 +1 @@\n+${line}\n+${line}\n`, line],
      [`@@ -1 +1 @@\n+${line}\n`, `// ${line}`],
      [`@@ -1 +1 @@\n+${line}\n`, "const alphaValue = betaValue; + gammaValue;"],
      [`@@ -1 +1 @@\n-${line}\n-${line}\n+${line}\n`, "otherStatement();"],
    ];
    for (const [patch, merge] of cases) expect(run(patch, merge)).toEqual({});
  });
});
