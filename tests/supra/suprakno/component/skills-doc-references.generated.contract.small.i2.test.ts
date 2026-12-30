import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";

const repoRoot = path.resolve(__dirname, "../../..");
const read = (relativePath: string) =>
  readFileSync(path.join(repoRoot, relativePath), "utf8");

// Issue #7200 (SupraHub skill for fleet agents, docs/agents/skills.md).
// This test pins the skill doc's own honesty: it is a router, not a
// restatement, so every path it names must resolve to something on disk.
// A pointer to a file that no longer exists is drift, and drift in the
// one document every lane reads is a fleet-wide wrong turn. The check
// follows the pin-test pattern (tests/suprahub_conformance_7111.test.ts):
// it parses the doc and asserts, it does not hard-code the pointer list,
// so adding a pointer automatically extends the check.
//
// Rules of the check:
// - Backticked tokens are the pointers. Tokens containing `<...>` are
//   templates (src/supra/<capability>/), not paths, and are skipped.
//   Deferred targets (src/platforms/, shared/) are deliberately NOT
//   backticked as pointers in the doc — they do not exist yet, and a
//   pointer must resolve. If a future edit backticks one, this test
//   fails until the directory exists or the backticks come off.
// - A token counts as a pointer when it contains `/` or ends in `.md`.
//   Bare words (e.g. the `supraexp` capability id in the §5 rename
//   note) are not pointers and are skipped.
// - A pointer resolves from the repo root; directories count (existsSync).
// - The doc must name its own placement exactly once: docs/agents/skills.md
//   present, docs/supra/skills.md absent (placement ruled by the user
//   2026-12-05; the supra candidate was not chosen).
// - The doc stays a router: at most 150 lines.
const skills = read("docs/agents/skills.md");

function pointers(doc: string): string[] {
  const found = new Set<string>();
  for (const match of doc.matchAll(/`([^`]+)`/g)) {
    const token = match[1].trim();
    if (token.includes("<") || token.includes(">")) continue;
    if (!token.includes("/") && !token.endsWith(".md")) continue;
    found.add(token);
  }
  return [...found].sort();
}

describe("skills.md pointers resolve (#7200)", () => {
  it("stays a router: at most 150 lines", () => {
    const lines = skills.split("\n").length;
    expect(lines).toBeLessThanOrEqual(150);
  });

  it("names its ruled placement and no other", () => {
    expect(skills).toContain("docs/agents/skills.md");
    expect(skills).not.toContain("docs/supra/skills.md");
    expect(skills).not.toContain("Placement open");
  });

  it("every pointer in the doc resolves on disk", () => {
    const missing = pointers(skills).filter(
      (p) => !existsSync(path.join(repoRoot, p))
    );
    expect(missing, `unresolvable pointers: ${missing.join(", ")}`).toEqual(
      []
    );
  });

  it("is reachable: repo-root AGENTS.md carries one pointer line to it", () => {
    const agents = read("AGENTS.md");
    const lines = agents
      .split("\n")
      .filter((line) => line.includes("docs/agents/skills.md"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("SupraHub skill");
  });
});
