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
const scriptPath = path.resolve(__dirname, "../../../../scripts/ci/verify_pr_closure.py");

function runProof(bundle: Record<string, unknown>, extra: string[] = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "superseded-proof-"));
  const file = path.join(dir, "bundle.json");
  fs.writeFileSync(file, JSON.stringify(bundle));
  try {
    const stdout = execFileSync("python3", [scriptPath, "--successor-proof", file, ...extra], {
      encoding: "utf-8",
    });
    return { status: 0, stdout };
  } catch (e: any) {
    return { status: e.status as number, stdout: (e.stdout ?? "").toString() };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const bundleScriptPath = path.resolve(__dirname, "../../../../scripts/ci/superseded_proof_bundle.sh");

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

// Run superseded_proof_bundle.sh against a stubbed `gh` CLI (node stub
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
    execFileSync("bash", [bundleScriptPath, oldPr, successorList, out], {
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
        { path: "src/identical.ts", reason: "identical in successor merge tree mergesha" },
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
        { path: "src/other.ts", reason: "identical in successor merge tree mergesha" },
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

  it("security/money obsolete needs equivalence + approver != proposer", () => {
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
    expect(JSON.parse(selfApproved.stdout).message).toContain("approver must differ");
    // Independent approver passes and is named in the proof.
    const approved = runProof({ ...money, old_comments: claim("bob") });
    expect(approved.status).toBe(0);
    const record = JSON.parse(approved.stdout).absorption[0];
    expect(record.kind).toBe("obsolete");
    expect(record.approver).toBe("bob");
    expect(record.proposer).toBe("alice");
  });

  it("security/money deleted absorption also needs approved equivalence", () => {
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
    expect(JSON.parse(bare.stdout).message).toContain("equivalence");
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
    expect(approved.status).toBe(0);
  });

  it("bundle builder emits obsolete absorption entry from Obsolete-Evidence claim (#8416)", () => {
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
      contents: { "src/legacy-widget.ts@mergesha": "export const widget = 2;\n" },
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
    expect(entry?.kind).toBe("obsolete");
    expect(entry?.evidence).toContain("generated surface");
    expect(runProof(bundle).status).toBe(0);
  });

  it("non-sensitive obsolete passes on named equivalence alone", () => {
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
    expect(status).toBe(0);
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
    const bundle = runBundle({ merged: true, mergeBlob: "blobA", mainBlob: "blobB" });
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
    const late = runBundle({ merged: true, mergeBlob: "blobC", mainBlob: "blobA" });
    expect(late.absorption.map((a: any) => a.kind)).toEqual(["main-absorbed"]);
    expect(late.absorption[0].evidence).toContain("current main");
    // Unmerged successor fails closed: no merge commit, no evidence.
    const unmerged = runBundle({ merged: false, mergeBlob: "blobA", mainBlob: "blobA" });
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
      const stdout = execFileSync("python3", [scriptPath, "--parse-successor-refs", file], {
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
      const stdout = execFileSync("python3", [scriptPath, "--parse-supersedes", file], {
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
      const stdout = execFileSync("python3", [scriptPath, "--parse-supersedes", file], {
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
        const stdout = execFileSync("python3", [scriptPath, "--closure-disposition", file], {
          encoding: "utf-8",
        });
        return { status: 0, stdout };
      } catch (e: any) {
        return { status: e.status as number, stdout: (e.stdout ?? "").toString() };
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
      { ...base, absorption: [evolved("src/a.ts"), identical("tests/a.test.ts")] },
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
        "Prose about joint successors #9999 does not count.\n",
    );
    try {
      const stdout = execFileSync("python3", [scriptPath, "--parse-joint-successors", file], {
        encoding: "utf-8",
      });
      expect(stdout.trim().split("\n")).toEqual(["8242", "8296", "8300"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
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
          { filename: "src/a.ts", patch: "@@ -1 +1 @@\n+export const a = 1;\n" },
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
      trees: { mergesha: files.map((f, i) => [`blob${i}`, f] as [string, string]) },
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
  const classifyPath = path.resolve(__dirname, "../../../../scripts/ci/superseded_classify.py");
  const classify = (payload: Record<string, unknown>) =>
    JSON.parse(
      execFileSync("python3", [classifyPath], {
        input: JSON.stringify(payload),
        encoding: "utf-8",
      }),
    );
  const run = (patch: string, merge: string, baseText = "") =>
    classify({ path: "src/x.ts", patch, merge_texts: [merge], base_text: baseText });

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
  it("whitespace-normalized: Prettier split-line absorbed, genuine loss fails (#8464)", () => {
    const merge =
      "  const reportUrl =\n    result.reportUrl ||\n    (result.pdfKey\n      ? `/api/v2/screener/report.pdf?key=${encodeURIComponent(result.pdfKey)}`\n      : undefined);\n";
    expect(
      run("@@ -1 +1 @@\n+  const reportUrl = result.reportUrl || (result.pdfKey\n", merge).kind,
    ).toBe("successor-evolved");
    expect(
      run(
        "@@ -1 +1 @@\n+  const reportUrl = result.reportUrl || (result.pdfKey\n",
        "const a = 1;\n",
      ),
    ).toEqual({});
    expect(
      run("@@ -1 +1 @@\n+  const missingFeatureFlag = computeMissingFeatureFlag(input);\n", merge),
    ).toEqual({});
  });
  it("verifier accepts new kinds, sensitive obsolete-import needs approved claim", () => {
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
  const classifyPath = path.resolve(__dirname, "../../../../scripts/ci/superseded_classify.py");
  const run = (patch: string, merge: string, baseText = "") =>
    JSON.parse(
      execFileSync("python3", [classifyPath], {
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
    expect(unauth.stdout).toContain("unauthenticated");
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

  it("generated obsolete record: sensitive path routes approval, approver != proposer", () => {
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
    expect(md.stdout).toContain(`Obsolete-Approval: record=${record.record_id}`);
    expect(md.stdout).toContain("approver != proposer");
    // Self-approval by old PR author: still fails (sensitive rule intact).
    const selfApproved = runProof({
      ...bundle,
      old_comments: [{ author: "alice", body: `Obsolete-Approval: record=${record.record_id}` }],
    });
    expect(selfApproved.status).toBe(1);
    // Approval by someone else: passes, no hand per-file claim needed.
    const approved = runProof({
      ...bundle,
      old_comments: [{ author: "bob", body: `Obsolete-Approval: record=${record.record_id}` }],
    });
    expect(approved.status).toBe(0);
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

  it("sensitive obsolete-import on main routes to generated approval, never main-absorbed bypass", () => {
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
      old_comments: [{ author: "alice", body: `Obsolete-Approval: record=${record.record_id}` }],
    });
    expect(selfApproved.status).toBe(1);
    const approved = runProof({
      ...bundle,
      old_comments: [{ author: "bob", body: `Obsolete-Approval: record=${record.record_id}` }],
    });
    expect(approved.status).toBe(0);
  });

  it("approved generated record rescues a sensitive claim path (approval precedence)", () => {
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
    expect(runProof(approved).status).toBe(0);
    // Self-approval still fails: approver != proposer on every path.
    const selfApproved = mk([
      { author: "bob", body: claim },
      { author: "alice", body: `Obsolete-Approval: record=${record.record_id}` },
    ]);
    expect(runProof(selfApproved).status).toBe(1);
  });
});

describe("CAIO second-review negatives (#8112)", () => {
  const classifyPath = path.resolve(__dirname, "../../../../scripts/ci/superseded_classify.py");
  const run = (patch: string, merge: string, baseText = "") =>
    JSON.parse(
      execFileSync("python3", [classifyPath], {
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
          { filename: "src/a.ts", patch: "@@ -1 +1,2 @@\n const a = 1;\n+const feature = 2;\n" },
        ],
      },
    });
    expect(bundle.absorption.map((a: any) => a.kind)).toContain("successor-evolved");
  });
});

describe("multiline census/import evolved (#8112)", () => {
  const classifyPath = path.resolve(__dirname, "../../../../scripts/ci/superseded_classify.py");
  const run = (patch: string, merge: string) =>
    JSON.parse(
      execFileSync("python3", [classifyPath], {
        input: JSON.stringify({ path: "src/x.ts", patch, merge_texts: [merge], base_text: "" }),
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
          { filename: "src/a.ts", patch: "@@ -1 +1,2 @@\n const a = 1;\n+const feature = 2;\n" },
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
  const content = fs.readFileSync(workflowPath, "utf-8");

  it("triggers on pull_request_target opened/reopened/edited/closed events", () => {
    expect(content).toMatch(
      /pull_request_target:\s*\n\s*types:\s*\[opened, reopened, edited, closed\]/,
    );
  });

  it("labels declared superseded PRs and auto-closes on successor merge (#8112)", () => {
    expect(content).toContain("label-superseded:");
    expect(content).toContain("close-superseded:");
    expect(content).toContain("--parse-supersedes");
    expect(content).toContain("--successor-proof");
    expect(content).toContain("superseded_proof_bundle.sh");
    expect(content).toContain('gh pr edit "$OLD" --add-label "superseded"');
    expect(content).toContain('gh pr close "$OLD"');
  });

  it("watchdog builds and verifies successor proof itself (#8112)", () => {
    expect(content).toContain("superseded-proof: old=$PR_NUMBER successor=");
    expect(content).toContain("--parse-successor-refs");
    expect(content).toContain("Successor proof verified by watchdog");
    expect(content).toContain("is not merged; superseded closure cannot stand yet");
    expect(content).toContain('gh pr comment "$PR_NUMBER" --body-file /tmp/superseded-proof.md');
    expect(content).toContain(
      "github.event.action == 'closed' && github.event.pull_request.merged == false",
    );
  });

  it("pins runner to ubuntu-24.04", () => {
    expect(content).toMatch(/runs-on:\s*ubuntu-24\.04/);
    expect(content).not.toMatch(/runs-on:\s*ubuntu-latest/);
  });

  it("requires pull-requests: write and issues: write permissions", () => {
    expect(content).toMatch(/pull-requests:\s*write/);
    expect(content).toMatch(/issues:\s*write/);
  });

  it("executes verify_pr_closure.py with ignore-changelog and json flags", () => {
    expect(content).toContain("python3 scripts/ci/verify_pr_closure.py");
    expect(content).toContain("--ignore-changelog");
    expect(content).toContain("--json");
  });

  it("attempts to reopen the PR and falls back to filing an incident issue", () => {
    expect(content).toContain("gh pr reopen");
    expect(content).toContain("unmerged-work-detected");
    expect(content).toContain("repos/$GITHUB_REPOSITORY/issues");
  });
});
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const WATCHDOG_YML = fs.readFileSync(
  path.resolve(process.cwd(), ".github/workflows/pr-closed.yml"),
  "utf8",
);
const VERIFY_PY = fs.readFileSync(
  path.resolve(process.cwd(), "scripts/ci/verify_pr_closure.py"),
  "utf8",
);

describe("Issue #5741 — PR Closure Watchdog automation", () => {
  it("mints the trusted App token instead of reopening as github-actions[bot]", () => {
    expect(WATCHDOG_YML).toContain("actions/create-github-app-token@");
    expect(WATCHDOG_YML).toContain("AUTO_UPDATE_APP_CLIENT_ID");
    expect(WATCHDOG_YML).toContain("AUTO_UPDATE_APP_PRIVATE_KEY");
    expect(WATCHDOG_YML).toContain("steps.app-token.outputs.token || secrets.GITHUB_TOKEN");
  });

  it("no label bypass: verification always runs, cleans up stale branches, checks git cherry (#3437)", () => {
    expect(WATCHDOG_YML).not.toContain("contains(github.event.pull_request.labels.*.name, 'superseded')");
    expect(WATCHDOG_YML).toContain("delete_stale_branch");
    expect(VERIFY_PY).toContain('run_git(["cherry", base_sha, sha])');

// Consolidated from tests/pr_closure_watchdog_5741.test.ts (#8643 census retirement).
describe("Issue #5741 — PR Closure Watchdog automation", () => {
  const watchdogYml = fs.readFileSync(
    path.resolve(process.cwd(), ".github/workflows/pr-closed.yml"),
    "utf8",
  );
  const verifyPy = fs.readFileSync(
    path.resolve(process.cwd(), "scripts/ci/verify_pr_closure.py"),
    "utf8",
  );
  it("mints the trusted App token instead of reopening as github-actions[bot]", () => {
    expect(watchdogYml).toContain("actions/create-github-app-token@");
    expect(watchdogYml).toContain("AUTO_UPDATE_APP_CLIENT_ID");
    expect(watchdogYml).toContain("AUTO_UPDATE_APP_PRIVATE_KEY");
    expect(watchdogYml).toContain("steps.app-token.outputs.token || secrets.GITHUB_TOKEN");
  });
  it("no label bypass: verification always runs, cleans up stale branches, checks git cherry (#3437)", () => {
    expect(watchdogYml).not.toContain(
      "contains(github.event.pull_request.labels.*.name, 'superseded')",
    );
    expect(watchdogYml).toContain("delete_stale_branch");
    expect(verifyPy).toContain('run_git(["cherry", base_sha, sha])');
  });
});
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

describe("Safe closure workflow Anti-Work-Loss Guardrail (scripts/ci/verify_pr_closure.py)", () => {
  const scriptPath = path.resolve(__dirname, "../../../../scripts/ci/verify_pr_closure.py");
  let tempRepoDir: string;

  function runGit(args: string[]) {
    return execFileSync("git", args, { cwd: tempRepoDir, encoding: "utf-8" }).trim();
  }

  beforeAll(() => {
    tempRepoDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-closure-test-"));
    runGit(["init", "-b", "main"]);
    runGit(["config", "user.email", "test@example.com"]);
    runGit(["config", "user.name", "Test Runner"]);

    // Initial commit on main
    fs.mkdirSync(path.join(tempRepoDir, "src"), { recursive: true });
    fs.writeFileSync(path.join(tempRepoDir, "src", "index.ts"), "export const base = 1;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "initial commit"]);

    // 1. Branch whose changes are fully absorbed into main
    runGit(["checkout", "-b", "absorbed-feature"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "absorbed.ts"), "export const absorbed = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "add absorbed feature"]);
    runGit(["checkout", "main"]);
    runGit(["merge", "--no-ff", "absorbed-feature", "-m", "merge absorbed-feature"]);

    // 2. Branch with unmerged changes
    runGit(["checkout", "-b", "unmerged-feature"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "unmerged.ts"), "export const unmerged = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "add unmerged feature"]);

    // 3. Branch with changelog-only changes
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "changelog-only-feature"]);
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1234-feature.md"),
      "### Added\n- Feature\n"
    );
    runGit(["add", "."]);
    runGit(["commit", "-m", "add changelog fragment"]);

    // 4. Superseded branch whose issue landed via a re-cut commit on main
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "feat/9999-superseded-r1"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "superseded_feature.ts"), "export const code = 9999;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "feat(9999): work on superseded r1"]);

    // 4a. Superseded branch with a BARE leading issue number in the subject
    // (push-files convention, e.g. "3515 S3 batch 6: ...") and no number in
    // the branch name — a SHA invocation must extract it from the subject.
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "bare-subject-superseded-r1"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "superseded_feature.ts"), "export const code = 9999;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "9999 S3 batch 6: work on superseded r1"]);

    // 4b. Superseded branch whose number lives ONLY in the branch name
    // (subject carries no number) — a SHA invocation must be given the head
    // ref via --head-ref to see it.
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "issue-9999-name-only-r1"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "superseded_feature.ts"), "export const code = 9999;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "work on superseded r1 without a number in the subject"]);

    // Advance main with an unrelated commit
    runGit(["checkout", "main"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "unrelated.ts"), "export const unrelated = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "chore: unrelated commit on main"]);

    // Land issue 9999 on main via re-cut (simulating squash / MQ landing) with evolved content
    fs.writeFileSync(
      path.join(tempRepoDir, "src", "superseded_feature.ts"),
      "export const code = 9999;\nexport const evolved = true;\n"
    );
    runGit(["add", "."]);
    runGit(["commit", "-m", "feat(9999): superseded feature landed via r2 with additions"]);

    // 5. Superseded branch with a lost file that was not in the landed commit
    runGit(["checkout", "-b", "feat/8888-with-lost-file"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "lost.ts"), "export const lost = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "feat(8888): work with lost file"]);
    runGit(["checkout", "main"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "other8888.ts"), "export const other = 8888;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "feat(8888): issue 8888 landed without lost.ts"]);

    // 6. SHA-invoked supersede whose issue did NOT land on main
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "unlanded-bare-subject"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "unlanded7777.ts"), "export const unlanded = 7777;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "7777 S3 batch 6: unlanded work"]);

    // 7. Date-like subject must not yield a phantom issue number
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "dated-subject-feature"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "dated.ts"), "export const dated = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "2026-11-18 migrate dated feature"]);

    runGit(["checkout", "main"]);
  });

  afterAll(() => {
    try {
      fs.rmSync(tempRepoDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failure on Windows locks
    }
  });

  it("passes when comparing main against main (zero unmerged changes) (safe closure)", () => {
    const stdout = execFileSync(
      "python3",
      [scriptPath, "main", "--base", "main", "--json"],
      { cwd: tempRepoDir, encoding: "utf-8" }
    );
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(true);
    expect(parsed.changed_files_count).toBe(0);
    expect(parsed.changed_files).toEqual([]);
    expect(parsed.message).toContain("Zero unmerged functional differences");
  });

  it("passes when comparing a branch that was fully merged into main (safe closure)", () => {
    const stdout = execFileSync(
      "python3",
      [scriptPath, "absorbed-feature", "--base", "main", "--json"],
      { cwd: tempRepoDir, encoding: "utf-8" }
    );
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(true);
    expect(parsed.changed_files_count).toBe(0);
  });

  it("fails when evaluating a branch with unmerged functional changes (safe closure)", () => {
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [scriptPath, "unmerged-feature", "--base", "main", "--json"],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    const parsed = JSON.parse(error.stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.changed_files[0].path).toBe("src/unmerged.ts");
    expect(parsed.message).toContain("Work-loss prevention rule");
    expect(parsed.message).toContain("Refusing closure");
  });

  it("permits emergency override when --allow-override flag is passed (safe closure)", () => {
    const stdout = execFileSync(
      "python3",
      [
        scriptPath,
        "unmerged-feature",
        "--base",
        "main",
        "--allow-override",
        "--json",
      ],
      { cwd: tempRepoDir, encoding: "utf-8" }
    );
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.message).toContain("Work-loss prevention rule");
  });

  it("filters changelog fragments when --ignore-changelog is specified (safe closure)", () => {
    const stdout = execFileSync(
      "python3",
      [
        scriptPath,
        "changelog-only-feature",
        "--base",
        "main",
        "--ignore-changelog",
        "--json",
      ],
      { cwd: tempRepoDir, encoding: "utf-8" }
    );
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(true);
    expect(parsed.changed_files_count).toBe(0);
  });

  it("fails when evaluating a superseded branch whose issue landed but modified files differ (safe closure)", () => {
    let stdout = ""; try { stdout = execFileSync(
      "python3",
      [
        scriptPath,
        "feat/9999-superseded-r1",
        "--base",
        "main",
        "--json",
      ],
      { cwd: tempRepoDir, encoding: "utf-8" }
      ); } catch (e:any) { stdout = e.stdout?.toString() ?? ""; }
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBeGreaterThan(0);
    expect(parsed.message).toContain("unmerged file");
  });

  it("fails when evaluating a superseded branch that has unique added files not absorbed into main (safe closure)", () => {
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [
          scriptPath,
          "feat/8888-with-lost-file",
          "--base",
          "main",
          "--json",
        ],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    const parsed = JSON.parse(error.stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.changed_files[0].path).toBe("src/lost.ts");
  });

  it("fails when evaluating a superseded branch BY ITS HEAD SHA with modified files (safe closure)", () => {
    const sha = runGit(["rev-parse", "bare-subject-superseded-r1"]);
    let stdout = ""; try { stdout = execFileSync(
      "python3",
      [scriptPath, sha, "--base", "main", "--json"],
      { cwd: tempRepoDir, encoding: "utf-8" }
      ); } catch (e:any) { stdout = e.stdout?.toString() ?? ""; }
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBeGreaterThan(0);
    expect(parsed.message).toContain("unmerged file");
    expect(parsed.message).toContain("unmerged file");
  });

  it("fails when evaluating a superseded branch BY ITS HEAD SHA with --head-ref and modified files (safe closure)", () => {
    const sha = runGit(["rev-parse", "issue-9999-name-only-r1"]);

    // Without --head-ref the number is invisible: still unsafe (the known
    // limitation of a bare SHA invocation).
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [scriptPath, sha, "--base", "main", "--json"],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }
    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    expect(JSON.parse(error.stdout).safe_to_close).toBe(false);

    // With --head-ref the branch name is in the extraction text: safe.
    let stdout = ""; try { stdout = execFileSync(
      "python3",
      [scriptPath, sha, "--base", "main", "--head-ref", "issue-9999-name-only-r1", "--json"],
      { cwd: tempRepoDir, encoding: "utf-8" }
      ); } catch (e:any) { stdout = e.stdout?.toString() ?? ""; }
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBeGreaterThan(0);
    expect(parsed.message).toContain("unmerged file");
    expect(parsed.message).toContain("unmerged file");
  });

  it("fails when evaluating a SHA-invoked supersede whose issue did not land on main (safe closure)", () => {
    const sha = runGit(["rev-parse", "unlanded-bare-subject"]);
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [scriptPath, sha, "--base", "main", "--json"],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    const parsed = JSON.parse(error.stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.changed_files[0].path).toBe("src/unlanded7777.ts");
  });

  it("fails when evaluating a branch with a date-like subject and otherwise-unmerged content (no phantom issue) (safe closure)", () => {
    const sha = runGit(["rev-parse", "dated-subject-feature"]);
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [scriptPath, sha, "--base", "main", "--json"],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    const parsed = JSON.parse(error.stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.changed_files[0].path).toBe("src/dated.ts");
  });
});
