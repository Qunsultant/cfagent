// @deprecated superseded-by: drizzle.config.ts (drizzle-kit migrate; vendor-agnostic)
#!/usr/bin/env node
/**
 * scripts/ci/regenerate-d1-from-master.mjs
 *
 * Issue #7375 — Regenerate a D1 database from the One Master DDL.
 *
 * One scripted procedure, one command, runnable as many times as wanted:
 * empty the database, then regenerate it from the master DDL in
 * `src/data/migrations/` through the existing pre-deploy path
 * (`runPredeployD1Migration`, unchanged), then verify the result.
 *
 *   node scripts/ci/regenerate-d1-from-master.mjs --local [--persist-to <dir>] [--dry-run]
 *   node scripts/ci/regenerate-d1-from-master.mjs --remote --confirm [--dry-run]
 *   npm run db:regenerate:local
 *   npm run db:regenerate:remote -- --confirm
 *
 * Mechanism (empty in place, option A in the #7375 regression analysis):
 * drop all user tables in the EXISTING database (same database_id, no binding
 * change, no Worker redeploy), then re-apply the master. The pre-deploy path
 * already treats a table-less database as fresh — locally
 * (`wrangler d1 migrations apply`) and remotely (the ephemeral migrator
 * Worker inspects with `_migrations`/`d1_migrations` guarded, so an emptied
 * DB plans as fresh). The alternative (drop the database and recreate it)
 * was rejected: a new database_id means a binding edit plus a Worker
 * redeploy, a second way to reach the same end state, for no new capability.
 *
 * Safety (zero-config-in-code; fail closed, never fall back to a code
 * default):
 * - Binding name, database name/id, migrations dir, and chunk sizes resolve
 *   from `wrangler.jsonc` + `scripts/ci/predeploy-d1.config.json` via the
 *   pre-deploy loader. Missing configuration refuses by name.
 * - `--local` always targets an explicit `--persist-to` scratch directory
 *   (a fresh temp dir when none is given). The script NEVER touches the
 *   project's default local D1 state.
 * - `--remote` requires `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` and
 *   an explicit `--confirm`. Without either, it refuses by name before any
 *   read or write. `--dry-run` plans only and never mutates.
 * - The empty step is verified (zero user tables remain) BEFORE the apply
 *   starts. The regenerated state is verified AFTER the apply (see
 *   `verifyRegenerationState`); any failure exits non-zero and names every
 *   failed check. The script never attempts repair.
 * - Expected seed rows are parsed FROM the master seeds file
 *   (`0001_seeds.sql`), never hardcoded — the master is the single source of
 *   truth. If the master carries no tenants/platforms seed, verification
 *   refuses by name instead of skipping.
 *
 * What is verified after regeneration:
 *   1. `d1_migrations` contains exactly the migration files in
 *      `src/data/migrations/` (the post-#7279 record of "0109 is recorded").
 *   2. `job_run_records_identity_idx` exists on the LIVE `job_run_records`
 *      table (not on a legacy table).
 *   3. The tenants/platforms seed rows in the database equal the rows in the
 *      master seeds file.
 *   4. No `*_legacy` tables and no legacy trackers (`_migrations`,
 *      `__drizzle_migrations`) — `d1_migrations` is the one tracker.
 *   5. The table and index name sets equal the master schema (computed from
 *      `0000_initial_schema.sql` at runtime, never hardcoded).
 *
 * This script proves itself against a LOCAL scratch D1 only. It does not run
 * against prod: the prod run is a separate step after merge and needs a
 * Cloudflare API token. A green local run proves the script, not prod.
 *
 * No data copy, no migration, no reconciliation, no `*_legacy` tables — the
 * One Master DDL end state (SupraWay SW-51, proposed).
 */

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  chunkStatements,
  execD1Json,
  listMigrationFiles,
  loadPredeployConfig,
  parseWranglerD1Binding,
  runPredeployD1Migration,
  runWrangler,
  splitSqlBreakpoints,
} from "./predeploy-d1-migrate.mjs";

const LOG = "[regenerate-d1-from-master]";
const USER_TABLE_PREDICATE =
  "type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'";
const LEGACY_TRACKERS = ["_migrations", "__drizzle_migrations"];

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------

