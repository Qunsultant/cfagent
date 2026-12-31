#!/usr/bin/env node
/**
 * SupraOps Docker leg execution (#9152, COO execution harness).
 * The docker-build job (#8548) proved the image builds; this executor
 * proves the rebuilt system runs: compose up -> health wait -> named
 * proof:live (the one SupraIVV live-proof harness, consumed never
 * reimplemented: health, Scalar, MCP catalogue/callable, journeys,
 * counts) -> evidence artifact -> down -v. Fail-closed: missing
 * config/docker/health/proof = exit 1, teardown always runs.
 *
 * One config home per value (config/ci/quality-gates.json):
 * ci.docker composeFile/service/proof knobs, ci.ivv healthPath/
 * healthTimeoutMs/healthPollMs/suites. No hardcoded fallback.
 *
 * --no-deps (config-declared): suprahub depends_on the ollama sidecar;
 * proof suites need no local model, pulling it adds minutes + network
 * dependency for zero proof value. Remove from config if a suite ever
 * needs inference.
 *
 * Signed-in leg: LIVE_PROOF_COOKIE passes through to proof:live.
 * Absent = named gap #8549 recorded in evidence (journeys run
 * API-level), never a silent skip; present-but-invalid fails proof.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const REQUIRED_PROOF_KEYS = [
  "baseUrl",
  "composeUpArgs",
  "evidencePath",
  "teardownArgs",
  "proofCommand",
];

export function loadDockerProofConfig(root) {
  const path = join(root, "config/ci/quality-gates.json");
  if (!existsSync(path))
    throw new Error(
      "DOCKER_PROOF_FAIL config missing config/ci/quality-gates.json",
    );
  const ci = JSON.parse(readFileSync(path, "utf8")).ci ?? {};
  const docker = ci.docker ?? {};
  const proof = docker.proof ?? {};
  const ivv = ci.ivv ?? {};
  for (const key of ["composeFile", "service"]) {
    if (!docker[key])
      throw new Error(
        `DOCKER_PROOF_FAIL ci.docker.${key} missing (fail-closed)`,
      );
  }
  for (const key of REQUIRED_PROOF_KEYS) {
    const value = proof[key];
    if (
      value === undefined ||
      value === "" ||
      (Array.isArray(value) && !value.length)
    )
      throw new Error(
        `DOCKER_PROOF_FAIL ci.docker.proof.${key} missing/empty (fail-closed)`,
      );
  }
  for (const key of [
    "healthPath",
    "healthTimeoutMs",
    "healthPollMs",
    "suites",
  ]) {
    const value = ivv[key];
    if (
      value === undefined ||
      value === "" ||
      (Array.isArray(value) && !value.length)
    )
      throw new Error(
        `DOCKER_PROOF_FAIL ci.ivv.${key} missing/empty (fail-closed)`,
      );
  }
  return {
    composeFile: docker.composeFile,
    service: docker.service,
    baseUrl: proof.baseUrl,
    composeUpArgs: proof.composeUpArgs,
    evidencePath: proof.evidencePath,
    teardownArgs: proof.teardownArgs,
    proofCommand: proof.proofCommand,
    healthUrl: `${proof.baseUrl.replace(/\/$/, "")}${ivv.healthPath}`,
    healthTimeoutMs: ivv.healthTimeoutMs,
    healthPollMs: ivv.healthPollMs,
    suites: ivv.suites,
  };
}

export function composeArgs(cfg, action) {
  const base = ["compose", "-f", cfg.composeFile];
  if (action === "up")
    return [...base, "up", "-d", "--build", ...cfg.composeUpArgs, cfg.service];
  if (action === "down") return [...base, ...cfg.teardownArgs];
  throw new Error(`DOCKER_PROOF_FAIL unknown compose action ${action}`);
}

export function proofArgs(cfg) {
  const substitutions = {
    "{baseUrl}": cfg.baseUrl,
    "{evidencePath}": cfg.evidencePath,
    "{suites}": cfg.suites.join(","),
  };
  return cfg.proofCommand.slice(1).map((arg) => substitutions[arg] ?? arg);
}

export async function waitForHealth(
  cfg,
  {
    fetchFn = fetch,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = Date.now,
  } = {},
) {
  const deadline = now() + cfg.healthTimeoutMs;
  let last = "no attempt";
  while (now() < deadline) {
    try {
      const res = await fetchFn(cfg.healthUrl);
      if (res?.ok) return { ok: true, status: res.status };
      last = `status ${res?.status}`;
    } catch (err) {
      last = String(err?.message ?? err);
    }
    await sleep(cfg.healthPollMs);
  }
  return {
    ok: false,
    detail: `health ${cfg.healthUrl} not ok within ${cfg.healthTimeoutMs}ms (last: ${last})`,
  };
}

export async function runDockerProof(
  cfg,
  {
    root = process.cwd(),
    exec = spawnSync,
    fetchFn,
    sleep,
    now,
    env = process.env,
  } = {},
) {
  const evidence = {
    schema: "supraops-docker-proof/1",
    issue: 9152,
    startedAt: new Date().toISOString(),
    service: cfg.service,
    baseUrl: cfg.baseUrl,
    suites: cfg.suites,
    signedInLeg: env.LIVE_PROOF_COOKIE
      ? "cookie-present"
      : "named-gap-8549-cookie-absent",
    steps: [],
  };
  const run = (id, command, args) => {
    const result = exec(command, args, { cwd: root, encoding: "utf8", env });
    const ok = result?.status === 0;
    evidence.steps.push({
      id,
      command: [command, ...args].join(" "),
      ok,
      status: result?.status ?? null,
    });
    console.log(`DOCKER_PROOF_${ok ? "PASS" : "FAIL"} ${id}`);
    return ok;
  };
  let verdict = "fail";
  const finish = (detail) => {
    evidence.detail = detail;
    return { verdict, detail, evidence };
  };
  try {
    if (!run("compose-up", "docker", composeArgs(cfg, "up")))
      return finish(
        "compose up failed (docker missing or image/compose broken)",
      );
    const health = await waitForHealth(cfg, { fetchFn, sleep, now });
    evidence.steps.push({
      id: "health-wait",
      ok: health.ok,
      detail: health.detail ?? `status ${health.status}`,
    });
    console.log(`DOCKER_PROOF_${health.ok ? "PASS" : "FAIL"} health-wait`);
    if (!health.ok) return finish(health.detail);
    if (!run("proof:live", cfg.proofCommand[0], proofArgs(cfg)))
      return finish(
        "proof:live failed; read evidence artifact, fix surface, never skip",
      );
    verdict = "pass";
    return finish("ok");
  } finally {
    run("compose-down", "docker", composeArgs(cfg, "down"));
    evidence.verdict = verdict;
    const out = join(root, cfg.evidencePath.replace(/\.json$/, "-docker.json"));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(evidence, null, 2)}\n`);
    console.log(`DOCKER_PROOF_${verdict.toUpperCase()} evidence=${out}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const cfg = loadDockerProofConfig(process.cwd());
    if (process.argv.includes("--dry-run")) {
      console.log(
        `DOCKER_PROOF_DRY up: docker ${composeArgs(cfg, "up").join(" ")}`,
      );
      console.log(
        `DOCKER_PROOF_DRY health: ${cfg.healthUrl} timeoutMs=${cfg.healthTimeoutMs} pollMs=${cfg.healthPollMs}`,
      );
      console.log(
        `DOCKER_PROOF_DRY proof:live: ${cfg.proofCommand[0]} ${proofArgs(cfg).join(" ")}`,
      );
      console.log(
        `DOCKER_PROOF_DRY down: docker ${composeArgs(cfg, "down").join(" ")}`,
      );
      process.exit(0);
    }
    const { verdict } = await runDockerProof(cfg);
    process.exit(verdict === "pass" ? 0 : 1);
  } catch (err) {
    console.log(String(err?.message ?? err));
    process.exit(1);
  }
}
