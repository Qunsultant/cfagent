// Generated mirrored contract for SupraOps CI machinery (#8878):
// flat manual tests/cicd_gitops_control_integrity_2556.test.ts
// retired into this suite, titles preserved; stale-base +
// successor added-lines pr_closure absorption cases added.
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { readFileSync, existsSync } from "node:fs";
import os from "node:os";
import * as path from "node:path";


describe("GitOps Control Integrity & Redundancy Reduction (#2556)", () => {
  const codeownersPath = path.resolve(__dirname, "../../../../.github/CODEOWNERS");
  const policyGatePath = path.resolve(__dirname, "../../../../.github/workflows/policy-gate.yml");
  const ciPath = path.resolve(__dirname, "../../../../.github/workflows/ci.yml");
  const deployPath = path.resolve(__dirname, "../../../../.github/workflows/deploy.yml");
  const fixerPath = path.resolve(__dirname, "../../../../.github/workflows/self-heal-fixer-nocopilot.yml");

  it("retires .github/CODEOWNERS by rename to archive (#7725)", () => {
    // Owner decision 2026-12-13: every lane authors through the single
    // OpenAIMP account, so code-owner review would be self-review and
    // cannot gate merges. The file is retired by rename (gitops §22),
    // never deleted; cicd.md's ownership table is the record and the
    // Policy Gate is the enforcement. Lane-mapped CODEOWNERS returns
    // only under #4078 if per-lane identities ever exist.
    expect(existsSync(codeownersPath)).toBe(false);
    const archivedPath = path.resolve(
      __dirname,
      "../../../../archive/.github/CODEOWNERS",
    );
    expect(existsSync(archivedPath)).toBe(true);
    const content = readFileSync(archivedPath, "utf-8");
    expect(content).toContain("RETIRED");
    expect(content).toContain("/.github/ @OpenAIMP");
    expect(content).toContain("/scripts/ci/ @OpenAIMP");
    expect(content).toContain("/AGENTS.md @OpenAIMP");
    expect(content).toContain("/docs/agents/ @OpenAIMP");
    expect(content).toContain("/environment.config.json @OpenAIMP");
    expect(content).toContain("/wrangler.jsonc @OpenAIMP");
  });

  it("executes policy evaluation from trusted origin/main in policy-gate.yml", () => {
    expect(existsSync(policyGatePath)).toBe(true);
    const content = readFileSync(policyGatePath, "utf-8");

    // Must evaluate from origin/main to prevent candidate PRs from tampering with evaluator
    expect(content).toMatch(/origin\/main:scripts\/ci\/policy_gate\.py/);
    expect(content).not.toMatch(/run:\s*python3 scripts\/ci\/policy_gate\.py/);
  });

  it("removes broker secrets from PR CI test shards in ci.yml", () => {
    expect(existsSync(ciPath)).toBe(true);
    const content = readFileSync(ciPath, "utf-8");

    // test-shard-pr and test-shard-mq must run without real broker secrets
    const testShardPr = content.split("test-shard-pr:")[1]?.split("test-shard-mq:")[0] ?? "";
    expect(testShardPr).not.toContain("ET_API_KEY");
    expect(testShardPr).not.toContain("ET_API_SECRET");
    expect(testShardPr).not.toContain("ET_BASE_URL");

    const testShardMq = content.split("test-shard-mq:")[1]?.split("test-and-verify:")[0] ?? "";
    expect(testShardMq).not.toContain("ET_API_KEY");
    expect(testShardMq).not.toContain("ET_API_SECRET");
    expect(testShardMq).not.toContain("ET_BASE_URL");
  });

  it("binds deployment to the merge queue's validated tree via push to main (#7096)", () => {
    expect(existsSync(deployPath)).toBe(true);
    const content = readFileSync(deployPath, "utf-8");

    // Deploy triggers directly on push to main (#7096 — the post-merge CI
    // re-run was removed because the merge-group CI already proved the
    // exact tree that lands). The binding is the merge queue, not a
    // workflow_run on CI completion.
    expect(content).toContain("push:");
    expect(content).toContain("branches: [main]");
    expect(content).not.toContain("workflow_run:");
    expect(content).not.toContain("Continuous Integration & Test Verification");
  });

  it("gates post-deploy QA and tag-release on the validated deploy event (#2644, #7096)", () => {
    expect(existsSync(deployPath)).toBe(true);
    const content = readFileSync(deployPath, "utf-8");

    // #7096: the gate is now a push (or manual dispatch) on main, not a
    // workflow_run — the deploy event is the merge landing on main.
    const loadEnvironmentSection = content.split("\n  deploy:")[0] ?? "";
    expect(loadEnvironmentSection).toContain("github.event_name == 'push'");
    expect(loadEnvironmentSection).toContain("github.ref == 'refs/heads/main'");
    expect(loadEnvironmentSection).toContain("github.event_name == 'workflow_dispatch'");

    const qaSmokeSection = content.split("\n  qa-smoke:")[1] ?? "";
    expect(qaSmokeSection).toContain("needs.load-environment.outputs.deploy_allowed == 'true'");

    const tagReleaseSection = content.split("\n  tag-release:")[1]?.split("\n  qa-smoke:")[0] ?? "";
    expect(tagReleaseSection).toContain("needs.load-environment.outputs.deploy_allowed == 'true'");
  });

  it("eliminates automated runner burn by deprecating self-heal-fixer-nocopilot.yml (#7096, #7712)", () => {
    // #7096: the deprecated no-op fixer is DEPRECATED by rename, not
    // deleted — the standing no-deletion rule (gitops §22, gate check (i))
    // forbids file deletion, so the workflow is renamed to a non-.yml
    // name GitHub Actions ignores. The burn is eliminated because the
    // workflow never runs; the file stays frozen until a gate amendment
    // permits its deletion (see the deprecation ledger). #7712 moves the
    // frozen file out of .github/workflows/ into archive/workflows/, so
    // the workflows directory lists only live and retiring workflows.
    expect(existsSync(fixerPath)).toBe(false);
    expect(
      existsSync(
        path.resolve(
          __dirname,
          "../../../../.github/workflows/self-heal-fixer-nocopilot.yml.deprecated"
        )
      )
    ).toBe(false);
    expect(
      existsSync(
        path.resolve(
          __dirname,
          "../../../../archive/workflows/self-heal-fixer-nocopilot.yml.deprecated"
        )
      )
    ).toBe(true);
  });
});

