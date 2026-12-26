import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { formatVitestSummary } from "./summarize-vitest.mjs";
import { classify, pinImpact, selectAffected, fullThreshold } from "./select-affected-tests.mjs";

// Preflight gate (quality way suprahub-SW-21, owner 2026-12-15): every
// PR merges on the first attempt. Before push, locally replicate CI:
//   1. stale-base check — branch must sit on current base head; a stale
//      base is the top first-attempt killer (dirty PR, pin drift).
//   2. pin impact preview — which pin/census suites this diff triggers
//      (config/pin-registry.json), shown before any test runs.
//   3. pin discipline — Policy Gate check (n) (suprahub-SW-23) runs in
//      the fast gates below: literal-count/hand-list pins rejected.
//   4. affected-test replication — same classify/select as CI; full
//      shards only when CI would run full (or --full).
// Flags: --base <ref> --pr <n> --full --preview-only --allow-stale
//        --no-fetch
export function staleBaseVerdict(behindCount, allowStale = false) {
  if (behindCount <= 0) return { ok: true, reason: "branch is on current base head" };
  return {
    ok: allowStale,
    reason: `stale base: branch is ${behindCount} commit(s) behind base head — rebase onto fresh base before push (first-attempt merge rule)`,
  };
}

// Impacted-test proof (#7903): a passing preflight records exactly
// what ran for this head; filing verifies the record or fails closed.
// --preview-only never writes proof.
export const PROOF_FILE = ".preflight-proof.json";
export function proofVerdict(proof, expected) {
  if (!proof)
    return {
      ok: false,
      reason: "no impacted-test proof recorded — run npm run preflight (preview-only is not proof)",
    };
  if (proof.head !== expected.head)
    return {
      ok: false,
      reason: `stale proof: recorded head ${proof.head} != HEAD ${expected.head} — rerun preflight`,
    };
  if (proof.base !== expected.base)
    return { ok: false, reason: "stale proof: base moved — rerun preflight" };
  if (JSON.stringify(proof.changed) !== JSON.stringify(expected.changed))
    return { ok: false, reason: "stale proof: changed-file set differs — rerun preflight" };
  if (proof.mode !== expected.mode)
    return {
      ok: false,
      reason: `proof mode ${proof.mode} != required ${expected.mode} (cross-cutting = full shards)`,
    };
  if (JSON.stringify(proof.affected) !== JSON.stringify(expected.affected))
    return { ok: false, reason: "stale proof: impacted test list differs — rerun preflight" };
  if (proof.result !== "passed") return { ok: false, reason: "proof result is not passed" };
  return {
    ok: true,
    reason: `impacted-test proof ok: mode=${proof.mode} impacted=${proof.affected.length} head=${proof.head}`,
  };
}

