// @deprecated superseded-by: drizzle.config.ts (drizzle-kit migrate; vendor-agnostic)
#!/usr/bin/env node
/**
 * scripts/ci/predeploy-d1-migrate.mjs
 *
 * Pre-deployment D1 migration runner (#7331, #7279).
 *
 * All D1 DDL must execute pre-deployment (never inside runtime application or
 * business code).
 *
 * Modes:
 *   - `--local`: inspects and reconciles local Wrangler D1 state and runs
 *     reconciles and applies the same schema-aware migration plan used remotely.
 *   - `--remote`: deploys an ephemeral pre-deploy migrator Worker
 *     (`scripts/ci/d1-migrator-worker.mjs`) bound directly to `env.AGENT_DB`,
 *     authenticates with a per-run 256-bit bearer secret (`MIGRATE_TOKEN`),
 *     inspects schema state and applies reconciled/pending migrations over
 *     `env.AGENT_DB.batch()`, verifies `d1_migrations`, and always deletes the
 *     temporary Worker in `finally`. This avoids requiring direct REST
 *     `Account -> D1 -> Edit` scopes on `CF_API_TOKEN`.
 *
 * Target D1 states handled safely:
 *   1. Empty DB (fresh env): creates `d1_migrations` and runs all migrations.
 *   2. Already-managed DB (`d1_migrations` exists): runs only unapplied migrations.
 *   3. Pre-cutover live DB (application tables / `_migrations` exist without
 *      `d1_migrations`): creates missing tables (`IF NOT EXISTS`), adds missing
 *      3NF columns (`ALTER TABLE ... ADD COLUMN` before indexes), creates
 *      missing indexes (`IF NOT EXISTS`), seeds baseline rows if `< 115`,
 *      records baseline tags in `d1_migrations` (and `__drizzle_migrations`
 *      if present), and runs any subsequent Drizzle Kit migrations.
 */

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const WRANGLER_BIN = path.join(path.dirname(require.resolve("wrangler/package.json")), "bin/wrangler.js");

const DEFAULT_CONFIG_PATH = "scripts/ci/predeploy-d1.config.json";
const DEFAULT_WRANGLER_PATH = "wrangler.jsonc";
// Migration filenames: legacy sequential prefix (0000_…–0011_…) or the
// Drizzle timestamp prefix (YYYYMMDDHHMMSS_…) — drizzle.config.ts sets
// migrations.prefix="timestamp" (owner directive 2026-12-13, #7385), so
// every migration generated from that merge onward is timestamp-named.
// Filename sort keeps timestamp migrations after all legacy ones.
const MIGRATION_FILE_RE = /^(?:[0-9]{4}|[0-9]{14})_[a-z0-9_.-]+\.sql$/i;
const KEY_ATOMIZATION_MIGRATION = "0006_key_atomization_6117.sql";
const D1_MIGRATIONS_CREATE_SQL =
  "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)";

export function loadPredeployConfig(configPath = DEFAULT_CONFIG_PATH) {
  const raw = readFileSync(configPath, "utf8");
  const parsed = JSON.parse(raw);
  const requiredStrings = [
    "bindingName",
    "migrationsDir",
    "migratorWorkerName",
    "migratorEntrypoint",
    "compatibilityDate",
  ];
  for (const key of requiredStrings) {
    if (typeof parsed[key] !== "string" || parsed[key].trim().length === 0) {
      throw new Error(`Invalid ${configPath}: "${key}" must be a non-empty string`);
    }
  }
  const requiredPositiveInts = [
    "workerBatchSize",
    "cliChunkSize",
    "cliMaxChunkChars",
    "propagationMaxAttempts",
    "propagationDelayMs",
  ];
  for (const key of requiredPositiveInts) {
    if (!Number.isInteger(parsed[key]) || parsed[key] <= 0) {
      throw new Error(`Invalid ${configPath}: "${key}" must be a positive integer`);
    }
  }
  return parsed;
}

/**
 * Strip `//` line comments, block comments, and trailing commas from JSONC
 * while preserving strings (including URLs like `"https://..."`).
 */