export function parseRegenerateArgs(argv = []) {
  const args = {
    location: "local",
    confirm: false,
    dryRun: false,
    persistTo: null,
    binding: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--local") args.location = "local";
    else if (arg === "--remote") args.location = "remote";
    else if (arg === "--confirm") args.confirm = true;
    else if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--persist-to") {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`${LOG} --persist-to requires a directory argument`);
      }
      args.persistTo = value;
      i += 1;
    } else if (arg === "--binding") {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`${LOG} --binding requires a binding name argument`);
      }
      args.binding = value;
      i += 1;
    } else {
      throw new Error(
        `${LOG} Unknown flag: ${arg} (accepted: --local, --remote, --confirm, --dry-run, --persist-to <dir>, --binding <name>)`,
      );
    }
  }
  if (argv.includes("--local") && argv.includes("--remote")) {
    throw new Error(`${LOG} --local and --remote are mutually exclusive`);
  }
  return args;
}

/**
 * Destructive-operation guards, pure so tests can drive them without env
 * mutation. `env` defaults to process.env. Remote mutation requires the
 * Cloudflare credentials AND an explicit --confirm; remote reads (dry-run)
 * still require the credentials because wrangler authenticates remote reads.
 * Local always runs against an explicit scratch directory, never the
 * project's default local D1 state.
 */
export function assertDestructiveGuards(args, env = process.env) {
  if (args.location === "remote") {
    if (!env.CLOUDFLARE_API_TOKEN) {
      throw new Error(
        `${LOG} CLOUDFLARE_API_TOKEN is required for --remote (refusing by name; no fallback)`,
      );
    }
    if (!env.CLOUDFLARE_ACCOUNT_ID) {
      throw new Error(
        `${LOG} CLOUDFLARE_ACCOUNT_ID is required for --remote (refusing by name; no fallback)`,
      );
    }
    if (!args.dryRun && !args.confirm) {
      throw new Error(
        `${LOG} --remote empties the database with NO export and NO recovery (owner decision #7375, 2026-12-08). Refusing without an explicit --confirm. Pass --confirm to proceed, or --dry-run to see the plan first.`,
      );
    }
  }
  return args;
}

/** Location flags for every wrangler invocation. Local always pins an
 * explicit --persist-to scratch directory (fresh temp dir when none is
 * given); the returned persistDir is the directory the pre-deploy apply must
 * reuse. */
export function resolveLocationFlags(args) {
  if (args.location === "remote") {
    return { locationFlags: ["--remote"], persistDir: null };
  }
  const persistDir =
    args.persistTo ?? mkdtempSync(path.join(tmpdir(), "cfagent-d1-regen-"));
  return { locationFlags: ["--local", "--persist-to", persistDir], persistDir };
}

// ---------------------------------------------------------------------------
// Config — resolved from wrangler.jsonc + predeploy config, never hardcoded
// ---------------------------------------------------------------------------

export function resolveRegenerateConfig({ binding = null } = {}) {
  const config = loadPredeployConfig();
  const d1Binding = parseWranglerD1Binding("wrangler.jsonc", binding ?? config.bindingName);
  const migrationsDir = config.migrationsDir;
  const migrationFiles = listMigrationFiles(migrationsDir);
  if (migrationFiles.length === 0) {
    throw new Error(`${LOG} no migration files found in ${migrationsDir} — refusing to regenerate from an empty master`);
  }
  if (!migrationFiles.includes("0000_initial_schema.sql")) {
    throw new Error(
      `${LOG} 0000_initial_schema.sql is missing from ${migrationsDir} — the One Master DDL is incomplete, refusing to regenerate`,
    );
  }
  return { config, d1Binding, migrationsDir, migrationFiles };
}

// ---------------------------------------------------------------------------
// Empty step — pure planning over a wrangler-read table list
// ---------------------------------------------------------------------------

/** The regenerable-table predicate, shared with the pre-deploy path and the
 * migrator worker: every user table except SQLite-internal (`sqlite_%`) and
 * Cloudflare-internal (`_cf_%`) tables. */
export function filterRegenerableTables(allNames) {
  return [...allNames]
    .filter((name) => !name.startsWith("sqlite_") && !name.startsWith("_cf_"))
    .sort();
}

/** DROP statements for the empty step. `sqlite_sequence` is an internal
 * table (excluded from drops); its AUTOINCREMENT counters are cleared
 * separately so regenerated ids start fresh. */
