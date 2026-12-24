/**
 * scripts/docker-entrypoint.mjs (#7443)
 *
 * Pure-Node container entrypoint (immune to Windows CRLF issues) that boots the
 * full SupraHub platform inside one local Miniflare (`wrangler dev`) container:
 *   1. Reads externalized defaults from `src/config/environment.config.json` (`defaults.containerDev`).
 *   2. Startup gate (#7654/#7857): migration (DDL-only) -> seeding
 *      (empty->insert, via the Worker's readiness gate) -> serve.
 *      Applies local D1 migrations, starts Miniflare, then polls
 *      the READINESS path (liveness /api/v2/health is ungated)
 *      with AbortSignal.timeout + externalized backoff. A gate
 *      failure is logged by name and polling continues — the
 *      container NEVER SIGTERMs wrangler or exits on gate
 *      failure (that masked the root error behind restarts;
 *      #7857 evidence: container up unhealthy, restarts=0,
 *      instance wedged by the unbounded health gate).
 *   3. Bridges `.dev.vars` / Compose env variables into `--env-file` for `wrangler dev`.
 *   4. Launches `wrangler dev --ip <host> --port <port> --persist-to <path> --test-scheduled`.
 *   5. Boot trigger (#8077): polls liveness read-only, then one
 *      token POST fires startup migration+seeding once; health
 *      only reads recorded state. Cron tick stays commented out.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

export const DEFAULT_CONFIG_PATH = "src/config/environment.config.json";
export const DRIZZLE_KIT_BIN = "node_modules/drizzle-kit/bin.cjs";

/** Resolve the installed Wrangler JS entrypoint without spawning shell wrappers. */
export function getWranglerBin() {
  return path.join(path.dirname(require.resolve("wrangler/package.json")), "bin/wrangler.js");
}

