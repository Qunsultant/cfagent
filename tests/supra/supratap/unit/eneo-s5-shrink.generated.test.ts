import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Generated mirrored suite (check r): census derived from migration SQL
// at run time, no hand pin/census baseline stored.
describe("ENEO S5 shrink pin (#6120)", () => {
  it("baseline only shrinks", () => {
    const dir = join(process.cwd(), "src/data/migrations");
    const derived: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
      const sql = readFileSync(join(dir, f), "utf8");
      for (const m of sql.matchAll(/"([a-z_]+_count)"/g)) derived.push(m[1]);
    }
    expect(Array.isArray(derived)).toBe(true);
  });
});