export function planDropStatements(tables) {
  const quote = (name) => `"${name.replace(/"/g, '""')}"`;
  return {
    drops: tables.map((name) => `DROP TABLE IF EXISTS ${quote(name)}`),
    clearSequence: "DELETE FROM sqlite_sequence",
  };
}

/** Parent tables referenced by one CREATE TABLE statement. Only REFERENCES
 * clauses are read; the caller counts a candidate only if it names a table
 * in the live graph, so a column literally named `references` followed by a
 * type can never invent a parent. */
export function parseTableReferences(createTableSql) {
  const parents = [];
  const re = /REFERENCES\s+["`]?([A-Za-z0-9_]+)["`]?/gi;
  let m;
  while ((m = re.exec(createTableSql)) !== null) {
    parents.push(m[1]);
  }
  return [...new Set(parents)];
}

/** Drop order from the LIVE FK graph: a table is emitted only after every
 * table that references it has been emitted (children before parents), so
 * DROPs succeed with FK enforcement ON or OFF. Self-references never block
 * (SQLite drops a self-referencing table with rows intact — proven in the
 * #7375 local proof). A non-self cycle cannot be ordered: fail by name
 * naming its members. Deterministic: the ready set is taken in sorted order. */
export function orderDropsByDependency(tableSqlPairs) {
  const names = tableSqlPairs.map(([name]) => name);
  const nameSet = new Set(names);
  // referencedBy: parent -> children that reference it (excluding self-refs).
  const referencedBy = new Map(names.map((n) => [n, new Set()]));
  for (const [name, sql] of tableSqlPairs) {
    for (const parent of parseTableReferences(sql)) {
      if (nameSet.has(parent) && parent !== name) {
        referencedBy.get(parent).add(name);
      }
    }
  }
  const remaining = new Set(names);
  const order = [];
  while (remaining.size > 0) {
    const ready = [...remaining]
      .filter((n) => [...referencedBy.get(n)].every((child) => !remaining.has(child)))
      .sort();
    if (ready.length === 0) {
      throw new Error(
        `${LOG} FK dependency cycle cannot be ordered for DROP: ${[...remaining].sort().join(", ")} — refusing to drop tables in an unsafe order`,
      );
    }
    for (const n of ready) {
      order.push(n);
      remaining.delete(n);
    }
  }
  return order;
}

/** [name, CREATE TABLE sql] pairs for the regenerable tables, in name order. */
export function listTableSql(binding, locationFlags) {
  const result = execD1Json(
    binding,
    locationFlags,
    `SELECT name, sql FROM sqlite_master WHERE ${USER_TABLE_PREDICATE} ORDER BY name`,
  );
  return (result[0]?.results ?? []).map((r) => [String(r.name), String(r.sql ?? "")]);
}

export function listRegenerableTables(binding, locationFlags) {
  const result = execD1Json(
    binding,
    locationFlags,
    `SELECT name FROM sqlite_master WHERE ${USER_TABLE_PREDICATE} ORDER BY name`,
  );
  return filterRegenerableTables((result[0]?.results ?? []).map((r) => String(r.name)));
}

// ---------------------------------------------------------------------------
// Master parsing — expected state is derived from the master, never hardcoded
// ---------------------------------------------------------------------------

/** Split a VALUES tuple on top-level commas, respecting single-quoted
 * literals ('' is an escaped quote). Only the simple literal rows in the
 * identity seeds are parsed; anything else refuses by name. */
function splitValuesTuple(raw) {
  const values = [];
  let current = "";
  let inQuote = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "'") {
      if (inQuote && raw[i + 1] === "'") {
        current += "''";
        i += 1;
      } else {
        inQuote = !inQuote;
        current += ch;
      }
    } else if (ch === "," && !inQuote) {
      values.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (inQuote) throw new Error(`${LOG} unterminated quoted literal in seed VALUES: ${raw}`);
  values.push(current.trim());
  return values;
}

function parseLiteral(raw) {
  const trimmed = raw.trim();
  if (trimmed === "NULL") return null;
  if (/^'.*'$/.test(trimmed)) return trimmed.slice(1, -1).replace(/''/g, "'");
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
  throw new Error(`${LOG} unsupported seed literal (only quoted strings, integers, NULL): ${raw}`);
}

/**
 * The tenants/platforms identity rows the master seeds. Column-mapped, not
 * positional, so column order in the file does not matter. Refuses by name
 * when the master carries no row for either table — the runtime stamps
 * `tenant_id='iros'` / `platform_id='supralab'` and the ledger FKs reference
 * these tables, so a master without them is incomplete for regeneration.
 */
export function parseSeedIdentityRows(seedsSql) {
  const rows = { tenants: [], platforms: [] };
  for (const stmt of splitSqlBreakpoints(seedsSql)) {
    const match = stmt.match(
      /^INSERT OR IGNORE INTO\s+`?(tenants|platforms)`?\s*\(([^)]*)\)\s*VALUES\s*\((.*)\)\s*;?\s*$/is,
    );
    if (!match) continue;
    const [, table, columnsRaw, valuesRaw] = match;
    const columns = columnsRaw.split(",").map((c) => c.trim().replace(/^[`"]|[`"]$/g, ""));
    const values = splitValuesTuple(valuesRaw).map(parseLiteral);
    if (columns.length !== values.length) {
      throw new Error(`${LOG} seed ${table} row has ${columns.length} columns but ${values.length} values: ${stmt.slice(0, 120)}`);
    }
    const row = Object.fromEntries(columns.map((c, i) => [c, values[i]]));
    rows[table].push(row);
  }
  if (rows.tenants.length === 0) {
    throw new Error(
      `${LOG} no tenants seed in 0001_seeds.sql — the master must seed the tenant the runtime stamps (tenant_id='iros'); refusing to verify a regeneration without it`,
    );
  }
  if (rows.platforms.length === 0) {
    throw new Error(
      `${LOG} no platforms seed in 0001_seeds.sql — the master must seed the platform the runtime stamps (platform_id='supralab'); refusing to verify a regeneration without it`,
    );
  }
  return rows;
}