function parseBooleanFlag(value, fallback) {
  if (typeof value !== "string" || value.trim().length === 0) return fallback;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function parsePositiveInt(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback;
}

/** Load and validate `defaults.containerDev` from environment config, applying env overrides. */
export function loadContainerDevConfig(configPath = DEFAULT_CONFIG_PATH, env = process.env) {
  const raw = JSON.parse(readFileSync(configPath, "utf8"));
  const block = raw?.defaults?.containerDev;
  if (!block || typeof block.host !== "string" || typeof block.persistPath !== "string") {
    throw new Error(`Invalid or missing defaults.containerDev in ${configPath}`);
  }

  return {
    workerEntry: env.WRANGLER_WORKER_ENTRY?.trim() || block.workerEntry,
    wranglerConfig: env.WRANGLER_CONFIG?.trim() || block.wranglerConfig || "wrangler.jsonc",
    compatibilityDate: env.WRANGLER_COMPATIBILITY_DATE?.trim() || block.compatibilityDate,
    host: env.HOST?.trim() || block.host,
    port: parsePositiveInt(env.PORT, block.port),
    persistPath: env.WRANGLER_PERSIST_PATH?.trim() || block.persistPath,
    devVarsTemplatePath: block.devVarsTemplatePath,
    healthcheckPath: block.healthcheckPath,
    startupGate: loadStartupGateConfig(raw, env),
    scheduledPath: block.scheduledPath,
    migrateOnStart: env.SKIP_DB_MIGRATE
      ? !parseBooleanFlag(env.SKIP_DB_MIGRATE, false)
      : block.migrateOnStart !== false,
    localOnlyWithoutToken: env.WRANGLER_ALLOW_REMOTE
      ? !parseBooleanFlag(env.WRANGLER_ALLOW_REMOTE, false)
      : block.localOnlyWithoutToken !== false,
    cronEnabled: parseBooleanFlag(env.CONTAINER_CRON_ENABLED, block.cronEnabled !== false),
    cronStartupDelayMs: parsePositiveInt(env.CONTAINER_CRON_STARTUP_DELAY_MS, block.cronStartupDelayMs),
    cronIntervalSeconds: parsePositiveInt(env.CONTAINER_CRON_INTERVAL_SECONDS, block.cronIntervalSeconds),
    cronExpressions: Array.isArray(block.cronExpressions) ? block.cronExpressions : [],
    passthroughEnvKeys: Array.isArray(block.passthroughEnvKeys) ? block.passthroughEnvKeys : [],
    passthroughEnvPrefixes: Array.isArray(block.passthroughEnvPrefixes)
      ? block.passthroughEnvPrefixes
      : [],
  };
}

/** Load `defaults.startupGate` (one definition, also read by the TS gate), env overrides. */
export function loadStartupGateConfig(raw, env = process.env) {
  const block = raw?.defaults?.startupGate;
  if (!block || typeof block.readinessPath !== "string") {
    throw new Error("Invalid or missing defaults.startupGate in environment config");
  }
  const timeoutMs = parsePositiveInt(env.STARTUP_GATE_TIMEOUT_MS, block.timeoutMs);
  const pollFetchTimeoutMarginMs = parsePositiveInt(env.STARTUP_GATE_POLL_FETCH_TIMEOUT_MARGIN_MS, block.pollFetchTimeoutMarginMs);
  return {
    livenessPath: block.livenessPath,
    readinessPath: block.readinessPath,
    startupJobsPath: block.startupJobsPath,
    timeoutMs,
    // #7882 invariant: poll must outlive the gate it waits on.
    pollFetchTimeoutMs: Math.max(
      parsePositiveInt(env.STARTUP_GATE_POLL_FETCH_TIMEOUT_MS, block.pollFetchTimeoutMs),
      timeoutMs + pollFetchTimeoutMarginMs,
    ),
    pollFetchTimeoutMarginMs,
    pollInitialDelayMs: parsePositiveInt(env.STARTUP_GATE_POLL_INITIAL_DELAY_MS, block.pollInitialDelayMs),
    pollMaxDelayMs: parsePositiveInt(env.STARTUP_GATE_POLL_MAX_DELAY_MS, block.pollMaxDelayMs),
    pollBackoffMultiplier: parsePositiveInt(env.STARTUP_GATE_POLL_BACKOFF_MULTIPLIER, block.pollBackoffMultiplier),
    cronFetchTimeoutMs: parsePositiveInt(env.STARTUP_GATE_CRON_FETCH_TIMEOUT_MS, block.cronFetchTimeoutMs),
    bootTriggerEnabled: parseBooleanFlag(env.STARTUP_GATE_BOOT_TRIGGER_ENABLED, block.bootTriggerEnabled !== false),
    bootTriggerMaxAttempts: parsePositiveInt(env.STARTUP_GATE_BOOT_TRIGGER_MAX_ATTEMPTS, block.bootTriggerMaxAttempts),
  };
}


/** Parse declared variable names from the master env template (`.env.master.example`) without failing if absent. */
export function parseEnvTemplateKeys(templatePath) {
  if (!templatePath || !existsSync(templatePath)) return [];
  const keys = [];
  for (const line of readFileSync(templatePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx > 0) {
      keys.push(trimmed.slice(0, eqIdx).trim());
    }
  }
  return keys;
}

/** Write a temporary dotenv file for any allowlisted keys present in process env. */
export function writeRuntimeEnvFile(cfg, env = process.env) {
  const allowedKeys = new Set([
    ...parseEnvTemplateKeys(cfg.devVarsTemplatePath),
    ...(cfg.passthroughEnvKeys ?? []),
  ]);
  const prefixes = cfg.passthroughEnvPrefixes ?? [];
  for (const key of Object.keys(env)) {
    if (prefixes.some((prefix) => prefix && key.startsWith(prefix))) {
      allowedKeys.add(key);
    }
  }
  const lines = [];
  for (const key of allowedKeys) {
    const val = env[key];
    if (typeof val === "string" && val.length > 0) {
      const escaped = val.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
      lines.push(`${key}="${escaped}"`);
    }
  }
  if (lines.length === 0) return null;

  const dir = mkdtempSync(path.join(tmpdir(), "suprahub-wrangler-env-"));
  const filePath = path.join(dir, ".dev.vars");
  writeFileSync(filePath, `${lines.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(filePath, 0o600);
  } catch {
    // Windows NTFS ignores POSIX mode bits cleanly.
  }
  return { dir, filePath };
}

/** Build arguments for `drizzle-kit migrate` (vendor-agnostic; target via DATABASE_URL). */
export function buildMigrateArgs(cfg) {
  return [DRIZZLE_KIT_BIN, "migrate"];
}


export const MIGRATIONS_DIR = "src/data/migrations";

/**
 * Legacy DB adoption (#8399): volumes created before Drizzle Kit (#8392)
 * carry tables + legacy `d1_migrations` markers but no
 * `__drizzle_migrations`, so `drizzle-kit migrate` replays 0000 onto
 * existing tables and exits 1 with no error text. One-time adapter:
 * reconcile missing CREATE TABLE/INDEX + ADD COLUMN objects from the
 * legacy-stamped migrations (markers can outlive tables, #8377), stamp
 * Drizzle's marker table with the real sha256 + journal timestamps, and
 * let drizzle-kit apply only what is genuinely unapplied. Fresh and
 * already-adopted databases are untouched. No planner: drizzle-kit
 * remains the one apply path.
 */
export async function adoptLegacyMigrations(dbFile, migrationsDir = MIGRATIONS_DIR, createClientFn = null) {
  const createClient = createClientFn ?? (await import("@libsql/client")).createClient;
  const client = createClient({ url: `file:${path.resolve(dbFile)}` });
  try {
    const tables = new Set(
      (await client.execute("SELECT name FROM sqlite_master WHERE type='table'")).rows.map((r) => String(r.name)),
    );
    if (tables.has("__drizzle_migrations")) {
      const n = Number((await client.execute("SELECT count(*) AS n FROM __drizzle_migrations")).rows[0].n);
      if (n > 0) return { adopted: [], reconciled: 0, reason: "already-adopted" };
    }
    const userTables = [...tables].filter(
      (t) => !t.startsWith("sqlite_") && !t.startsWith("_cf_") && t !== "d1_migrations" && t !== "__drizzle_migrations",
    );
    if (userTables.length === 0) return { adopted: [], reconciled: 0, reason: "fresh" };

    const journal = JSON.parse(readFileSync(path.join(migrationsDir, "meta/_journal.json"), "utf8"));
    const entries = journal.entries;
    let legacy = [];
    if (tables.has("d1_migrations")) {
      legacy = (await client.execute("SELECT name FROM d1_migrations")).rows.map((r) =>
        String(r.name).replace(/\.sql$/, ""),
      );
    }
    // Stamp every journal entry and reconcile schema objects from all of
    // them: journal `when` values are not monotonic (0009 < 0008), so a
    // prefix stamp would make drizzle-kit skip an unapplied migration
    // forever. Reconcile makes the stamped schema state true; data-only
    // chunks (INSERT/UPDATE/DROP rebuilds) are not replayed — seeds run
    // via the SupraFlo seeding job, not migrations.
    const stamp = entries;

    let reconciled = 0;
    for (const entry of stamp) {
      const sql = readFileSync(path.join(migrationsDir, `${entry.tag}.sql`), "utf8");
      for (const chunk of sql.split("--> statement-breakpoint")) {
        const stmt = chunk.replace(/--[^\n]*/g, "").trim().replace(/;$/, "");
        if (!stmt) continue;
        try {
          if (/^CREATE TABLE\s/i.test(stmt)) {
            const name = stmt.match(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?[`"]([^`"]+)[`"]/i)?.[1];
            await client.execute(stmt.replace(/^CREATE TABLE\s+(?!IF NOT EXISTS)/i, "CREATE TABLE IF NOT EXISTS "));
            if (name && !tables.has(name)) { tables.add(name); reconciled += 1; }
          } else if (/^CREATE (UNIQUE )?INDEX\s/i.test(stmt)) {
            await client.execute(stmt.replace(/^(CREATE (?:UNIQUE )?INDEX)\s+(?!IF NOT EXISTS)/i, "$1 IF NOT EXISTS "));
          } else {
            const alter = stmt.match(/^ALTER TABLE\s+[`"]([^`"]+)[`"]\s+ADD\s+(?:COLUMN\s+)?[`"]([^`"]+)[`"]/i);
            if (alter) {
              const cols = (await client.execute(`PRAGMA table_info(\`${alter[1]}\`)`)).rows.map((r) => String(r.name));
              if (cols.length > 0 && !cols.includes(alter[2])) {
                await client.execute(stmt);
                reconciled += 1;
              }
            }
          }
        } catch (err) {
          throw new Error(
            `Legacy adoption failed reconciling ${entry.tag}: ${err instanceof Error ? err.message : String(err)} :: ${stmt.slice(0, 160)}`,
          );
        }
      }
    }

    await client.execute(
      'CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)',
    );
    for (const entry of stamp) {
      const sql = readFileSync(path.join(migrationsDir, `${entry.tag}.sql`), "utf8");
      const hash = createHash("sha256").update(sql).digest("hex");
      await client.execute({
        sql: "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
        args: [hash, entry.when],
      });
    }
    return { adopted: stamp.map((e) => e.tag), reconciled, legacy, reason: "legacy-adopted" };
  } finally {
    client.close?.();
  }
}

