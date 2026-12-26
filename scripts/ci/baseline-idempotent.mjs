#!/usr/bin/env node
// Post-process (#8399): every baseline/migration DDL is idempotent.
// CREATE TABLE/INDEX/VIEW/TRIGGER -> IF NOT EXISTS; seed INSERT ->
// INSERT OR IGNORE. --check fails BASELINE_NOT_IDEMPOTENT (CI each PR);
// default rewrites in place. Usage: [--check] [files...]
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export function makeIdempotent(sql) {
  return sql
    .replace(/CREATE TABLE (?!IF NOT EXISTS)/g, "CREATE TABLE IF NOT EXISTS ")
    .replace(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/g, "CREATE $1INDEX IF NOT EXISTS ")
    .replace(/CREATE VIEW (?!IF NOT EXISTS)/g, "CREATE VIEW IF NOT EXISTS ")
    .replace(/CREATE TRIGGER (?!IF NOT EXISTS)/g, "CREATE TRIGGER IF NOT EXISTS ")
    .replace(/^INSERT INTO /gm, "INSERT OR IGNORE INTO ");
}
export function violations(sql) {
  return [
    ...(sql.match(/CREATE (?:UNIQUE )?(?:TABLE|INDEX|VIEW|TRIGGER) (?!IF NOT EXISTS)/g) ?? []),
    ...(sql.match(/^INSERT INTO /gm) ?? []),
    ...(sql.match(/^(?:ALTER TABLE|DROP TABLE|DROP INDEX)/gm) ?? []),
  ];
}
const args = process.argv.slice(2);
const check = args.includes("--check");
const files = args.filter((a) => !a.startsWith("--"));
const targets = files.length
  ? files
  : readdirSync("src/data/migrations").filter((f) => f.endsWith(".sql")).map((f) => join("src/data/migrations", f));
let bad = 0;
for (const f of targets) {
  const sql = readFileSync(f, "utf8");
  if (check) {
    const v = violations(sql);
    if (v.length) { bad++; console.error(`BASELINE_NOT_IDEMPOTENT ${f}: ${v.slice(0, 3).join(", ")} — run node scripts/ci/baseline-idempotent.mjs`); }
  } else {
    const out = makeIdempotent(sql);
    if (out !== sql) { writeFileSync(f, out); console.log(`BASELINE_IDEMPOTENT_WRITTEN ${f}`); }
  }
}
if (bad) process.exit(1);
console.log(`BASELINE_IDEMPOTENT_PASS files=${targets.length}`);