export function stripJsoncComments(rawText) {
  let out = "";
  let inString = false;
  let escapeNext = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < rawText.length; i += 1) {
    const ch = rawText[i];
    const next = rawText[i + 1];

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        out += ch;
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      out += ch;
      if (escapeNext) {
        escapeNext = false;
      } else if (ch === "\\") {
        escapeNext = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }
    out += ch;
  }

  // Remove trailing commas outside strings before `}` or `]`.
  let cleaned = "";
  inString = false;
  escapeNext = false;
  for (let i = 0; i < out.length; i += 1) {
    const ch = out[i];
    if (inString) {
      cleaned += ch;
      if (escapeNext) {
        escapeNext = false;
      } else if (ch === "\\") {
        escapeNext = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      cleaned += ch;
      continue;
    }
    if (ch === ",") {
      let j = i + 1;
      while (j < out.length && /\s/.test(out[j])) j += 1;
      if (out[j] === "}" || out[j] === "]") {
        continue;
      }
    }
    cleaned += ch;
  }
  return cleaned;
}

export function parseWranglerD1Binding(wranglerPath = DEFAULT_WRANGLER_PATH, bindingName) {
  const raw = readFileSync(wranglerPath, "utf8");
  const parsed = JSON.parse(stripJsoncComments(raw));
  const list = Array.isArray(parsed.d1_databases) ? parsed.d1_databases : [];
  const entry = list.find((db) => db && db.binding === bindingName);
  if (!entry || !entry.database_name || !entry.database_id) {
    throw new Error(`D1 binding "${bindingName}" not found in ${wranglerPath}`);
  }
  return {
    binding: entry.binding,
    database_name: entry.database_name,
    database_id: entry.database_id,
    migrations_dir: entry.migrations_dir,
  };
}

