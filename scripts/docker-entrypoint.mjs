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
 *   5. Periodically ticks `/__scheduled` for configured cron expressions so Worker crons fire locally.
 */
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

export const DEFAULT_CONFIG_PATH = "src/config/environment.config.json";
export const PREDEPLOY_MIGRATE_SCRIPT = "scripts/ci/predeploy-d1-migrate.mjs";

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
  };
}

/** Readiness-poll delay for a 1-based attempt (backoff, capped). Mirrors startupGate.ts. */
export function startupGatePollDelayMs(attempt, cfg) {
  const grown = cfg.pollInitialDelayMs * cfg.pollBackoffMultiplier ** Math.max(0, attempt - 1);
  return Math.min(grown, cfg.pollMaxDelayMs);
}

/**
 * Poll readiness until the gate passes (#7857). Never kills the
 * child, never exits: gate failure/timeout is a named log line
 * and polling continues with backoff, so the root error stays
 * visible and liveness keeps answering. Returns when ready.
 */
export async function pollStartupGateReadiness(cfg, fetchFn = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console, token = process.env.STARTUP_JOBS_TOKEN ?? "") {
  const gate = cfg.startupGate;
  // #7882: trigger startup jobs once before serve; health/readiness
  // only read recorded state and never trigger a job.
  const jobsUrl = `http://127.0.0.1:${cfg.port}${gate.startupJobsPath}`;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const res = await fetchFn(jobsUrl, { method: "POST", headers: { "x-startup-jobs-token": token }, signal: AbortSignal.timeout(gate.pollFetchTimeoutMs) });
      if (res.ok) {
        log.log("[docker-entrypoint] Startup jobs complete (migration -> seeding -> serve).");
        return attempt;
      }
      const body = await res.text().catch(() => "");
      log.error(`[docker-entrypoint] Startup gate not ready (attempt ${attempt}, HTTP ${res.status}): ${body.slice(0, 500)} — staying up, retrying.`);
    } catch (err) {
      log.error(`[docker-entrypoint] Startup gate poll deferred (attempt ${attempt}): ${err instanceof Error ? err.message : String(err)} — staying up, retrying.`);
    }
    await sleep(startupGatePollDelayMs(attempt, gate));
  }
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

/** Build arguments for `predeploy-d1-migrate.mjs --local`. */
export function buildMigrateArgs(cfg) {
  return [PREDEPLOY_MIGRATE_SCRIPT, "--local", "--persist-to", cfg.persistPath];
}

/** Build arguments for `wrangler dev` inside the single Miniflare container. */
export function buildWranglerDevArgs(cfg, runtimeEnvFilePath = null, env = process.env) {
  const args = [
    getWranglerBin(),
    "dev",
    ...(cfg.workerEntry ? [cfg.workerEntry] : []),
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
    console.log(`[docker-entrypoint] Applying local D1 migrations to ${cfg.persistPath}...`);
    execFileSync(process.execPath, buildMigrateArgs(cfg), { stdio: "inherit", env });
  } else {
    console.log("[docker-entrypoint] Skipping local D1 migrations (SKIP_DB_MIGRATE set).");
  }

  const runtimeEnv = existsSync(".dev.vars") ? null : writeRuntimeEnvFile(cfg, env);
  const wranglerArgs = buildWranglerDevArgs(cfg, runtimeEnv?.filePath ?? null, env);
  console.log(
    `[docker-entrypoint] Starting Miniflare / wrangler dev on ${cfg.host}:${cfg.port} (persist: ${cfg.persistPath})...`,
  );

  const startupJobsToken = env.STARTUP_JOBS_TOKEN || globalThis.crypto.randomUUID();
  wranglerArgs.push("--var", `STARTUP_JOBS_TOKEN:${startupJobsToken}`);
  const child = spawn(process.execPath, wranglerArgs, {
    stdio: "inherit",
    env: { ...env, STARTUP_JOBS_TOKEN: startupJobsToken },
  });

  // #7882: run startup jobs once before serve (never kill/exit).
  void pollStartupGateReadiness(cfg, fetch, undefined, console, startupJobsToken);

  let cronTimer = null;
  let startupTimer = null;
  if (cfg.cronEnabled && cfg.cronExpressions.length > 0 && cfg.cronIntervalSeconds > 0) {
    startupTimer = setTimeout(() => {
      void triggerScheduledCrons(cfg);
      cronTimer = setInterval(() => {
        void triggerScheduledCrons(cfg);
      }, cfg.cronIntervalSeconds * 1000);
      cronTimer.unref?.();
    }, cfg.cronStartupDelayMs);
    startupTimer.unref?.();
  }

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
