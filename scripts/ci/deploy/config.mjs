#!/usr/bin/env node
/**
 * Deploy policy loader (#8758 slice 4). Policy lives in
 * config/ci/deploy.json, never as literals in code/YAML; this module
 * schema-validates it and fails closed on any missing/mistyped field.
 * DEPLOY_POLICY overrides the path (tests/replay).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const DEPLOY_POLICY_PATH = join(REPO_ROOT, "config", "ci", "deploy.json");

function require_(condition, message) {
  if (!condition) throw new Error(`config/ci/deploy.json: ${message}`);
}
const isStr = (v) => typeof v === "string" && v.length > 0;
const isPosInt = (v) => Number.isInteger(v) && v > 0;

export function validateDeployPolicy(policy) {
  require_(policy && typeof policy === "object", "top level must be an object");
  require_(policy.version === 1, "version must be 1");
  require_(isStr(policy.runner), "runner must be a non-empty string");
  for (const k of ["loadEnvironment", "deploy", "syncSecrets", "qaSmoke"])
    require_(isPosInt(policy.timeoutsMinutes?.[k]), `timeoutsMinutes.${k} must be a positive integer`);
  for (const k of ["deploy", "releaseTag", "qaSmoke"])
    require_(isStr(policy.concurrency?.[k]), `concurrency.${k} must be a non-empty string`);
  require_(
    Array.isArray(policy.environments) && policy.environments.length > 0 &&
      policy.environments.every(isStr),
    "environments must be a non-empty string list",
  );
  require_(isStr(policy.environmentConfigPath), "environmentConfigPath required");
  require_(isStr(policy.qualityGatesPath), "qualityGatesPath required");
  const w = policy.worker ?? {};
  for (const k of ["wranglerConfig", "kvNamespaceTitle", "kvPlaceholder",
    "deployVersionPlaceholder", "databaseId", "clientIndexHtml", "scriptNameDefault"])
    require_(isStr(w[k]), `worker.${k} must be a non-empty string`);
  require_(isStr(w.vectorize?.index) && isPosInt(w.vectorize?.dimensions) &&
    isStr(w.vectorize?.metric), "worker.vectorize needs index/dimensions/metric");
  require_(isPosInt(w.deployRetry?.attempts) &&
    isPosInt(w.deployRetry?.backoffSecondsPerAttempt), "worker.deployRetry incomplete");
  const s = policy.secrets ?? {};
  require_(isPosInt(s.retry?.attempts) && isPosInt(s.retry?.backoffSecondsPerAttempt) &&
    isPosInt(s.retry?.wranglerTimeoutSeconds), "secrets.retry incomplete");
  require_(s.groups && typeof s.groups === "object", "secrets.groups required");
  for (const [group, entries] of Object.entries(s.groups)) {
    require_(Array.isArray(entries) && entries.length > 0, `secrets.groups.${group} empty`);
    for (const e of entries) {
      require_(isStr(e.name), `secrets.groups.${group} entry name required`);
      require_(Array.isArray(e.sources) && e.sources.length > 0 && e.sources.every(isStr),
        `secrets.groups.${group}.${e.name} sources required`);
      require_(typeof e.required === "boolean",
        `secrets.groups.${group}.${e.name} required must be boolean`);
    }
  }
  const et = s.etrade ?? {};
  for (const k of ["keySources", "secretSources", "baseUrlSources"])
    require_(Array.isArray(et[k]) && et[k].length > 0 && et[k].every(isStr),
      `secrets.etrade.${k} required`);
  for (const env of policy.environments) {
    require_(isStr(et.defaultBaseUrl?.[env]), `secrets.etrade.defaultBaseUrl.${env} required`);
    require_(isStr(et.envKeyName?.[env]), `secrets.etrade.envKeyName.${env} required`);
    require_(isStr(et.envSecretName?.[env]), `secrets.etrade.envSecretName.${env} required`);
  }
  const r = policy.release ?? {};
  for (const k of ["botName", "botEmail", "changelog", "releaseNotesScript", "ciWorkflowFile"])
    require_(isStr(r[k]), `release.${k} must be a non-empty string`);
  require_(isStr(policy.qa?.baseUrl) && isStr(policy.qa?.script), "qa.baseUrl/script required");
  require_(isPosInt(policy.liveProof?.timeoutMs), "liveProof.timeoutMs required");
  require_(Array.isArray(policy.liveProof?.suites) && policy.liveProof.suites.every(isStr),
    "liveProof.suites required");
  return policy;
}

export function loadDeployPolicy(path = process.env.DEPLOY_POLICY || DEPLOY_POLICY_PATH) {
  return validateDeployPolicy(JSON.parse(readFileSync(path, "utf8")));
}

export function repoPath(policy, relative) {
  return join(REPO_ROOT, relative);
}
