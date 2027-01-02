/**
 * scripts/docker/docker-entrypoint.mjs (#7443)
 *
 * Pure-Node container entrypoint (immune to Windows CRLF issues) that boots the
 * full SupraHub platform inside one local Miniflare (`wrangler dev`) container:
 *   1. Reads externalized defaults from `src/config/environment.config.json` (`defaults.containerDev`).
 *   2. Startup gate (#7654/#7857): Drizzle Kit migration -> seeding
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
 *      token POST fires startup seeding once; health
 *      only reads recorded state. Cron tick stays commented out.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

// Repo/app root anchored to this script (scripts/docker -> root), so
// relative config/persist/.dev.vars paths resolve identically from any cwd.
const REPO_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

import {
  DEFAULT_CONFIG_PATH,
  DRIZZLE_KIT_BIN,
  getWranglerBin,
  loadContainerDevConfig,
  loadStartupGateConfig,
  parseEnvTemplateKeys,
  writeRuntimeEnvFile,
  buildMigrateArgs,
  MIGRATIONS_DIR,
  runDrizzleMigrate,
  findLocalDbFile,
} from "./config.mjs";
export {
  DEFAULT_CONFIG_PATH,
  DRIZZLE_KIT_BIN,
  getWranglerBin,
  loadContainerDevConfig,
  loadStartupGateConfig,
  parseEnvTemplateKeys,
  writeRuntimeEnvFile,
  buildMigrateArgs,
  MIGRATIONS_DIR,
  runDrizzleMigrate,
  findLocalDbFile,
};
export function buildWranglerDevArgs(cfg, runtimeEnvFilePath = null, env = process.env) {
  const args = [
    getWranglerBin(),
    "dev",
    ...(cfg.workerEntry ? [cfg.workerEntry] : []),
    "--config",
    cfg.wranglerConfig ?? "wrangler.jsonc",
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
export function bootTriggerTokenFor(
  env = process.env,
  devVarsContent = "",
  generate = () => randomBytes(32).toString("hex"),
) {
  const configured =
    typeof env.STARTUP_JOBS_TOKEN === "string" ? env.STARTUP_JOBS_TOKEN.trim() : "";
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
      if (res.ok) {
        live = true;
        break;
      }
    } catch {
      /* worker not up yet; backoff and retry */
    }
    if (i < gate.bootTriggerMaxAttempts) {
      await sleep(
        Math.min(
          gate.pollInitialDelayMs * gate.pollBackoffMultiplier ** (i - 1),
          gate.pollMaxDelayMs,
        ),
      );
    }
  }
  if (!live) {
    const code = "STARTUP_BOOT_TRIGGER_LIVENESS_TIMEOUT";
    warn(
      `[docker-entrypoint] ${code}: liveness ${gate.livenessPath} not ok after ${attempts} attempts; startup jobs not triggered, readiness will report pending`,
    );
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
      warn(
        `[docker-entrypoint] ${code}: startup-jobs POST HTTP ${res.status} ${body.error ?? ""}`.trim(),
      );
      return { ok: false, code, attempts, posts: 1, status: res.status, state: body.state };
    }
    log(
      `[docker-entrypoint] startup jobs triggered at boot: state=${body.state} definitionsTotal=${body.definitionsTotal ?? "unknown"}`,
    );
    return {
      ok: true,
      code: "STARTUP_BOOT_TRIGGER_READY",
      attempts,
      posts: 1,
      status: res.status,
      state: body.state,
      definitionsTotal: body.definitionsTotal,
    };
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
      const res = await fetch(url, {
        signal: AbortSignal.timeout(cfg.startupGate.cronFetchTimeoutMs),
      });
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
  process.chdir(REPO_ROOT);
  const cfg = loadContainerDevConfig(DEFAULT_CONFIG_PATH, env);
  mkdirSync(path.dirname(cfg.persistPath), { recursive: true });
  mkdirSync(cfg.persistPath, { recursive: true });

  if (cfg.migrateOnStart) {
    console.log(
      `[docker-entrypoint] Applying migrations with Drizzle Kit to ${cfg.persistPath}...`,
    );
    // Adapter detail only: materialize/locate the Miniflare D1 file, then
    // Drizzle Kit applies migrations to it as a plain SQLite database.
    if (!findLocalDbFile(cfg.persistPath)) {
      execFileSync(
        process.execPath,
        [
          getWranglerBin(),
          "d1",
          "execute",
          "AGENT_DB",
          "--local",
          "--persist-to",
          cfg.persistPath,
          "--config",
          cfg.wranglerConfig ?? "wrangler.jsonc",
          "--command",
          "SELECT 1",
        ],
        { stdio: "inherit", env },
      );
    }
    const dbFile = findLocalDbFile(cfg.persistPath);
    if (!dbFile) throw new Error(`Local database file not found under ${cfg.persistPath}`);
    // #8399 complete DB evolution: backup -> recover empty/short
    // journal -> drizzle-kit migrate -> verify; rollback on failure.
    // Exact coded errors (DB_EVOLUTION_*) surface, never generic.
    const { evolve, scheduledBackup, backupRetention } = await import(
      "../ci/db-evolution.mjs"
    );
    const result = evolve(dbFile);
    console.log(
      `[docker-entrypoint] DB_EVOLUTION_OK migrations=${result.migrations} recovered=${result.recovered} backup=${result.backupFile ?? "none"}`,
    );
    // #9153 scheduled-backup consumer: the existing Docker entrypoint
    // runs the one db-evolution backup mechanism on every boot
    // (verify-restore, external copy when DB_BACKUP_EXTERNAL_DIR is
    // set, retention rotation, status manifest). Host schedulers may
    // invoke the same mechanism via `db-evolution.mjs --backup`.
    const runScheduledBackup = () => {
      const r = scheduledBackup(dbFile, { env });
      console.log(
        `[docker-entrypoint] DB_BACKUP_OK backup=${r.backupFile} external=${r.externalFile ?? "none"} verified=${r.verified.fingerprintEqual} pruned=${r.pruned.length} statusCount=${r.status.count}`,
      );
      return r;
    };
    runScheduledBackup();
    // Scheduled cadence consumer (#9153): the same long-running
    // entrypoint re-runs the one backup mechanism on the externalized
    // interval (config/db-evolution.json backupRetention, env override
    // named in config, fail-closed) — not boot-only, no second
    // scheduler. Host schedulers may still invoke --backup directly.
    const backupTimer = setInterval(() => {
      try {
        runScheduledBackup();
      } catch (e) {
        console.error(`[docker-entrypoint] DB_BACKUP_FAILED ${e.message}`);
      }
    }, backupRetention(env).scheduleIntervalSeconds * 1000);
    backupTimer.unref?.();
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
      writeFileSync(filePath, `${devVarsContent}\nSTARTUP_JOBS_TOKEN="${bootToken.token}"\n`, {
        encoding: "utf8",
        mode: 0o600,
      });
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
