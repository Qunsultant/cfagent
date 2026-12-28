#!/usr/bin/env node
/**
 * Worker deploy steps (#8758 slice 4): deploy-worker.mjs (#3789/#3814
 * containers-403 fallback) plus the KV / version-stamp / Vectorize /
 * migrate / client-asset logic deploy.yml embedded in Bash/sed/curl.
 * Behavior-identical: same commands, messages, retry counts.
 *
 * Usage: node scripts/supraops/release/deploy/worker.mjs <deploy|kv|stamp|vectorize|migrate|client-asset>
 * Env: DEPLOY_SHA (stamp), CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID
 * (kv), GITHUB_ENV / GITHUB_OUTPUT.
 */
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { loadDeployPolicy } from "./config.mjs";

/** Strip the top-level "containers" block from wrangler.jsonc text. */
export function stripContainersConfig(content) {
  return content.replace(
    /\r?\n[ \t]*(?:\/\/[^\r\n]*\r?\n[ \t]*)*"containers":[ \t]*\[[\s\S]*?\],[ \t]*\r?\n/m,
    "\n",
  );
}

/** True when wrangler output is a Containers entitlement failure (403). */
export function isContainersForbiddenError(output) {
  if (!output || typeof output !== "string") return false;
  const hasContainerTarget =
    output.includes("containers/applications") ||
    output.includes("/containers") ||
    output.includes("Durable Object-managed Containers");
  const hasAuthError =
    output.includes("Forbidden") ||
    output.includes("403") ||
    output.includes("Authentication error");
  return hasContainerTarget && hasAuthError;
}

export function runCommand(cmd, args, { env = process.env, input, quietStderr = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"], env });
    let combined = "";
    child.stdout.on("data", (d) => { combined += d; process.stdout.write(d); });
    child.stderr.on("data", (d) => { combined += d; if (!quietStderr) process.stderr.write(d); });
    child.on("close", (code) => resolve({ code: code ?? 1, combined }));
    child.on("error", (err) => {
      combined += "\n" + err.message;
      process.stderr.write(err.message + "\n");
      resolve({ code: 1, combined });
    });
    if (input !== undefined) child.stdin.end(input); else child.stdin.end();
  });
}

const npx = () => (process.platform === "win32" ? "npx.cmd" : "npx");
export const runWranglerDeploy = () => runCommand(npx(), ["wrangler", "deploy"]);

/** One deploy attempt incl. the containers-403 degraded retry (#3789). */
export async function deployOnce(policy, runDeploy = runWranglerDeploy) {
  console.log("Starting Cloudflare Worker deployment (npx wrangler deploy)...");
  const result = await runDeploy();
  if (result.code === 0) {
    console.log("Deployment completed successfully.");
    return 0;
  }
  if (isContainersForbiddenError(result.combined)) {
    console.log(
      "\n::warning title=Containers API Forbidden::Cloudflare API token lacks Containers permissions (403 Forbidden on /containers/applications). Stripping optional 'containers' block from wrangler.jsonc and retrying deploy in honest degraded sandbox mode (per src/agents/sandbox-agent.ts)...\n");
    const configPath = policy.worker.wranglerConfig;
    let content = "";
    try { content = readFileSync(configPath, "utf8"); } catch (err) {
      console.error(`Failed to read ${configPath}:`, err);
      return result.code;
    }
    const stripped = stripContainersConfig(content);
    if (stripped !== content) {
      writeFileSync(configPath, stripped, "utf8");
      console.log("Stripped 'containers' block from wrangler.jsonc. Retrying npx wrangler deploy...");
      const retry = await runDeploy();
      if (retry.code === 0)
        console.log("Retry deployment succeeded in honest degraded sandbox mode.");
      return retry.code;
    }
  }
  return result.code;
}

/** #7096: retry a transient deploy failure; a real failure still fails. */
export async function deployWithRetry(policy, attemptFn = () => deployOnce(policy),
  sleep = (s) => new Promise((r) => setTimeout(r, s * 1000))) {
  const { attempts, backoffSecondsPerAttempt } = policy.worker.deployRetry;
  for (let attempt = 1; ; attempt += 1) {
    const code = await attemptFn();
    if (code === 0) return 0;
    if (attempt >= attempts) {
      console.error(`::error::Deploy failed after ${attempts} attempts.`);
      return 1;
    }
    console.log(`Deploy attempt ${attempt} failed; retrying in ${attempt * backoffSecondsPerAttempt}s...`);
    await sleep(attempt * backoffSecondsPerAttempt);
  }
}