process.env.PYTHONPATH = path.resolve(__dirname, "../../../../scripts/ci");
const scriptArgs = ["-m", "pr_closure"];

type Scenario = {
  file: string;
  patch: string;
  successorFiles: string[];
  contents: Record<string, string>;
  blobs?: Record<string, string>;
  mainSha?: string;
  cwd?: string;
};

// Bundle builder against a stubbed `gh` CLI (PR payloads/files,
// blob shas + contents per path@ref, trees, compare patch).
function runBundle(s: Scenario) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stale-base-"));
  const blobs: Record<string, string> = {
    [`${s.file}@oldhead`]: "blobOld",
    [`${s.file}@mergesha`]: "blobMerge",
    [`${s.file}@main`]: "blobMain",
    [`${s.file}@oldbase`]: "blobBase",
    ...(s.blobs || {}),
  };
  const scenario = {
    pulls: {
      "1": {
        json: {
          head: { sha: "oldhead" },
          base: { sha: "oldbase" },
          title: "Old (#8878)",
          body: "Refs #8878",
          labels: [],
        },
        files: [s.file],
      },
      "2": {
        json: {
          merged: true,
          merge_commit_sha: "mergesha",
          base: { ref: "main" },
          title: "New (#8878)",
          body: "Fixes #8878\nSupersedes #1",
        },
        files: s.successorFiles,
      },
    },
    blobs,
    contents: s.contents,
    compare: {
      files: [{ filename: s.file, patch: s.patch }],
      merge_base_commit: { sha: "oldbase" },
    },
    mainSha: s.mainSha || "main",
  };
  const configPath = path.join(dir, "scenario.json");
  fs.writeFileSync(configPath, JSON.stringify(scenario));
  const stub = `#!/usr/bin/env node
const fs = require("fs");
const scenario = JSON.parse(fs.readFileSync(${JSON.stringify(configPath)}, "utf-8"));
const args = process.argv.slice(2);
const endpoint = args.find((a) => a.startsWith("repos/")) || "";
const jqIdx = args.indexOf("--jq");
const jq = jqIdx >= 0 ? args[jqIdx + 1] : "";
let m;
if ((m = endpoint.match(/\\/pulls\\/(\\d+)\\/files/))) {
  if (jq.includes("previous_filename") && !jq.includes("patch")) {
    // no renames
  } else if (jq.includes("patch")) {
    for (const f of scenario.compare.files)
      console.log(JSON.stringify({ filename: f.filename, patch: f.patch }));
  } else {
    console.log((scenario.pulls[m[1]]?.files || []).join("\\n"));
  }
} else if (/\\/issues\\/\\d+\\/comments/.test(endpoint)) {
  // none
} else if ((m = endpoint.match(/\\/pulls\\/(\\d+)$/))) {
  console.log(JSON.stringify(scenario.pulls[m[1]].json));
} else if ((m = endpoint.match(/\\/contents\\/(.+)\\?ref=(.+)$/))) {
  const key = decodeURIComponent(m[1]) + "@" + m[2];
  if (jq.includes(".sha")) {
    console.log((scenario.blobs || {})[key] || "");
  } else {
    const text = (scenario.contents || {})[key] || "";
    console.log(JSON.stringify({ content: Buffer.from(text).toString("base64"), size: text.length }));
  }
} else if ((m = endpoint.match(/\\/git\\/trees\\/([^?]+)/))) {
  const entries = Object.entries(scenario.blobs || {})
    .filter(([k]) => k.endsWith("@" + m[1]))
    .map(([k, sha]) => [sha, k.slice(0, -m[1].length - 1)]);
  console.log(JSON.stringify({
    truncated: false,
    tree: entries.map(([sha, p]) => ({ sha, path: p, type: "blob" })),
  }));
} else if ((m = endpoint.match(/\\/git\\/blobs\\/(.+)$/))) {
  const entry = Object.entries(scenario.blobs || {}).find(([, sha]) => sha === m[1]);
  const text = entry ? (scenario.contents || {})[entry[0]] || "" : "";
  console.log(JSON.stringify({ content: Buffer.from(text).toString("base64"), size: text.length }));
} else if (/\\/branches\\/[^/]+$/.test(endpoint)) {
  if (jq.includes("commit.sha")) console.log(scenario.mainSha);
  else console.log(JSON.stringify({ commit: { sha: scenario.mainSha } }));
} else if (/^repos\\/[^/]+\\/[^/]+$/.test(endpoint)) {
  if (jq.includes("default_branch")) console.log("main");
  else console.log(JSON.stringify({ default_branch: "main" }));
} else if (endpoint.includes("/compare/")) {
  if (jq.includes("merge_base_commit")) console.log(scenario.compare.merge_base_commit.sha);
  else console.log(JSON.stringify(scenario.compare));
} else {
  console.error("stub gh: unhandled " + endpoint);
  process.exit(1);
}
`;
  fs.writeFileSync(path.join(dir, "gh"), stub, { mode: 0o755 });
  const out = path.join(dir, "bundle.json");
  try {
    execFileSync("python3", [...scriptArgs, "bundle", "1", "2", out], {
      encoding: "utf-8",
      cwd: s.cwd || dir,
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        GITHUB_REPOSITORY: "Qunsultant/cfagent",
      },
    });
    return JSON.parse(fs.readFileSync(out, "utf-8"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function runProof(bundle: Record<string, unknown>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stale-proof-"));
  const file = path.join(dir, "bundle.json");
  fs.writeFileSync(file, JSON.stringify(bundle));
  try {
    const stdout = execFileSync(
      "python3",
      [...scriptArgs, "--successor-proof", file],
      { encoding: "utf-8" },
    );
    return { status: 0, stdout };
  } catch (e: any) {
    return { status: e.status as number, stdout: (e.stdout ?? "").toString() };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const composed: Scenario = {
  file: "src/a.ts",
  patch:
    "@@ -1,2 +1,2 @@\n-const retained = 1;\n+export const feature = 2;\n",
  successorFiles: ["src/a.ts"],
  contents: {
    "src/a.ts@oldbase": "const retained = 1;\n",
    "src/a.ts@oldhead": "export const feature = 2;\n",
    // Successor retained main-side evolution (removed line still
    // present) and carries the old added line: composed delta.
    "src/a.ts@mergesha": "const retained = 1;\nexport const feature = 2;\n",
    "src/a.ts@main": "const retained = 1;\nconst mainOnly = 3;\n",
  },
};

describe("pr_closure stale-base + added-lines (#8878)", () => {
  it("successor touched + added lines covered passes, removed retained", () => {
    const bundle = runBundle(composed);
    expect(bundle.absorption).toHaveLength(1);
    expect(bundle.absorption[0].kind).toBe("successor-evolved");
    expect(bundle.absorption[0].evidence).toContain("added-lines");
    expect(bundle.absorption[0].successor_prs).toEqual([2]);
    expect(runProof(bundle).status).toBe(0);
  });

  it("added line missing in successor merge tree fails closed", () => {
    const bundle = runBundle({
      ...composed,
      contents: {
        ...composed.contents,
        "src/a.ts@mergesha": "const retained = 1;\nconst other = 9;\n",
      },
    });
    expect(bundle.absorption.map((a: any) => a.kind)).toEqual([
      "obsolete-generated",
    ]);
    expect(runProof(bundle).status).toBe(1);
  });

  it("successor did not touch the file: added-lines never qualifies", () => {
    const bundle = runBundle({ ...composed, successorFiles: ["src/b.ts"] });
    expect(bundle.absorption.map((a: any) => a.kind)).toEqual([
      "obsolete-generated",
    ]);
    expect(runProof(bundle).status).toBe(1);
  });

  it("deletion-only delta never qualifies as added-lines", () => {
    const bundle = runBundle({
      ...composed,
      patch: "@@ -1,2 +1,1 @@\n const keep = 0;\n-const retained = 1;\n",
      contents: {
        "src/a.ts@oldbase": "const keep = 0;\nconst retained = 1;\n",
        "src/a.ts@oldhead": "const keep = 0;\n",
        "src/a.ts@mergesha": "const keep = 0;\nconst retained = 1;\n",
        "src/a.ts@main": "const keep = 0;\nconst retained = 1;\n",
      },
    });
    expect(bundle.absorption.map((a: any) => a.kind)).toEqual([
      "obsolete-generated",
    ]);
    expect(runProof(bundle).status).toBe(1);
  });

  it("duplicate added line needs multiplicity in merge tree", () => {
    const bundle = runBundle({
      ...composed,
      patch:
        "@@ -1,2 +1,3 @@\n-const retained = 1;\n+register();\n+register();\n",
      contents: {
        "src/a.ts@oldbase": "const retained = 1;\n",
        "src/a.ts@oldhead": "register();\nregister();\n",
        "src/a.ts@mergesha": "const retained = 1;\nregister();\n",
        "src/a.ts@main": "const retained = 1;\nconst mainOnly = 3;\n",
      },
    });
    expect(bundle.absorption.map((a: any) => a.kind)).toEqual([
      "obsolete-generated",
    ]);
    expect(runProof(bundle).status).toBe(1);
  });

  it("sensitive path absent-symbol added import fails closed", () => {
    const file = "src/payments/charge.ts";
    const bundle = runBundle({
      file,
      patch: "@@ -1,2 +1,2 @@\n-const retained = 1;\n+import { Gone } from './gone';\n",
      successorFiles: [file],
      contents: {
        [`${file}@oldbase`]: "const retained = 1;\n",
        [`${file}@oldhead`]: "import { Gone } from './gone';\n",
        [`${file}@mergesha`]: "const retained = 1;\nconst successorOnly = 1;\n",
        [`${file}@main`]: "const mainOnly = 3;\n",
      },
    });
    expect(bundle.absorption.map((a: any) => a.kind)).toEqual([
      "obsolete-generated",
    ]);
    expect(runProof(bundle).status).toBe(1);
  });

  it("stale-base: historical blob on main + current main evolved passes", () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "stale-repo-"));
    try {
      const git = (...args: string[]) =>
        execFileSync("git", args, { cwd: repo, encoding: "utf-8" }).trim();
      git("init", "-q", "-b", "main");
      git("config", "user.email", "test@example.com");
      git("config", "user.name", "Test");
      fs.mkdirSync(path.join(repo, "src"), { recursive: true });
      fs.writeFileSync(
        path.join(repo, "src/a.ts"),
        "export const v1 = true;\nconst shared = 1;\n",
      );
      git("add", ".");
      git("commit", "-qm", "v1");
      const historicalBlob = git("rev-parse", "HEAD:src/a.ts");
      fs.writeFileSync(
        path.join(repo, "src/a.ts"),
        "export const v2 = true;\nconst shared = 1;\n",
      );
      git("add", ".");
      git("commit", "-qm", "v2 evolved");
      const mainSha = git("rev-parse", "HEAD");
      const mainBlob = git("rev-parse", "HEAD:src/a.ts");

      const bundle = runBundle({
        file: "src/a.ts",
        patch:
          "@@ -1,2 +1,2 @@\n-const v0 = true;\n+export const v1 = true;\n const shared = 1;\n",
        successorFiles: ["src/other.ts"],
        mainSha,
        cwd: repo,
        blobs: {
          "src/a.ts@oldhead": historicalBlob,
          "src/a.ts@main": mainBlob,
        },
        contents: {
          "src/a.ts@oldbase": "const v0 = true;\nconst shared = 1;\n",
          "src/a.ts@oldhead": "export const v1 = true;\nconst shared = 1;\n",
          "src/a.ts@mergesha": "const successorOnly = 1;\n",
          "src/a.ts@main": "export const v2 = true;\nconst shared = 1;\n",
        },
      });
      expect(bundle.absorption).toHaveLength(1);
      expect(bundle.absorption[0].kind).toBe("main-absorbed");
      expect(bundle.absorption[0].evidence).toContain("stale-base");
      expect(bundle.absorption[0].evidence).toContain(mainSha);
      expect(runProof(bundle).status).toBe(0);

      // Same shape, old blob never on main history: fail closed.
      const fake = runBundle({
        file: "src/a.ts",
        patch:
          "@@ -1,2 +1,2 @@\n-const v0 = true;\n+export const v1 = true;\n const shared = 1;\n",
        successorFiles: ["src/other.ts"],
        mainSha,
        cwd: repo,
        blobs: {
          "src/a.ts@oldhead": "1111111111111111111111111111111111111111",
          "src/a.ts@main": mainBlob,
        },
        contents: {
          "src/a.ts@oldbase": "const v0 = true;\nconst shared = 1;\n",
          "src/a.ts@oldhead": "export const v1 = true;\nconst shared = 1;\n",
          "src/a.ts@mergesha": "const successorOnly = 1;\n",
          "src/a.ts@main": "export const v2 = true;\nconst shared = 1;\n",
        },
      });
      expect(fake.absorption.map((a: any) => a.kind)).toEqual([
        "obsolete-generated",
      ]);
      expect(runProof(fake).status).toBe(1);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});

// Historical-lines absorption (#8900): flat manual
// tests/cicd_codeql_tree_dedup_2632.test.ts retired into this
// suite, titles preserved.
/**
 * CI/CD CodeQL Tree Deduplication & Dual Workflow_Run Velocity Guard (#2632).
 *
 * Verifies:
 * 1. codeql.yml implements 24-hour non-transitive tree-hash deduplication on merge_group,
 *    skipping re-analysis when HEAD^{tree} was already analyzed in a successful CodeQL run.
 * 2. codeql.yml writes the deduplication audit trail to $GITHUB_STEP_SUMMARY.
 * 3. auto-update-prs-app.yml is retired (#7712): it no longer reacts to CI
 *    or CodeQL completions, and PRs are evaluated and enqueued by
 *    auto-merge-trusted.yml on gate completions instead.
 */

const codeqlYml = readFileSync(
  new URL("../../../../.github/workflows/codeql.yml", import.meta.url),
  "utf-8"
);

describe("CodeQL Tree Deduplication & Dual Workflow_Run Auto-Enqueue (#2632)", () => {
  it("implements 24h tree-hash deduplication on merge_group in codeql.yml (#2632)", () => {
    expect(codeqlYml).toContain("git rev-parse 'HEAD^{tree}'");
    expect(codeqlYml).toContain("tree_already_analyzed");
    expect(codeqlYml).toContain("24 hours ago");
    expect(codeqlYml).toContain("GITHUB_STEP_SUMMARY");
    expect(codeqlYml).toContain("steps.docs.outputs.tree_already_analyzed != 'true'");
  });

  it("skips CodeQL initialization, autobuild, and analysis when tree is already analyzed (#2632)", () => {
    expect(codeqlYml).toMatch(/Initialize CodeQL[\s\S]*?tree_already_analyzed != 'true'/);
    expect(codeqlYml).toMatch(/Autobuild[\s\S]*?tree_already_analyzed != 'true'/);
    expect(codeqlYml).toMatch(/Perform CodeQL Analysis[\s\S]*?tree_already_analyzed != 'true'/);
  });

  it("no longer reacts to CI or CodeQL completions — retired (#4264, #7712)", () => {
    // #2632 wired workflow_run so the bot woke on CI/CodeQL completion. #4264
    // removed every automatic trigger; #7712 retired the file. Gate
    // completions wake auto-merge-trusted.yml's enrollment instead, and the
    // queue is the only rebuilder.
    expect(
      existsSync(new URL("../../../../.github/workflows/auto-update-prs-app.yml", import.meta.url))
    ).toBe(false);
    expect(
      existsSync(new URL("../../../../.github/workflows/auto-update-prs-app.yml.deprecated", import.meta.url))
    ).toBe(true);
  });
});

describe("pr_closure historical-lines (#8900)", () => {
  it("added line historical on main + current main evolved passes; never-on-main fails", () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "hist-repo-"));
    try {
      const git = (...args: string[]) =>
        execFileSync("git", args, { cwd: repo, encoding: "utf-8" }).trim();
      git("init", "-q", "-b", "main");
      git("config", "user.email", "test@example.com");
      git("config", "user.name", "Test");
      fs.mkdirSync(path.join(repo, "src"), { recursive: true });
      fs.writeFileSync(
        path.join(repo, "src/a.ts"),
        "export const landed = 1;\nconst shared = 1;\n",
      );
      git("add", ".");
      git("commit", "-qm", "landed");
      fs.writeFileSync(
        path.join(repo, "src/a.ts"),
        "export const evolved = 2;\nconst shared = 1;\n",
      );
      git("add", ".");
      git("commit", "-qm", "evolved");
      const mainSha = git("rev-parse", "HEAD");
      const mainBlob = git("rev-parse", "HEAD:src/a.ts");
      const scenario = (addedLine: string) => ({
        file: "src/a.ts",
        patch:
          "@@ -1,2 +1,2 @@\n-const v0 = true;\n+" + addedLine + "\n const shared = 1;\n",
        successorFiles: ["src/other.ts"],
        mainSha,
        cwd: repo,
        blobs: {
          "src/a.ts@oldhead": "2222222222222222222222222222222222222222",
          "src/a.ts@main": mainBlob,
        },
        contents: {
          "src/a.ts@oldbase": "const v0 = true;\nconst shared = 1;\n",
          "src/a.ts@oldhead": addedLine + "\nconst shared = 1;\n",
          "src/a.ts@mergesha": "const successorOnly = 1;\n",
          "src/a.ts@main": "export const evolved = 2;\nconst shared = 1;\n",
        },
      });
      const bundle = runBundle(scenario("export const landed = 1;"));
      expect(bundle.absorption).toHaveLength(1);
      expect(bundle.absorption[0].kind).toBe("main-absorbed");
      expect(bundle.absorption[0].evidence).toContain("historical-lines");
      expect(runProof(bundle).status).toBe(0);
      const never = runBundle(scenario("export const neverLanded = 9;"));
      expect(never.absorption.map((a: any) => a.kind)).toEqual([
        "obsolete-generated",
      ]);
      expect(runProof(never).status).toBe(1);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