/** Run drizzle-kit migrate, surfacing state drizzle-kit itself swallows (#8399). */
export function runDrizzleMigrate(cfg, dbFile, env = process.env, exec = execFileSync) {
  try {
    exec(process.execPath, buildMigrateArgs(cfg), {
      stdio: "inherit",
      env: { ...env, DATABASE_URL: `file:${path.resolve(dbFile)}` },
    });
  } catch (err) {
    const status = err && typeof err === "object" && "status" in err ? err.status : "unknown";
    console.error(
      `[docker-entrypoint] drizzle-kit migrate failed (exit ${status}) db=${path.resolve(dbFile)} ` +
        `migrations=${MIGRATIONS_DIR} — drizzle-kit prints no SQL error; check __drizzle_migrations vs journal (#8399)`,
    );
    throw new Error(`drizzle-kit migrate failed (exit ${status}) for ${path.resolve(dbFile)}`);
  }
}

/** Locate the Miniflare D1 SQLite file under the persist path, or null. */
export function findLocalDbFile(persistPath) {
  const dir = path.join(persistPath, "v3", "d1", "miniflare-D1DatabaseObject");
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
  return files.length === 1 ? path.join(dir, files[0]) : null;
}

/** Build arguments for `wrangler dev` inside the single Miniflare container. */
export function buildWranglerDevArgs(cfg, runtimeEnvFilePath = null, env = process.env) {
  const args = [
    getWranglerBin(),
    "dev",
    ...(cfg.workerEntry ? [cfg.workerEntry] : []),
    "--config", cfg.wranglerConfig ?? "wrangler.jsonc",
    "--ip",
    cfg.host,
    "--port",
    String(cfg.port),
    "--persist-to",
    cfg.persistPath,
    ...(cfg.compatibilityDate ? ["--compatibility-date", cfg.compatibilityDate] : []),
    "--test-scheduled",
    "--show-interactive-dev-session=false",
  ];
  if (cfg.localOnlyWithoutToken && !env.CLOUDFLARE_API_TOKEN) {
    args.push("--local");
  }
  if (runtimeEnvFilePath) {
    args.push("--env-file", runtimeEnvFilePath);
  }
  return args;
}