export function stampDeployVersion(content, placeholder, sha) {
  return content.split(placeholder).join(sha);
}

export function clientAssetFromIndex(html) {
  return html.match(/src="([^"]*\.js)"/)?.[1] ?? "";
}

async function kvNamespace(policy, env, fetchImpl = fetch) {
  const api = `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/storage/kv/namespaces`;
  const headers = { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` };
  let kvId = "";
  try {
    const list = await (await fetchImpl(api, { headers })).json();
    kvId = list.result?.find((n) => n.title === policy.worker.kvNamespaceTitle)?.id ?? "";
  } catch { kvId = ""; }
  if (!kvId) {
    console.log(`Creating ${policy.worker.kvNamespaceTitle} namespace via API...`);
    const created = await (await fetchImpl(api, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ title: policy.worker.kvNamespaceTitle }),
    })).json();
    console.log(`Create response: ${JSON.stringify(created)}`);
    kvId = created.result?.id ?? "";
  }
  if (!kvId) { console.error("Failed to get or create KV namespace"); return 1; }
  console.log(`KV namespace ID: ${kvId}`);
  if (env.GITHUB_ENV) appendFileSync(env.GITHUB_ENV, `KV_ID=${kvId}\n`);
  const path = policy.worker.wranglerConfig;
  writeFileSync(path, readFileSync(path, "utf8").split(policy.worker.kvPlaceholder).join(kvId));
  return 0;
}

async function stamp(policy, env) {
  // #6216: CF_VERSION_METADATA.id is unavailable inside a Durable
  // Object, so the deployed SHA is stamped as CF_DEPLOY_VERSION; a
  // deploy without a version is a broken deploy — fail hard.
  const sha = env.DEPLOY_SHA ?? "";
  if (!sha) { console.error("Failed to resolve the deployed commit SHA"); return 1; }
  const path = policy.worker.wranglerConfig;
  const stamped = stampDeployVersion(readFileSync(path, "utf8"),
    policy.worker.deployVersionPlaceholder, sha);
  writeFileSync(path, stamped);
  if (!stamped.includes(sha)) {
    console.error("CF_DEPLOY_VERSION was not stamped into wrangler.jsonc");
    return 1;
  }
  console.log(`Stamped CF_DEPLOY_VERSION=${sha}`);
  return 0;
}

async function vectorize(policy) {
  const v = policy.worker.vectorize;
  const got = await runCommand(npx(), ["wrangler", "vectorize", "get", v.index], { quietStderr: true });
  if (got.code !== 0) {
    console.log(`Creating ${v.index} index...`);
    const created = await runCommand(npx(), ["wrangler", "vectorize", "create", v.index,
      "--dimensions", String(v.dimensions), "--metric", v.metric]);
    return created.code;
  }
  console.log(`${v.index} index already exists`);
  return 0;
}

async function migrate(policy, env) {
  // Drizzle Kit applies migrations pre-deployment (D1 adapter target).
  const result = await runCommand(npx(), ["drizzle-kit", "migrate"],
    { env: { ...env, CLOUDFLARE_DATABASE_ID: policy.worker.databaseId } });
  return result.code;
}

function clientAsset(policy, env) {
  const asset = clientAssetFromIndex(readFileSync(policy.worker.clientIndexHtml, "utf8"));
  if (!asset) {
    console.error("::error::Could not identify the built client entry asset.");
    return 1;
  }
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `client_asset=${asset}\n`);
  return 0;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const policy = loadDeployPolicy();
  const [command] = argv;
  switch (command) {
    case "deploy": return deployWithRetry(policy);
    case "kv": return kvNamespace(policy, env);
    case "stamp": return stamp(policy, env);
    case "vectorize": return vectorize(policy);
    case "migrate": return migrate(policy, env);
    case "client-asset": return clientAsset(policy, env);
    default:
      console.error(`::error::Unknown worker command: ${command ?? "(none)"}`);
      return 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error("Fatal deployment script error:", err);
    process.exit(1);
  });
}
