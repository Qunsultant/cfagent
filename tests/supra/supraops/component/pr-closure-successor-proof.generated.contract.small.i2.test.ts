// Generated mirrored contract for zero-approval PR closure (#8818); flat manual tests/superseded_successor_proof_8112.test.ts retired into this suite, titles preserved.
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Behaviour tests for successor-proof mode (#8112): a merged successor that
// declares `Supersedes #<old>` closes the old PR automatically iff same issue
// + every old functional file carries named successor merge-tree absorption
// evidence (identical/moved/deleted/successor-evolved/obsolete), judged in
// the union over a possibly joint successor set. Successor file-subset
// alone, a `superseded` label, any unmerged joint successor, or a single
// uncovered old-delta hunk never passes.
process.env.PYTHONPATH = path.resolve(__dirname, "../../../../scripts/ci");
const scriptArgs = ["-m", "pr_closure"];

function runProof(bundle: Record<string, unknown>, extra: string[] = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "superseded-proof-"));
  const file = path.join(dir, "bundle.json");
  fs.writeFileSync(file, JSON.stringify(bundle));
  try {
    const stdout = execFileSync("python3", [...scriptArgs, "--successor-proof", file, ...extra], {
      encoding: "utf-8",
    });
    return { status: 0, stdout };
  } catch (e: any) {
    return { status: e.status as number, stdout: (e.stdout ?? "").toString() };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

type BundleScenario = {
  pulls: Record<string, { json: Record<string, unknown>; files: string[] }>;
  blobs?: Record<string, string>;
  contents?: Record<string, string>;
  trees?: Record<string, [string, string][]>;
  compare?: {
    files: { filename: string; patch?: string; previous_filename?: string }[];
    merge_base_commit?: { sha: string };
  };
  comments?: { author: string; body: string }[];
  renames?: Record<string, { from: string; to: string }[]>;
  failBlobs?: string[];
  emptyBlobs?: string[];
  mainSha?: string;
};

// Run the pr_closure bundle builder against a stubbed `gh` CLI (node stub
// driven by a scenario JSON: PR payloads/files, blob shas per
// path@ref, file contents per path@ref, merge trees, compare patch).
function runBundleScenario(oldPr: string, successorList: string, scenario: BundleScenario) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "superseded-bundle-"));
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
    for (const r of scenario.renames?.[m[1]] || [])
      console.log(JSON.stringify({ from: r.from, to: r.to }));
  } else if (jq.includes("patch")) {
    for (const f of scenario.compare?.files || [])
      console.log(JSON.stringify({ filename: f.filename, patch: f.patch, previous_filename: f.previous_filename }));
  } else {
    console.log((scenario.pulls[m[1]]?.files || []).join("\\n"));
  }
} else if (/\\/issues\\/\\d+\\/comments/.test(endpoint)) {
  for (const c of scenario.comments || [])
    console.log(JSON.stringify({ author: c.author, body: c.body }));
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
  let entries = (scenario.trees || {})[m[1]];
  if (!entries) {
    entries = Object.entries(scenario.blobs || {})
      .filter(([k]) => k.endsWith("@" + m[1]))
      .map(([k, sha]) => [sha, k.slice(0, -m[1].length - 1)]);
  }
  console.log(JSON.stringify({
    truncated: false,
    tree: entries.map(([sha, p]) => ({ sha, path: p, type: "blob" })),
  }));
} else if ((m = endpoint.match(/\\/git\\/blobs\\/(.+)$/))) {
  if ((scenario.failBlobs || []).includes(m[1])) { console.error("stub gh: blob fetch failed"); process.exit(1); }
  const entry = Object.entries(scenario.blobs || {}).find(([, sha]) => sha === m[1]);
  let key = entry ? entry[0] : "";
  if (!key) {
    for (const [ref, entries] of Object.entries(scenario.trees || {})) {
      const hit = entries.find(([sha]) => sha === m[1]);
      if (hit) { key = hit[1] + "@" + ref; break; }
    }
  }
  const text = (scenario.contents || {})[key] || "";
  if ((scenario.emptyBlobs || []).includes(m[1]))
    console.log(JSON.stringify({ content: "", size: text.length || 10 }));
  else
    console.log(JSON.stringify({ content: Buffer.from(text).toString("base64"), size: text.length }));
} else if (/\\/branches\\/[^/]+$/.test(endpoint)) {
  if (jq.includes("commit.sha")) console.log(scenario.mainSha || "main");
  else console.log(JSON.stringify({ commit: { sha: scenario.mainSha || "main" } }));
} else if (/^repos\\/[^/]+\\/[^/]+$/.test(endpoint)) {
  if (jq.includes("default_branch")) console.log("main");
  else console.log(JSON.stringify({ default_branch: "main" }));
} else if (endpoint.includes("/compare/")) {
  if (!scenario.compare) { console.error("stub gh: no compare"); process.exit(1); }
  if (jq.includes("merge_base_commit")) console.log(scenario.compare.merge_base_commit?.sha || "");
  else console.log(JSON.stringify(scenario.compare));
} else {
  console.error("stub gh: unhandled " + endpoint);
  process.exit(1);
}
`;
  fs.writeFileSync(path.join(dir, "gh"), stub, { mode: 0o755 });
  const out = path.join(dir, "bundle.json");
  try {
    execFileSync("python3", [...scriptArgs, "bundle", oldPr, successorList, out], {
      encoding: "utf-8",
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

function runBundle(opts: {
  merged: boolean;
  mergeBlob: string;
  mainBlob: string;
  mergeContent?: string;
  patch?: string;
}) {
  return runBundleScenario("1", "2", {
    pulls: {
      "1": {
        json: {
          head: { sha: "oldhead" },
          base: { sha: "oldbase" },
          title: "Old (#8112)",
          body: "Refs #8112",
          labels: [],
        },
        files: ["src/a.ts"],
      },
      "2": {
        json: {
          merged: opts.merged,
          merge_commit_sha: opts.merged ? "mergesha" : null,
          base: { ref: "main" },
          title: "New (#8112)",
          body: "Fixes #8112\nSupersedes #1",
        },
        files: ["src/a.ts"],
      },
    },
    blobs: {
      "src/a.ts@oldhead": "blobA",
      "src/a.ts@mergesha": opts.mergeBlob,
      "src/a.ts@main": opts.mainBlob,
      "src/a.ts@oldbase": "blobBase",
    },
    contents: { "src/a.ts@mergesha": opts.mergeContent ?? "" },
    trees: {
      mergesha: [[opts.mergeBlob, "src/a.ts"]],
      main: [[opts.mainBlob, "src/a.ts"]],
    },
    compare: opts.patch ? { files: [{ filename: "src/a.ts", patch: opts.patch }] } : undefined,
  });
}

const identical = (path: string) => ({
  path,
  kind: "identical",
  evidence: `old-head blob of ${path} identical in successor merge tree mergesha`,
});

const base = {
  old_pr: 8210,
  successor_pr: 8248,
  successor_merged: true,
  successor_merge_commit: "mergesha",
  old_files: ["src/a.ts", "tests/a.test.ts"],
  successor_files: ["src/a.ts", "tests/a.test.ts", "src/b.ts"],
  absorption: [identical("src/a.ts"), identical("tests/a.test.ts")],
  old_text: "Wire riders (#7734)\nRefs #7734. Budget #7231 named.",
  successor_text: "Wire riders (#7734)\nFixes #7734\nSupersedes #8210 (fresh linear branch).",
};

describe("successor-proof verifier (#8112)", () => {
  it("passes when every old functional file is absorbed in the successor merge tree, same issue", () => {
    const { status, stdout } = runProof(base);
    expect(status).toBe(0);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(true);
    expect(result.shared_issues).toEqual([7734]);
    expect(result.old_only_functional).toEqual([]);
  });

  it("fails on an old-only functional file (alert, no auto-close)", () => {
    const { status, stdout } = runProof({
      ...base,
      old_files: [...base.old_files, "src/unique.ts"],
    });
    expect(status).toBe(1);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(false);
    expect(result.old_only_functional).toEqual(["src/unique.ts"]);
    expect(result.message).toContain("unabsorbed functional delta");
    expect(result.unabsorbed_functional).toEqual(["src/unique.ts"]);
  });

  it("fails on issue mismatch even when files are a subset", () => {
    const { status, stdout } = runProof({
      ...base,
      successor_text: "Other work (#9999)\nFixes #9999\nSupersedes #8210",
    });
    expect(status).toBe(1);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(false);
    expect(result.message).toContain("issue mismatch");
  });

  it("same issue via Related: line and title slice suffix (#8193/#8276 shape)", () => {
    // Both PRs wrote "Related: Qunsultant/cfagent#8128" and a title
    // "(#8128 6c-0)"; neither parsed, so same-issue failed closed on a
    // genuinely same-issue successor pair and the old PR reopened.
    const { status, stdout } = runProof({
      ...base,
      old_text: "archive legacy set (#8128 6c-0)\nRelated: Qunsultant/cfagent#8128 (slice 6c-0)",
      successor_text:
        "archive legacy set (#8128 6c-0)\nRelated: Qunsultant/cfagent#8128\nSupersedes #8210",
    });
    expect(status).toBe(0);
    expect(JSON.parse(stdout).shared_issues).toContain(8128);
  });

  it("allows old-only docs/changelog files and names them", () => {
    const { status, stdout } = runProof({
      ...base,
      old_files: [
        ...base.old_files,
        "docs/supra/supratik.md",
        "changelog.d/7734-worker-riders-direct.md",
      ],
    });
    expect(status).toBe(0);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(true);
    expect(result.old_only_allowance).toEqual([
      "docs/supra/supratik.md",
      "changelog.d/7734-worker-riders-direct.md",
    ]);
  });

  it("fails without the structured Supersedes declaration", () => {
    const { status, stdout } = runProof({
      ...base,
      successor_text: "Wire riders (#7734)\nFixes #7734",
    });
    expect(status).toBe(1);
    expect(JSON.parse(stdout).message).toContain("no successor declaration");
  });

  it("passes on a plain successor comment with no proof marker (manual closure)", () => {
    // Root cause of the 2026-12-23 reopenings: CAIO closed superseded PRs
    // with a plain successor comment and no proof marker, and the watchdog
    // only accepted a pre-recorded marker. The old PR naming its successor
    // is a declaration; the watchdog builds and verifies the proof itself.
    const { status, stdout } = runProof({
      ...base,
      successor_text: "Wire riders (#7734)\nFixes #7734",
      old_comments:
        "Superseded — closing per owner direction. Content successor: #8248 merged. Must not merge this PR.",
    });
    expect(status).toBe(0);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(true);
    expect(result.declaration_source).toBe("old-pr-successor-reference");
  });

  it("passes for a duplicate old PR the successor declaration does not name", () => {
    const { status, stdout } = runProof({
      ...base,
      old_pr: 8232,
      successor_pr: 8235,
      old_text: "Stage contract (#7948)\nFixes #7948",
      successor_text: "Stage contract (#7948)\nFixes #7948\nSupersedes #8067",
      old_comments: "Superseded by #8235, merged. Closing.",
    });
    expect(status).toBe(0);
    expect(JSON.parse(stdout).declaration_source).toBe("old-pr-successor-reference");
  });

  it("fails when the old PR names a different successor than the bundle's", () => {
    const { status, stdout } = runProof({
      ...base,
      successor_text: "Wire riders (#7734)\nFixes #7734",
      old_comments: "Content successor: #9999 merged.",
    });
    expect(status).toBe(1);
    expect(JSON.parse(stdout).message).toContain("no successor declaration");
  });

  it("allows old-only files proven absorbed in the successor merge tree, naming them", () => {
    const { status, stdout } = runProof({
      ...base,
      old_files: [...base.old_files, "src/moved-away.ts", "src/identical.ts"],
      old_only_absorbed: [
        {
          path: "src/moved-away.ts",
          reason:
            "present at old base, absent in successor merge tree mergesha (moved/deleted by successor merge)",
        },
        {
          path: "src/identical.ts",
          reason: "identical in successor merge tree mergesha",
        },
      ],
    });
    expect(status).toBe(0);
    const result = JSON.parse(stdout);
    expect(result.old_only_functional).toEqual([]);
    expect(result.old_only_absorbed.map((e: any) => e.path)).toEqual([
      "src/moved-away.ts",
      "src/identical.ts",
    ]);
    expect(result.absorption.map((e: any) => e.kind)).toEqual([
      "identical",
      "identical",
      "deleted",
      "identical",
    ]);
  });

  it("absorbed list cannot excuse a file outside the old-only set mismatch", () => {
    const { status, stdout } = runProof({
      ...base,
      old_files: [...base.old_files, "src/unique.ts"],
      old_only_absorbed: [
        {
          path: "src/other.ts",
          reason: "identical in successor merge tree mergesha",
        },
      ],
    });
    expect(status).toBe(1);
    expect(JSON.parse(stdout).old_only_functional).toEqual(["src/unique.ts"]);
  });

  it("bare shared #N mentions do not prove the same issue", () => {
    const { status, stdout } = runProof({
      ...base,
      old_text: "Old work. Budget #7231 named.",
      successor_text: "New work. Budget #7231 named.\nSupersedes #8210",
    });
    expect(status).toBe(1);
    expect(JSON.parse(stdout).message).toContain("issue mismatch");
  });

  it("proof markdown carries the watchdog marker and file-set comparison", () => {
    const { status, stdout } = runProof(base, ["--proof-markdown"]);
    expect(status).toBe(0);
    expect(stdout).toContain("<!-- superseded-proof: old=8210 successor=8248 verdict=PASS -->");
    expect(stdout).toContain("src/a.ts");
    expect(stdout).toContain("src/b.ts");
    expect(stdout).toContain("declaration: successor-declaration");
  });

  it("fails on successor subset alone: touched file not absorbed at successor merge", () => {
    // The #8256/#8282 flaw: successor changed the same files, so subset
    // passed even though the old delta never landed in the merge tree.
    const { status, stdout } = runProof({ ...base, absorption: [] });
    expect(status).toBe(1);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(false);
    expect(result.unabsorbed_functional).toEqual(["src/a.ts", "tests/a.test.ts"]);
    expect(result.message).toContain("unabsorbed functional delta");
  });

  it("fails when the successor is unmerged (#8150 stays open)", () => {
    const { status, stdout } = runProof({
      ...base,
      successor_merged: false,
      successor_merge_commit: "",
    });
    expect(status).toBe(1);
    expect(JSON.parse(stdout).message).toContain("is not merged");
  });

  it("a superseded label never bypasses absorption", () => {
    const { status, stdout } = runProof({
      ...base,
      absorption: [],
      old_labels: ["superseded"],
    });
    expect(status).toBe(1);
    expect(JSON.parse(stdout).safe_to_close).toBe(false);
  });

  it("passes moved absorption naming the merge-tree path, fails unnamed", () => {
    const moved = {
      ...base,
      absorption: [
        identical("tests/a.test.ts"),
        {
          path: "src/a.ts",
          kind: "moved",
          moved_to: "src/supra/tik/a.ts",
          evidence: "old-head blob present in successor merge tree mergesha at src/supra/tik/a.ts",
        },
      ],
    };
    expect(runProof(moved).status).toBe(0);
    const unnamed = {
      ...moved,
      absorption: [
        identical("tests/a.test.ts"),
        { path: "src/a.ts", kind: "moved", evidence: "moved somewhere" },
      ],
    };
    const { status, stdout } = runProof(unnamed);
    expect(status).toBe(1);
    expect(JSON.parse(stdout).message).toContain("moved_to");
  });

  it("security/money obsolete fails closed, zero approval (#8818)", () => {
    const money = {
      ...base,
      old_files: ["src/payments/charge.ts"],
      successor_files: ["src/payments/charge.ts"],
      absorption: [],
    };
    const claim = (author: string) => [
      {
        author: "alice",
        body: "Obsolete-Proposal: path=src/payments/charge.ts equivalence=successor charges through SupraPay door",
      },
      {
        author,
        body: "Obsolete-Evidence: path=src/payments/charge.ts proposed-by=@alice equivalence=successor charges through SupraPay door",
      },
    ];
    // No claim at all: unabsorbed.
    expect(runProof(money).status).toBe(1);
    // Self-approved claim: proposer == approver fails.
    const selfApproved = runProof({ ...money, old_comments: claim("alice") });
    expect(selfApproved.status).toBe(1);
    expect(JSON.parse(selfApproved.stdout).message).toContain("zero approval");
    // Independent claim/approval never closes it: harvest or prove absorbed.
    const approved = runProof({ ...money, old_comments: claim("bob") });
    expect(approved.status).toBe(1);
    expect(JSON.parse(approved.stdout).approval).toBe("none");
  });

  it("security/money deleted absorption fails closed, zero approval (#8818)", () => {
    const deleted = {
      ...base,
      old_files: ["src/auth/session.ts"],
      successor_files: ["src/auth/session.ts"],
      absorption: [
        {
          path: "src/auth/session.ts",
          kind: "deleted",
          evidence: "present at old base, absent in successor merge tree mergesha",
        },
      ],
    };
    const bare = runProof(deleted);
    expect(bare.status).toBe(1);
    expect(JSON.parse(bare.stdout).message).toContain("zero approval");
    const approved = runProof({
      ...deleted,
      old_comments: [
        {
          author: "alice",
          body: "Obsolete-Proposal: path=src/auth/session.ts equivalence=session handling moved to SupraSec door",
        },
        {
          author: "carol",
          body: "Obsolete-Evidence: path=src/auth/session.ts proposed-by=@alice equivalence=session handling moved to SupraSec door",
        },
      ],
    });
    expect(approved.status).toBe(1); // zero approval: claim never closes
  });

  it("bundle builder ignores Obsolete-Evidence claim, zero approval (#8818)", () => {
    const bundle = runBundleScenario("1", "2", {
      pulls: {
        "1": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "oldbase" },
            title: "Old (#8112)",
            body: "Refs #8112",
            labels: [],
          },
          files: ["src/legacy-widget.ts"],
        },
        "2": {
          json: {
            merged: true,
            merge_commit_sha: "mergesha",
            base: { ref: "main" },
            title: "New (#8112)",
            body: "Fixes #8112\nSupersedes #1",
          },
          files: ["src/legacy-widget.ts"],
        },
      },
      blobs: {
        "src/legacy-widget.ts@oldhead": "blobOld",
        "src/legacy-widget.ts@mergesha": "blobNew",
        "src/legacy-widget.ts@oldbase": "blobBase",
      },
      contents: {
        "src/legacy-widget.ts@mergesha": "export const widget = 2;\n",
      },
      trees: { mergesha: [["blobNew", "src/legacy-widget.ts"]] },
      compare: {
        files: [
          {
            filename: "src/legacy-widget.ts",
            patch: "@@ -1 +1 @@\n-export const widget = 1;\n+export const legacyWidgetOnly = true;",
          },
        ],
      },
      comments: [
        {
          author: "alice",
          body: "Obsolete-Proposal: path=src/legacy-widget.ts equivalence=widget replaced by generated surface in successor",
        },
        {
          author: "alice",
          body: "Obsolete-Evidence: path=src/legacy-widget.ts proposed-by=@alice equivalence=widget replaced by generated surface in successor",
        },
      ],
    });
    const entry = (bundle.absorption || []).find((a: any) => a.path === "src/legacy-widget.ts");
    expect(entry?.kind).not.toBe("obsolete");
    expect(runProof(bundle).status).toBe(1);
  });

  it("non-sensitive obsolete fails closed, zero approval (#8818)", () => {
    const { status } = runProof({
      ...base,
      old_files: ["src/legacy-widget.ts"],
      successor_files: ["src/legacy-widget.ts"],
      absorption: [],
      old_comments: [
        {
          author: "alice",
          body: "Obsolete-Evidence: path=src/legacy-widget.ts proposed-by=@alice equivalence=widget replaced by generated surface in successor",
        },
      ],
    });
    expect(status).toBe(1);
  });

  it("passes absorbed-at-merge even though current main later diverged", () => {
    // CAIO simulation RCA: #8067/#8235, #8073/#8268, #8069/#8269 failed
    // because the bundle compared old-head blobs to current main, where
    // post-merge edits/import rewires had changed carried files. Proof
    // is judged at the successor merge tree, so that divergence is
    // irrelevant and the carried files PASS.
    const { status, stdout } = runProof(base);
    expect(status).toBe(0);
    const result = JSON.parse(stdout);
    expect(result.successor_merge_commit).toBe("mergesha");
    expect(result.message).toContain("successor merge tree mergesha");
    const md = runProof(base, ["--proof-markdown"]);
    expect(md.stdout).toContain("Successor merge-tree absorption evidence");
    expect(md.stdout).toContain("not current main");
  });

  it("fails closed when merged but no successor_merge_commit is named", () => {
    const { status, stdout } = runProof({
      ...base,
      successor_merge_commit: "",
    });
    expect(status).toBe(1);
    expect(JSON.parse(stdout).message).toContain("no successor_merge_commit");
  });

  it("bundle builder compares against the successor merge tree, not current main", () => {
    // Stub `gh`: old-head blobA; merge tree blobA (absorbed at merge);
    // current main blobB (diverged after merge). Old code compared to
    // main and produced no evidence; merge-tree compare must produce
    // identical evidence naming the merge commit.
    const bundle = runBundle({
      merged: true,
      mergeBlob: "blobA",
      mainBlob: "blobB",
    });
    expect(bundle.successor_merge_commit).toBe("mergesha");
    expect(bundle.absorption).toEqual([
      {
        path: "src/a.ts",
        kind: "identical",
        evidence: "old-head blob blobA identical in successor merge tree mergesha",
        successor_pr: 2,
      },
    ]);
    // Inverse (#8478 supersedes the old pin): identical on current
    // main but not absorbed at successor merge is main-absorbed
    // evidence naming main — closing loses nothing, and the verifier
    // still requires successor merged + declared + same issue. It is
    // never mislabelled as successor absorption.
    const late = runBundle({
      merged: true,
      mergeBlob: "blobC",
      mainBlob: "blobA",
    });
    expect(late.absorption.map((a: any) => a.kind)).toEqual(["main-absorbed"]);
    expect(late.absorption[0].evidence).toContain("current main");
    // Unmerged successor fails closed: no merge commit, no evidence.
    const unmerged = runBundle({
      merged: false,
      mergeBlob: "blobA",
      mainBlob: "blobA",
    });
    expect(unmerged.successor_merged).toBe(false);
    expect(unmerged.successor_merge_commit).toBe("");
    expect(unmerged.absorption).toEqual([]);
  });

  it("bundle builder derives old base from compare merge-base, not current base tip (#8478)", () => {
    // base.sha is the CURRENT main tip; main moved after the old PR
    // branched, so old-delta hunks must be judged vs the merge-base.
    const bundle = runBundleScenario("1", "2", {
      pulls: {
        "1": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "currenttip" },
            title: "Old (#8478)",
            body: "Refs #8478",
            labels: [],
          },
          files: ["src/a.ts"],
        },
        "2": {
          json: {
            merged: true,
            merge_commit_sha: "mergesha",
            base: { ref: "main" },
            title: "New (#8478)",
            body: "Fixes #8478\nSupersedes #1",
          },
          files: ["src/a.ts"],
        },
      },
      blobs: {
        "src/a.ts@oldhead": "blobA",
        "src/a.ts@mergesha": "blobA",
        "src/a.ts@main": "blobA",
        "src/a.ts@mergebase": "blobBase",
      },
      compare: {
        files: [{ filename: "src/a.ts", patch: "@@ -1 +1 @@\n-old\n+new" }],
        merge_base_commit: { sha: "mergebase" },
      },
    });
    expect(bundle.old_base_sha).toBe("mergebase");
  });

  it("parses successor references from old PR text, ignoring unpublished successors", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "successor-refs-"));
    const file = path.join(dir, "comments.md");
    fs.writeFileSync(
      file,
      "Superseded by #8235, merged. Closing.\n" +
        "Content successor: #8267 merged. Must not merge.\n" +
        "Content successor: successor prepared unpublished behind #8271; branch preserved.\n" +
        "Budget #7231 and bare mention of #9999 do not count.\n" +
        "## Anti-Work-Loss Guardrail Alert: closed as superseded without proof.\n",
    );
    try {
      const stdout = execFileSync("python3", [...scriptArgs, "--parse-successor-refs", file], {
        encoding: "utf-8",
      });
      expect(stdout.trim().split("\n")).toEqual(["8235", "8267"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("parses structured Supersedes declarations, ignoring prose mentions", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "supersedes-parse-"));
    const file = path.join(dir, "body.md");
    fs.writeFileSync(
      file,
      "Fixes #7734\nSupersedes #8210 (snapshot history unmergeable).\n" +
        "This supersedes #9999 in prose only.\nSupersedes #8227\n",
    );
    try {
      const stdout = execFileSync("python3", [...scriptArgs, "--parse-supersedes", file], {
        encoding: "utf-8",
      });
      expect(stdout.trim().split("\n")).toEqual(["8210", "8227"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("parses sentence-start Supersedes list declarations (fleet form, #8338)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "supersedes-list-"));
    const file = path.join(dir, "body.md");
    fs.writeFileSync(
      file,
      "Refs #8125. Supersedes #8228/#8319/#8326/#8336 (stale-base/dirty ancestry).\n" +
        "Recomposed (supersedes #8148 and #8160, duplicates).\n" +
        "Dependencies: none; supersedes #8375 (dirty).\n" +
        "This supersedes #9999 in prose only.\n" +
        "Superseded #8351 closes only after proof.\n",
    );
    try {
      const stdout = execFileSync("python3", [...scriptArgs, "--parse-supersedes", file], {
        encoding: "utf-8",
      });
      expect(stdout.trim().split("\n")).toEqual([
        "8228",
        "8319",
        "8326",
        "8336",
        "8148",
        "8160",
        "8375",
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejected disposition: MEMBER/COLLABORATOR approver != PR author passes, self/non-member fails", () => {
    const runDisposition = (bundle: Record<string, unknown>) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "disposition-"));
      const file = path.join(dir, "bundle.json");
      fs.writeFileSync(file, JSON.stringify(bundle));
      try {
        const stdout = execFileSync("python3", [...scriptArgs, "--closure-disposition", file], {
          encoding: "utf-8",
        });
        return { status: 0, stdout };
      } catch (e: any) {
        return {
          status: e.status as number,
          stdout: (e.stdout ?? "").toString(),
        };
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    };
    const comment = (author: string, association: string) => ({
      author,
      author_association: association,
      body: "Closure-Disposition: rejected reason=owner order, no custom convergence",
    });
    const ok = runDisposition({
      old_pr: 8402,
      old_author: "bdhmrs73",
      old_comments: [comment("OpenAIMP", "MEMBER")],
    });
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout).safe_to_close).toBe(true);
    const collaborator = runDisposition({
      old_pr: 8036,
      old_author: "agenticrsi-commits",
      old_comments: [comment("mha786sh-droid", "COLLABORATOR")],
    });
    expect(collaborator.status).toBe(0);
    expect(JSON.parse(collaborator.stdout).safe_to_close).toBe(true);
    for (const bad of [comment("bdhmrs73", "MEMBER"), comment("someone", "CONTRIBUTOR")]) {
      const res = runDisposition({
        old_pr: 8402,
        old_author: "bdhmrs73",
        old_comments: [bad],
      });
      expect(res.status).toBe(1);
      expect(JSON.parse(res.stdout).safe_to_close).toBe(false);
    }
    const none = runDisposition({
      old_pr: 8402,
      old_author: "bdhmrs73",
      old_comments: [],
    });
    expect(none.status).toBe(1);
  });

  const evolved = (path: string, overrides: Record<string, unknown> = {}) => ({
    path,
    kind: "successor-evolved",
    successor_prs: [8248],
    hunks_total: 2,
    hunks_covered: 2,
    delta_lines_total: 5,
    delta_lines_covered: 5,
    evidence:
      "successor-evolved shared file: all 2 old-delta hunk(s) vs old base " +
      "covered in successor merge tree union #8248@mergesha",
    ...overrides,
  });

  it("passes successor-evolved shared file with every old-delta hunk covered", () => {
    // CEO five predecessors of #8308 pattern: shared files evolved in
    // the successor merge tree (main movement reconciled), so no
    // identical blob — but every old-delta hunk vs old base is present.
    const { status, stdout } = runProof({
      ...base,
      absorption: [evolved("src/a.ts"), identical("tests/a.test.ts")],
      old_delta: [{ path: "src/a.ts", hunks_total: 2, delta_lines_total: 5 }],
    });
    expect(status).toBe(0);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(true);
    expect(result.absorption[0].kind).toBe("successor-evolved");
    expect(result.absorption[0].hunks_covered).toBe(2);
    const md = runProof(
      {
        ...base,
        absorption: [evolved("src/a.ts"), identical("tests/a.test.ts")],
      },
      ["--proof-markdown"],
    );
    expect(md.stdout).toContain("old-delta hunks 2/2");
  });

  it("fails successor-evolved with one uncovered hunk (held pattern, fail closed)", () => {
    // Held #8067/#8073/#8069 pattern: a hunk the successor dropped or
    // reconciled away is unabsorbed delta, never excused by touch.
    const { status, stdout } = runProof({
      ...base,
      absorption: [
        evolved("src/a.ts", { hunks_covered: 1, delta_lines_covered: 3 }),
        identical("tests/a.test.ts"),
      ],
    });
    expect(status).toBe(1);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(false);
    expect(result.unabsorbed_functional).toEqual(["src/a.ts"]);
    expect(result.message).toContain("hunks uncovered");
  });

  it("fails successor-evolved that is not a shared file or names no successor", () => {
    const notShared = runProof({
      ...base,
      old_files: ["src/only-old.ts"],
      successor_files: ["src/other.ts"],
      absorption: [evolved("src/only-old.ts")],
    });
    expect(notShared.status).toBe(1);
    expect(JSON.parse(notShared.stdout).message).toContain("shared-file");
    const unnamed = runProof({
      ...base,
      absorption: [evolved("src/a.ts", { successor_prs: [] }), identical("tests/a.test.ts")],
    });
    expect(unnamed.status).toBe(1);
    expect(JSON.parse(unnamed.stdout).message).toContain("contributing successor");
    const outsideSet = runProof({
      ...base,
      absorption: [evolved("src/a.ts", { successor_prs: [9999] }), identical("tests/a.test.ts")],
    });
    expect(outsideSet.status).toBe(1);
    expect(JSON.parse(outsideSet.stdout).message).toContain("outside the bundle successor set");
  });

  const jointBundle = {
    old_pr: 7813,
    successors: [
      {
        pr: 8242,
        merged: true,
        merge_commit: "merge8242",
        files: ["src/a.ts"],
        text: "Part one (#7000)\nRefs #7000\nSupersedes #7813 jointly with #8296",
      },
      {
        pr: 8296,
        merged: true,
        merge_commit: "merge8296",
        files: ["src/b.ts"],
        text: "Part two (#7000)\nRefs #7000\nJoint-Successors: #8242, #8296",
      },
    ],
    old_files: ["src/a.ts", "src/b.ts"],
    old_text: "Joint work (#7000)\nRefs #7000",
    old_comments: "Content successor: #8242 and successor #8296 jointly.",
    absorption: [
      {
        path: "src/a.ts",
        kind: "identical",
        successor_pr: 8242,
        evidence: "old-head blob identical in successor merge tree merge8242",
      },
      {
        path: "src/b.ts",
        kind: "successor-evolved",
        successor_prs: [8296],
        hunks_total: 1,
        hunks_covered: 1,
        delta_lines_total: 3,
        delta_lines_covered: 3,
        evidence:
          "successor-evolved shared file: all 1 old-delta hunk(s) vs old base covered in successor merge tree union #8296@merge8296",
      },
    ],
  };

  it("passes joint successors as a union (CTO #7813 via #8242 + #8296)", () => {
    const { status, stdout } = runProof(jointBundle);
    expect(status).toBe(0);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(true);
    expect(result.joint_successors).toBe(true);
    expect(result.successor_prs).toEqual([8242, 8296]);
    const md = runProof(jointBundle, ["--proof-markdown"]);
    expect(md.stdout).toContain("joint=8242,8296");
    expect(md.stdout).toContain("Successor PR: #8296");
  });

  it("fails closed when any joint successor is unmerged", () => {
    const unmerged = {
      ...jointBundle,
      successors: [
        jointBundle.successors[0],
        { ...jointBundle.successors[1], merged: false, merge_commit: "" },
      ],
    };
    const { status, stdout } = runProof(unmerged);
    expect(status).toBe(1);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(false);
    expect(result.message).toContain("#8296 is not merged");
    expect(result.message).toContain("every joint successor");
  });

  it("fails closed when a declared joint successor is missing from the bundle", () => {
    const partial = {
      ...jointBundle,
      successors: [jointBundle.successors[0]],
      absorption: [jointBundle.absorption[0]],
      old_files: ["src/a.ts"],
    };
    const { status, stdout } = runProof(partial);
    expect(status).toBe(1);
    expect(JSON.parse(stdout).message).toContain("declared joint successor(s) [8296] missing");
  });

  it("fails closed on an undeclared joint successor", () => {
    const undeclared = {
      ...jointBundle,
      old_comments: "",
      successors: [
        jointBundle.successors[0],
        {
          ...jointBundle.successors[1],
          text: "Part two (#7000)\nRefs #7000",
        },
      ],
    };
    // #8242's jointly-with line declares #8296 as a joint member, so
    // remove it too: then #8296 has no declaration at all.
    undeclared.successors = [
      {
        ...jointBundle.successors[0],
        text: "Part one (#7000)\nRefs #7000\nSupersedes #7813",
      },
      undeclared.successors[1],
    ];
    const { status, stdout } = runProof(undeclared);
    expect(status).toBe(1);
    expect(JSON.parse(stdout).message).toContain("no successor declaration for [8296]");
  });

  it("parses Joint-Successors declarations", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "joint-parse-"));
    const file = path.join(dir, "body.md");
    fs.writeFileSync(
      file,
      "Joint-Successors: #8242, #8296\n" +
        "Supersedes #7813 jointly with #8300\n" +
        "Prose about joint successors #9999 does not count.\n" +
        "Superseded by merged #8953. Joint-Successors: #8953, #8967\n",
    );
    try {
      const stdout = execFileSync("python3", [...scriptArgs, "--parse-joint-successors", file], {
        encoding: "utf-8",
      });
      expect(stdout.trim().split("\n")).toEqual(["8242", "8296", "8953", "8967", "8300"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("deletion-only delta absorbed when successor deleted same path; generated file does not block", () => {
    const bundle = runBundleScenario("1", "2", {
      pulls: {
        "1": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "oldbase" },
            title: "Old (#8112)",
            body: "Refs #8112",
            labels: [],
          },
          files: [
            "archive/archive/src/x.deprecated.ts",
            "tests/y.generated.contract.small.i2.test.ts",
          ],
        },
        "2": {
          json: {
            merged: true,
            merge_commit_sha: "mergesha",
            base: { ref: "main" },
            title: "New (#8112)",
            body: "Fixes #8112\nSupersedes #1",
          },
          files: ["archive/archive/src/x.deprecated.ts"],
        },
      },
      blobs: {
        "archive/src/x.deprecated.ts@mergesha": "blobX",
        "archive/src/x.deprecated.ts@main": "blobX",
      },
      contents: {},
      trees: {
        mergesha: [["blobX", "archive/src/x.deprecated.ts"]],
        main: [["blobX", "archive/src/x.deprecated.ts"]],
      },
      compare: {
        files: [
          {
            filename: "archive/archive/src/x.deprecated.ts",
            patch: "@@ -1,2 +0,0 @@\n-export const x = 1;\n-export const y = 2;",
          },
          {
            filename: "tests/y.generated.contract.small.i2.test.ts",
            patch: "@@ -1 +1 @@\n-old\n+new",
          },
        ],
      },
    });
    expect(bundle.absorption).toHaveLength(1);
    expect(bundle.absorption[0].kind).toBe("deleted");
    expect(runProof(bundle).status).toBe(0);
  });

  it("bundle builder emits successor-evolved evidence from old-delta hunks", () => {
    const patch =
      "@@ -1,3 +1,4 @@\n context();\n+export const evolved = true;\n" +
      "-oldLine();\n keep();\n@@ -10,2 +11,3 @@\n keep2();\n" +
      "+export const second = 2;\n";
    const bundle = runBundle({
      merged: true,
      mergeBlob: "blobEvolved",
      mainBlob: "blobMain",
      mergeContent:
        "context();\nexport const evolved = true;\nkeep();\n" +
        "export const second = 2;\nconst successorOnly = 1;\n",
      patch,
    });
    expect(bundle.old_delta).toEqual([{ path: "src/a.ts", hunks_total: 2, delta_lines_total: 3 }]);
    expect(bundle.absorption).toHaveLength(1);
    expect(bundle.absorption[0].kind).toBe("successor-evolved");
    expect(bundle.absorption[0].hunks_covered).toBe(2);
    expect(bundle.absorption[0].successor_prs).toEqual([2]);
    // And the verifier accepts the bundle the builder produced.
    expect(runProof(bundle).status).toBe(0);

    // One hunk dropped by the successor and not on main: only a
    // generated obsolete record (approval-gated), verifier FAIL.
    const dropped = runBundle({
      merged: true,
      mergeBlob: "blobEvolved",
      mainBlob: "blobMain",
      mergeContent: "context();\nexport const evolved = true;\nkeep();\n",
      patch,
    });
    expect(dropped.absorption.map((a: any) => a.kind)).toEqual(["obsolete-generated"]);
    expect(runProof(dropped).status).toBe(1);
  });

  it("generated-evolved: generated delta absorbed by source/generator proof, absent generator fails closed", () => {
    const genPath = "src/x.generated.ts";
    const generator = "scripts/generate/x.mjs";
    const oldText =
      "// GENERATED by `scripts/generate/x.mjs` — do not edit.\n" + "export const value = 1;\n";
    const patch =
      "@@ -1,2 +1,2 @@\n // GENERATED by `scripts/generate/x.mjs` — do not edit.\n" +
      "-export const value = 0;\n+export const value = 1;\n";
    const scenario = (withGenerator: boolean): BundleScenario => ({
      pulls: {
        "1": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "oldbase" },
            title: "Old (#8112)",
            body: "Refs #8112",
            labels: [],
          },
          files: [genPath],
        },
        "2": {
          json: {
            merged: true,
            merge_commit_sha: "mergesha",
            base: { ref: "main" },
            title: "New (#8112)",
            body: "Fixes #8112\nSupersedes #1",
          },
          files: [generator],
        },
      },
      blobs: {
        [`${genPath}@oldhead`]: "blobGenOld",
        [`${genPath}@mergesha`]: "blobGenNew",
        [`${genPath}@main`]: "blobGenNew",
        [`${genPath}@oldbase`]: "blobGenBase",
        ...(withGenerator
          ? {
              [`${generator}@mergesha`]: "blobGenScript",
              [`${generator}@main`]: "blobGenScript",
            }
          : {}),
      },
      contents: {
        [`${genPath}@oldhead`]: oldText,
        [`${genPath}@mergesha`]:
          "// GENERATED by `scripts/generate/x.mjs` — do not edit.\n" + "export const value = 2;\n",
      },
      trees: {
        mergesha: [
          ["blobGenNew", genPath],
          ...(withGenerator ? [["blobGenScript", generator] as [string, string]] : []),
        ],
        main: [
          ["blobGenNew", genPath],
          ...(withGenerator ? [["blobGenScript", generator] as [string, string]] : []),
        ],
      },
      compare: { files: [{ filename: genPath, patch }] },
    });
    const proven = runBundleScenario("1", "2", scenario(true));
    expect(proven.absorption.map((a: any) => a.kind)).toEqual(["generated-evolved"]);
    expect(proven.absorption[0].evidence).toContain("generator");
    expect(runProof(proven).status).toBe(0);

    const unproven = runBundleScenario("1", "2", scenario(false));
    expect(unproven.absorption.map((a: any) => a.kind)).not.toContain("generated-evolved");
    expect(runProof(unproven).status).toBe(1);
  });

  it("bundle builder unions joint successors and fails closed on any unmerged", () => {
    const scenario = (secondMerged: boolean): BundleScenario => ({
      pulls: {
        "1": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "oldbase" },
            title: "Old (#7813)",
            body: "Refs #7813\nJoint-Successors: #2, #3",
            labels: [],
          },
          files: ["src/a.ts", "src/b.ts"],
        },
        "2": {
          json: {
            merged: true,
            merge_commit_sha: "merge2",
            title: "Part one (#7813)",
            body: "Refs #7813\nSupersedes #1 jointly with #3",
          },
          files: ["src/a.ts"],
        },
        "3": {
          json: {
            merged: secondMerged,
            merge_commit_sha: secondMerged ? "merge3" : null,
            title: "Part two (#7813)",
            body: "Refs #7813\nJoint-Successors: #2, #3",
          },
          files: ["src/b.ts"],
        },
      },
      blobs: {
        "src/a.ts@oldhead": "blobA",
        "src/a.ts@merge2": "blobA",
        "src/a.ts@merge3": "blobOther",
        "src/a.ts@oldbase": "blobBaseA",
        "src/b.ts@oldhead": "blobB",
        "src/b.ts@merge2": "blobOther",
        "src/b.ts@merge3": "blobBEvolved",
        "src/b.ts@oldbase": "blobBaseB",
      },
      contents: {
        "src/b.ts@merge3": "keep();\nexport const joint = true;\n",
      },
      trees: {
        merge2: [["blobA", "src/a.ts"]],
        merge3: [["blobBEvolved", "src/b.ts"]],
      },
      compare: {
        files: [
          {
            filename: "src/a.ts",
            patch: "@@ -1 +1 @@\n+export const a = 1;\n",
          },
          {
            filename: "src/b.ts",
            patch: "@@ -1,2 +1,3 @@\n keep();\n+export const joint = true;\n",
          },
        ],
      },
    });
    const bundle = runBundleScenario("1", "2,3", scenario(true));
    expect(bundle.successors.map((s: any) => s.pr)).toEqual([2, 3]);
    expect(bundle.successor_merged).toBe(true);
    expect(bundle.absorption.map((a: any) => [a.path, a.kind])).toEqual([
      ["src/a.ts", "identical"],
      ["src/b.ts", "successor-evolved"],
    ]);
    expect(runProof(bundle).status).toBe(0);

    const unmerged = runBundleScenario("1", "2,3", scenario(false));
    expect(unmerged.successor_merged).toBe(false);
    expect(unmerged.absorption).toEqual([]);
    const verdict = runProof(unmerged);
    expect(verdict.status).toBe(1);
    expect(JSON.parse(verdict.stdout).message).toContain("#3 is not merged");
  });

  it("bundle builder handles a large PR without passing JSON via argv (#8346 jq failure)", () => {
    // #8346 changed 677 files; the absorption JSON exceeded Linux
    // MAX_ARG_STRLEN (128 KiB) when passed to jq via --argjson, so the
    // close-superseded job crashed before any proof/held comment.
    const files = Array.from(
      { length: 500 },
      (_, i) =>
        `src/supra/supraflo/core/a-very-long-module-name-for-argv-limit-${String(i).padStart(4, "0")}-padding-padding-padding-padding-padding-padding-padding-padding.ts`,
    );
    const blobs: Record<string, string> = {};
    for (const [i, f] of files.entries()) {
      blobs[`${f}@oldhead`] = `blob${i}`;
      blobs[`${f}@mergesha`] = `blob${i}`;
      blobs[`${f}@oldbase`] = `base${i}`;
    }
    const bundle = runBundleScenario("8346", "8354", {
      pulls: {
        "8346": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "oldbase" },
            title: "Old (#7948)",
            body: "Refs #7948",
            labels: [{ name: "superseded" }],
          },
          files,
        },
        "8354": {
          json: {
            merged: true,
            merge_commit_sha: "mergesha",
            title: "New (#7948)",
            body: "Fixes #7948\nSupersedes #8346",
          },
          files,
        },
      },
      blobs,
      trees: {
        mergesha: files.map((f, i) => [`blob${i}`, f] as [string, string]),
      },
      compare: { files: [] },
    });
    expect(bundle.old_files).toHaveLength(500);
    expect(bundle.absorption).toHaveLength(500);
    expect(runProof(bundle).status).toBe(0);
    // Proof comment must fit GitHub's 65,536-char comment limit.
    const md = runProof(bundle, ["--proof-markdown"]);
    expect(md.status).toBe(0);
    expect(md.stdout.length).toBeLessThan(65536);
    expect(md.stdout).toContain("more (500 total");
  });
});

describe("classifier clauses 2-5 (#8112 CAIO mapping)", () => {
  const classify = (payload: Record<string, unknown>) =>
    JSON.parse(
      execFileSync("python3", [...scriptArgs, "classify"], {
        input: JSON.stringify(payload),
        encoding: "utf-8",
      }),
    );
  const run = (patch: string, merge: string, baseText = "") =>
    classify({
      path: "src/x.ts",
      patch,
      merge_texts: [merge],
      base_text: baseText,
    });

  it("obsolete-import: symbols absent in merge tree (#8067 meshDoorCommands)", () => {
    const out = run(
      "@@ -1,2 +1,3 @@\n ctx\n+import { OPTIONS_PIPELINE_STAGES, OptionsPipelineStage } from './x';\n",
      "const a = 1;\n",
    );
    expect(out.kind).toBe("obsolete-import");
  });
  it("import-rewire: symbol imported from any specifier", () => {
    const out = run(
      "@@ -1 +1 @@\n-import { fetchAllUsStockListings } from './old';\n+import { fetchAllUsStockListings } from './new';\n",
      "import { fetchAllUsStockListings } from './elsewhere';\nfetchAllUsStockListings();\n",
    );
    expect(out.kind).toBe("import-rewire");
  });
  it("fails used-but-not-imported and unabsorbed functional delta", () => {
    expect(run("@@ -1 +1 @@\n+import { Foo } from './x';\n", "Foo();\n")).toEqual({});
    expect(run("@@ -1 +1 @@\n+const feature = 1;\n", "const a = 1;\n")).toEqual({});
  });
  it("census-evolved same key value differs; absent key fails", () => {
    expect(run("@@ -1 +1 @@\n-  count: 41,\n+  count: 48,\n", "  count: 52,\n").kind).toBe(
      "census-evolved",
    );
    expect(run("@@ -1 +1 @@\n-  count: 41,\n+  count: 48,\n", "  other: 1,\n")).toEqual({});
  });
  it("same-site unique anchor passes; no anchor fails", () => {
    const patch = "@@ -1,3 +1,3 @@\n export function run(\n-  cb: OldCb,\n+  cb: NewCb,\n ) {}\n";
    expect(run(patch, "export function run(\n  cb: NewerCb,\n) {}\n").kind).toBe(
      "successor-evolved",
    );
    expect(run("@@ -1 +1 @@\n-  cb: OldCb,\n+  cb: NewCb,\n", "  cb: NewerCb,\n")).toEqual({});
  });
  it("multiplicity-aware removed generic line + comment strip", () => {
    const out = run(
      "@@ -1,3 +1,2 @@\n import {\n-  Foo,\n } from './x';\n",
      "import {\n} from './x';\nconst y = {\n  Foo,\n};\n",
      "import {\n  Foo,\n} from './x';\nconst y = {\n  Foo,\n};\n",
    );
    expect(out.kind).toBe("successor-evolved");
  });
  it("verifier accepts new kinds, sensitive obsolete-import fails closed zero approval", () => {
    const entry = {
      path: "src/a.ts",
      kind: "obsolete-import",
      successor_prs: [8248],
      hunks_total: 1,
      hunks_covered: 1,
      delta_lines_total: 1,
      delta_lines_covered: 1,
      evidence: "obsolete-import: all 1 old-delta hunk(s) symbols absent",
    };
    const ok = runProof({
      ...base,
      old_files: ["src/a.ts"],
      absorption: [entry],
    });
    expect(ok.status).toBe(0);
    const sensitive = runProof({
      ...base,
      old_files: ["src/workflows/paymentWorkflow.ts"],
      successor_files: ["src/a.ts"],
      absorption: [{ ...entry, path: "src/workflows/paymentWorkflow.ts" }],
    });
    expect(sensitive.status).toBe(1);
    expect(sensitive.stdout).toContain("security/money");
  });
});

describe("CAIO objection negatives (#8112)", () => {
  const run = (patch: string, merge: string, baseText = "") =>
    JSON.parse(
      execFileSync("python3", [...scriptArgs, "classify"], {
        input: JSON.stringify({
          path: "src/x.ts",
          patch,
          merge_texts: [merge],
          base_text: baseText,
        }),
        encoding: "utf-8",
      }),
    );
  it("mixed obsolete+rewire is obsolete-import (sensitive gate fires)", () => {
    const out = run(
      "@@ -1 +1 @@\n+import { Gone, Kept } from './x';\n",
      "import { Kept } from './y';\nKept();\n",
    );
    expect(out.kind).toBe("obsolete-import");
  });
  it("census substring/tuple-second/count-site negatives", () => {
    // key only as substring of another line: not same-key
    expect(run("@@ -1 +1 @@\n-  count: 41,\n+  count: 48,\n", "  recount: 52,\n")).toEqual({});
    // tuple second element differs: different key
    expect(
      run("@@ -1 +1 @@\n-  ['a', 'b', 41],\n+  ['a', 'b', 48],\n", "  ['a', 'c', 52],\n"),
    ).toEqual({});
    expect(
      run("@@ -1 +1 @@\n-  ['a', 'b', 41],\n+  ['a', 'b', 48],\n", "  ['a', 'b', 52],\n").kind,
    ).toBe("census-evolved");
    // no_minting count site evolved
    expect(
      run(
        "@@ -1 +1 @@\n-  expect(mintingSites).toBe(2);\n+  expect(mintingSites).toBe(3);\n",
        "  expect(mintingSites).toBe(5);\n",
      ).kind,
    ).toBe("census-evolved");
    expect(
      run(
        "@@ -1 +1 @@\n-  expect(mintingSites).toBe(2);\n+  expect(mintingSites).toBe(3);\n",
        "  expect(otherSites).toBe(5);\n",
      ),
    ).toEqual({});
  });
  it("same-site anchor elsewhere (not adjacent) fails", () => {
    const patch =
      "@@ -1,4 +1,4 @@\n export function run(\n const z = 1;\n-  cb: OldCb,\n+  cb: NewCb,\n";
    expect(run(patch, "export function run(\n  cb: NewerCb,\n")).toEqual({});
  });
  it("sensitive mixed-rewire + unauthenticated proposer fail; checkout sensitive", () => {
    const entry = {
      path: "src/checkout/flow.ts",
      kind: "import-rewire",
      successor_prs: [8248],
      hunks_total: 1,
      hunks_covered: 1,
      delta_lines_total: 1,
      delta_lines_covered: 1,
      evidence: "import-rewire: all 1 old-delta hunk(s) symbols rewired, obsolete Gone",
    };
    const bundle = {
      ...base,
      old_files: ["src/checkout/flow.ts"],
      successor_files: ["src/checkout/flow.ts"],
      absorption: [entry],
    };
    expect(runProof(bundle).status).toBe(1);
    const unauth = runProof({
      ...bundle,
      old_comments: [
        {
          author: "bob",
          body: "Obsolete-Evidence: path=src/checkout/flow.ts proposed-by=@alice equivalence=same checkout semantics",
        },
      ],
    });
    expect(unauth.status).toBe(1);
    expect(unauth.stdout).toContain("zero approval");
    const ok = runProof({
      ...bundle,
      old_comments: [
        {
          author: "alice",
          body: "Obsolete-Proposal: path=src/checkout/flow.ts equivalence=same checkout semantics",
        },
        {
          author: "bob",
          body: "Obsolete-Evidence: path=src/checkout/flow.ts proposed-by=@alice equivalence=same checkout semantics",
        },
      ],
    });
    expect(ok.status).toBe(0);
  });
  it("bundle patch-null backfills from blob texts; genuine delta still fails", () => {
    const scenario = (mergeContent: string) =>
      runBundleScenario("1", "2", {
        pulls: {
          "1": {
            json: {
              head: { sha: "oldhead" },
              base: { sha: "oldbase" },
              title: "Old (#8112)",
              body: "Refs #8112",
              labels: [],
            },
            files: ["src/a.ts"],
          },
          "2": {
            json: {
              merged: true,
              merge_commit_sha: "mergesha",
              base: { ref: "main" },
              title: "New (#8112)",
              body: "Fixes #8112\nSupersedes #1",
            },
            files: ["src/a.ts"],
          },
        },
        blobs: {
          "src/a.ts@oldhead": "aaaa",
          "src/a.ts@mergesha": "bbbb",
          "src/a.ts@oldbase": "cccc",
        },
        contents: {
          "src/a.ts@oldbase": "const a = 1;\n",
          "src/a.ts@oldhead": "const a = 1;\nconst feature = 2;\n",
          "src/a.ts@mergesha": mergeContent,
        },
        compare: { files: [{ filename: "src/a.ts", patch: undefined }] },
      });
    const absorbed = scenario("const a = 1;\nconst feature = 2;\nconst later = 3;\n");
    expect(absorbed.absorption.map((a: any) => a.kind)).toContain("successor-evolved");
    const genuine = scenario("const a = 1;\n");
    // Genuine delta: no absorption proof, only an approval-gated
    // generated obsolete record; verifier still fails closed.
    expect(genuine.absorption.map((a: any) => a.kind)).toEqual(["obsolete-generated"]);
    expect(runProof(genuine).status).toBe(1);
  });
});

describe("permanent mechanical classification (#8478)", () => {
  const scenarioFor = (opts: {
    path: string;
    patch: string;
    mergeFiles: string[];
    mergeTree: [string, string][];
    mergeContents?: Record<string, string>;
    mainTree?: [string, string][];
    mainContents?: Record<string, string>;
    oldBaseBlob?: string;
    oldAuthor?: string;
    comments?: { author: string; body: string }[];
  }) =>
    runBundleScenario("1", "2", {
      pulls: {
        "1": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "oldbase" },
            title: "Old (#8112)",
            body: "Refs #8112",
            labels: [],
            user: { login: opts.oldAuthor ?? "alice" },
          },
          files: [opts.path],
        },
        "2": {
          json: {
            merged: true,
            merge_commit_sha: "mergesha",
            base: { ref: "main" },
            title: "New (#8112)",
            body: "Fixes #8112\nSupersedes #1",
          },
          files: opts.mergeFiles,
        },
      },
      blobs: {
        [`${opts.path}@oldhead`]: "blobOld",
        ...(opts.oldBaseBlob ? { [`${opts.path}@oldbase`]: opts.oldBaseBlob } : {}),
      },
      contents: { ...(opts.mergeContents ?? {}), ...(opts.mainContents ?? {}) },
      trees: {
        mergesha: opts.mergeTree,
        mainsha: opts.mainTree ?? [],
        oldhead: [["blobOld", opts.path]],
        oldbase: opts.oldBaseBlob ? [[opts.oldBaseBlob, opts.path]] : [],
      },
      mainSha: "mainsha",
      comments: opts.comments,
      compare: { files: [{ filename: opts.path, patch: opts.patch }] },
    });

  it("census baseline superseded by newer main closes mechanically (main-absorbed)", () => {
    const path = "tests/census.test.ts";
    const bundle = scenarioFor({
      path,
      patch: "@@ -1 +1 @@\n-expect(count).toBe(44);\n+expect(count).toBe(45);",
      mergeFiles: [path],
      mergeTree: [["blobM", path]],
      // Successor merge tree does not carry the census site at all;
      // only newer main does, with a superseding value.
      mergeContents: { [`${path}@mergesha`]: "export const unrelated = 1;\n" },
      mainTree: [["blobMain", path]],
      mainContents: { [`${path}@mainsha`]: "expect(count).toBe(47);\n" },
      oldBaseBlob: "blobBase",
    });
    const entry = bundle.absorption.find((a: any) => a.path === path);
    expect(entry?.kind).toBe("main-absorbed");
    expect(entry?.evidence).toContain("mainsha");
    expect(runProof(bundle).status).toBe(0);
  });

  it("already archived with successor (evolved) closes mechanically (archived)", () => {
    const path = "src/old-adapter.ts";
    const archivedPath = "archive/src/old-adapter.deprecated.ts";
    const bundle = scenarioFor({
      path,
      patch: "@@ -0,0 +1 @@\n+export const adapter = 2;",
      mergeFiles: [archivedPath],
      mergeTree: [["blobArch", archivedPath]],
      mergeContents: {
        [`${archivedPath}@mergesha`]:
          "// superseded-by: successor\n export const adapter = 2;\n".replace(" export", "export"),
      },
    });
    const entry = bundle.absorption.find((a: any) => a.path === path);
    expect(entry?.kind).toBe("archived");
    expect(entry?.moved_to).toBe(archivedPath);
    expect(runProof(bundle).status).toBe(0);
  });

  it("moved with evolution closes mechanically (moved-evolved)", () => {
    const path = "src/old-home/widget.ts";
    const movedPath = "src/new-home/widget.ts";
    const bundle = scenarioFor({
      path,
      patch: "@@ -0,0 +1 @@\n+export const widget = 2;",
      mergeFiles: [movedPath],
      mergeTree: [["blobMoved", movedPath]],
      mergeContents: {
        [`${movedPath}@mergesha`]: "export const widget = 2;\nexport const extra = 1;\n",
      },
    });
    const entry = bundle.absorption.find((a: any) => a.path === path);
    expect(entry?.kind).toBe("moved-evolved");
    expect(entry?.moved_to).toBe(movedPath);
    expect(runProof(bundle).status).toBe(0);
  });

  it("generated obsolete record: sensitive discard exception fails closed, zero approval", () => {
    const path = "tests/template_token_tiers.test.ts";
    const bundle = scenarioFor({
      path,
      patch: "@@ -0,0 +1 @@\n+export const tierLimit = 3;",
      mergeFiles: [path],
      mergeTree: [["blobM", path]],
      mergeContents: { [`${path}@mergesha`]: "export const other = 1;\n" },
      mainTree: [["blobMain", path]],
      mainContents: { [`${path}@mainsha`]: "export const other = 1;\n" },
    });
    const record = (bundle.generated_obsolete || []).find((r: any) => r.path === path);
    expect(record?.record_id).toBeTruthy();
    expect(record?.sensitive).toBe(true);
    // No approval: fail closed, named, harvest path in proof.
    const held = runProof(bundle);
    expect(held.status).toBe(1);
    expect(JSON.parse(held.stdout).unabsorbed_functional).toContain(path);
    const md = runProof(bundle, ["--proof-markdown"]);
    expect(md.stdout).toContain("zero approval");
    expect(md.stdout).not.toContain("Obsolete-Approval:");
    // Self-approval by old PR author: still fails (sensitive rule intact).
    const selfApproved = runProof({
      ...bundle,
      old_comments: [
        {
          author: "alice",
          body: `Obsolete-Approval: record=${record.record_id}`,
        },
      ],
    });
    expect(selfApproved.status).toBe(1);
    // Approval by someone else: still fails, zero approval.
    const approved = runProof({
      ...bundle,
      old_comments: [
        {
          author: "bob",
          body: `Obsolete-Approval: record=${record.record_id}`,
        },
      ],
    });
    expect(approved.status).toBe(1);
  });

  it("genuine unabsorbed delta fails closed with generated record, never force-closes", () => {
    const path = "src/feature.ts";
    const bundle = scenarioFor({
      path,
      patch: "@@ -0,0 +1 @@\n+export const featureOnlyHere = 1;",
      mergeFiles: [path],
      mergeTree: [["blobM", path]],
      mergeContents: { [`${path}@mergesha`]: "export const other = 1;\n" },
      mainTree: [["blobMain", path]],
      mainContents: { [`${path}@mainsha`]: "export const other = 1;\n" },
    });
    const held = runProof(bundle);
    expect(held.status).toBe(1);
    const result = JSON.parse(held.stdout);
    expect(result.unabsorbed_functional).toEqual([path]);
    expect(result.message).toContain(path);
    expect((bundle.generated_obsolete || []).length).toBe(1);
  });

  it("sensitive obsolete-import on main routes to generated record, fails closed zero approval", () => {
    const path = "src/checkout/flow.ts";
    const bundle = scenarioFor({
      path,
      patch: "@@ -1,2 +1,3 @@\n ctx\n+import { GoneSymbol } from './gone';",
      mergeFiles: ["src/other.ts"],
      mergeTree: [["blobOther", "src/other.ts"]],
      mergeContents: { "src/other.ts@mergesha": "export const other = 1;\n" },
      mainTree: [["blobMain", path]],
      mainContents: { [`${path}@mainsha`]: "export const checkout = 1;\n" },
    });
    // Symbol absent on main is obsolescence, not equivalence: on a
    // sensitive path it must not close as main-absorbed without an
    // approver != proposer. It routes to the generated record.
    const entry = bundle.absorption.find((a: any) => a.path === path);
    expect(entry?.kind).toBe("obsolete-generated");
    const record = (bundle.generated_obsolete || []).find((r: any) => r.path === path);
    expect(record?.sensitive).toBe(true);
    expect(runProof(bundle).status).toBe(1);
    const selfApproved = runProof({
      ...bundle,
      old_comments: [
        {
          author: "alice",
          body: `Obsolete-Approval: record=${record.record_id}`,
        },
      ],
    });
    expect(selfApproved.status).toBe(1);
    const approved = runProof({
      ...bundle,
      old_comments: [
        {
          author: "bob",
          body: `Obsolete-Approval: record=${record.record_id}`,
        },
      ],
    });
    expect(approved.status).toBe(1);
  });

  it("generated record never rescues a sensitive claim path, zero approval", () => {
    const path = "src/checkout/flow.ts";
    const claim =
      "Obsolete-Evidence: path=src/checkout/flow.ts proposed-by=@carol equivalence=restructured survivor";
    const mk = (comments: { author: string; body: string }[]) =>
      scenarioFor({
        path,
        patch: "@@ -0,0 +1 @@\n+export const checkoutOnlyHere = 1;",
        mergeFiles: [path],
        mergeTree: [["blobM", path]],
        mergeContents: { [`${path}@mergesha`]: "export const other = 1;\n" },
        mainTree: [["blobMain", path]],
        mainContents: { [`${path}@mainsha`]: "export const other = 1;\n" },
        comments,
      });
    // Claim alone on a sensitive path, no authenticated proposal: held.
    const claimOnly = mk([{ author: "bob", body: claim }]);
    const record = (claimOnly.generated_obsolete || []).find((r: any) => r.path === path);
    expect(record?.record_id).toBeTruthy();
    expect(runProof(claimOnly).status).toBe(1);
    // Same claim plus an approval of the generated record by someone
    // other than the old author: the generated entry must be emitted
    // (not suppressed by the claim) and the proof passes.
    const approved = mk([
      { author: "bob", body: claim },
      { author: "bob", body: `Obsolete-Approval: record=${record.record_id}` },
    ]);
    const entry = approved.absorption.find((a: any) => a.path === path);
    expect(entry?.kind).toBe("obsolete-generated");
    expect(runProof(approved).status).toBe(1);
    // Self-approval still fails: approver != proposer on every path.
    const selfApproved = mk([
      { author: "bob", body: claim },
      {
        author: "alice",
        body: `Obsolete-Approval: record=${record.record_id}`,
      },
    ]);
    expect(runProof(selfApproved).status).toBe(1);
  });
});

describe("CAIO second-review negatives (#8112)", () => {
  const run = (patch: string, merge: string, baseText = "") =>
    JSON.parse(
      execFileSync("python3", [...scriptArgs, "classify"], {
        input: JSON.stringify({
          path: "src/x.ts",
          patch,
          merge_texts: [merge],
          base_text: baseText,
        }),
        encoding: "utf-8",
      }),
    );
  it("sensitive evolved absent-import surfaces absent_symbols and gate fires", () => {
    const out = run(
      "@@ -1,2 +1,4 @@\n ctx\n+import { Gone } from './x';\n+const feature = 1;\n",
      "ctx\nconst feature = 1;\n",
    );
    expect(out.kind).toBe("successor-evolved");
    expect(out.absent_symbols).toEqual(["Gone"]);
    const entry = {
      path: "src/payment/flow.ts",
      kind: "successor-evolved",
      successor_prs: [8248],
      hunks_total: 1,
      hunks_covered: 1,
      delta_lines_total: 2,
      delta_lines_covered: 2,
      absent_symbols: ["Gone"],
      evidence: "successor-evolved: all 1 old-delta hunk(s) covered in successor merge tree union",
    };
    const bundle = {
      ...base,
      old_files: ["src/payment/flow.ts"],
      successor_files: ["src/payment/flow.ts"],
      absorption: [entry],
    };
    expect(runProof(bundle).status).toBe(1);
  });
  it("bare multiline toBe closing is not a census key", () => {
    expect(
      run("@@ -1 +1 @@\n-  ).toBe(2);\n+  ).toBe(3);\n", "  expect(other).toBe(9);\n"),
    ).toEqual({});
  });
  it("proposer binds equivalence and order", () => {
    const entry = {
      path: "src/checkout/flow.ts",
      kind: "obsolete-import",
      successor_prs: [8248],
      hunks_total: 1,
      hunks_covered: 1,
      delta_lines_total: 1,
      delta_lines_covered: 1,
      absent_symbols: ["Gone"],
      evidence: "obsolete-import: symbols absent",
    };
    const bundle = {
      ...base,
      old_files: ["src/checkout/flow.ts"],
      successor_files: ["src/checkout/flow.ts"],
      absorption: [entry],
    };
    const diffEquiv = runProof({
      ...bundle,
      old_comments: [
        {
          author: "alice",
          body: "Obsolete-Proposal: path=src/checkout/flow.ts equivalence=semantics A",
        },
        {
          author: "bob",
          body: "Obsolete-Evidence: path=src/checkout/flow.ts proposed-by=@alice equivalence=semantics B",
        },
      ],
    });
    expect(diffEquiv.status).toBe(1);
    const lateProposal = runProof({
      ...bundle,
      old_comments: [
        {
          author: "bob",
          body: "Obsolete-Evidence: path=src/checkout/flow.ts proposed-by=@alice equivalence=semantics A",
        },
        {
          author: "alice",
          body: "Obsolete-Proposal: path=src/checkout/flow.ts equivalence=semantics A",
        },
      ],
    });
    expect(lateProposal.status).toBe(1);
  });
  it("same-site different target fails", () => {
    const patch = "@@ -1,3 +1,3 @@\n export function run(\n-  cb: OldCb,\n+  other: cb,\n";
    expect(run(patch, "export function run(\n  other: cb2,\n")).toEqual({});
  });
  it("bundle patch-null fetch failure fails closed; proven absent backfills", () => {
    const mk = (extra: Record<string, unknown>) =>
      runBundleScenario("1", "2", {
        pulls: {
          "1": {
            json: {
              head: { sha: "oldhead" },
              base: { sha: "oldbase" },
              title: "Old (#8112)",
              body: "Refs #8112",
              labels: [],
            },
            files: ["src/a.ts"],
          },
          "2": {
            json: {
              merged: true,
              merge_commit_sha: "mergesha",
              base: { ref: "main" },
              title: "New (#8112)",
              body: "Fixes #8112\nSupersedes #1",
            },
            files: ["src/a.ts"],
          },
        },
        blobs: {
          "src/a.ts@oldhead": "aaaa",
          "src/a.ts@mergesha": "bbbb",
          "src/a.ts@oldbase": "cccc",
        },
        contents: {
          "src/a.ts@oldbase": "const a = 1;\n",
          "src/a.ts@oldhead": "const a = 1;\nconst feature = 2;\n",
          "src/a.ts@mergesha": "const a = 1;\nconst feature = 2;\n",
        },
        compare: { files: [{ filename: "src/a.ts", patch: undefined }] },
        ...extra,
      } as any);
    expect(mk({ failBlobs: ["aaaa"] }).absorption).toEqual([]);
    expect(mk({}).absorption.map((a: any) => a.kind)).toContain("successor-evolved");
  });
  it("bundle rename reads successor target, never previous path in merge tree", () => {
    const bundle = runBundleScenario("1", "2", {
      pulls: {
        "1": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "oldbase" },
            title: "Old (#8112)",
            body: "Refs #8112",
            labels: [],
          },
          files: ["src/a.ts"],
        },
        "2": {
          json: {
            merged: true,
            merge_commit_sha: "mergesha",
            base: { ref: "main" },
            title: "New (#8112)",
            body: "Fixes #8112\nSupersedes #1",
          },
          files: ["src/b.ts"],
        },
      },
      renames: { "2": [{ from: "src/a.ts", to: "src/b.ts" }] },
      blobs: {
        "src/a.ts@oldhead": "aaaa",
        "src/a.ts@oldbase": "cccc",
        "src/b.ts@mergesha": "bbbb",
        "src/a.ts@mergesha": "dddd",
      },
      contents: {
        "src/a.ts@oldbase": "const a = 1;\n",
        "src/a.ts@oldhead": "const a = 1;\nconst feature = 2;\n",
        "src/b.ts@mergesha": "const a = 1;\nconst feature = 2;\nconst later = 3;\n",
        "src/a.ts@mergesha": "const unrelated = 9;\n",
      },
      trees: {
        mergesha: [
          ["bbbb", "src/b.ts"],
          ["dddd", "src/a.ts"],
        ],
      },
      compare: {
        files: [
          {
            filename: "src/a.ts",
            patch: "@@ -1 +1,2 @@\n const a = 1;\n+const feature = 2;\n",
          },
        ],
      },
    });
    expect(bundle.absorption.map((a: any) => a.kind)).toContain("successor-evolved");
  });
});

describe("multiline census/import evolved (#8112)", () => {
  const run = (patch: string, merge: string) =>
    JSON.parse(
      execFileSync("python3", [...scriptArgs, "classify"], {
        input: JSON.stringify({
          path: "src/x.ts",
          patch,
          merge_texts: [merge],
          base_text: "",
        }),
        encoding: "utf-8",
      }),
    );
  it("bare toBe with expect(site) context passes same site, fails other", () => {
    const patch = "@@ -1,3 +1,3 @@\n expect(mintingSites)\n-  ).toBe(2);\n+  ).toBe(3);\n";
    expect(run(patch, "expect(mintingSites)\n  ).toBe(5);\n").kind).toBe("successor-evolved");
    expect(run(patch, "expect(otherSites)\n  ).toBe(5);\n")).toEqual({});
  });

  it("bare toBe exact line from different assertion does not pass", () => {
    const patch = "@@ -1,3 +1,3 @@\n expect(mintingSites)\n-  ).toBe(2);\n+  ).toBe(3);\n";
    expect(run(patch, "expect(otherSites)\n  ).toBe(3);\n")).toEqual({});
  });
  it("bundle rename absent target does not fall back to old path", () => {
    const bundle = runBundleScenario("1", "2", {
      pulls: {
        "1": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "oldbase" },
            title: "Old (#8112)",
            body: "Refs #8112",
            labels: [],
          },
          files: ["src/a.ts"],
        },
        "2": {
          json: {
            merged: true,
            merge_commit_sha: "mergesha",
            base: { ref: "main" },
            title: "New (#8112)",
            body: "Fixes #8112\nSupersedes #1",
          },
          files: ["src/b.ts"],
        },
      },
      renames: { "2": [{ from: "src/a.ts", to: "src/b.ts" }] },
      blobs: {
        "src/a.ts@oldhead": "aaaa",
        "src/a.ts@oldbase": "cccc",
        "src/a.ts@mergesha": "dddd",
      },
      contents: {
        "src/a.ts@oldbase": "const a = 1;\n",
        "src/a.ts@oldhead": "const a = 1;\nconst feature = 2;\n",
        "src/a.ts@mergesha": "const a = 1;\nconst feature = 2;\n",
      },
      trees: { mergesha: [["dddd", "src/a.ts"]] },
      compare: {
        files: [
          {
            filename: "src/a.ts",
            patch: "@@ -1 +1,2 @@\n const a = 1;\n+const feature = 2;\n",
          },
        ],
      },
    });
    expect(bundle.absorption).toEqual([]);
  });
  it("bundle empty blob content with non-zero size fails closed", () => {
    const bundle = runBundleScenario("1", "2", {
      pulls: {
        "1": {
          json: {
            head: { sha: "oldhead" },
            base: { sha: "oldbase" },
            title: "Old (#8112)",
            body: "Refs #8112",
            labels: [],
          },
          files: ["src/a.ts"],
        },
        "2": {
          json: {
            merged: true,
            merge_commit_sha: "mergesha",
            base: { ref: "main" },
            title: "New (#8112)",
            body: "Fixes #8112\nSupersedes #1",
          },
          files: ["src/a.ts"],
        },
      },
      blobs: {
        "src/a.ts@oldhead": "aaaa",
        "src/a.ts@mergesha": "bbbb",
        "src/a.ts@oldbase": "cccc",
      },
      contents: {
        "src/a.ts@oldbase": "const a = 1;\n",
        "src/a.ts@oldhead": "const a = 1;\nconst feature = 2;\n",
        "src/a.ts@mergesha": "const a = 1;\nconst feature = 2;\n",
      },
      emptyBlobs: ["aaaa"],
      compare: { files: [{ filename: "src/a.ts", patch: undefined }] },
    } as any);
    expect(bundle.absorption).toEqual([]);
  });
});

// Consolidated verbatim from tests/pr_closure_watchdog_workflow.test.ts
// (retired flat manual suite, #8478 census retirement; archive copy at
// archive/tests/pr_closure_watchdog_workflow.test.deprecated.ts).
const workflowPath = path.resolve(__dirname, "../../../../.github/workflows/pr-closed.yml");

describe("pr-closed.yml closure-watchdog job configuration (#3444, #7712)", () => {
  it("exists in .github/workflows", () => {
    expect(fs.existsSync(workflowPath)).toBe(true);
  });

  const content = fs.readFileSync(workflowPath, "utf-8");
  const pkg = (name: string) =>
    fs.readFileSync(path.resolve(__dirname, `../../../../scripts/ci/pr_closure/${name}`), "utf-8");
  const watchdog = pkg("workflow_watchdog.py");
  const close = pkg("workflow_close.py");
  const main = pkg("__main__.py");

  it("triggers on pull_request_target opened/reopened/edited/closed events", () => {
    expect(content).toMatch(
      /pull_request_target:\s*\n\s*types:\s*\[opened, reopened, edited, closed\]/,
    );
  });

  it("labels declared superseded PRs and auto-closes on successor merge (#8112)", () => {
    expect(content).toContain("label-superseded:");
    expect(content).toContain("close-superseded:");
    expect(content).toContain("python3 -m pr_closure label-superseded");
    expect(content).toContain("python3 -m pr_closure close-superseded");
    expect(content).not.toContain("superseded_proof_bundle.sh");
    expect(close).toContain("parse_supersedes");
    expect(close).toContain("build_bundle");
    expect(close).toContain('"pr", "edit"');
    expect(close).toContain('"pr", "close"');
  });

  it("watchdog builds and verifies successor proof itself (#8112)", () => {
    expect(content).toContain("python3 -m pr_closure watchdog");
    expect(watchdog).toContain("superseded-proof: old=");
    expect(watchdog).toContain("parse_successor_refs");
    expect(watchdog).toContain("Successor proof verified by watchdog");
    expect(watchdog).toContain("is not merged; superseded closure cannot stand yet");
    expect(watchdog).toContain("proof_comment_file");
    expect(content).toContain(
      "github.event.action == 'closed' && github.event.pull_request.merged == false",
    );
  });

  it("mints the trusted App token instead of reopening as github-actions[bot] (#5741)", () => {
    expect(content).toContain("actions/create-github-app-token@");
    expect(content).toContain("AUTO_UPDATE_APP_CLIENT_ID");
    expect(content).toContain("AUTO_UPDATE_APP_PRIVATE_KEY");
    expect(content).toContain("steps.app-token.outputs.token || secrets.GITHUB_TOKEN");
  });

  it("no label bypass: verification always runs, cleans up stale branches, checks git cherry (#5741/#3437)", () => {
    expect(content).not.toContain(
      "contains(github.event.pull_request.labels.*.name, 'superseded')",
    );
    expect(watchdog).toContain("delete_stale_branch");
    const diff = pkg("diff.py");
    expect(diff).toContain('run_git(["cherry", base_sha, sha])');
  });

  it("pins runner to ubuntu-24.04", () => {
    expect(content).toMatch(/runs-on:\s*ubuntu-24\.04/);
    expect(content).not.toMatch(/runs-on:\s*ubuntu-latest/);
  });

  it("requires pull-requests: write and issues: write permissions", () => {
    expect(content).toMatch(/pull-requests:\s*write/);
    expect(content).toMatch(/issues:\s*write/);
  });

  it("executes pr_closure diff with ignore-changelog and json verdict", () => {
    expect(content).toContain("python3 -m pr_closure watchdog");
    expect(watchdog).toContain("ignore_changelog=True");
    expect(main).toContain("--ignore-changelog");
    expect(main).toContain("--json");
  });

  it("attempts to reopen the PR and falls back to filing an incident issue", () => {
    expect(watchdog).toContain('"pr", "reopen"');
    expect(watchdog).toContain("unmerged_work_detected");
    expect(watchdog).toContain("/issues");
  });
});

// Replay fixtures (#8758 slice 1): verdicts recorded from the
// pre-split verifier must be identical from the pr_closure
// entrypoint. Fixtures live in tests/ci/pr_closure/fixtures/.
describe("pr_closure replay fixtures (#8758)", () => {
  const fixture = (name: string) =>
    path.resolve(__dirname, "../../../ci/pr_closure/fixtures", name);
  const run = (args: string[]) => {
    try {
      const stdout = execFileSync("python3", [...scriptArgs, ...args], {
        encoding: "utf-8",
      });
      return { status: 0, stdout };
    } catch (e: any) {
      return {
        status: e.status as number,
        stdout: (e.stdout ?? "").toString(),
      };
    }
  };

  it("successor-proof PASS fixture stays PASS", () => {
    const { status, stdout } = run(["--successor-proof", fixture("proof-pass.json")]);
    expect(status).toBe(0);
    const result = JSON.parse(stdout);
    expect(result.safe_to_close).toBe(true);
    expect(result.shared_issues).toEqual([7734]);
    expect(result.old_only_allowance).toEqual(["docs/note.md"]);
  });

  it("successor-proof unabsorbed fixture stays FAIL, file named", () => {
    const { status, stdout } = run(["--successor-proof", fixture("proof-fail-unabsorbed.json")]);
    expect(status).toBe(1);
    expect(JSON.parse(stdout).unabsorbed_functional).toEqual(["src/unique.ts"]);
  });

  it("disposition PASS / self-approval FAIL fixtures unchanged", () => {
    const pass = run(["--closure-disposition", fixture("disposition-pass.json")]);
    expect(pass.status).toBe(0);
    expect(JSON.parse(pass.stdout).safe_to_close).toBe(true);
    const fail = run(["--closure-disposition", fixture("disposition-fail-self.json")]);
    expect(fail.status).toBe(1);
    expect(JSON.parse(fail.stdout).safe_to_close).toBe(false);
  });

  it("policy externalized; every pr_closure module at most 300 lines", () => {
    const policy = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, "../../../../config/ci/pr-closure.json"), "utf-8"),
    );
    expect(policy.version).toBe(1);
    expect(policy.absorption_kinds).toContain("obsolete-generated");
    expect(policy.closure.approval).toBe("none");
    expect(policy.closure.self_close_on_pass).toBe(true);
    const dir = path.resolve(__dirname, "../../../../scripts/ci/pr_closure");
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".py"))) {
      const lines = fs.readFileSync(path.join(dir, file), "utf-8").split("\n").length;
      expect(lines, file).toBeLessThanOrEqual(301);
    }
  });
});

// --- zero-approval contract (#8818) ---

function zeroBundle(absorption: unknown[], comments: unknown[] = []) {
  return {
    old_pr: 10,
    old_author: "alice",
    old_text: "Fixes #5 Superseded by #11",
    successor_pr: 11,
    successor_merged: true,
    successor_merge_commit: "m",
    successor_text: "Fixes #5 Supersedes #10",
    successor_files: ["src/x.ts"],
    old_files: ["src/x.ts", "src/payment/flow.ts"],
    absorption,
    old_comments: comments,
    generated_obsolete: [
      {
        path: "src/payment/flow.ts",
        record_id: "aaaaaaaaaaaaaaaa",
        sensitive: true,
        facts: {},
      },
    ],
  };
}
function zeroVerify(b: unknown) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "closure-")), "bundle.json");
  fs.writeFileSync(file, JSON.stringify(b));
  try {
    const out = execFileSync("python3", ["-m", "pr_closure", "--successor-proof", file], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, PYTHONPATH: "scripts/ci" },
    });
    return JSON.parse(out);
  } catch (e: any) {
    return JSON.parse(e.stdout);
  }
}
describe("zero-approval closure (#8818)", () => {
  it("mechanical absorption PASSes, builder self-close, bundle audit hash", () => {
    const r = zeroVerify(
      zeroBundle([
        { path: "src/x.ts", kind: "identical", evidence: "blob identical" },
        {
          path: "src/payment/flow.ts",
          kind: "identical",
          evidence: "blob identical",
        },
      ]),
    );
    expect(r.safe_to_close).toBe(true);
    expect(r.approval).toBe("none");
    expect(r.self_close_on_pass).toBe(true);
    expect(r.bundle_hash).toMatch(/^[0-9a-f]{16}$/);
  });
  it("discard exceptions fail closed even with approval/claim comments", () => {
    const r = zeroVerify(
      zeroBundle(
        [
          { path: "src/x.ts", kind: "obsolete", evidence: "gone" },
          {
            path: "src/payment/flow.ts",
            kind: "obsolete-generated",
            evidence: "gen",
            record_id: "aaaaaaaaaaaaaaaa",
          },
        ],
        [
          { author: "bob", body: "Obsolete-Approval: record=aaaaaaaaaaaaaaaa" },
          { author: "bob", body: "Closure-Approval: bundle=x sensitive=1:y" },
          {
            author: "bob",
            body: "Obsolete-Evidence: path=src/x.ts proposed-by=@alice equivalence=gone",
          },
        ],
      ),
    );
    expect(r.safe_to_close).toBe(false);
    expect(r.reasons.join(" ")).toContain("zero approval");
    expect(r.reasons.join(" ")).toContain("harvest");
  });
  it("#8028 brokerScreen unabsorbed fails closed, named", () => {
    const r = zeroVerify({
      ...zeroBundle([{ path: "src/x.ts", kind: "identical", evidence: "blob identical" }]),
      old_files: ["src/x.ts", "src/server/routes/handlers/brokerScreen.ts"],
      absorption: [{ path: "src/x.ts", kind: "identical", evidence: "blob identical" }],
    });
    expect(r.safe_to_close).toBe(false);
    expect(r.unabsorbed_functional).toContain("src/server/routes/handlers/brokerScreen.ts");
  });
  it("preview subcommand exists; closure policy externalized", () => {
    const main = fs.readFileSync(path.resolve(root, "scripts/ci/pr_closure/__main__.py"), "utf8");
    expect(main).toContain('"preview": _preview_main');
    const config = JSON.parse(
      fs.readFileSync(path.resolve(root, "config/ci/pr-closure.json"), "utf8"),
    );
    expect(config.closure.approval).toBe("none");
    expect(config.closure.exceptions).toContain("fail-closed");
    expect(config.bundle_approval).toBeUndefined();
  });
});

// #8843: watchdog determinism + alert reason. Local bundle PASSed while
// CI reopened #8521 five times with no reason in the alert; one bundle
// made 377 gh calls (363 blob API). Bundle content must come from the
// local git checkout first, gh reads retry transient rate limits, and
// the alert must name the exact proof failure reason.
describe("policy gate trusted extraction (#8843)", () => {
  it("runs from a /tmp copy without parents crash", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-"));
    const root = path.resolve(__dirname, "../../../..");
    fs.cpSync(
      path.join(root, "scripts/supraops/verify/policy_gate"),
      path.join(dir, "scripts/supraops/verify/policy_gate"),
      { recursive: true },
    );
    fs.cpSync(path.join(root, "scripts/ci/shared"), path.join(dir, "scripts/ci/shared"), {
      recursive: true,
    });
    fs.cpSync(path.join(root, "config/ci"), path.join(dir, "config/ci"), {
      recursive: true,
    });
    const copy = path.join(dir, "scripts/supraops/verify/policy_gate/__main__.py");
    const out = execFileSync("python3", [copy, "--help"], {
      encoding: "utf-8",
      cwd: dir,
    });
    expect(out).toContain("Evaluate cfagent Policy Gate");
  });
});

describe("closure watchdog determinism (#8843)", () => {
  const runPy = (code: string, cwd?: string) =>
    execFileSync("python3", ["-c", code], {
      encoding: "utf-8",
      cwd,
      env: {
        ...process.env,
        PYTHONPATH: path.resolve(__dirname, "../../../../scripts/ci"),
      },
    });

  it("alert body names the exact proof failure reason", () => {
    const out = runPy(
      "from pr_closure.workflow_watchdog import build_alert_body;" +
        "print(build_alert_body([{'status':'M','path':'src/a.ts'}]," +
        "['successor #8609: RuntimeError: gh api pulls/8521/files failed: API rate limit exceeded']))",
    );
    expect(out).toContain("Closure proof verdict");
    expect(out).toContain("API rate limit exceeded");
    expect(out).toContain("src/a.ts");
  });

  it("gh transient classification: rate limit retries, 404 does not", () => {
    const out = runPy(
      "from shared.gh import is_transient_gh_error;" +
        "print(is_transient_gh_error('HTTP 403: API rate limit exceeded'));" +
        "print(is_transient_gh_error('HTTP 429: secondary rate limit'));" +
        "print(is_transient_gh_error('HTTP 404: Not Found'))",
    );
    expect(out.trim().split("\n")).toEqual(["True", "True", "False"]);
  });

  it("bundle content reads local git tree/blob without gh", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "closure-local-git-"));
    try {
      const git = (args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf-8" });
      git(["init", "-b", "main"]);
      git(["config", "user.email", "t@example.com"]);
      git(["config", "user.name", "T"]);
      fs.mkdirSync(path.join(dir, "src"));
      fs.writeFileSync(path.join(dir, "src/a.ts"), "export const a = 1;\n");
      git(["add", "."]);
      git(["commit", "-m", "init"]);
      const sha = git(["rev-parse", "HEAD"]).trim();
      // gh stub that always fails: local git must serve tree + content.
      const bin = path.join(dir, "bin");
      fs.mkdirSync(bin);
      fs.writeFileSync(path.join(bin, "gh"), "#!/bin/sh\nexit 1\n", {
        mode: 0o755,
      });
      const out = execFileSync(
        "python3",
        [
          "-c",
          "from pr_closure.bundle_content import BundleContext;" +
            `ctx=BundleContext(repo='o/r',old_pr=1,old_files=['src/a.ts'],old_comments=[],old_base_sha='${sha}',old_head_sha='${sha}',successors=[]);` +
            `ctx.fetch_tree('${sha}','old-head');` +
            "print(ctx.blob_sha('src/a.ts','" +
            sha +
            "','old-head') != '');" +
            `print(repr(ctx.content_text('src/a.ts','${sha}','old-head')))`,
        ],
        {
          encoding: "utf-8",
          cwd: dir,
          env: {
            ...process.env,
            PYTHONPATH: path.resolve(__dirname, "../../../../scripts/ci"),
            PATH: `${bin}:${process.env.PATH}`,
          },
        },
      );
      expect(out).toContain("True");
      expect(out).toContain("export const a = 1;");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("harvest self-close: structured Harvested:/Residue: refs parse, bare mentions do not (#8866)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harvest-refs-"));
    try {
      const file = path.join(dir, "old.txt");
      fs.writeFileSync(
        file,
        "Superseded by #8742, merged.\nHarvested: #8831\nResidue: issue #8832\nresidue filed #9999\n",
      );
      const stdout = execFileSync("python3", [...scriptArgs, "--parse-harvest-refs", file], {
        encoding: "utf-8",
        env: {
          ...process.env,
          PYTHONPATH: path.resolve(__dirname, "../../../../scripts/ci"),
        },
      });
      expect(stdout.trim().split("\n")).toEqual(["8831", "8832"]);
      const watchdog = fs.readFileSync(
        path.resolve(__dirname, "../../../../scripts/ci/pr_closure/workflow_watchdog.py"),
        "utf-8",
      );
      expect(watchdog).toContain("_harvest");
      expect(watchdog).toContain("parse_harvest_refs");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

// Retired flat manual tests/analyze_job_tools_3537.test.ts into this generated contract suite; assertions preserved.
// @vitest-environment node
/**
 * Issue #3537 — the analyze-job copilot tools.
 *
 * "Analyze the Yahoo dataset and show its status" must work
 * through the General Copilot's tool catalog: run_analyze_job /
 * get_analyze_job_status / list_analyze_jobs / manage_analyze_job
 * dispatch over the Worker-side pipeline dispatcher (the
 * pipeline host's
 * control plane, #3543) — the same operations the UX surface
 * makes, never a second engine entry.
 *
 * The dispatcher is faked over an in-memory
 * control harness (the enrich_job_tools_3536 idiom; the agent RPC
 * shapes are mirrored exactly); identity rides the turn context,
 * and the door refuses without one.
 */
import { MCP_TOOLS } from "../../../../src/mcps/openaimp/index";
import {
  runAnalyzeJobOperation,
  getAnalyzeJobStatusOperation,
  listAnalyzeJobsOperation,
  manageAnalyzeJobOperation,
} from "@supra/flo/operations";
import { MeshDoorError } from "@supra/via/door-identity";
import type { McpToolContext } from "../../../../src/patterns/interfaces";
import {
  JobPipelineControl,
  jobRunRecorderFromStore,
} from "../../../../src/supra/supraflo/core/jobPipelineEngine";
import { createInMemoryJobPipelineStores } from "../../../../src/data/inMemoryJobPipelineAdapter";
import { InMemoryJobRunRecordStore } from "../../../../src/data/inMemoryJobRunRecordAdapter";
import { InMemoryFeedDatasetStore } from "@supra/tap";
import { InMemoryEnrichedDatasetStore } from "../../../../src/data/inMemoryEnrichedDatasetAdapter";
import { InMemoryAnalyzedDatasetStore } from "../../../../src/data/inMemoryAnalyzedDatasetAdapter";
import { InMemoryIndexListStore } from "../../../../src/data/inMemoryIndexListAdapter";
import { buildFeedJobRegistry, type FeedJobDefinition } from "@supra/tap";
import { ensureFeedPipelineJobs, type FeedStepDeps } from "@supra/tap";
import { buildEnrichJobRegistry } from "../../../../src/services/enrichJobs";
import {
  createPipelineStepRegistry,
  ensureEnrichPipelineJobs,
} from "../../../../src/supra/supraflo/adapters/enrichPipelineJobs";
import { buildAnalyzeJobRegistry } from "../../../../src/services/analyzeJobs";
import {
  ANALYZE_PIPELINE_CATALOG,
  buildAnalyzeJobSurfaceView,
  ensureAnalyzePipelineJobs,
} from "../../../../src/supra/supraflo/adapters/analyzePipelineJobs";
import type {
  DataProvider,
  DataResult,
  QuoteResult,
} from "../../../../src/trading/dataProviders/contract";
import type { MarketDataResearchQuote } from "../../../../src/types";
import type { Env } from "../../../../src/types";

const T0 = Date.parse("2026-11-07T12:00:00.000Z");
const ENRICH_ID = "yahoo-quotes-enrich";
const ANALYZE_ID = `${ENRICH_ID}-analyze`;

function quote(symbol: string): MarketDataResearchQuote {
  return {
    symbol,
    provider: "yfinance",
    provenance: "live",
    price: 100,
    lastPrice: 100,
    change: 1,
    changePercent: 1,
    volume: 1_000_000,
    open: 99,
    high: 101,
    low: 98,
    previousClose: 99,
    timestamp: new Date(T0).toISOString(),
  } as MarketDataResearchQuote;
}

/** A fake dispatcher mirroring the control-plane surface. */
async function makeStub() {
  const datasetStore = new InMemoryFeedDatasetStore();
  const enrichedStore = new InMemoryEnrichedDatasetStore();
  const analyzedStore = new InMemoryAnalyzedDatasetStore();
  const universeStore = new InMemoryIndexListStore();
  await universeStore.store({
    index: "nasdaq100",
    snapshotDate: new Date().toISOString().slice(0, 10),
    symbols: [{ symbol: "AAPL" }, { symbol: "MSFT" }],
    source: "manual",
    sourceLabel: "Test seed",
    derivedFromHoldings: false,
  });
  const provider: DataProvider = {
    id: "yahoo",
    name: "Yahoo Finance",
    capabilities: ["quotes", "historicalBars", "fundamentals"],
    isConfigured: () => true,
    getQuotesBatch: async (symbols: string[]) =>
      ({
        providerId: "yahoo",
        capability: "quotes",
        result: symbols.map((s) => quote(s)),
      }) as DataResult<QuoteResult[]>,
  };
  const feedRegistry = buildFeedJobRegistry({});
  const stores = createInMemoryJobPipelineStores();
  const feedDeps: FeedStepDeps = {
    registry: feedRegistry,
    providerFor: (def: FeedJobDefinition) => (def.sourceId === "yahoo" ? provider : undefined),
    universeStore,
    datasetStore,
  };
  const control = new JobPipelineControl({
    stores,
    runRecorder: jobRunRecorderFromStore(new InMemoryJobRunRecordStore()),
    steps: createPipelineStepRegistry(
      feedDeps,
      {
        registry: buildEnrichJobRegistry({}),
        datasetStore,
        enrichedStore,
      },
      {
        registry: buildAnalyzeJobRegistry({}),
        enrichedStore,
        analyzedStore,
      },
    ),
    now: () => new Date(T0),
  });
  await ensureFeedPipelineJobs(control, stores, {});
  await ensureEnrichPipelineJobs(control, stores, {});
  await ensureAnalyzePipelineJobs(control, stores, {});
  const surface = async (jobId: string) => {
    const entry = ANALYZE_PIPELINE_CATALOG.find((e) => e.jobId === jobId)!;
    return buildAnalyzeJobSurfaceView({
      entry,
      analyzedStore,
      registry: buildAnalyzeJobRegistry({}),
      pipeline: await control.getJob(jobId).catch(() => null),
      nowMs: Date.now(),
    });
  };
  const runOutcome = async (
    dispatch: {
      runId: string;
      completion?: Promise<{ state: string; error?: string }>;
    },
    jobId: string,
  ) => {
    const outcome = await dispatch.completion!;
    return {
      jobId,
      runId: dispatch.runId,
      state: outcome.state,
      error: outcome.error,
    };
  };
  return {
    stub: {
      runPipelineJob: async (jobId: string) =>
        runOutcome(await control.runJob(jobId, { trigger: "manual" }), jobId),
      pausePipelineJob: async (jobId: string) => control.pauseJob(jobId),
      resumePipelineJob: async (jobId: string) =>
        runOutcome(await control.resumeJob(jobId, { trigger: "manual" }), jobId),
      cancelPipelineJob: async (jobId: string) => control.cancelJob(jobId),
      retryPipelineJob: async (jobId: string) =>
        runOutcome(await control.retryJob(jobId, { trigger: "manual" }), jobId),
      getFeedJobSurfaceStatus: async () => {
        throw new Error("not exercised by this suite");
      },
      listFeedJobSurfaceStatuses: async () => [],
      getEnrichJobSurfaceStatus: async () => {
        throw new Error("not exercised by this suite");
      },
      listEnrichJobSurfaceStatuses: async () => [],
      getAnalyzeJobSurfaceStatus: surface,
      listAnalyzeJobSurfaceStatuses: async () =>
        Promise.all(ANALYZE_PIPELINE_CATALOG.map((e) => surface(e.jobId))),
    },
    datasetStore,
    enrichedStore,
    analyzedStore,
  };
}

async function makeContext(withIdentity = true) {
  const { stub, datasetStore, enrichedStore, analyzedStore } = await makeStub();
  const env = {
    // #6796 pin update (§7): the control plane is the Worker-side
    // dispatcher now — the in-memory harness is installed through
    // the PIPELINE_DISPATCHER_SEAMS dispatcher override, not faked
    // as a SCHEDULED_AGENT stub.
    PIPELINE_DISPATCHER_SEAMS: { dispatcher: stub },
  } as unknown as Env;
  const audits: Array<{ type: string }> = [];
  const context = {
    env,
    orm: undefined,
    sessionId: "session-1",
    actingLogin: () => (withIdentity ? "owner" : undefined),
    audit: (type: string) => {
      audits.push({ type });
    },
  } as unknown as McpToolContext;
  return { context, audits, stub, datasetStore, enrichedStore, analyzedStore };
}

describe("analyze-job copilot tools (#3537)", () => {
  it("the catalog carries the four analyze-job tools", () => {
    const names = MCP_TOOLS.map((d) => d.name);
    // Issue #3917: the catalog SIZE is not pinned here — one new tool would
    // rewrite this line in eleven suites. The tool↔scope accounting pin lives
    // in tests/tool_attribution_audit_1763.test.ts (sets must match exactly).
    for (const name of [
      "mcp_flo_run_analyze_job",
      "mcp_flo_get_analyze_job_status",
      "mcp_flo_list_analyze_jobs",
      "mcp_flo_manage_analyze_job",
    ]) {
      expect(names).toContain(name);
    }
  });

  it("run_analyze_job analyzes the persisted enriched copy and returns its status", async () => {
    const { context, audits, stub } = await makeContext();
    // The chain runs first (feed copy → enriched copy are the inputs).
    await stub.runPipelineJob("yahoo-quotes");
    await stub.runPipelineJob(ENRICH_ID);
    const result = (await runAnalyzeJobOperation.run({ source: "yahoo analyze" }, context)) as any;
    expect(result.jobId).toBe(ANALYZE_ID);
    expect(result.state).toBe("completed");
    expect(result.status.analyze.snapshot.rowsPersisted).toBe(2);
    expect(result.status.analyze.snapshot.summary.symbols).toBe(2);
    expect(audits.map((a) => a.type)).toContain("mcp.tool_called");
  });

  it("run_analyze_job with no persisted enriched copy surfaces the refusal, never a fake success", async () => {
    const { context } = await makeContext();
    const result = (await runAnalyzeJobOperation.run({ source: "analyze alpaca" }, context)) as any;
    expect(result.state).toBe("failed");
    expect(result.error).toContain("ANALYZE_INPUT_MISSING");
    expect(result.status.analyze.state).toBe("ready"); // the failed run IS recorded
    expect(result.status.analyze.snapshot).toBeNull(); // but no usable copy exists
  });

  it("get + list report the merged status the UX renders", async () => {
    const { context, stub } = await makeContext();
    await stub.runPipelineJob("yahoo-quotes");
    await stub.runPipelineJob(ENRICH_ID);
    await runAnalyzeJobOperation.run({ source: "yahoo analyze" }, context);
    const status = (await getAnalyzeJobStatusOperation.run({ source: ANALYZE_ID }, context)) as any;
    expect(status.jobId).toBe(ANALYZE_ID);
    expect(status.analyze.snapshot.inputRunId).toBeTruthy();
    const list = (await listAnalyzeJobsOperation.run({}, context)) as any;
    expect(list.jobs).toHaveLength(4); // #7523: 19 → 4 (see analyze_pipeline_jobs).
    expect(list.jobs.map((j: any) => j.jobId)).toContain(ANALYZE_ID);
  });

  it("manage_analyze_job retry re-runs through the control plane", async () => {
    const { context, stub } = await makeContext();
    await stub.runPipelineJob("yahoo-quotes");
    await stub.runPipelineJob(ENRICH_ID);
    await runAnalyzeJobOperation.run({ source: "yahoo analyze" }, context);
    const managed = (await manageAnalyzeJobOperation.run(
      { source: "yahoo analyze", action: "retry" },
      context,
    )) as any;
    expect(managed.action).toBe("retry");
    expect(managed.run.state).toBe("completed");
  });

  it("the door refuses without an acting identity, and unknown names by code", async () => {
    const { context } = await makeContext(false);
    await expect(
      runAnalyzeJobOperation.run({ source: "yahoo analyze" }, context),
    ).rejects.toMatchObject({ code: "identity_required" });
    const identified = (await makeContext()).context;
    await expect(
      getAnalyzeJobStatusOperation.run({ source: "analyze bitcoin" }, identified),
    ).rejects.toBeInstanceOf(MeshDoorError);
    await expect(
      getAnalyzeJobStatusOperation.run({ source: "analyze bitcoin" }, identified),
    ).rejects.toMatchObject({ code: "analyze_job_not_found" });
  });
});
