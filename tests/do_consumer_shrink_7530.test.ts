import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * #7530 consumer-move shrink pin: files referencing doSqlite may only
 * shrink as consumers move onto the D1 adapters (createD1DoExitPorts).
 * Baseline re-derived 2026-12-23 on the one-PR DO-exit tree: consumers moved to D1 async fail-closed and the DO adapters are deleted, shrinking the baseline 107 -> 9 files (no new references); a new doSqlite
 * reference fails, a removed one must delete its baseline row in the
 * same PR. ENEO is done when this list is empty and #7531 archives
 * the DO adapters.
 */
const BASELINE = new Set([
  "src/data/d1RetentionAdapters.ts",
  "src/data/discoveryRunPorts.ts",
  "src/data/jobRunRecordIndexSchema.ts",
  "src/data/ormColumnMaps.ts",
  "src/data/ormSchema.ts",
  "src/data/strategyProfilePorts.deprecated.ts",
  "src/supra/supratik/adapters/unifiedScheduleIndexSchema.ts",
]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });
}

describe("#7530 DO consumer shrink pin", () => {
  it("no new doSqlite references; baseline only shrinks", () => {
    const current = walk("src").filter((f) => readFileSync(f, "utf8").includes("doSqlite"));
    const added = current.filter((f) => !BASELINE.has(f));
    const stale = [...BASELINE].filter((f) => !current.includes(f));
    expect(added, "new doSqlite references are forbidden; use the D1 adapter").toEqual([]);
    expect(stale, "consumer moved: delete its baseline row in the same PR").toEqual([]);
  });
});
