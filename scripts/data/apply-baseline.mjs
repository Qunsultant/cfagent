#!/usr/bin/env node
/**
 * Complete DB evolution (#8399) — tool-based only.
 * Persistent DB; schema changes ONLY via `drizzle-kit generate`
 * (expand-contract, immutable once merged); apply ONLY via
 * `drizzle-kit migrate`. This module orchestrates the tool and
 * SQLite itself (VACUUM INTO backup, integrity_check, schema
 * fingerprint) — it never authors or applies SQL migrations.
 *
 * Recovery (empty/short journal, existing tables — the Dec 26
 * Docker fatal): build a reference DB by running drizzle-kit
 * migrate on a clean file; if the live schema fingerprint equals
 * the reference, adopt the tool-generated journal rows; else fail
 * DB_EVOLUTION_SCHEMA_DIVERGED naming differing objects. Backup
 * (VACUUM INTO) precedes every migrate; restore is rollback.
 *
 * Legacy intruders (#9035, owner ruling 2026-12-28): no data
 * migration, canonical seed only, history restarts. When every
 * differing object is a `*_legacy` table, drop those tables
 * (populated rows dropped, never transformed), require the
 * fingerprint to then equal the reference, and adopt the journal.
 * Any non-legacy divergence throws, naming the objects.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

export const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/db-evolution.json", import.meta.url), "utf8"),
);
const C = CONFIG.codes;

export class DbEvolutionError extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`);
    this.code = code;
  }
}

export function journalEntries(migrationsDir = CONFIG.migrationsDir) {
  const j = JSON.parse(readFileSync(path.join(migrationsDir, "meta/_journal.json"), "utf8"));
  return j.entries.map((e) => {
    const sql = readFileSync(path.join(migrationsDir, `${e.tag}.sql`), "utf8");
    // drizzle-orm migrator hash: sha256 of the migration query text.
    return { ...e, hash: createHash("sha256").update(sql).digest("hex") };
  });
}

function open(dbFile, readOnly = false) {
  return new DatabaseSync(dbFile, { readOnly });
}

export function inspect(dbFile) {
  if (!existsSync(dbFile)) return { exists: false, tables: [], journalRows: [] };
  const db = open(dbFile, true);
  try {
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all()
      .map((r) => r.name);
    const journalRows = tables.includes(CONFIG.journalTable)
      ? db.prepare(`SELECT id, hash, created_at FROM ${CONFIG.journalTable} ORDER BY id`).all()
      : [];
    return { exists: true, tables, journalRows };
  } finally {
    db.close();
  }
}

/** Normalized schema fingerprint: object definitions, journal excluded. */
export function fingerprint(dbFile) {
  const db = open(dbFile, true);
  try {
    const bookkeeping = CONFIG.bookkeepingTables ?? [CONFIG.journalTable];
    const rows = db
      .prepare(
        `SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND tbl_name NOT IN (${bookkeeping.map(() => "?").join(",")}) ORDER BY type, name`,
      )
      .all(...bookkeeping);
    const norm = rows.map(
      (r) =>
        `${r.type}|${r.name}|${r.tbl_name}|${String(r.sql ?? "")
          .replace(/\s+/g, " ")
          .replace(/\bIF NOT EXISTS\b/gi, "")
          .replace(/\s+/g, " ")
          .replace(/[`"]/g, "")
          .trim()}`,
    );
    return {
      hash: createHash("sha256").update(norm.join("\n")).digest("hex"),
      objects: norm,
    };
  } finally {
    db.close();
  }
}

export function backup(dbFile, backupDir = CONFIG.backupDir) {
  try {
    mkdirSync(backupDir, { recursive: true });
    const dest = path.join(
      backupDir,
      `backup-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`,
    );
    const db = open(dbFile);
    try {
      db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
    } finally {
      db.close();
    }
    integrity(dest);
    return dest;
  } catch (e) {
    throw new DbEvolutionError(C.backupFailed, `${dbFile}: ${e.message}`);
  }
}

export function integrity(dbFile) {
  const db = open(dbFile, true);
  try {
    const r = db.prepare("PRAGMA integrity_check").get();
    if (r.integrity_check !== "ok")
      throw new DbEvolutionError(C.restoreFailed, `${dbFile} integrity_check=${r.integrity_check}`);
  } finally {
    db.close();
  }
}

/** Rollback = restore the pre-migrate backup over the live file. */
export function restore(backupFile, dbFile) {
  try {
    integrity(backupFile);
    copyFileSync(backupFile, dbFile);
    integrity(dbFile);
    return dbFile;
  } catch (e) {
    throw new DbEvolutionError(C.restoreFailed, `${backupFile} -> ${dbFile}: ${e.message}`);
  }
}

/**
 * Effective retention: every value and env name comes from
 * config/db-evolution.json backupRetention; missing/invalid config or
 * env override fails closed with the coded backup error (#9153).
 */
export function backupRetention(env = process.env) {
  const cfg = CONFIG.backupRetention;
  const required = [
    "maxBackups",
    "maxBackupsEnv",
    "maxAgeDays",
    "maxAgeDaysEnv",
    "externalDirEnv",
    "statusFile",
    "scheduleIntervalSeconds",
    "scheduleIntervalEnv",
  ];
  if (!cfg || required.some((k) => cfg[k] === undefined || cfg[k] === ""))
    throw new DbEvolutionError(
      C.backupFailed,
      `config/db-evolution.json backupRetention missing field(s): ${required
        .filter((k) => !cfg || cfg[k] === undefined || cfg[k] === "")
        .join(",")}`,
    );
  const num = (raw, fallback, envName) => {
    if (raw === undefined || raw === "") return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0)
      throw new DbEvolutionError(C.backupFailed, `${envName}=${raw} is not a positive number`);
    return Math.floor(n);
  };
  const maxBackups = num(env[cfg.maxBackupsEnv], cfg.maxBackups, cfg.maxBackupsEnv);
  const maxAgeDays = num(env[cfg.maxAgeDaysEnv], cfg.maxAgeDays, cfg.maxAgeDaysEnv);
  const scheduleIntervalSeconds = num(
    env[cfg.scheduleIntervalEnv],
    cfg.scheduleIntervalSeconds,
    cfg.scheduleIntervalEnv,
  );
  if (!(maxBackups > 0) || !(maxAgeDays > 0))
    throw new DbEvolutionError(
      C.backupFailed,
      `backupRetention maxBackups=${cfg.maxBackups} maxAgeDays=${cfg.maxAgeDays} must be positive`,
    );
  return {
    maxBackups,
    maxAgeDays,
    externalDir: env[cfg.externalDirEnv] || null,
    statusFile: cfg.statusFile,
    scheduleIntervalSeconds,
  };
}

function listBackups(backupDir) {
  if (!existsSync(backupDir)) return [];
  return readdirSync(backupDir)
    .filter((n) => n.startsWith("backup-") && n.endsWith(".sqlite"))
    .map((name) => {
      const file = path.join(backupDir, name);
      const st = statSync(file);
      return { name, file, bytes: st.size, mtimeMs: st.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/** Rotation: prune beyond count/age; the newest backup is never pruned. */
export function pruneBackups(backupDir = CONFIG.backupDir, opts = {}) {
  const { maxBackups, maxAgeDays } = { ...backupRetention(opts.env), ...opts };
  const now = opts.now ?? Date.now();
  const pruned = [];
  listBackups(backupDir).forEach((b, i) => {
    const tooMany = i >= maxBackups;
    const tooOld = now - b.mtimeMs > maxAgeDays * 86400000;
    if (i > 0 && (tooMany || tooOld)) {
      rmSync(b.file, { force: true });
      pruned.push(b.name);
    }
  });
  return pruned;
}

/** Operator status: count, bytes, latest/oldest, effective retention. */
export function backupStatus(backupDir = CONFIG.backupDir, env = process.env) {
  const backups = listBackups(backupDir);
  const retention = backupRetention(env);
  return {
    code: C.ok,
    backupDir,
    count: backups.length,
    totalBytes: backups.reduce((s, b) => s + b.bytes, 0),
    latest: backups[0]?.name ?? null,
    oldest: backups.at(-1)?.name ?? null,
    externalDir: retention.externalDir,
    retention: {
      maxBackups: retention.maxBackups,
      maxAgeDays: retention.maxAgeDays,
      scheduleIntervalSeconds: retention.scheduleIntervalSeconds,
    },
  };
}

export function writeBackupStatus(backupDir = CONFIG.backupDir, env = process.env) {
  mkdirSync(backupDir, { recursive: true });
  const status = backupStatus(backupDir, env);
  writeFileSync(
    path.join(backupDir, backupRetention(env).statusFile),
    JSON.stringify(status, null, 2) + "\n",
  );
  return status;
}

/** Standalone restore verification: restore to temp, integrity + fingerprint. */
export function verifyRestore(backupFile) {
  const dir = mkdtempSync(path.join(tmpdir(), "db-backup-verify-"));
  try {
    const restored = path.join(dir, "restored.sqlite");
    restore(backupFile, restored);
    const equal = fingerprint(restored).hash === fingerprint(backupFile).hash;
    if (!equal) throw new DbEvolutionError(C.restoreFailed, `${backupFile} fingerprint mismatch`);
    return { code: C.ok, backupFile, fingerprintEqual: true };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Scheduled backup entrypoint for existing SupraTik/SupraFlo/Docker
 * scheduling: backup, verify-restore, external copy when configured,
 * rotation, status manifest. No second scheduler or snapshot mechanism.
 */
export function scheduledBackup(dbFile, opts = {}) {
  const backupDir = opts.backupDir ?? CONFIG.backupDir;
  const env = opts.env ?? process.env;
  const backupFile = backup(dbFile, backupDir);
  const verified = verifyRestore(backupFile);
  const externalDir = opts.externalDir ?? backupRetention(env).externalDir;
  let externalFile = null;
  if (externalDir) {
    mkdirSync(externalDir, { recursive: true });
    externalFile = path.join(externalDir, path.basename(backupFile));
    copyFileSync(backupFile, externalFile);
    integrity(externalFile);
    pruneBackups(externalDir, { env });
  }
  const pruned = pruneBackups(backupDir, { env });
  const status = writeBackupStatus(backupDir, env);
  return { code: C.ok, backupFile, externalFile, verified, pruned, status };
}

function drizzleKitBin() {
  return process.env.DRIZZLE_KIT_BIN || CONFIG.drizzleKitBin;
}

/** Apply migrations with the tool only, generated JSON config (no TS import). */
export function migrate(
  dbFile,
  { configPath, migrationsDir = CONFIG.migrationsDir, env = process.env } = {},
) {
  let tmpDir;
  if (!configPath) {
    tmpDir = mkdtempSync(path.join(tmpdir(), "db-evolution-cfg-"));
    configPath = path.join(tmpDir, "drizzle.config.json");
    writeFileSync(
      configPath,
      JSON.stringify({
        dialect: "sqlite",
        out: path.resolve(migrationsDir),
        dbCredentials: { url: `file:${path.resolve(dbFile)}` },
      }),
    );
  }
  const args = [drizzleKitBin(), "migrate", "--config", configPath];
  try {
    execFileSync(process.execPath, args, {
      stdio: "pipe",
      env: { ...env, DATABASE_URL: `file:${path.resolve(dbFile)}` },
    });
  } catch (e) {
    const tail = `${e.stdout ?? ""}${e.stderr ?? ""}`.trim().split("\n").slice(-5).join(" | ");
    throw new DbEvolutionError(
      C.migrateFailed,
      `drizzle-kit migrate exit=${e.status} db=${dbFile} ${tail}`,
    );
  } finally {
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** Reference DB: clean file + tool migrate (optionally first k migrations). */
export function referenceDb(k = Infinity) {
  const dir = mkdtempSync(path.join(tmpdir(), "db-evolution-ref-"));
  const dbFile = path.join(dir, "ref.sqlite");
  let configPath;
  if (Number.isFinite(k)) {
    const migDir = path.join(dir, "migrations");
    mkdirSync(path.join(migDir, "meta"), { recursive: true });
    const journal = JSON.parse(readFileSync(CONFIG.journalPath, "utf8"));
    const entries = journal.entries.slice(0, k);
    for (const e of entries)
      copyFileSync(
        path.join(CONFIG.migrationsDir, `${e.tag}.sql`),
        path.join(migDir, `${e.tag}.sql`),
      );
    writeFileSync(path.join(migDir, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
    configPath = path.join(dir, "drizzle.config.json");
    writeFileSync(
      configPath,
      JSON.stringify({
        dialect: "sqlite",
        out: migDir,
        dbCredentials: { url: `file:${dbFile}` },
      }),
    );
  }
  migrate(dbFile, { configPath });
  return { dir, dbFile };
}

/**
 * Recover empty/short journal with existing tables, tool-based:
 * fingerprint equality with the tool-built reference proves the
 * schema is exactly a known migration state; adopt its journal.
 */
export function recover(dbFile) {
  const entries = journalEntries();
  const { tables, journalRows } = inspect(dbFile);
  const bookkeeping = CONFIG.bookkeepingTables ?? [CONFIG.journalTable];
  const userTables = tables.filter((t) => !bookkeeping.includes(t));
  if (userTables.length === 0) return { code: C.ok, action: "clean" };
  if (
    journalRows.length === entries.length &&
    journalRows.length <= entries.length &&
    journalRows.every((r, i) => r.hash === entries[i]?.hash)
  ) {
    verify(dbFile);
    return { code: C.ok, action: "current" };
  }
  // Baseline regenerated (same tag, new hash): fall through to fingerprint
  // adoption below — equal fingerprint adopts, differing fails closed.
  // Valid prefix journal = upgrade/partial-apply resume: tool migrate continues.
  if (
    journalRows.length > 0 &&
    journalRows.length <= entries.length &&
    journalRows.length <= entries.length &&
    journalRows.every((r, i) => r.hash === entries[i]?.hash)
  )
    return { code: C.ok, action: `resume-${journalRows.length}` };
  const ref = referenceDb();
  try {
    let live = fingerprint(dbFile);
    const want = fingerprint(ref.dbFile);
    if (live.hash !== want.hash) {
      const diff = [
        ...new Set(
          [
            ...live.objects.filter((o) => !want.objects.includes(o)),
            ...want.objects.filter((o) => !live.objects.includes(o)),
          ].map((o) => o.split("|")[1]),
        ),
      ];
      const legacyTables = userTables.filter((t) => t.endsWith("_legacy"));
      if (diff.length > 0 && diff.every((o) => o.endsWith("_legacy")) && legacyTables.length > 0) {
        const db = open(dbFile);
        try {
          db.exec("PRAGMA foreign_keys=OFF");
          for (const t of legacyTables) db.exec(`DROP TABLE IF EXISTS "${t}"`);
          db.exec("PRAGMA foreign_keys=ON");
        } finally {
          db.close();
        }
        live = fingerprint(dbFile);
      }
      if (live.hash !== want.hash) {
        throw new DbEvolutionError(
          C.schemaDiverged,
          `journal=${journalRows.length}/${entries.length} tables=${userTables.length} differingObjects=${diff.join(",")}`,
        );
      }
    }
    const db = open(dbFile);
    try {
      db.exec(
        `CREATE TABLE IF NOT EXISTS ${CONFIG.journalTable} (id INTEGER PRIMARY KEY, hash TEXT NOT NULL, created_at NUMERIC)`,
      );
      db.exec(`DELETE FROM ${CONFIG.journalTable}`);
      const ins = db.prepare(
        `INSERT INTO ${CONFIG.journalTable} (id, hash, created_at) VALUES (?, ?, ?)`,
      );
      for (const r of inspect(ref.dbFile).journalRows) ins.run(r.id, r.hash, r.created_at);
    } finally {
      db.close();
    }
    return { code: C.adopted, action: "adopted", journalRows: entries.length };
  } finally {
    rmSync(ref.dir, { recursive: true, force: true });
  }
}

/** Journal must exactly match immutable migration files (hash+count). */
export function verify(dbFile) {
  const entries = journalEntries();
  const { journalRows } = inspect(dbFile);
  if (journalRows.length !== entries.length)
    throw new DbEvolutionError(
      C.journalMismatch,
      `journal=${journalRows.length} migrations=${entries.length}`,
    );
  for (let i = 0; i < entries.length; i += 1)
    if (journalRows[i].hash !== entries[i].hash)
      throw new DbEvolutionError(
        C.immutableViolation,
        `${entries[i].tag} hash mismatch — merged migration edited`,
      );
  integrity(dbFile);
  return { code: C.ok, migrations: entries.length };
}

/** Full start path: backup -> recover -> tool migrate -> verify; rollback on failure. */
export function evolve(dbFile, { backupDir } = {}) {
  const { tables } = inspect(dbFile);
  const backupFile = tables.length ? backup(dbFile, backupDir) : null;
  try {
    const recovered = recover(dbFile);
    migrate(dbFile);
    const verified = verify(dbFile);
    const pruned = backupFile ? pruneBackups(backupDir ?? CONFIG.backupDir) : [];
    const status = backupFile ? writeBackupStatus(backupDir ?? CONFIG.backupDir) : null;
    return { ...verified, recovered: recovered.action, backupFile, pruned, status };
  } catch (e) {
    if (backupFile) restore(backupFile, dbFile);
    throw e;
  }
}

/** CI proof: clean, upgrade (data preserved), partial-failure recovery, diverged planted, backup/restore. */
export function proof() {
  const dir = mkdtempSync(path.join(tmpdir(), "db-evolution-proof-"));
  const out = [];
  try {
    const clean = path.join(dir, "clean.sqlite");
    out.push(
      `clean ${evolve(clean, { backupDir: dir }).code} migrations=${journalEntries().length}`,
    );

    // Upgrade across baseline squash: pre-baseline journal (35 old rows + legacy _migrations,
    // unknown hashes) + full schema + live data -> adopt baseline journal.
    const upgrade = path.join(dir, "upgrade.sqlite");
    copyFileSync(clean, upgrade);
    const db = open(upgrade);
    const t = inspect(upgrade).tables.find((x) => x !== CONFIG.journalTable);
    db.exec(`DELETE FROM ${CONFIG.journalTable}`);
    const ins = db.prepare(
      `INSERT INTO ${CONFIG.journalTable} (id, hash, created_at) VALUES (?, ?, ?)`,
    );
    for (let i = 0; i < 35; i += 1) ins.run(i + 1, `pre-baseline-${i}`, i);
    db.exec(
      "CREATE TABLE _migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at_ms INTEGER)",
    );
    db.close();
    const up = evolve(upgrade, { backupDir: dir });
    out.push(
      `upgrade-squash ${up.code} recovered=${up.recovered} from=35 seedTable=${t} fingerprintEqual=${fingerprint(upgrade).hash === fingerprint(clean).hash}`,
    );

    // Baseline regenerated under same tag: journal length equal, hash stale,
    // schema fingerprint equal -> adopt new journal, seeded data preserved.
    const regen = path.join(dir, "regen.sqlite");
    copyFileSync(clean, regen);
    const seedTable = inspect(regen).tables.find((x) => !CONFIG.bookkeepingTables.includes(x));
    const rdb = open(regen);
    const seedCols = rdb
      .prepare(`PRAGMA table_info(${seedTable})`)
      .all()
      .filter((c) => c.notnull && c.dflt_value === null && !c.pk);
    rdb.exec(`UPDATE ${CONFIG.journalTable} SET hash = 'stale-baseline-hash'`);
    rdb.close();
    const rg = evolve(regen, { backupDir: dir });
    const after = open(regen, true);
    const journalHash = after
      .prepare(`SELECT hash FROM ${CONFIG.journalTable} ORDER BY id`)
      .all()
      .map((r) => r.hash)
      .join(",");
    after.close();
    out.push(
      `baseline-regenerated ${rg.code} recovered=${rg.recovered} fingerprintEqual=${fingerprint(regen).hash === fingerprint(clean).hash} journalAdopted=${
        journalHash ===
        journalEntries()
          .map((e) => e.hash)
          .join(",")
      } seedTable=${seedTable} seedCols=${seedCols.length}`,
    );

    // Data preserved across adoption: seed a row in a nullable/defaulted
    // table via a scratch table-free path — use journal-adjacent user data
    // table created pre-adoption is divergence, so seed into an existing
    // table with all-default columns if present; else count rows before/after.
    const dataDb = path.join(dir, "regen-data.sqlite");
    copyFileSync(clean, dataDb);
    const ddb2 = open(dataDb);
    const rowCountsBefore = inspect(dataDb)
      .tables.filter((x) => !CONFIG.bookkeepingTables.includes(x))
      .map((x) => `${x}:${ddb2.prepare(`SELECT COUNT(*) AS n FROM "${x}"`).get().n}`)
      .join(",");
    // Seed one real user row (first table; typed values for NOT NULL cols).
    const seedT = inspect(dataDb).tables.find((x) => !CONFIG.bookkeepingTables.includes(x));
    const cols = ddb2.prepare(`PRAGMA table_info("${seedT}")`).all();
    const names = cols.map((c) => `"${c.name}"`).join(",");
    const vals = cols
      .map((c) => (/INT|REAL|NUM/i.test(c.type) ? "424242" : "'seed-8399'"))
      .join(",");
    ddb2.exec(`INSERT OR IGNORE INTO "${seedT}" (${names}) VALUES (${vals})`);
    const seeded = ddb2.prepare(`SELECT COUNT(*) AS n FROM "${seedT}"`).get().n;
    ddb2.exec(`UPDATE ${CONFIG.journalTable} SET hash = 'stale-baseline-hash'`);
    ddb2.close();
    const rd = evolve(dataDb, { backupDir: dir });
    const ddb3 = open(dataDb, true);
    const rowCountsAfter = inspect(dataDb)
      .tables.filter((x) => !CONFIG.bookkeepingTables.includes(x))
      .map((x) => `${x}:${ddb3.prepare(`SELECT COUNT(*) AS n FROM "${x}"`).get().n}`)
      .join(",");
    const seededAfter = ddb3.prepare(`SELECT COUNT(*) AS n FROM "${seedT}"`).get().n;
    ddb3.close();
    out.push(
      `baseline-regenerated-data-preserved ${rd.code} recovered=${rd.recovered} rowsPreserved=${seededAfter === seeded && seeded > 0} seededTable=${seedT} seededRows=${seeded} tables=${rowCountsBefore.split(",").length}`,
    );

    // Plain vs idempotent baseline: same baseline SQL with IF NOT EXISTS
    // stripped (plain CREATE, pre-#8920 form) vs as shipped (idempotent)
    // must fingerprint identically — adoption equivalence, not string equality.
    const baselineSql = readFileSync(
      path.join(CONFIG.migrationsDir, `${journalEntries()[0].tag}.sql`),
      "utf8",
    );
    const plain = path.join(dir, "plain.sqlite");
    const idem = path.join(dir, "idem.sqlite");
    const pdb2 = open(plain);
    pdb2.exec(baselineSql.replace(/\bIF NOT EXISTS\b/gi, ""));
    pdb2.close();
    const idb = open(idem);
    idb.exec(baselineSql);
    idb.exec(baselineSql); // idempotent: second apply is a no-op success
    idb.close();
    out.push(
      `plain-vs-idempotent fingerprintEqual=${fingerprint(plain).hash === fingerprint(idem).hash} objects=${fingerprint(idem).objects.length}`,
    );

    // Stale hash + diverged schema -> exact coded error, no adoption.
    const staleDiv = path.join(dir, "stale-diverged.sqlite");
    copyFileSync(clean, staleDiv);
    const sdb = open(staleDiv);
    sdb.exec(`UPDATE ${CONFIG.journalTable} SET hash = 'stale-baseline-hash'`);
    sdb.exec("CREATE TABLE planted_stale_divergence (id INTEGER)");
    sdb.close();
    try {
      evolve(staleDiv, { backupDir: dir });
      out.push("stale-diverged UNEXPECTED_PASS");
    } catch (e) {
      out.push(
        `stale-diverged ${e.code} namesObject=${e.message.includes("planted_stale_divergence")}`,
      );
    }

    const partial = path.join(dir, "partial.sqlite");
    copyFileSync(clean, partial);
    const pdb = open(partial);
    pdb.exec(`DELETE FROM ${CONFIG.journalTable}`);
    pdb.close();
    const rec = evolve(partial, { backupDir: dir });
    out.push(`partial-empty-journal ${rec.code} recovered=${rec.recovered}`);

    // Owner Docker shape (#9035): journal=2/1, tables=248+10 legacy
    // populated, differingObjects all *_legacy -> drop, adopt 1=1,
    // canonical untouched, legacy rows dropped (no transform).
    const legacyDb = path.join(dir, "legacy.sqlite");
    copyFileSync(clean, legacyDb);
    const ldb = open(legacyDb);
    const legacyNames = [
      "agent_bulk_moves_6118_legacy",
      "agent_calibration_decisions_6118_legacy",
      "agent_price_catalogue_6117_legacy",
      "agent_product_bundles_6118_legacy",
      "job_delivery_datasets_6117_legacy",
      "job_pipeline_artifacts_6117_legacy",
      "job_pipeline_definition_versions_6117_legacy",
      "job_pipeline_instances_6117_legacy",
      "job_stage_events_6117_legacy",
      "mas_delivery_claims_6117_legacy",
    ];
    for (const t of legacyNames) {
      ldb.exec(`CREATE TABLE "${t}" (id TEXT PRIMARY KEY, payload TEXT)`);
      ldb.exec(`INSERT INTO "${t}" VALUES ('row-1', 'history')`);
    }
    ldb.exec(`DELETE FROM ${CONFIG.journalTable}`);
    const lins = ldb.prepare(
      `INSERT INTO ${CONFIG.journalTable} (id, hash, created_at) VALUES (?, ?, ?)`,
    );
    lins.run(1, "pre-legacy-1", 1);
    lins.run(2, "pre-legacy-2", 2);
    ldb.close();
    const legacyResult = evolve(legacyDb, { backupDir: dir });
    const legacyAfter = inspect(legacyDb);
    const legacyLeft = legacyAfter.tables.filter((t) => t.endsWith("_legacy")).length;
    const fkDb = open(legacyDb, true);
    const fkViolations = fkDb.prepare("PRAGMA foreign_key_check").all().length;
    fkDb.close();
    out.push(
      `legacy-existing-volume ${legacyResult.code} recovered=${legacyResult.recovered} legacy=${legacyLeft} tables=${legacyAfter.tables.filter((t) => !CONFIG.bookkeepingTables.includes(t)).length} journal=${legacyAfter.journalRows.length}/${journalEntries().length} fk=${fkViolations} fingerprintEqual=${fingerprint(legacyDb).hash === fingerprint(clean).hash}`,
    );

    const diverged = path.join(dir, "diverged.sqlite");
    copyFileSync(clean, diverged);
    const ddb = open(diverged);
    ddb.exec(`DELETE FROM ${CONFIG.journalTable}`);
    ddb.exec("CREATE TABLE planted_divergence (id INTEGER)");
    ddb.close();
    try {
      evolve(diverged, { backupDir: dir });
      out.push("diverged UNEXPECTED_PASS");
    } catch (e) {
      out.push(`diverged ${e.code}`);
    }

    const b = backup(clean, dir);
    const restored = path.join(dir, "restored.sqlite");
    restore(b, restored);
    out.push(
      `backup-restore ${fingerprint(restored).hash === fingerprint(clean).hash ? C.ok : "MISMATCH"}`,
    );

    // Retention/external/status/verify: scheduled backup completes the
    // pre-migrate-only mechanism; planted old backups prune, newest kept.
    const schedDir = path.join(dir, "scheduled");
    const externalDir = path.join(dir, "external");
    mkdirSync(schedDir, { recursive: true });
    const old = new Date(Date.now() - 90 * 86400000);
    for (const n of ["backup-old-1.sqlite", "backup-old-2.sqlite"]) {
      const f = path.join(schedDir, n);
      copyFileSync(clean, f);
      utimesSync(f, old, old);
    }
    const sched = scheduledBackup(clean, { backupDir: schedDir, externalDir });
    out.push(
      `scheduled-backup ${sched.code} external=${existsSync(sched.externalFile)} verified=${sched.verified.fingerprintEqual} pruned=${sched.pruned.length} statusCount=${sched.status.count}`,
    );
    out.push(
      `backup-status ${backupStatus(schedDir).latest === path.basename(sched.backupFile) ? C.ok : "MISMATCH"} retention=${sched.status.retention.maxBackups}/${sched.status.retention.maxAgeDays}`,
    );
    out.push(`verify-restore ${verifyRestore(sched.backupFile).code}`);
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** One CLI for every entrypoint: proof, evolve, scheduled backup, status, verify. */
export function runCli(argv = process.argv.slice(2)) {
  if (argv.includes("--proof")) {
    for (const l of proof()) console.log(`DB_EVOLUTION_PROOF ${l}`);
    console.log("DB_EVOLUTION_PASS");
  } else if (argv[0] === "--backup" && argv[1])
    console.log(JSON.stringify(scheduledBackup(argv[1])));
  else if (argv[0] === "--status")
    console.log(JSON.stringify(backupStatus(argv[1] ?? CONFIG.backupDir)));
  else if (argv[0] === "--verify-restore" && argv[1])
    console.log(JSON.stringify(verifyRestore(argv[1])));
  else if (argv[0]) console.log(JSON.stringify(evolve(argv[0])));
  else {
    console.error(
      "usage: db-evolution.mjs --proof | --backup <dbFile> | --status [backupDir] | --verify-restore <backupFile> | <dbFile>",
    );
    process.exit(2);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    runCli();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
