// Docker entrypoint config/migrate (#7443, #8758 slice 5): extracted from docker-entrypoint.mjs.
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
export const DEFAULT_CONFIG_PATH = "src/config/environment.config.json";
export const DRIZZLE_KIT_BIN = "node_modules/drizzle-kit/bin.cjs";

/** Resolve the installed Wrangler JS entrypoint without spawning shell wrappers. */
export function getWranglerBin() {
  return path.join(path.dirname(require.resolve("wrangler/package.json")), "bin/wrangler.js");
}

export function parseBooleanFlag(value, fallback) {
  if (typeof value !== "string" || value.trim().length === 0) return fallback;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

export function parsePositiveInt(value, fallback) {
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
    cronStartupDelayMs: parsePositiveInt(
      env.CONTAINER_CRON_STARTUP_DELAY_MS,
      block.cronStartupDelayMs,
    ),
    cronIntervalSeconds: parsePositiveInt(
      env.CONTAINER_CRON_INTERVAL_SECONDS,
      block.cronIntervalSeconds,
    ),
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
  const pollFetchTimeoutMarginMs = parsePositiveInt(
    env.STARTUP_GATE_POLL_FETCH_TIMEOUT_MARGIN_MS,
    block.pollFetchTimeoutMarginMs,
  );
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
    pollInitialDelayMs: parsePositiveInt(
      env.STARTUP_GATE_POLL_INITIAL_DELAY_MS,
      block.pollInitialDelayMs,
    ),
    pollMaxDelayMs: parsePositiveInt(env.STARTUP_GATE_POLL_MAX_DELAY_MS, block.pollMaxDelayMs),
    pollBackoffMultiplier: parsePositiveInt(
      env.STARTUP_GATE_POLL_BACKOFF_MULTIPLIER,
      block.pollBackoffMultiplier,
    ),
    cronFetchTimeoutMs: parsePositiveInt(
      env.STARTUP_GATE_CRON_FETCH_TIMEOUT_MS,
      block.cronFetchTimeoutMs,
    ),
    bootTriggerEnabled: parseBooleanFlag(
      env.STARTUP_GATE_BOOT_TRIGGER_ENABLED,
      block.bootTriggerEnabled !== false,
    ),
    bootTriggerMaxAttempts: parsePositiveInt(
      env.STARTUP_GATE_BOOT_TRIGGER_MAX_ATTEMPTS,
      block.bootTriggerMaxAttempts,
    ),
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
 * Forward-only immutable migrations (#8399 recurrence): a journal entry
 * whose SQL file is missing or comment-only makes drizzle-kit exit 1
 * with no SQL error. Fail first with an exact coded error instead.
 */
export function validateMigrationJournal(migrationsDir = MIGRATIONS_DIR) {
  const journal = JSON.parse(readFileSync(path.join(migrationsDir, "meta", "_journal.json"), "utf8"));
  for (const entry of journal.entries) {
    const file = path.join(migrationsDir, `${entry.tag}.sql`);
    if (!existsSync(file)) throw new Error(`MIGRATION_JOURNAL_MISMATCH missing ${file}`);
    const statements = readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.trim() && !line.trim().startsWith("--"));
    if (statements.length === 0)
      throw new Error(
        `MIGRATION_EMPTY ${entry.tag}: comment-only migration; applied migrations are immutable, restore original SQL`,
      );
  }
  return journal.entries.length;
}

/** Run drizzle-kit migrate, surfacing state drizzle-kit itself swallows (#8399). */
export function runDrizzleMigrate(cfg, dbFile, env = process.env, exec = execFileSync) {
  validateMigrationJournal();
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