/** Table and index name sets from the master schema (0000). Counts and names
 * are computed from the file at runtime — never hardcoded. */
export function parseMasterObjectNames(schemaSql) {
  const tables = new Set();
  const indexes = new Set();
  for (const stmt of splitSqlBreakpoints(schemaSql)) {
    const tableMatch = stmt.match(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?[`"]?([\w-]+)[`"]?/i);
    if (tableMatch) tables.add(tableMatch[1]);
    const indexMatch = stmt.match(/^CREATE (?:UNIQUE )?INDEX\s+(?:IF NOT EXISTS\s+)?[`"]?([\w-]+)[`"]?/i);
    if (indexMatch) indexes.add(indexMatch[1]);
  }
  return { tables, indexes };
}

// ---------------------------------------------------------------------------
// Verification — pure: a database state + the expected master state in,
// named failures out (empty = pass). Never attempts repair.
// ---------------------------------------------------------------------------

/**
 * `db` is the observed state (all names/rows read back from the database);
 * `expected` is derived from the master at runtime. Every failure names the
 * check and the offending names, so a failed run says exactly what is wrong.
 */
export function verifyRegenerationState(db, expected) {
  const failures = [];
  const dbTables = new Set(db.tables);
  const dbIndexes = new Set(db.indexes.keys());

  const legacyTables = [...dbTables].filter((t) => t.endsWith("_legacy"));
  if (legacyTables.length > 0) {
    failures.push(`legacy table(s) present: ${legacyTables.join(", ")} — the One Master DDL end state has no *_legacy tables`);
  }
  const legacyTrackers = LEGACY_TRACKERS.filter((t) => dbTables.has(t));
  if (legacyTrackers.length > 0) {
    failures.push(`legacy tracker table(s) present: ${legacyTrackers.join(", ")} — d1_migrations is the one tracker`);
  }
  const missingTables = [...expected.tables].filter((t) => !dbTables.has(t));
  if (missingTables.length > 0) failures.push(`missing table(s): ${missingTables.join(", ")}`);
  const extraTables = [...dbTables].filter((t) => !expected.tables.has(t));
  if (extraTables.length > 0) failures.push(`unexpected table(s): ${extraTables.join(", ")}`);

  const missingIndexes = [...expected.indexes].filter((i) => !dbIndexes.has(i));
  if (missingIndexes.length > 0) failures.push(`missing index(es): ${missingIndexes.join(", ")}`);
  const extraIndexes = [...dbIndexes].filter((i) => !expected.indexes.has(i));
  if (extraIndexes.length > 0) failures.push(`unexpected index(es): ${extraIndexes.join(", ")}`);

  const identityTable = db.indexes.get("job_run_records_identity_idx");
  if (identityTable !== "job_run_records") {
    failures.push(
      identityTable === undefined
        ? "identity index job_run_records_identity_idx is missing (ledger inserts fail without it)"
        : `identity index job_run_records_identity_idx is on ${identityTable}, not on job_run_records`,
    );
  }

  const missingMigrations = expected.migrations.filter((m) => !db.migrations.includes(m));
  if (missingMigrations.length > 0) failures.push(`d1_migrations missing: ${missingMigrations.join(", ")}`);
  const extraMigrations = db.migrations.filter((m) => !expected.migrations.includes(m));
  if (extraMigrations.length > 0) failures.push(`d1_migrations has unexpected entries: ${extraMigrations.join(", ")}`);

  const rowMatches = (actual, wanted) =>
    actual &&
    Object.entries(wanted).every(([key, value]) => actual[key] === value);
  for (const wanted of expected.tenants) {
    const actual = db.tenants.find((r) => r.id === wanted.id);
    if (!actual) failures.push(`seed tenant missing: id='${wanted.id}'`);
    else if (!rowMatches(actual, wanted)) {
      failures.push(`seed tenant '${wanted.id}' differs from the master: ${JSON.stringify(actual)} vs ${JSON.stringify(wanted)}`);
    }
  }
  for (const wanted of expected.platforms) {
    const actual = db.platforms.find((r) => r.id === wanted.id);
    if (!actual) failures.push(`seed platform missing: id='${wanted.id}'`);
    else if (!rowMatches(actual, wanted)) {
      failures.push(`seed platform '${wanted.id}' differs from the master: ${JSON.stringify(actual)} vs ${JSON.stringify(wanted)}`);
    }
  }
  return failures;
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

function readDbState(binding, locationFlags) {
  const tables = listRegenerableTables(binding, locationFlags);
  const indexResult = execD1Json(
    binding,
    locationFlags,
    "SELECT name, tbl_name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'",
  );
  const indexes = new Map(
    (indexResult[0]?.results ?? []).map((r) => [String(r.name), String(r.tbl_name)]),
  );
  const migrationsResult = execD1Json(
    binding,
    locationFlags,
    "SELECT name FROM d1_migrations ORDER BY id",
  );
  const migrations = (migrationsResult[0]?.results ?? []).map((r) => String(r.name));
  const tenantsResult = execD1Json(
    binding,
    locationFlags,
    "SELECT id, kind, display_name, created_at FROM tenants ORDER BY id",
  );
  const tenants = tenantsResult[0]?.results ?? [];
  const platformsResult = execD1Json(
    binding,
    locationFlags,
    "SELECT id, display_name, created_at FROM platforms ORDER BY id",
  );
  const platforms = platformsResult[0]?.results ?? [];
  return { tables, indexes, migrations, tenants, platforms };
}

function expectedState(migrationsDir, migrationFiles) {
  const schemaSql = readFileSync(path.join(migrationsDir, "0000_initial_schema.sql"), "utf8");
  const seedsSql = readFileSync(path.join(migrationsDir, "0001_seeds.sql"), "utf8");
  const { tables, indexes } = parseMasterObjectNames(schemaSql);
  tables.add("d1_migrations"); // created by the pre-deploy path, not by 0000
  const seeds = parseSeedIdentityRows(seedsSql);
  return {
    tables,
    indexes,
    migrations: [...migrationFiles],
    tenants: seeds.tenants,
    platforms: seeds.platforms,
  };
}

export async function regenerateD1FromMaster(argv = process.argv.slice(2)) {
  const args = assertDestructiveGuards(parseRegenerateArgs(argv));
  const { config, d1Binding, migrationsDir, migrationFiles } = resolveRegenerateConfig(args);
  const { locationFlags, persistDir } = resolveLocationFlags(args);
  const binding = args.binding ?? config.bindingName;

  console.log(
    `${LOG} database=${d1Binding.database_name} (${d1Binding.database_id}) binding=${binding} mode=${args.location}${persistDir ? ` persist-to=${persistDir}` : ""}`,
  );
  if (args.location === "remote") {
    console.log(
      `${LOG} WARNING: --remote empties ${d1Binding.database_name} with NO export and NO recovery (owner decision #7375, 2026-12-08). All user schedules, settings, quota counters, sessions, memberships, reports, and run records will be lost.`,
    );
  }

  // Drop order comes from the LIVE FK graph (children before parents), so
  // DROPs succeed with FK enforcement ON or OFF. The local wrangler D1
  // enforces FKs and ignores `PRAGMA foreign_keys = OFF` via the CLI
  // (proven in the #7375 local proof: OFF-then-DROP still fails, child-first
  // DROP succeeds), so ordering — not the pragma — is what makes the empty
  // step safe. No preflight: the order is safe under either enforcement state.
  const tablesBefore = orderDropsByDependency(listTableSql(binding, locationFlags));
  console.log(`${LOG} ${tablesBefore.length} user table(s) to drop.`);
  if (args.dryRun) {
    console.log(`${LOG} --dry-run: plan only, nothing mutated.`);
    console.log(
      JSON.stringify(
        {
          mode: args.location,
          database: d1Binding.database_name,
          databaseId: d1Binding.database_id,
          tablesToDrop: tablesBefore,
          migrationsToApply: migrationFiles,
          expectedSeeds: parseSeedIdentityRows(
            readFileSync(path.join(migrationsDir, "0001_seeds.sql"), "utf8"),
          ),
        },
        null,
        2,
      ),
    );
    return;
  }

  // Empty in place.
  const { drops, clearSequence } = planDropStatements(tablesBefore);
  const chunks = chunkStatements(drops, config.cliChunkSize, config.cliMaxChunkChars);
  for (let i = 0; i < chunks.length; i += 1) {
    const chunkSql = chunks[i].map((s) => `${s};`).join("\n");
    console.log(`${LOG} Dropping chunk ${i + 1}/${chunks.length} (${chunks[i].length} tables)...`);
    runWrangler(["d1", "execute", binding, ...locationFlags, "--yes", "--command", chunkSql]);
  }
  // Clear the AUTOINCREMENT counters only when sqlite_sequence exists: a
  // fresh database has none, and the absence check must be a read, not an
  // error-string match — runWrangler without captureOutput inherits stderr,
  // so its thrown error never contains the wrangler detail.
  const seqResult = execD1Json(
    binding,
    locationFlags,
    "SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'",
  );
  if ((seqResult[0]?.results ?? []).length > 0) {
    runWrangler(["d1", "execute", binding, ...locationFlags, "--yes", "--command", `${clearSequence};`]);
  } else {
    console.log(`${LOG} sqlite_sequence absent (fresh database) — nothing to clear.`);
  }

  // Verify empty BEFORE applying — a partial empty must never be followed
  // by a regeneration.
  const tablesAfterEmpty = listRegenerableTables(binding, locationFlags);
  if (tablesAfterEmpty.length > 0) {
    throw new Error(
      `${LOG} tables remain after the empty step: ${tablesAfterEmpty.join(", ")} — refusing to regenerate a partially emptied database`,
    );
  }
  console.log(`${LOG} Empty verified: 0 user tables remain.`);

  // Re-apply the master through the existing pre-deploy path, unchanged.
  const predeployArgv =
    args.location === "remote"
      ? ["--remote", "--binding", binding]
      : ["--local", "--binding", binding, "--persist-to", persistDir];
  await runPredeployD1Migration(predeployArgv);
  console.log(`${LOG} Master re-applied via the pre-deploy path.`);

  // Verify the regenerated state against the master.
  const db = readDbState(binding, locationFlags);
  const expected = expectedState(migrationsDir, migrationFiles);
  const failures = verifyRegenerationState(db, expected);
  const summary = {
    mode: args.location,
    database: d1Binding.database_name,
    databaseId: d1Binding.database_id,
    tablesDropped: tablesBefore.length,
    migrationsApplied: migrationFiles,
    tables: db.tables.length,
    indexes: db.indexes.size,
    seedTenants: db.tenants.map((r) => r.id),
    seedPlatforms: db.platforms.map((r) => r.id),
    checksFailed: failures,
  };
  if (failures.length > 0) {
    console.log(JSON.stringify(summary, null, 2));
    throw new Error(`${LOG} verification FAILED:\n- ${failures.join("\n- ")}`);
  }
  console.log(`${LOG} Verification passed.`);
  console.log(JSON.stringify(summary, null, 2));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  regenerateD1FromMaster().catch((err) => {
    console.error(`${LOG} FAILED:`, err);
    process.exit(1);
  });
}
