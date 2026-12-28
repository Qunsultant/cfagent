#!/usr/bin/env node
/**
 * Worker secret sync (#8758 slice 4): put-secret.sh (#590) plus the
 * per-group require/optional lists deploy.yml embedded, now declared
 * in config/ci/deploy.json. Behavior-identical: direct Cloudflare
 * REST push first (retry per policy), wrangler fallback bounded per
 * attempt, required secrets fail when empty, optional absences are
 * warned + summarized, never silent. No secret value is ever logged.
 *
 * Usage: node scripts/supraops/release/deploy/secrets.mjs --group <core|etrade|alpaca|public|payments|google|threads>
 *        node scripts/supraops/release/deploy/secrets.mjs --summary-start|--summary-finish
 * Env: group sources (see deploy.json), CLOUDFLARE_API_TOKEN,
 * CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_SCRIPT_NAME, ACTIVE_ENV_NAME,
 * APP_ENV, DEPLOY_SHA, JOB_STATUS, GITHUB_STEP_SUMMARY.
 */
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { loadDeployPolicy } from "./config.mjs";

export function summary(env, line) {
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, line + "\n");
}

const firstValue = (env, sources) => {
  for (const source of sources) if (env[source]) return env[source];
  return "";
};

/** Pure plan: [{name, value, required}] in original push order. */
export function planSecrets(policy, group, env) {
  if (group === "etrade") {
    const et = policy.secrets.etrade;
    const active = env.ACTIVE_ENV_NAME;
    const key = firstValue(env, et.keySources);
    const secret = firstValue(env, et.secretSources);
    const baseUrl = firstValue(env, et.baseUrlSources) ||
      (active === "PROD" ? et.defaultBaseUrl.PROD : et.defaultBaseUrl.TEST);
    const envKey = active === "PROD" ? et.envKeyName.PROD : et.envKeyName.TEST;
    const envSecret = active === "PROD" ? et.envSecretName.PROD : et.envSecretName.TEST;
    return [
      { name: "ET_API_KEY", value: key, required: true },
      { name: envKey, value: key, required: true },
      { name: "ET_API_SECRET", value: secret, required: true },
      { name: envSecret, value: secret, required: true },
      { name: "ET_BASE_URL", value: baseUrl, required: true },
      { name: "APP_ENV", value: active ?? "", required: true },
    ];
  }
  const entries = policy.secrets.groups[group];
  if (!entries) throw new Error(`Unknown secret group: ${group}`);
  return entries.map((e) => ({
    name: e.name, value: firstValue(env, e.sources), required: e.required,
  }));
}

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

function wranglerPut(name, value, timeoutSeconds) {
  return new Promise((resolve) => {
    const cmd = process.platform === "win32" ? "npx.cmd" : "npx";
    const child = spawn(cmd, ["wrangler", "secret", "put", name],
      { stdio: ["pipe", "inherit", "inherit"], env: process.env });
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutSeconds * 1000);
    child.on("close", (code) => { clearTimeout(timer); resolve(code === 0); });
    child.on("error", () => { clearTimeout(timer); resolve(false); });
    child.stdin.end(value);
  });
}

/** Push one secret; true on success. Mirrors put_secret exactly. */
export async function putSecret(policy, env, name, value, deps = {}) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleepFn = deps.sleep ?? sleep;
  const wrangler = deps.wranglerPut ?? wranglerPut;
  const { attempts: max, backoffSecondsPerAttempt, wranglerTimeoutSeconds } =
    policy.secrets.retry;
  if (!value) {
    console.error(
      `::error title=Secret push failed::${name} has no value; refusing to push an empty secret`);
    summary(env, `- \`${name}\` **empty — refused**`);
    return false;
  }
  const scriptName = env.CLOUDFLARE_SCRIPT_NAME || policy.worker.scriptNameDefault;
  const accountId = env.CLOUDFLARE_ACCOUNT_ID ?? "";
  const apiToken = env.CLOUDFLARE_API_TOKEN ?? "";
  // Direct Cloudflare REST path (~200ms vs ~12s via wrangler), #7096 retry.
  if (accountId && apiToken) {
    let httpCode = "000";
    for (let attempt = 0; attempt < max; attempt += 1) {
      try {
        const res = await fetchImpl(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/secrets`,
          { method: "PUT",
            headers: { Authorization: `Bearer ${apiToken}`,
              "Content-Type": "application/json" },
            body: JSON.stringify({ name, text: value, type: "secret_text" }) });
        httpCode = String(res.status);
      } catch { httpCode = "000"; }
      if (httpCode === "200" || httpCode === "201") {
        summary(env, `- \`${name}\` pushed`);
        return true;
      }
      if (attempt + 1 < max) {
        console.error(
          `put_secret direct API return status ${httpCode} for '${name}' (attempt ${attempt + 1}/${max}); retrying in ${(attempt + 1) * backoffSecondsPerAttempt}s...`);
        await sleepFn((attempt + 1) * backoffSecondsPerAttempt);
      }
    }
    console.error(
      `put_secret direct API return status ${httpCode} for '${name}' after ${max} attempts; falling back to wrangler...`);
  }
  for (let attempt = 1; attempt <= max; attempt += 1) {
    if (await wrangler(name, value, wranglerTimeoutSeconds)) {
      summary(env, `- \`${name}\` pushed`);
      return true;
    }
    if (attempt < max) {
      const backoff = attempt * backoffSecondsPerAttempt;
      console.error(
        `put_secret: '${name}' failed (attempt ${attempt}/${max}), retrying in ${backoff}s...`);
      await sleepFn(backoff);
    }
  }
  console.error(`::error title=Secret push failed::${name} failed after ${max} attempts`);
  summary(env, `- \`${name}\` **failed after ${max} attempts**`);
  return false;
}

export async function syncGroup(policy, env, group, deps = {}) {
  const plan = planSecrets(policy, group, env);
  if (group === "etrade") {
    const byName = Object.fromEntries(plan.map((p) => [p.name, p.value]));
    console.log(`Target Environment: ${env.ACTIVE_ENV_NAME}`);
    console.log(`Target Base URL: ${byName.ET_BASE_URL}`);
    console.log(`Key length: ${byName.ET_API_KEY.length}`);
    console.log(`Secret length: ${byName.ET_API_SECRET.length}`);
  }
  for (const { name, value, required } of plan) {
    if (!value && required) {
      console.error(`::error title=Missing secret::${name} is not configured for this environment`);
      summary(env, `- \`${name}\` **missing**`);
      return 1;
    }
    if (!value) {
      console.error(
        `::warning title=Secret not configured::${name} is empty; skipped (optional for this deployment)`);
      summary(env, `- \`${name}\` not configured (skipped)`);
      continue;
    }
    if (!(await putSecret(policy, env, name, value, deps))) return 1;
  }
  return 0;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const policy = loadDeployPolicy();
  if (argv.includes("--summary-start")) {
    summary(env, `## Worker secrets — ${env.APP_ENV}`);
    summary(env, "");
    summary(env,
      `Code deploy \`${env.DEPLOY_SHA}\` is already live; this job only refreshes Worker secrets.`);
    summary(env, "");
    return 0;
  }
  if (argv.includes("--summary-finish")) {
    summary(env, env.JOB_STATUS === "success"
      ? "All configured secrets synced."
      : "Secret sync failed — see the annotation above. The deployed code is unaffected; re-run this job after fixing the Cloudflare/GitHub secret.");
    return 0;
  }
  const group = argv[argv.indexOf("--group") + 1];
  if (!group) { console.error("::error::--group is required"); return 1; }
  return syncGroup(policy, env, group);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
