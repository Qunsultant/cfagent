#!/usr/bin/env node
/**
 * load-environment gate (#8758 slice 4): the decision logic deploy.yml
 * embedded in Bash, behavior-identical — same checks, order, error
 * messages and outputs. Deployment stays hard-disabled (owner
 * 2026-12-23, Docker only): deploy_allowed is always false and the
 * quality-gates release config is asserted against it, fail-closed.
 *
 * Env in: EVENT_NAME, RELEASE_SHA, HOTFIX_REASON, GH_TOKEN,
 * GITHUB_REPOSITORY, GITHUB_OUTPUT.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { loadDeployPolicy } from "./config.mjs";

export class GateError extends Error {}

/**
 * Pure verdict over already-read inputs. `probe` supplies the two
 * external facts (ancestor of main, green CI count + main SHA) so
 * replay fixtures prove verdicts unchanged without git/gh.
 */
export function evaluateEnvironment({ policy, qualityGates, environment, eventName,
  releaseSha, hotfixReason = "", probe }) {
  const release = qualityGates?.ci?.release ?? {};
  if (release.deployEnabled !== false)
    throw new GateError(
      "::error::ci.release.deployEnabled must remain false; deployment is not enabled anywhere (Docker only).");
  if (release.runtime !== "docker-only")
    throw new GateError("::error::ci.release.runtime must remain docker-only.");
  if (!/^[0-9a-f]{40}$/.test(releaseSha ?? ""))
    throw new GateError("::error::Resolved release SHA is not a full commit SHA.");
  if (!probe.isAncestor(releaseSha))
    throw new GateError(
      `::error::Release SHA ${releaseSha} is not in current main history.`);
  const targetEnv = environment?.environment;
  if (!policy.environments.includes(targetEnv))
    throw new GateError(`::error::Unknown environment in config: ${targetEnv}`);
  let releaseMode;
  if (eventName === "workflow_run") {
    // Job-level if already proved: scheduled ci.yml, success, main.
    releaseMode = "nightly";
  } else if (eventName === "workflow_dispatch") {
    releaseMode = "hotfix";
    if (!hotfixReason)
      throw new GateError("::error::Hotfix release requires hotfix_reason.");
    const mainSha = probe.mainSha();
    if (releaseSha !== mainSha)
      throw new GateError(
        `::error::Hotfix release must tag current main (${mainSha}), not ${releaseSha}.`);
    // Hotfix skips waiting for nightly, never skips tests: require a
    // successful ci.yml run for this exact commit (related tests).
    const pageSize = qualityGates.ci.apiPageSizes.workflowRuns;
    if (probe.greenCiRuns(releaseSha, pageSize) < 1)
      throw new GateError(
        `::error::Hotfix release refused: no successful CI run for exact commit ${releaseSha}.`);
  } else {
    throw new GateError(`::error::Unsupported release event: ${eventName}`);
  }
  return {
    target_env: targetEnv,
    deploy_sha: releaseSha,
    deploy_commit_short: releaseSha.slice(0, 8),
    // Hard-disabled: deploy, secret sync and QA can never run here.
    deploy_allowed: "false",
    release_allowed: "true",
    release_mode: releaseMode,
    ci_runner: qualityGates.ci.runner,
    ci_release_timeout: qualityGates.ci.timeoutsMinutes.release,
    ci_tag_prefix: release.tagPrefix,
  };
}

function run(cmd, args) {
  return execFileSync(cmd, args, { encoding: "utf8" }).trim();
}

export function liveProbe(policy) {
  run("git", ["fetch", "origin", "main", "--quiet"]);
  return {
    isAncestor: (sha) => {
      try {
        execFileSync("git", ["merge-base", "--is-ancestor", sha, "origin/main"]);
        return true;
      } catch { return false; }
    },
    mainSha: () => run("git", ["rev-parse", "origin/main"]),
    greenCiRuns: (sha, pageSize) => Number(run("gh", [
      "api",
      `repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/${policy.release.ciWorkflowFile}/runs?head_sha=${sha}&status=success&per_page=${pageSize}`,
      "--jq", ".workflow_runs | length",
    ])),
  };
}

export function main(env = process.env) {
  const policy = loadDeployPolicy();
  const qualityGates = JSON.parse(readFileSync(policy.qualityGatesPath, "utf8"));
  const environment = JSON.parse(readFileSync(policy.environmentConfigPath, "utf8"));
  const outputs = evaluateEnvironment({
    policy, qualityGates, environment,
    eventName: env.EVENT_NAME,
    releaseSha: env.RELEASE_SHA,
    hotfixReason: env.HOTFIX_REASON ?? "",
    probe: liveProbe(policy),
  });
  if (env.EVENT_NAME === "workflow_dispatch")
    console.log(`Hotfix reason: ${env.HOTFIX_REASON}`);
  const lines = Object.entries(outputs).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, lines);
  console.log(
    `Release mode: ${outputs.release_mode}; commit: ${outputs.deploy_sha}; deployment disabled (Docker only).`);
  return outputs;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { main(); } catch (err) {
    console.error(err instanceof GateError ? err.message : err);
    process.exit(1);
  }
}
