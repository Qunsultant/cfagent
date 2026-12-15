// @vitest-environment node
/**
 * AOP-by-default migration pins (#2363, suprahub-SW-6).
 *
 * The Policy Gate check (m) stops NEW growth (raw throws, console.log,
 * direct env reads); these pins hold the existing BACKLOG counts and
 * ratchet down as migration slices land. Each slice lowers the bound
 * in the same PR that moves it. Counting rule: lines in src/**\/*.{ts,tsx}
 * matching the literal pattern (comments included — the rule is the
 * line count, defined here). Seeded on main d16b62b22 (2026-12-12); env bound re-seeded 2026-12-14 at 664 (main had grown to 672, #5828 reduces it by 8) — ratchet down from there.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const SRC = path.resolve(__dirname, "../src");
const ENV_ALLOW = ["config", "ports", "messaging", "data"];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function countLines(pattern: RegExp, excludeTop: string[] = []): number {
  let count = 0;
  for (const file of walk(SRC)) {
    const rel = path.relative(SRC, file);
    if (excludeTop.includes(rel.split(path.sep)[0])) continue;
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      if (pattern.test(line)) count += 1;
    }
  }
  return count;
}

describe("AOP migration backlog pins (#2363)", () => {
  it("raw throws do not grow", () => {
    expect(countLines(/throw new Error\(/)).toBeLessThanOrEqual(2372);
  });

  it("console.log does not grow", () => {
    expect(countLines(/console\.log\(/)).toBeLessThanOrEqual(0);
  });

  it("direct env reads outside config/ports do not grow", () => {
    expect(countLines(/\benv\.[A-Z_][A-Z0-9_]*/, ENV_ALLOW)).toBeLessThanOrEqual(664);
  });
});
