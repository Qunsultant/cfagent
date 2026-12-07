#!/usr/bin/env node
/**
 * scripts/ci/predeploy-d1-migrate.mjs
 *
 * Pre-deployment D1 migration runner (#7331, #7279).
 *
 * All D1 DDL must execute pre-deployment (never inside runtime application or
 * business code). This script handles three target D1 states safely:
 *   1. Empty DB (fresh local/test/staging/prod env): runs
 *      `npx wrangler d1 migrations apply AGENT_DB` directly.
 *   2. Already-managed DB (`d1_migrations` table exists): runs
 *      `npx wrangler d1 migrations apply AGENT_DB` to apply pending migrations.
 *   3. Pre-cutover live DB (application tables / `_migrations` exist without
 *      `d1_migrations`): safely creates missing tables (`IF NOT EXISTS`),
 *      adds missing 3NF columns (`ALTER TABLE ... ADD COLUMN` before indexes),
 *      creates missing indexes (`IF NOT EXISTS`), records baseline tags in
 *      `d1_migrations` (and `__drizzle_migrations` if present), and then runs
 *      `npx wrangler d1 migrations apply AGENT_DB` so subsequent incremental
 *      Drizzle Kit migrations apply natively.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_BINDING = "AGENT_DB";
const DEFAULT_MIGRATIONS_DIR = "src/data/migrations";
const CHUNK_SIZE = 200;

export function splitSqlBreakpoints(rawSql) {
  return rawSql
    .split("--> statement-breakpoint")
    .map((s) => s.trim().replace(/;+$/, ""))
    .filter((s) => s.length > 0);
}

export function ensureIfNotExists(stmt) {
  const trimmed = stmt.trim();
  const upper = trimmed.toUpperCase();
  if (upper.includes("IF NOT EXISTS")) return trimmed;
  if (/^CREATE\s+UNIQUE\s+INDEX\b/i.test(trimmed)) {
    const pos = upper.indexOf("INDEX") + 5;
    return `${trimmed.slice(0, pos)} IF NOT EXISTS${trimmed.slice(pos)}`;
  }
  if (/^CREATE\s+TABLE\b/i.test(trimmed)) {
    const pos = upper.indexOf("TABLE") + 5;
    return `${trimmed.slice(0, pos)} IF NOT EXISTS${trimmed.slice(pos)}`;
  }
  if (/^CREATE\s+INDEX\b/i.test(trimmed)) {
    const pos = upper.indexOf("INDEX") + 5;
    return `${trimmed.slice(0, pos)} IF NOT EXISTS${trimmed.slice(pos)}`;
  }
  return trimmed;
}

/**
 * Parse `CREATE TABLE \`name\` (...)` statements into ordered column definitions
 * so existing pre-cutover tables missing columns (e.g., `tenant_id`) can be
 * upgraded via `ALTER TABLE ... ADD COLUMN ...` prior to creating indexes.
 */
export function parseCreateTableColumns(initialSchemaSql) {
  const tableColumns = new Map();
  const statements = splitSqlBreakpoints(initialSchemaSql);
  for (const stmt of statements) {
    const match = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\s*\(([\s\S]+)\)$/i.exec(
      stmt.trim(),
    );
    if (!match) continue;
    const tableName = match[1];
    const body = match[2];
    const cols = [];
    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim().replace(/,$/, "").trim();
      if (!line) continue;
      if (/^(PRIMARY\s+KEY|FOREIGN\s+KEY|UNIQUE|CONSTRAINT|CHECK)\b/i.test(line)) {
        continue;
      }
      const colMatch = /^[`"]([A-Za-z_][A-Za-z0-9_]*)[`"]\s+(.+)$/.exec(line);
      if (!colMatch) continue;
      cols.push({
        name: colMatch[1],
        definition: line,
      });
    }
    tableColumns.set(tableName, cols);
  }
  return tableColumns;
}

function sanitizeAlterColumnDefinition(definition) {
  // SQLite ALTER TABLE ADD COLUMN disallows inline PRIMARY KEY or NOT NULL without DEFAULT.
  let cleaned = definition.replace(/\s+PRIMARY\s+KEY(?:\s+AUTOINCREMENT)?/gi, "");
  if (/\bNOT\s+NULL\b/i.test(cleaned) && !/\bDEFAULT\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/\s+NOT\s+NULL\b/gi, "");
  }
  return cleaned;
}