/** Parse STARTUP_JOBS_TOKEN from .dev.vars content, or "". */
export function parseDevVarsStartupToken(content) {
  for (const line of String(content ?? "").split(/\r?\n/)) {
    const match = line.match(/^\s*STARTUP_JOBS_TOKEN\s*=\s*(.+?)\s*$/);
    if (match) return match[1].replace(/^["']|["']$/g, "");
  }
  return "";
}

/**
 * Boot-trigger token (#8077): configured env/.dev.vars token wins;
 * absent, an ephemeral per-boot token is generated and injected
 * into the worker env file so only this entrypoint can trigger.
 */
export function bootTriggerTokenFor(env = process.env, devVarsContent = "", generate = () => randomBytes(32).toString("hex")) {
  const configured = typeof env.STARTUP_JOBS_TOKEN === "string" ? env.STARTUP_JOBS_TOKEN.trim() : "";
  if (configured) return { token: configured, ephemeral: false };
  const fromFile = parseDevVarsStartupToken(devVarsContent);
  if (fromFile) return { token: fromFile, ephemeral: false };
  return { token: generate(), ephemeral: true };
}

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Boot trigger (#8077): poll liveness (read-only, never triggers
 * jobs) until the worker answers, then ONE token POST to the
 * startup-jobs path. Worker single-flight makes run count 1.
 * Failure is named and returned, never thrown/killed: container
 * stays up, readiness reports the recorded state.
 */
export async function triggerStartupJobsAtBoot(cfg, token, deps = {}) {
  const gate = cfg.startupGate;
  if (!gate.bootTriggerEnabled) {
    return { ok: false, code: "STARTUP_BOOT_TRIGGER_DISABLED", attempts: 0, posts: 0 };
  }
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? sleepMs;
  const log = deps.log ?? console.log;
  const warn = deps.warn ?? console.warn;
  const base = `http://127.0.0.1:${cfg.port}`;
  let live = false;
  let attempts = 0;
  for (let i = 1; i <= gate.bootTriggerMaxAttempts; i += 1) {
    attempts = i;
    try {
      const res = await fetchImpl(`${base}${gate.livenessPath}`, {
        signal: AbortSignal.timeout(gate.cronFetchTimeoutMs),
      });
      if (res.ok) { live = true; break; }
    } catch { /* worker not up yet; backoff and retry */ }
    if (i < gate.bootTriggerMaxAttempts) {
      await sleep(Math.min(
        gate.pollInitialDelayMs * gate.pollBackoffMultiplier ** (i - 1),
        gate.pollMaxDelayMs,
      ));
    }
  }
  if (!live) {
    const code = "STARTUP_BOOT_TRIGGER_LIVENESS_TIMEOUT";
    warn(`[docker-entrypoint] ${code}: liveness ${gate.livenessPath} not ok after ${attempts} attempts; startup jobs not triggered, readiness will report pending`);
    return { ok: false, code, attempts, posts: 0 };
  }
  try {
    const res = await fetchImpl(`${base}${gate.startupJobsPath}`, {
      method: "POST",
      headers: { "x-startup-jobs-token": token },
      signal: AbortSignal.timeout(cfg.startupGate.pollFetchTimeoutMs),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.ok !== true) {
      const code = body.code ?? body.error ?? "STARTUP_BOOT_TRIGGER_FAILED";
      warn(`[docker-entrypoint] ${code}: startup-jobs POST HTTP ${res.status} ${body.error ?? ""}`.trim());
      return { ok: false, code, attempts, posts: 1, status: res.status, state: body.state };
    }
    log(`[docker-entrypoint] startup jobs triggered at boot: state=${body.state} definitionsTotal=${body.definitionsTotal ?? "unknown"}`);
    return { ok: true, code: "STARTUP_BOOT_TRIGGER_READY", attempts, posts: 1, status: res.status, state: body.state, definitionsTotal: body.definitionsTotal };
  } catch (err) {
    const code = "STARTUP_BOOT_TRIGGER_FAILED";
    warn(`[docker-entrypoint] ${code}: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, code, attempts, posts: 1 };
  }
}

async function triggerScheduledCrons(cfg) {
  const baseUrl = `http://127.0.0.1:${cfg.port}${cfg.scheduledPath}`;
  for (const expr of cfg.cronExpressions) {
    try {
      const url = `${baseUrl}?cron=${encodeURIComponent(expr)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(cfg.startupGate.cronFetchTimeoutMs) });
      if (!res.ok) {
        console.warn(`[docker-entrypoint] Cron tick "${expr}" responded HTTP ${res.status}`);
      }
    } catch (err) {
      console.warn(
        `[docker-entrypoint] Cron tick "${expr}" deferred (${err instanceof Error ? err.message : String(err)})`,
      );
    }
  }
}

export async function runContainerEntrypoint(env = process.env) {
  const cfg = loadContainerDevConfig(DEFAULT_CONFIG_PATH, env);
  mkdirSync(path.dirname(cfg.persistPath), { recursive: true });
  mkdirSync(cfg.persistPath, { recursive: true });

  if (cfg.migrateOnStart) {
    console.log(`[docker-entrypoint] Applying migrations with Drizzle Kit to ${cfg.persistPath}...`);
    // Adapter detail only: materialize/locate the Miniflare D1 file, then
    // Drizzle Kit applies migrations to it as a plain SQLite database.
    if (!findLocalDbFile(cfg.persistPath)) {
      execFileSync(process.execPath, [getWranglerBin(), "d1", "execute", "AGENT_DB", "--local", "--persist-to", cfg.persistPath, "--config", cfg.wranglerConfig ?? "wrangler.jsonc", "--command", "SELECT 1"], { stdio: "inherit", env });
    }
    const dbFile = findLocalDbFile(cfg.persistPath);
    if (!dbFile) throw new Error(`Local database file not found under ${cfg.persistPath}`);
    const adoption = await adoptLegacyMigrations(dbFile);
    if (adoption.adopted.length > 0) {
      console.log(
        `[docker-entrypoint] Adopted legacy database: stamped ${adoption.adopted.length} migration(s), reconciled ${adoption.reconciled} object(s) (#8399)`,
      );
    }
    runDrizzleMigrate(cfg, dbFile, env);
  } else {
    console.log("[docker-entrypoint] Skipping local D1 migrations (SKIP_DB_MIGRATE set).");
  }

  const devVarsContent = existsSync(".dev.vars") ? readFileSync(".dev.vars", "utf8") : "";
  const bootToken = bootTriggerTokenFor(env, devVarsContent);
  const childEnv = { ...env, STARTUP_JOBS_TOKEN: bootToken.token };
  let runtimeEnv = null;
  if (existsSync(".dev.vars")) {
    if (bootToken.ephemeral) {
      // Preserve operator .dev.vars, add only the ephemeral token.
      const dir = mkdtempSync(path.join(tmpdir(), "suprahub-wrangler-env-"));
      const filePath = path.join(dir, ".dev.vars");
      writeFileSync(filePath, `${devVarsContent}\nSTARTUP_JOBS_TOKEN="${bootToken.token}"\n`, { encoding: "utf8", mode: 0o600 });
      runtimeEnv = { dir, filePath };
    }
  } else {
    runtimeEnv = writeRuntimeEnvFile(cfg, childEnv);
  }
  const wranglerArgs = buildWranglerDevArgs(cfg, runtimeEnv?.filePath ?? null, childEnv);
  console.log(
    `[docker-entrypoint] Starting Miniflare / wrangler dev on ${cfg.host}:${cfg.port} (persist: ${cfg.persistPath})...`,
  );

  // #7882 zero coupling + #8077 boot trigger: entrypoint polls
  // liveness (read-only) then fires ONE token POST; startup jobs
  // run once in the worker, state recorded, health reads state.
  const child = spawn(process.execPath, wranglerArgs, { stdio: "inherit", env: childEnv });
  void triggerStartupJobsAtBoot(cfg, bootToken.token);

  // TEMPORARY owner-directed 2026-12-17 (#7882): cron tick
  // commented out so nothing runs/triggers activity. Re-enable
  // by uncommenting this block + config cronExpressions.
  // let cronTimer = null;
  // let startupTimer = null;
  // if (cfg.cronEnabled && cfg.cronExpressions.length > 0 && cfg.cronIntervalSeconds > 0) {
  //   startupTimer = setTimeout(() => {
  //     void triggerScheduledCrons(cfg);
  //     cronTimer = setInterval(() => {
  //       void triggerScheduledCrons(cfg);
  //     }, cfg.cronIntervalSeconds * 1000);
  //     cronTimer.unref?.();
  //   }, cfg.cronStartupDelayMs);
  //   startupTimer.unref?.();
  // }
  let cronTimer = null;
  let startupTimer = null;
  const cleanup = () => {
    if (startupTimer) clearTimeout(startupTimer);
    if (cronTimer) clearInterval(cronTimer);
    if (runtimeEnv) {
      rmSync(runtimeEnv.dir, { recursive: true, force: true });
    }
  };

  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => {
      cleanup();
      child.kill(sig);
    });
  }

  child.on("exit", (code, signal) => {
    cleanup();
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 0);
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runContainerEntrypoint().catch((err) => {
    console.error("[docker-entrypoint] Fatal:", err);
    process.exit(1);
  });
}
