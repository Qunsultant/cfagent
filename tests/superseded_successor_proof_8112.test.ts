import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Behaviour tests for successor-proof mode (#8112): a merged successor that
// declares `Supersedes #<old>` closes the old PR automatically iff same issue
// + every old functional file carries named successor merge-tree absorption evidence
// (identical/moved/deleted/obsolete). Successor file-subset alone, a
// `superseded` label, or an unmerged successor never passes.
const scriptPath = path.resolve(__dirname, "../scripts/ci/verify_pr_closure.py");

function runProof(bundle: Record<string, unknown>, extra: string[] = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "superseded-proof-"));
  const file = path.join(dir, "bundle.json");
  fs.writeFileSync(file, JSON.stringify(bundle));
  try {
    const stdout = execFileSync(
      "python3",
      [scriptPath, "--successor-proof", file, ...extra],
      { encoding: "utf-8" },
    );
    return { status: 0, stdout };
  } catch (e: any) {
    return { status: e.status as number, stdout: (e.stdout ?? "").toString() };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}


const bundleScriptPath = path.resolve(
  __dirname,
  "../scripts/ci/superseded_proof_bundle.sh",
);

// Run superseded_proof_bundle.sh against a stubbed `gh` CLI.
function runBundle(opts: { merged: boolean; mergeBlob: string; mainBlob: string }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "superseded-bundle-"));
  const stub = `#!/usr/bin/env bash
# args: api [--paginate] <endpoint> [--jq <expr>]
endpoint=""
for a in "$@"; do case "$a" in repos/*) endpoint="$a" ;; esac; done
case "$endpoint" in
  *"/pulls/1/files"*) echo 'src/a.ts' ;;
  *"/pulls/2/files"*) echo 'src/a.ts' ;;
  *"/issues/1/comments"*) : ;;
  *"/pulls/1") echo '{"head":{"sha":"oldhead"},"base":{"sha":"oldbase"},"title":"Old (#8112)","body":"Refs #8112","labels":[]}' ;;
  *"/pulls/2") echo '{"merged":${opts.merged},"merge_commit_sha":${opts.merged ? '"mergesha"' : "null"},"base":{"ref":"main"},"title":"New (#8112)","body":"Fixes #8112\\nSupersedes #1"}' ;;
  *"/contents/src/a.ts?ref=oldhead") echo "blobA" ;;
  *"/contents/src/a.ts?ref=mergesha") echo "${opts.mergeBlob}" ;;
  *"/contents/src/a.ts?ref=main") echo "${opts.mainBlob}" ;;
  *"/contents/src/a.ts?ref=oldbase") echo "blobBase" ;;
  *"/git/trees/mergesha"*) printf '${opts.mergeBlob}\tsrc/a.ts\n' ;;
  *"/git/trees/main"*) printf '${opts.mainBlob}\tsrc/a.ts\n' ;;
  *) echo "stub gh: unhandled $endpoint" >&2; exit 1 ;;
esac
`;
  fs.writeFileSync(path.join(dir, "gh"), stub, { mode: 0o755 });
  const out = path.join(dir, "bundle.json");
  try {
    execFileSync("bash", [bundleScriptPath, "1", "2", out], {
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
    expect(JSON.parse(stdout).declaration_source).toBe(
      "old-pr-successor-reference",
    );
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
          reason: "present at old base, absent in successor merge tree mergesha (moved/deleted by successor merge)",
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
      old_only_absorbed: [{ path: "src/other.ts", reason: "identical in successor merge tree mergesha" }],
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
    expect(stdout).toContain(
      "<!-- superseded-proof: old=8210 successor=8248 verdict=PASS -->",
    );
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
    expect(result.unabsorbed_functional).toEqual([
      "src/a.ts",
      "tests/a.test.ts",
    ]);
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
        author,
        body: "Obsolete-Evidence: path=src/payments/charge.ts proposed-by=@alice equivalence=successor charges through SupraPay door api_pay_charge with same amount/idempotency semantics",
      },
    ];
    // No claim at all: unabsorbed.
    expect(runProof(money).status).toBe(1);
    // Self-approved claim: proposer == approver fails.
    const selfApproved = runProof({ ...money, old_comments: claim("alice") });
    expect(selfApproved.status).toBe(1);
    expect(JSON.parse(selfApproved.stdout).message).toContain(
      "approver must differ",
    );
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
          author: "carol",
          body: "Obsolete-Evidence: path=src/auth/session.ts proposed-by=@alice equivalence=session handling moved to SupraSec door with same expiry semantics",
        },
      ],
    });
    expect(approved.status).toBe(0);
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
    expect(JSON.parse(stdout).message).toContain(
      "no successor_merge_commit",
    );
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
        evidence:
          "old-head blob blobA identical in successor merge tree mergesha",
      },
    ]);
    // Inverse: identical on current main but NOT absorbed at merge
    // (reached main later) must yield no evidence -> verifier FAIL.
    const late = runBundle({ merged: true, mergeBlob: "blobC", mainBlob: "blobA" });
    expect(late.absorption).toEqual([]);
    // Unmerged successor fails closed: no merge commit, no evidence.
    const unmerged = runBundle({ merged: false, mergeBlob: "blobA", mainBlob: "blobA" });
    expect(unmerged.successor_merged).toBe(false);
    expect(unmerged.successor_merge_commit).toBe("");
    expect(unmerged.absorption).toEqual([]);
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
      const stdout = execFileSync(
        "python3",
        [scriptPath, "--parse-successor-refs", file],
        { encoding: "utf-8" },
      );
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
      const stdout = execFileSync(
        "python3",
        [scriptPath, "--parse-supersedes", file],
        { encoding: "utf-8" },
      );
      expect(stdout.trim().split("\n")).toEqual(["8210", "8227"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
