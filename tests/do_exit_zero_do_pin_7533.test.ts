/**
 * #7533 — DO-exit pin: capability D1 adapters carry zero DO
 * data/logic and zero SQLite-specific SQL.
 *
 * Derived, not hand-listed (pin discipline 2026-12-20): the file
 * set is enumerated from src/supra/*\/adapters/d1*.ts at run time,
 * and the assertions are invariants over every file found — a new
 * adapter is pinned automatically, no count/list to maintain.
 * Scope is the DO-exit adapter homes; pre-existing adapters
 * elsewhere shrink under #7531 and join this pin as they move.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function adapterFiles(root: string): string[] {
  const out: string[] = [];
  for (const cap of readdirSync(root)) {
    const dir = join(root, cap, "adapters");
    let entries: string[];
    try { entries = readdirSync(dir); } catch { continue; }
    for (const name of entries) {
      if (/^d1.*\.ts$/.test(name) && statSync(join(dir, name)).isFile()) {
        out.push(join(dir, name));
      }
    }
  }
  return out.sort();
}

const FILES = adapterFiles(join(process.cwd(), "src/supra"));

const BANNED: ReadonlyArray<readonly [RegExp, string]> = [
  [/INSERT OR (IGNORE|REPLACE)/i, "SQLite upsert — use ON CONFLICT"],
  [/\bPRAGMA\b/i, "PRAGMA in app code"],
  [/datetime\('now'\)|strftime\s*\(/i, "SQLite date function — use CURRENT_TIMESTAMP / ISO text"],
  [/json_extract\s*\(/i, "SQLite JSON function"],
  [/CREATE TABLE|ALTER TABLE/i, "runtime DDL — schema is pre-deploy only"],
  [/ctx\.storage|DurableObjectState|SqlStorage/, "DO storage handle in a D1 adapter"],
  [/doSqlite/, "import/reference to a DO adapter"],
];

describe("#7533 zero-DO / portable-SQL pin over capability D1 adapters", () => {
  it("enumerates a non-empty adapter set from the capability homes", () => {
    expect(FILES.length).toBeGreaterThan(0);
  });

  it.each(FILES)("%s carries no DO or SQLite-specific SQL", (file) => {
    const text = readFileSync(file, "utf8")
      // Comments may name the banned form when explaining its removal.
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    for (const [pattern, remedy] of BANNED) {
      expect(pattern.test(text), `${file}: ${remedy}`).toBe(false);
    }
  });
});
