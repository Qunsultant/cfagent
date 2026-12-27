#!/usr/bin/env node
/**
 * Baseline idempotence + each-PR regeneration gate (#8399).
 * Drizzle-kit emits plain CREATE TABLE; post-process generated baseline
 * so applying it any number of times is safe. CI fails exact coded
 * errors: BASELINE_NOT_IDEMPOTENT, BASELINE_ACCUMULATED_MIGRATIONS,
 * BASELINE_REGEN_REQUIRED (schema changed, baseline not regenerated).
 */
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const CONFIG = JSON.parse(readFileSync("config/db-evolution.json", "utf8"));
const MIGRATIONS = CONFIG.migrationsDir;
export function makeIdempotent(sql) {
  return sql
    .replace(/\bCREATE TABLE (?!IF NOT EXISTS)/g, "CREATE TABLE IF NOT EXISTS ")
    .replace(
      /\bCREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/g,
      "CREATE $1INDEX IF NOT EXISTS ",
    )
    .replace(/\bCREATE VIEW (?!IF NOT EXISTS)/g, "CREATE VIEW IF NOT EXISTS ")
    .replace(
      /\bCREATE TRIGGER (?!IF NOT EXISTS)/g,
      "CREATE TRIGGER IF NOT EXISTS ",
    )
    .replace(/\bDROP TABLE (?!IF EXISTS)/g, "DROP TABLE IF EXISTS ")
    .replace(/\bDROP INDEX (?!IF EXISTS)/g, "DROP INDEX IF EXISTS ")
    .replace(/\bDROP VIEW (?!IF EXISTS)/g, "DROP VIEW IF EXISTS ")
    .replace(/\bINSERT INTO\b/g, "INSERT OR IGNORE INTO")
    .replace(/\bINSERT OR IGNORE OR IGNORE INTO\b/g, "INSERT OR IGNORE INTO");
}
export function violations(sql) {
  const bad = [];
  sql.split("\n").forEach((line, i) => {
    if (/\bCREATE (TABLE|VIEW|TRIGGER) (?!IF NOT EXISTS)/.test(line))
      bad.push(i + 1);
    else if (/\bCREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/.test(line))
      bad.push(i + 1);
    else if (/\bDROP (TABLE|INDEX|VIEW) (?!IF EXISTS)/.test(line))
      bad.push(i + 1);
    else if (/\bINSERT INTO\b/.test(line)) bad.push(i + 1);
    else if (/\bALTER TABLE\b.*\bADD COLUMN\b/.test(line)) bad.push(i + 1);
  });
  return bad;
}
function baselineFiles() {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}
function main() {
  const args = process.argv.slice(2);
  const files = baselineFiles();
  if (files.length !== 1) {
    console.error(
      `BASELINE_ACCUMULATED_MIGRATIONS count=${files.length} files=${files.join(",")}`,
    );
    process.exit(1);
  }
  const path = join(MIGRATIONS, files[0]);
  if (args.includes("--regenerate")) {
    // Final-schema baseline: apply current baseline to an empty DB,
    // dump sqlite_master, emit idempotent DDL + seed INSERT OR IGNORE.
    // Folded ALTER/RENAME history cannot double-apply; final schema can.
    const { DatabaseSync } = require("node:sqlite");
    const original = readFileSync(path, "utf8");
    const db = new DatabaseSync(":memory:");
    db.exec(original.replaceAll("--> statement-breakpoint", ";"));
    const rows = db
      .prepare(
        "SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, name",
      )
      .all();
    const esc = (v) =>
      v === null
        ? "NULL"
        : typeof v === "number"
          ? String(v)
          : "'" + String(v).replaceAll("'", "''") + "'";
    const seeds = [];
    for (const r of rows.filter((x) => x.type === "table")) {
      for (const row of db.prepare(`SELECT * FROM "${r.name}"`).all())
        seeds.push(
          `INSERT OR IGNORE INTO "${r.name}" VALUES (${Object.values(row).map(esc).join(",")});`,
        );
    }
    const header =
      "-- Baseline (#8399): final-schema, idempotent, regenerated each PR by scripts/data/regenerate-baseline.mjs --regenerate; zero accumulated migrations.\n";
    const body = rows
      .map((r) => makeIdempotent(r.sql) + ";\n--> statement-breakpoint")
      .join("\n");
    const seedBody = seeds
      .map((s) => s + "\n--> statement-breakpoint")
      .join("\n");
    writeFileSync(
      path,
      (header + body + "\n" + seedBody).replace(
        /--> statement-breakpoint\s*$/,
        "",
      ) + "\n",
    );
    console.log(
      `BASELINE_REGENERATED ${path} objects=${rows.length} seeds=${seeds.length}`,
    );
    return;
  }
  if (args.includes("--write")) {
    writeFileSync(path, makeIdempotent(readFileSync(path, "utf8")));
    console.log(`BASELINE_IDEMPOTENT_WRITTEN ${path}`);
    return;
  }
  const bad = violations(readFileSync(path, "utf8"));
  if (bad.length) {
    console.error(
      `BASELINE_NOT_IDEMPOTENT ${path} lines=${bad.slice(0, 20).join(",")} count=${bad.length} fix: node scripts/data/regenerate-baseline.mjs --write`,
    );
    process.exit(1);
  }
  const baseIdx = args.indexOf("--base");
  if (baseIdx >= 0 && args[baseIdx + 1]) {
    const changed = execSync(
      `git diff --name-only ${args[baseIdx + 1]}...HEAD`,
      {
        encoding: "utf8",
      },
    )
      .split("\n")
      .filter(Boolean);
    const schemaChanged = changed.some((f) =>
      (CONFIG.baseline?.schemaPatterns ?? []).includes(f),
    );
    if (schemaChanged && !changed.includes(path)) {
      console.error(
        `BASELINE_REGEN_REQUIRED schema changed without regenerating ${path} in this PR`,
      );
      process.exit(1);
    }
  }
  console.log(`BASELINE_IDEMPOTENT_PASS ${path}`);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
