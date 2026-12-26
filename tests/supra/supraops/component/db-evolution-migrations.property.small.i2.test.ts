// GENERATED property test (#8399, fast-check): migrations are never
// empty/comment-only and every journal prefix is a valid immutable
// upgrade starting point (sequential idx, unique tags).
import { readFileSync, readdirSync } from "node:fs";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

const dir = "src/data/migrations";
const journal = JSON.parse(readFileSync(`${dir}/meta/_journal.json`, "utf8")) as {
  entries: { idx: number; when: number; tag: string }[];
};
const statements = (sql: string) =>
  sql
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("--"));

describe("db evolution migrations property (#8399)", () => {
  it("every journal prefix is immutable-shaped and non-empty", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: journal.entries.length }), (n) => {
        const prefix = journal.entries.slice(0, n);
        prefix.forEach((e, i) => {
          expect(e.idx).toBe(i);
          const sql = readFileSync(`${dir}/${e.tag}.sql`, "utf8");
          expect(statements(sql).length, e.tag).toBeGreaterThan(0);
        });
        expect(new Set(prefix.map((e) => e.tag)).size).toBe(prefix.length);
      }),
      { numRuns: 100 },
    );
  });

  it("journal tags exactly cover migration SQL files (no orphan/hand file)", () => {
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .map((f) => f.replace(/\.sql$/, ""))
      .sort();
    expect(files).toEqual(journal.entries.map((e) => e.tag).sort());
  });

  it("comment/whitespace-only SQL yields zero statements (planted shape)", () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[a-z0-9 ]{0,40}$/), { maxLength: 20 }),
        (comments) => {
          const sql = comments.map((c) => `-- ${c}`).join("\n");
          expect(statements(sql)).toEqual([]);
        },
      ),
      { numRuns: 100 },
    );
  });
});