export function listMigrationFiles(migrationsDir) {
  const entries = readdirSync(migrationsDir, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile() && e.name.endsWith(".sql"))
    .map((e) => {
      if (!MIGRATION_FILE_RE.test(e.name)) {
        throw new Error(`Invalid migration filename "${e.name}" in ${migrationsDir}`);
      }
      return e.name;
    })
    .sort();
  if (files.length === 0) {
    throw new Error(`No .sql migrations found in ${migrationsDir}`);
  }
  return files;
}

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
    D1_MIGRATIONS_CREATE_SQL,
    ...migrationFiles.map(
      (fileName) =>
        `INSERT OR IGNORE INTO d1_migrations (name) VALUES ('${fileName.replace(/'/g, "''")}')`,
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

const BASELINE_MIGRATION_FILES = new Set(["0000_initial_schema.sql", "0001_seeds.sql"]);
const LEGACY_KEY_COLUMNS = new Map([
  ["job_pipeline_artifacts", ["id", "run_id", "artifact_key"]],
  ["job_pipeline_definition_versions", ["id", "job_id", "version"]],
  ["agent_price_catalogue", ["id", "product_id", "segment", "version"]],
  ["mas_delivery_claims", ["key"]],
  ["job_pipeline_instances", ["job_id"]],
]);

function isLegacyKeyAtomizationSchema(tableSet, colsMap) {
  let legacyTables = 0;
  for (const [table, legacyColumns] of LEGACY_KEY_COLUMNS) {
    const columns = colsMap.get(table) ?? new Set();
    const legacyMarker =
      table === "job_pipeline_instances"
        ? tableSet.has(table) && columns.has("job_id") && !columns.has("run_key")
        : columns.has(table === "mas_delivery_claims" ? "key" : "id");
    const hasLegacySignature =
      tableSet.has(table) &&
      legacyColumns.every((column) => columns.has(column)) &&
      !(table === "job_pipeline_instances" && columns.has("run_key"));
    if (hasLegacySignature) legacyTables += 1;
    else if (legacyMarker) {
      throw new Error(
        `Cannot safely plan ${KEY_ATOMIZATION_MIGRATION}: ${table} has a partial legacy key schema.`,
      );
    }
  }
  if (legacyTables === 0) return false;
  if (legacyTables !== LEGACY_KEY_COLUMNS.size) {
    throw new Error(
      `Cannot safely plan ${KEY_ATOMIZATION_MIGRATION}: only ${legacyTables} of ${LEGACY_KEY_COLUMNS.size} legacy key tables are present.`,
    );
  }
  return true;
}

/**
 * Compute all SQL statements required to bring either a fresh, already-managed,
 * or pre-cutover D1 database up to the full ordered `migrationFiles` list.
 */
export function planMigrationStatements({
  existingTables,
  existingColumnsByTable,
  preCutoverVersion,
  appliedD1Migrations = [],
  migrationsDir,
  migrationFiles,
}) {
  const tableSet = existingTables instanceof Set ? existingTables : new Set(existingTables ?? []);
  const appliedSet = new Set(appliedD1Migrations);
  const colsMap = new Map();
  if (existingColumnsByTable instanceof Map) {
    for (const [tbl, cols] of existingColumnsByTable.entries()) {
      colsMap.set(tbl, cols instanceof Set ? cols : new Set(cols));
    }
  } else if (existingColumnsByTable && typeof existingColumnsByTable === "object") {
    for (const [tbl, cols] of Object.entries(existingColumnsByTable)) {
      colsMap.set(tbl, new Set(cols));
    }
  }

  const hasD1Migrations = tableSet.has("d1_migrations");
  const hasAppTables =
    tableSet.has("_migrations") ||
    tableSet.has("iaaa_sessions") ||
    tableSet.has("unified_schedules");

  const readSql = (fileName) => readFileSync(path.join(migrationsDir, fileName), "utf8");
  const applyLegacyKeyAtomization = isLegacyKeyAtomizationSchema(tableSet, colsMap);
  const appendMigration = (statements, fileName) => {
    if (fileName === KEY_ATOMIZATION_MIGRATION && !applyLegacyKeyAtomization) {
      statements.push(
        `INSERT OR IGNORE INTO d1_migrations (name) VALUES ('${fileName.replace(/'/g, "''")}')`,
      );
      return;
    }
    // Schema-aware idempotency (#7530 RCA 2026-12-16): a column may
    // already exist (runtime DDL / partial apply) while the migration
    // is unrecorded — replaying ALTER ... ADD then fails duplicate-
    // column on every restart and health never passes. Skip ADDs for
    // existing columns; stamp the migration applied regardless.
    for (const stmt of splitSqlBreakpoints(readSql(fileName))) {
      const alter = /^ALTER\s+TABLE\s+[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?\s+ADD\s+(?:COLUMN\s+)?[`"']?([A-Za-z_][A-Za-z0-9_]*)[`"']?/i.exec(stmt.trim());
      if (alter) {
        const cols = colsMap.get(alter[1]) ?? new Set();
        if (cols.has(alter[2])) continue;
        cols.add(alter[2]);
        colsMap.set(alter[1], cols);
      }
      statements.push(ensureIfNotExists(stmt));
    }
    statements.push(
      `INSERT OR IGNORE INTO d1_migrations (name) VALUES ('${fileName.replace(/'/g, "''")}')`,
    );
  };

  if (!hasD1Migrations && hasAppTables) {
    const baselineFiles = migrationFiles.filter((f) => BASELINE_MIGRATION_FILES.has(f));
    const statements = planPreCutoverReconciliation({
      existingTables: tableSet,
      existingColumnsByTable: colsMap,
      initialSchemaSql: readSql("0000_initial_schema.sql"),
      seedsSql: migrationFiles.includes("0001_seeds.sql") ? readSql("0001_seeds.sql") : "",
      preCutoverVersion,
      migrationFiles: baselineFiles,
    });
    for (const fileName of migrationFiles) {
      if (BASELINE_MIGRATION_FILES.has(fileName)) continue;
      appendMigration(statements, fileName);
    }
    return { mode: "pre-cutover", statements };
  }

  const unapplied = migrationFiles.filter((f) => !appliedSet.has(f));

  // #8377: a managed DB trusts d1_migrations markers, but markers can
  // outlive the tables they claim (baseline regenerated after the
  // marker was stamped, partial apply, dropped table on a persistent
  // volume). Sessions then work while profile tables stay missing
  // forever and nothing self-heals. Reconcile the baseline schema
  // against the actual tables/columns on every managed plan:
  // CREATE TABLE/INDEX IF NOT EXISTS + ADD COLUMN for missing
  // columns only, seeds never replayed. A complete schema plans
  // zero reconciliation statements and stays managed-up-to-date.
  let reconcileStatements = [];
  if (hasD1Migrations && migrationFiles.includes("0000_initial_schema.sql")) {
    const initialSchemaSql = readSql("0000_initial_schema.sql");
    const expectedColsByTable = parseCreateTableColumns(initialSchemaSql);
    const missingTable = [...expectedColsByTable.keys()].some(
      (tableName) => !tableSet.has(tableName),
    );
    const missingColumn = [...expectedColsByTable.entries()].some(
      ([tableName, expectedCols]) =>
        tableSet.has(tableName) &&
        expectedCols.some(
          (col) => !(colsMap.get(tableName) ?? new Set()).has(col.name),
        ),
    );
    if (missingTable || missingColumn) {
      reconcileStatements = planPreCutoverReconciliation({
        existingTables: tableSet,
        existingColumnsByTable: colsMap,
        initialSchemaSql,
        seedsSql: "",
        preCutoverVersion: 115,
        migrationFiles: migrationFiles.filter((f) => BASELINE_MIGRATION_FILES.has(f)),
      });
    }
  }

  if (unapplied.length === 0) {
    if (reconcileStatements.length > 0) {
      return { mode: "managed-reconcile", statements: reconcileStatements };
    }
    return { mode: hasD1Migrations ? "managed-up-to-date" : "fresh", statements: [] };
  }

  const statements = [...reconcileStatements, D1_MIGRATIONS_CREATE_SQL];
  for (const fileName of unapplied) {
    appendMigration(statements, fileName);
  }
  return { mode: hasD1Migrations ? "managed-incremental" : "fresh", statements };
}

export function runWrangler(args, { captureOutput = false, input, allowFailure = false } = {}) {
  const res = spawnSync(process.execPath, [WRANGLER_BIN, ...args], {
    input,
    encoding: "utf8",
    stdio: [input !== undefined ? "pipe" : "ignore", captureOutput ? "pipe" : "inherit", captureOutput ? "pipe" : "inherit"],
    shell: false,
  });
  const status = res.status ?? 1;
  if (status !== 0 && !allowFailure) {
    const stderr = res.stderr ? `\n${res.stderr}` : "";
    const stdout = captureOutput && res.stdout ? `\n${res.stdout}` : "";
    throw new Error(`wrangler ${args.join(" ")} exited with ${status}${stderr}${stdout}`);
  }
  return { status, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

export function execD1Json(binding, locationFlags, sqlText) {
  const { stdout } = runWrangler(
    ["d1", "execute", binding, ...locationFlags, "--yes", "--json", "--command", `${sqlText.trim().replace(/;+$/, "")};`],
    { captureOutput: true },
  );
  const start = stdout.indexOf("[");
  if (start === -1) {
    throw new Error(`Unexpected wrangler --json output:\n${stdout}`);
  }
  return JSON.parse(stdout.slice(start));
}

export function chunkStatements(statements, size = 25, maxChars = Infinity) {
  const chunks = [];
  let current = [];
  let currentChars = 0;
  for (const stmt of statements) {
    const stmtLen = stmt.length + 2;
    if (current.length > 0 && (current.length >= size || currentChars + stmtLen > maxChars)) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(stmt);
    currentChars += stmtLen;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * Extract and strictly validate the deployed `https://<worker>.<subdomain>.workers.dev`
 * origin from `wrangler deploy` output before issuing any authenticated HTTP call.
 */
export function extractWorkersDevUrl(deployOutput, workerName) {
  const matches = deployOutput.match(/https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\b/gi) ?? [];
  for (const raw of matches) {
    const parsed = new URL(raw);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname.startsWith(`${workerName}.`) &&
      /^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/i.test(parsed.hostname)
    ) {
      return `https://${parsed.hostname}`;
    }
  }
  throw new Error(
    `Could not locate https://${workerName}.<subdomain>.workers.dev URL in wrangler deploy output`,
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callMigratorWorker(baseUrl, endpointPath, token, payload) {
  const target = new URL(endpointPath, baseUrl);
  if (target.origin !== baseUrl || target.protocol !== "https:") {
    throw new Error(`Refusing unexpected migrator URL: ${target.toString()}`);
  }
  const res = await fetch(target, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: payload !== undefined ? JSON.stringify(payload) : "{}",
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, text, json };
}

async function waitForMigratorInspect(baseUrl, token, maxAttempts, delayMs) {
  let lastDetail = "no response";
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await callMigratorWorker(baseUrl, "/inspect", token);
      if (res.status === 200 && res.json && res.json.ok === true) {
        return res.json;
      }
      lastDetail = `HTTP ${res.status}: ${res.text.slice(0, 300)}`;
      // Retry 404/503/5xx/401 briefly while edge route + secret propagation complete.
      const retryable = res.status === 401 || res.status === 404 || res.status === 503 || res.status >= 500;
      if (!retryable) {
        throw new Error(`Migrator /inspect failed: ${lastDetail}`);
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Migrator /inspect failed:")) {
        throw err;
      }
      lastDetail = err instanceof Error ? err.message : String(err);
    }
    if (attempt < maxAttempts) {
      await sleep(delayMs);
    }
  }
  throw new Error(`Migrator /inspect did not become ready after ${maxAttempts} attempts (${lastDetail})`);
}

async function runRemoteViaMigratorWorker({ config, d1Binding, migrationsDir, migrationFiles }) {
  if (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID) {
    throw new Error(
      "CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required for --remote pre-deploy migration",
    );
  }

  const tempDir = mkdtempSync(path.join(tmpdir(), "cfagent-d1-migrator-"));
  const migratorConfigPath = path.join(tempDir, "wrangler.migrator.jsonc");
  const migratorConfig = {
    name: config.migratorWorkerName,
    main: path.resolve(config.migratorEntrypoint),
    compatibility_date: config.compatibilityDate,
    workers_dev: true,
    d1_databases: [
      {
        binding: config.bindingName,
        database_name: d1Binding.database_name,
        database_id: d1Binding.database_id,
      },
    ],
  };
  writeFileSync(migratorConfigPath, JSON.stringify(migratorConfig, null, 2), "utf8");

  const migrateToken = randomBytes(32).toString("hex");
  let workerDeployed = false;

  try {
    console.log(
      `[predeploy-d1-migrate] Deploying temporary pre-deploy migrator Worker "${config.migratorWorkerName}" bound to ${config.bindingName} (${d1Binding.database_name})...`,
    );
    const deployRes = runWrangler(["deploy", "--config", migratorConfigPath], { captureOutput: true });
    if (deployRes.stdout) process.stdout.write(deployRes.stdout);
    workerDeployed = true;

    const workersDevUrl = extractWorkersDevUrl(
      `${deployRes.stdout}\n${deployRes.stderr}`,
      config.migratorWorkerName,
    );
    console.log(`[predeploy-d1-migrate] Setting ephemeral MIGRATE_TOKEN secret on ${config.migratorWorkerName}...`);
    runWrangler(["secret", "put", "MIGRATE_TOKEN", "--config", migratorConfigPath], {
      input: `${migrateToken}\n`,
    });

    console.log(`[predeploy-d1-migrate] Inspecting remote D1 schema via ${workersDevUrl}/inspect...`);
    const initialState = await waitForMigratorInspect(
      workersDevUrl,
      migrateToken,
      config.propagationMaxAttempts,
      config.propagationDelayMs,
    );

    const { mode, statements } = planMigrationStatements({
      existingTables: initialState.existingTables,
      existingColumnsByTable: initialState.existingColumnsByTable,
      preCutoverVersion: initialState.preCutoverVersion,
      appliedD1Migrations: initialState.appliedD1Migrations,
      migrationsDir,
      migrationFiles,
    });

    console.log(
      `[predeploy-d1-migrate] Remote D1 state=${mode}, tables=${initialState.existingTables.length}, preCutoverVersion=${initialState.preCutoverVersion}, statements=${statements.length}.`,
    );

    if (statements.length === 0) {
      console.log("[predeploy-d1-migrate] Remote D1 schema is already up to date.");
      return;
    }

    const batches = chunkStatements(statements, config.workerBatchSize, config.cliMaxChunkChars);
    for (let i = 0; i < batches.length; i += 1) {
      const batch = batches[i];
      console.log(
        `[predeploy-d1-migrate] Executing remote D1 batch ${i + 1}/${batches.length} (${batch.length} statements)...`,
      );
      const execRes = await callMigratorWorker(workersDevUrl, "/exec-batch", migrateToken, {
        statements: batch,
      });
      if (execRes.status !== 200 || !execRes.json?.ok) {
        throw new Error(
          `Remote D1 batch ${i + 1}/${batches.length} failed (HTTP ${execRes.status}): ${execRes.text.slice(0, 500)}`,
        );
      }
    }

    const finalState = await callMigratorWorker(workersDevUrl, "/inspect", migrateToken);
    if (finalState.status !== 200 || !finalState.json?.ok) {
      throw new Error(`Post-migration /inspect verification failed (HTTP ${finalState.status})`);
    }
    const recorded = new Set(finalState.json.appliedD1Migrations ?? []);
    const missing = migrationFiles.filter((f) => !recorded.has(f));
    if (missing.length > 0) {
      throw new Error(`d1_migrations missing expected entries after migration: ${missing.join(", ")}`);
    }
    console.log(
      `[predeploy-d1-migrate] Verified ${finalState.json.appliedD1Migrations.length} migration(s) recorded in remote d1_migrations.`,
    );
  } finally {
    if (workerDeployed) {
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        const del = runWrangler(["delete", "--config", migratorConfigPath, "--force"], {
          captureOutput: true,
          allowFailure: true,
        });
        if (del.status === 0) {
          console.log(`[predeploy-d1-migrate] Deleted temporary migrator Worker "${config.migratorWorkerName}".`);
          break;
        }
        if (attempt === 2) {
          console.warn(
            `[predeploy-d1-migrate] Warning: failed to delete temporary migrator Worker "${config.migratorWorkerName}": ${del.stderr || del.stdout}`,
          );
        }
      }
    }
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function runLocalViaWrangler({ config, binding, locationFlags, migrationsDir, migrationFiles }) {
  console.log(`[predeploy-d1-migrate] Inspecting D1 binding ${binding} (${locationFlags.join(" ")})...`);
  const tablesResult = execD1Json(
    binding,
    locationFlags,
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  );
  const existingTables = new Set((tablesResult[0]?.results ?? []).map((r) => String(r.name)));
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

  const appliedD1Migrations = existingTables.has("d1_migrations")
    ? (execD1Json(binding, locationFlags, "SELECT name FROM d1_migrations")[0]?.results ?? [])
        .map((row) => String(row.name))
    : [];
  let preCutoverVersion = 0;
  if (existingTables.has("_migrations")) {
    const verResult = execD1Json(binding, locationFlags, "SELECT MAX(version) AS max_ver FROM _migrations");
    const rawVer = verResult[0]?.results?.[0]?.max_ver;
    if (typeof rawVer === "number") preCutoverVersion = rawVer;
  }

  const { mode, statements } = planMigrationStatements({
    existingTables,
    existingColumnsByTable,
    preCutoverVersion,
    appliedD1Migrations,
    migrationsDir,
    migrationFiles,
  });
  if (statements.length === 0) {
    console.log(`[predeploy-d1-migrate] Local D1 state=${mode}; schema is already up to date.`);
    return;
  }
  const chunks = chunkStatements(statements, config.cliChunkSize, config.cliMaxChunkChars);
  console.log(`[predeploy-d1-migrate] Local D1 state=${mode}; executing ${statements.length} schema-aware statements in ${chunks.length} chunk(s)...`);
  for (let i = 0; i < chunks.length; i += 1) {
    const chunkSql = chunks[i].map((s) => `${s};`).join("\n");
    runWrangler(["d1", "execute", binding, ...locationFlags, "--yes", "--command", chunkSql]);
  }

  const finalMarkers = new Set(
    (execD1Json(binding, locationFlags, "SELECT name FROM d1_migrations")[0]?.results ?? [])
      .map((row) => String(row.name)),
  );
  const missing = migrationFiles.filter((fileName) => !finalMarkers.has(fileName));
  if (missing.length > 0) {
    throw new Error(`Local d1_migrations missing expected entries: ${missing.join(", ")}`);
  }
  console.log(`[predeploy-d1-migrate] Verified ${finalMarkers.size} local D1 migration markers.`);
}

export async function runPredeployD1Migration(argv = process.argv.slice(2)) {
  const pcIdx = argv.indexOf("--predeploy-config");
  const config = loadPredeployConfig(pcIdx !== -1 && argv[pcIdx + 1] ? argv[pcIdx + 1] : DEFAULT_CONFIG_PATH);
  const isRemote = argv.includes("--remote");
  const bindingIdx = argv.indexOf("--binding");
  const binding = bindingIdx !== -1 && argv[bindingIdx + 1] ? argv[bindingIdx + 1] : config.bindingName;
  const cfgIdx = argv.indexOf("--config");
  const wranglerPath = cfgIdx !== -1 && argv[cfgIdx + 1] ? argv[cfgIdx + 1] : DEFAULT_WRANGLER_PATH;
  const d1Binding = parseWranglerD1Binding(wranglerPath, binding);
  const migrationsDir = config.migrationsDir;
  const migrationFiles = listMigrationFiles(migrationsDir);

  if (isRemote) {
    await runRemoteViaMigratorWorker({ config, d1Binding, migrationsDir, migrationFiles });
    return;
  }

  const persistIdx = argv.indexOf("--persist-to");
  const locationFlags = ["--local"];
  if (persistIdx !== -1 && argv[persistIdx + 1]) {
    locationFlags.push("--persist-to", argv[persistIdx + 1]);
  }
  locationFlags.push("--config", wranglerPath);
  runLocalViaWrangler({ config, binding, locationFlags, migrationsDir, migrationFiles });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runPredeployD1Migration().catch((err) => {
    console.error("[predeploy-d1-migrate] FAILED:", err);
    process.exit(1);
  });
}