export function formatPinImpact(hits) {
  if (!hits.length) return "Pin impact: no pin/census suite triggered by this diff.";
  const lines = hits.map((h) => `  ${h.test}  <- ${h.triggers.join(", ")}`);
  return `Pin impact: ${hits.length} pin/census suite(s) triggered:\n${lines.join("\n")}`;
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const NPM_CLI = process.env.npm_execpath;

function run(label, command, args, { cwd = ROOT, env = process.env } = {}) {
  console.log(`\n==> ${label}`);
  console.log(`    ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (result.error) {
    console.error(`${label} could not start: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

function runGit(args) {
  const result = spawnSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) throw new Error(result.stderr || `git ${args.join(" ")} failed`);
  return result.stdout.trim();
}

function npm(args, env = process.env) {
  return run(`npm ${args.join(" ")}`, process.execPath, [NPM_CLI, ...args], { env });
}

function nodeScript(scriptPath, args = [], options = {}) {
  return run(scriptPath, process.execPath, [resolve(ROOT, scriptPath), ...args], options);
}

function selectedBase(args) {
  const index = args.indexOf("--base");
  if (index >= 0) {
    if (!args[index + 1]) throw new Error("--base requires a Git ref or commit SHA");
    return args[index + 1];
  }
  if (process.env.PREFLIGHT_BASE) return process.env.PREFLIGHT_BASE;
  try {
    return runGit(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  } catch {
    throw new Error("origin/HEAD is unavailable; pass --base <ref> to select the intended PR base");
  }
}

function selectedPr(args) {
  const index = args.indexOf("--pr");
  if (index >= 0) {
    if (!/^\d+$/.test(args[index + 1] ?? ""))
      throw new Error("--pr requires a pull request number");
    return args[index + 1];
  }
  return "";
}

function readPullRequest(number) {
  const args = ["pr", "view"];
  if (number) args.push(number);
  args.push("--json", "number,title,body,labels");
  const result = spawnSync("gh", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(
      `Could not read PR metadata with gh; open a draft PR or pass --pr <number>. ${result.stderr.trim()}`,
    );
  }
  const pr = JSON.parse(result.stdout);
  return {
    number: String(pr.number),
    title: pr.title ?? "",
    body: pr.body ?? "",
    labels: (pr.labels ?? [])
      .map((label) => label.name)
      .filter(Boolean)
      .join(" "),
  };
}

async function main() {
  if (!NPM_CLI) {
    console.error("Run this command as `npm run preflight`; npm did not provide its CLI path.");
    process.exitCode = 2;
    return;
  }

  const args = process.argv.slice(2);
  const prNumber = selectedPr(args);
  const baseRef = selectedBase(args);
  let baseSha;
  try {
    baseSha = runGit(["rev-parse", "--verify", `${baseRef}^{commit}`]);
  } catch {
    console.error(
      `Base ref "${baseRef}" is unavailable. Fetch the base branch or pass --base <ref>.`,
    );
    process.exitCode = 2;
    return;
  }

  const config = JSON.parse(await readFile(join(ROOT, "config/quality-gates.json"), "utf8"));
  const environmentConfig = JSON.parse(
    await readFile(join(ROOT, "src/config/environment.config.json"), "utf8"),
  );
  const nodeRequirement = (await readFile(join(ROOT, ".nvmrc"), "utf8")).trim();
  const environmentName = environmentConfig.environment;
  if (!Number.isInteger(config.coverageShardCount) || config.coverageShardCount < 1) {
    throw new Error("config/quality-gates.json must define a positive coverageShardCount");
  }
  if (!environmentConfig.environments?.[environmentName]) {
    throw new Error(
      `Active environment "${environmentName}" is not defined in environment.config.json`,
    );
  }
  if (Number(process.versions.node.split(".")[0]) !== Number(nodeRequirement.split(".")[0])) {
    throw new Error(
      `Preflight requires Node ${nodeRequirement} from .nvmrc; found ${process.versions.node}. Switch runtimes before preflight.`,
    );
  }
  // 1. Stale-base check (fetch fresh base unless --no-fetch).
  if (!args.includes("--no-fetch")) {
    spawnSync("git", ["fetch", "origin", "main", "--quiet"], { cwd: ROOT, stdio: "ignore" });
    try {
      baseSha = runGit(["rev-parse", "--verify", `${baseRef}^{commit}`]);
    } catch {
      /* keep prior */
    }
  }
  const behind = Number(runGit(["rev-list", "--count", `HEAD..${baseSha}`])) || 0;
  const verdict = staleBaseVerdict(behind, args.includes("--allow-stale"));
  console.log(`Stale-base check: ${verdict.reason}`);
  if (!verdict.ok) {
    process.exitCode = 1;
    return;
  }
  const dirty = runGit(["status", "--porcelain", "--untracked-files=no"]);
  if (dirty)
    console.log(
      "note: uncommitted changes present; CI replicates committed HEAD only — commit before push.",
    );

  // 2. Pin impact preview + affected classification (same as CI).
  const committed = runGit(["diff", "--name-only", `${baseSha}...HEAD`])
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  // Preview includes uncommitted work: the author runs preflight before
  // committing/pushing, so pin impact must cover the working tree too.
  const working = runGit(["status", "--porcelain"])
    .split("\n")
    .map((s) => s.slice(3).trim().split(" -> ").pop())
    .filter(Boolean);
  const changed = [...new Set([...committed, ...working])].sort();
  let { mode, reason } = classify(changed);
  let affected = [];
  if (mode === "affected") {
    affected = selectAffected(changed, ROOT);
    if (affected.length > fullThreshold(ROOT)) {
      mode = "full";
      reason = `affected set ${affected.length} > ${fullThreshold(ROOT)}: full suite`;
      affected = [];
    }
  }
  if (args.includes("--full")) {
    mode = "full";
    reason = "--full: full suite replication";
    affected = [];
  }
  console.log(`Changed files: ${changed.length}; CI mode: ${mode} (${reason})`);
  console.log(formatPinImpact(pinImpact(changed, ROOT)));
  if (mode === "affected")
    console.log(
      `Affected tests: ${affected.length} selected locally exactly as CI will select them.`,
    );
  if (args.includes("--preview-only")) {
    console.log("Preview only: no gates run, no proof recorded.");
    return;
  }
  const headSha = runGit(["rev-parse", "HEAD"]);
  const expectedProof = { head: headSha, base: baseSha, changed, mode, affected };
  if (args.includes("--verify-proof")) {
    let proof = null;
    try {
      proof = JSON.parse(await readFile(join(ROOT, PROOF_FILE), "utf8"));
    } catch {
      proof = null;
    }
    const v = proofVerdict(proof, expectedProof);
    console.log(`Impacted-test proof: ${v.reason}`);
    if (!v.ok) process.exitCode = 1;
    return;
  }
  const recordProof = async () => {
    await writeFile(
      join(ROOT, PROOF_FILE),
      JSON.stringify(
        { ...expectedProof, result: "passed", recordedAt: new Date().toISOString() },
        null,
        2,
      ) + "\n",
    );
    console.log(
      `Impacted-test proof recorded: ${PROOF_FILE} mode=${mode} impacted=${affected.length}`,
    );
  };

  const pullRequest = readPullRequest(prNumber);

  console.log(`Preflight PR: #${pullRequest.number}`);
  console.log(`Preflight base: ${baseRef} (${baseSha})`);
  console.log(
    `CI environment: ${environmentName}; ${config.coverageShardCount} test shards; no automatic retries.`,
  );

  const temporaryDirectory = await mkdtemp(join(tmpdir(), "cfagent-preflight-"));
  try {
    const fastGates = [
      // #7793: generation is automated, never manual — stale generated
      // operation doors/client/seed/OpenAPI fail preflight by name.
      () => npm(["run", "gen:check"]),
      // AI-DLC: validator folds into check (u), census into (r)/(i) — no parallel producer.
      () => nodeScript("scripts/ci/validate-definitions.mjs"),
      () => nodeScript("scripts/ci/archive-census.mjs"),
      () => npm(["run", "typecheck"]),
      () => nodeScript("scripts/ci/lint-changed.mjs", ["--base", baseSha]),
      () =>
        run(
          "GitOps Policy Gate",
          process.platform === "win32" ? "python" : "python3",
          [resolve(ROOT, "scripts/ci/policy_gate.py"), "--base", baseSha, "--head", "HEAD"],
          {
            env: {
              ...process.env,
              PR_TITLE: pullRequest.title,
              PR_BODY: pullRequest.body,
              PR_LABELS: pullRequest.labels,
            },
          },
        ),
      () => npm(["run", "test:pins"]),
      () => nodeScript("scripts/ci/validate-quarantine.mjs"),
      () => npm(["run", "build"]),
      // #7198: the deploy dry run and the startup measurement are NOT run
      // here. CI's fast-gates job already proves the deployable Worker bundle
      // and enforces the startup size budget (baseline + 5%) on the same PR
      // head, so the local copies are pure duplication. Local preflight keeps
      // only the gates that verify the author's head before the PR exists.
    ];

    for (const gate of fastGates) {
      const status = gate();
      if (status !== 0) {
        console.error(
          "\nPreflight stopped at a fast gate failure. Fix it before opening or marking the PR ready.",
        );
        process.exitCode = status;
        return;
      }
    }

    const testEnvironment = { ...process.env, APP_ENV: environmentName };
    if (mode === "affected") {
      // Replicate CI affected run exactly: selected tests only, chunked
      // for argv limits. Coverage ratchet is full-mode only in CI too.
      for (let i = 0; i < affected.length; i += 100) {
        const chunk = affected.slice(i, i + 100);
        const status = run(
          `Affected tests ${i + 1}-${i + chunk.length}/${affected.length}`,
          process.execPath,
          [join(ROOT, "node_modules/vitest/vitest.mjs"), "run", ...chunk],
          { env: testEnvironment },
        );
        if (status !== 0) {
          console.error(
            "\nAffected-test replication failed; CI would fail identically. Fix before push.",
          );
          process.exitCode = status;
          return;
        }
      }
      await recordProof();
      console.log(
        "\nPreflight passed (affected mode): stale-base, pin impact, fast gates, and CI-selected tests all green locally — first-attempt merge ready.",
      );
      return;
    }
    const reports = [];
    let failedShards = 0;
    for (let shard = 1; shard <= config.coverageShardCount; shard += 1) {
      const reportPath = join(temporaryDirectory, `vitest-shard-${shard}.json`);
      const coveragePath = join(temporaryDirectory, `coverage-shard-${shard}`);
      const status = run(
        `Vitest shard ${shard}/${config.coverageShardCount}`,
        process.execPath,
        [
          join(ROOT, "node_modules/vitest/vitest.mjs"),
          "run",
          `--shard=${shard}/${config.coverageShardCount}`,
          "--reporter=verbose",
          "--reporter=json",
          `--outputFile.json=${reportPath}`,
          "--coverage",
          "--coverage.provider=v8",
          "--coverage.reporter=json",
          "--coverage.reporter=json-summary",
          "--coverage.reporter=text-summary",
          `--coverage.reportsDirectory=${coveragePath}`,
        ],
        { env: testEnvironment },
      );
      reports.push({ reportPath, coveragePath, status });
      if (status !== 0) failedShards += 1;
    }

    if (failedShards > 0) {
      console.error(
        `\n${failedShards} Vitest shard(s) failed; no automatic retries were attempted.`,
      );
      for (const [index, item] of reports.entries()) {
        if (item.status === 0) continue;
        let report;
        try {
          report = JSON.parse(await readFile(item.reportPath, "utf8"));
        } catch {
          report = null;
        }
        process.stdout.write(
          `\n${formatVitestSummary(report, `Vitest shard ${index + 1}/${reports.length}`, {
            maxFailures: config.vitestFailureSummaryMaxTests,
            maxMessageLength: config.vitestFailureSummaryMaxMessageChars,
          })}`,
        );
      }
      process.exitCode = 1;
      return;
    }

    const baseConfigPath = join(temporaryDirectory, "quality-gates-main.json");
    let baseConfig;
    try {
      baseConfig = runGit(["show", `${baseSha}:config/quality-gates.json`]);
    } catch {
      baseConfig = "{}\n";
    }
    await writeFile(baseConfigPath, baseConfig);
    const coverageRoot = join(temporaryDirectory, "coverage");
    const { mkdir, cp } = await import("node:fs/promises");
    await mkdir(coverageRoot);
    for (const [index, item] of reports.entries()) {
      await cp(item.coveragePath, join(coverageRoot, `shard-${index + 1}`), { recursive: true });
    }
    const aggregateStatus = nodeScript(
      "scripts/ci/aggregate-coverage.mjs",
      [coverageRoot, join(ROOT, "config/quality-gates.json"), baseConfigPath],
      { cwd: temporaryDirectory },
    );
    if (aggregateStatus !== 0) {
      console.error("\nAggregated coverage ratchet failed.");
      process.exitCode = aggregateStatus;
      return;
    }

    await recordProof();
    console.log(
      "\nPreflight passed: local gates match CI checks. The merge queue still validates the final merge-group commit.",
    );
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`Preflight failed: ${error.message}`);
    process.exitCode = 1;
  });
}