/**
 * Build an ordered, idempotent list of SQL statements to upgrade an existing
 * pre-cutover D1 database to match the Drizzle Kit baseline (`0000` + `0001`)
 * and stamp `d1_migrations`.
 */
export function planPreCutoverReconciliation({
  existingTables,
  existingColumnsByTable,
  initialSchemaSql,
  seedsSql,
  preCutoverVersion,
  migrationFiles = ["0000_initial_schema.sql", "0001_seeds.sql"],
}) {
  const createTables = [];
  const createIndexes = [];
  const otherStatements = [];

  for (const stmt of splitSqlBreakpoints(initialSchemaSql)) {
    const idempotent = ensureIfNotExists(stmt);
    if (/^CREATE\s+TABLE\b/i.test(idempotent)) {
      createTables.push(idempotent);
    } else if (/^CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(idempotent)) {
      createIndexes.push(idempotent);
    } else {
      otherStatements.push(idempotent);
    }
  }

  const expectedColsByTable = parseCreateTableColumns(initialSchemaSql);
  const alterStatements = [];
  for (const [tableName, expectedCols] of expectedColsByTable.entries()) {
    if (!existingTables.has(tableName)) continue;
    const existingCols = existingColumnsByTable.get(tableName) ?? new Set();
    for (const col of expectedCols) {
      if (!existingCols.has(col.name)) {
        alterStatements.push(
          `ALTER TABLE \`${tableName}\` ADD COLUMN ${sanitizeAlterColumnDefinition(col.definition)}`,
        );
      }
    }
  }

  const seedStatements =
    preCutoverVersion >= 115
      ? []
      : splitSqlBreakpoints(seedsSql);

  const markerStatements = [
    "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    ...migrationFiles.map(
      (fileName) =>
        `INSERT INTO d1_migrations (name) SELECT '${fileName.replace(/'/g, "''")}' WHERE NOT EXISTS (SELECT 1 FROM d1_migrations WHERE name = '${fileName.replace(/'/g, "''")}')`,
    ),
  ];

  // If Drizzle ORM's __drizzle_migrations (hash, created_at) table already exists, stamp baseline tags there too.
  const drizzleCols = existingColumnsByTable.get("__drizzle_migrations");
  if (drizzleCols && drizzleCols.has("hash")) {
    const nowMs = Date.now();
    for (const tag of ["0000_initial_schema", "0001_seeds"]) {
      markerStatements.push(
        `INSERT INTO __drizzle_migrations (hash, created_at) SELECT '${tag}', ${nowMs} WHERE NOT EXISTS (SELECT 1 FROM __drizzle_migrations WHERE hash = '${tag}')`,
      );
    }
  }

  return [
    ...createTables,
    ...alterStatements,
    ...createIndexes,
    ...otherStatements,
    ...seedStatements,
    ...markerStatements,
  ];
}

function runWrangler(args, { json = false, input } = {}) {
  const isWin = process.platform === "win32";
  const res = spawnSync(isWin ? "npx.cmd" : "npx", ["wrangler", ...args], {
    input,
    encoding: "utf8",
    stdio: [input !== undefined ? "pipe" : "ignore", json ? "pipe" : "inherit", json ? "pipe" : "inherit"],
    shell: isWin,
  });
  if (res.status !== 0) {
    const stderr = res.stderr ? `\n${res.stderr}` : "";
    const stdout = json && res.stdout ? `\n${res.stdout}` : "";
    throw new Error(`wrangler ${args.join(" ")} exited with ${res.status}${stderr}${stdout}`);
  }
  return res.stdout ?? "";
}

function execD1Json(binding, locationFlags, sqlText) {
  const dir = mkdtempSync(path.join(tmpdir(), "predeploy-d1-q-"));
  const filePath = path.join(dir, "query.sql");
  try {
    writeFileSync(filePath, `${sqlText.trim().replace(/;+$/, "")};`, "utf8");
    const out = runWrangler(
      ["d1", "execute", binding, ...locationFlags, "--yes", "--json", "--file", filePath],
      { json: true },
    );
    const start = out.indexOf("[");
    if (start === -1) {
      throw new Error(`Unexpected wrangler --json output:\n${out}`);
    }
    return JSON.parse(out.slice(start));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function applyWranglerMigrations(binding, locationFlags) {
  runWrangler(["d1", "migrations", "apply", binding, ...locationFlags], { input: "y\n" });
}

function chunkStatements(statements, size = CHUNK_SIZE) {
  const chunks = [];
  for (let i = 0; i < statements.length; i += size) {
    chunks.push(statements.slice(i, i + size));
  }
  return chunks;
}

export async function runPredeployD1Migration(argv = process.argv.slice(2)) {
  const isRemote = argv.includes("--remote");
  const bindingIdx = argv.indexOf("--binding");
  const binding = bindingIdx !== -1 && argv[bindingIdx + 1] ? argv[bindingIdx + 1] : DEFAULT_BINDING;
  const persistIdx = argv.indexOf("--persist-to");
  const locationFlags = isRemote ? ["--remote"] : ["--local"];
  if (!isRemote && persistIdx !== -1 && argv[persistIdx + 1]) {
    locationFlags.push("--persist-to", argv[persistIdx + 1]);
  }

  console.log(`[predeploy-d1-migrate] Inspecting D1 binding ${binding} (${locationFlags.join(" ")})...`);
  const tablesResult = execD1Json(
    binding,
    locationFlags,
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  );
  const existingTables = new Set((tablesResult[0]?.results ?? []).map((r) => String(r.name)));

  const hasD1Migrations = existingTables.has("d1_migrations");
  const hasAppTables =
    existingTables.has("_migrations") ||
    existingTables.has("iaaa_sessions") ||
    existingTables.has("unified_schedules");

  if (hasD1Migrations || !hasAppTables) {
    console.log(
      hasD1Migrations
        ? "[predeploy-d1-migrate] d1_migrations ledger present — applying pending Drizzle migrations via Wrangler."
        : "[predeploy-d1-migrate] Fresh database detected — applying initial Drizzle migrations via Wrangler.",
    );
    applyWranglerMigrations(binding, locationFlags);
    return;
  }

  console.log("[predeploy-d1-migrate] Pre-cutover D1 state detected; planning idempotent 3NF column & index reconciliation...");
  const colResult = execD1Json(
    binding,
    locationFlags,
    "SELECT m.name AS tbl, p.name AS col FROM sqlite_master AS m JOIN pragma_table_info(m.name) AS p WHERE m.type='table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '_cf_%'",
  );
  const existingColumnsByTable = new Map();
  for (const row of colResult[0]?.results ?? []) {
    const tbl = String(row.tbl);
    const col = String(row.col);
    if (!existingColumnsByTable.has(tbl)) existingColumnsByTable.set(tbl, new Set());
    existingColumnsByTable.get(tbl).add(col);
  }

  let preCutoverVersion = 0;
  if (existingTables.has("_migrations")) {
    const verResult = execD1Json(binding, locationFlags, "SELECT MAX(version) AS max_ver FROM _migrations");
    const rawVer = verResult[0]?.results?.[0]?.max_ver;
    if (typeof rawVer === "number") preCutoverVersion = rawVer;
  }

  const initialSchemaSql = readFileSync(path.join(DEFAULT_MIGRATIONS_DIR, "0000_initial_schema.sql"), "utf8");
  const seedsSql = readFileSync(path.join(DEFAULT_MIGRATIONS_DIR, "0001_seeds.sql"), "utf8");
  const statements = planPreCutoverReconciliation({
    existingTables,
    existingColumnsByTable,
    initialSchemaSql,
    seedsSql,
    preCutoverVersion,
  });

  const scratch = mkdtempSync(path.join(tmpdir(), "predeploy-d1-"));
  try {
    const chunks = chunkStatements(statements);
    console.log(`[predeploy-d1-migrate] Executing ${statements.length} reconciliation statements in ${chunks.length} chunk(s)...`);
    for (let i = 0; i < chunks.length; i += 1) {
      const filePath = path.join(scratch, `chunk_${i}.sql`);
      writeFileSync(filePath, chunks[i].map((s) => `${s};`).join("\n"), "utf8");
      runWrangler(["d1", "execute", binding, ...locationFlags, "--yes", "--file", filePath]);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  console.log("[predeploy-d1-migrate] Verifying with `wrangler d1 migrations apply`...");
  applyWranglerMigrations(binding, locationFlags);
  console.log("[predeploy-d1-migrate] Pre-deployment D1 migration complete.");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runPredeployD1Migration().catch((err) => {
    console.error("[predeploy-d1-migrate] FAILED:", err);
    process.exit(1);
  });
}
