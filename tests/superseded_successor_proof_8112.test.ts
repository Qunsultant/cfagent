import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Behaviour tests for successor-proof mode (#8112): a merged successor that
// declares `Supersedes #<old>` closes the old PR automatically iff same issue
// + every old functional file carries named main-absorption evidence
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

const identical = (path: string) => ({
  path,
  kind: "identical",
  evidence: `old-head blob of ${path} identical to main`,
});

const base = {
  old_pr: 8210,
  successor_pr: 8248,
  successor_merged: true,
  old_files: ["src/a.ts", "tests/a.test.ts"],
  successor_files: ["src/a.ts", "tests/a.test.ts", "src/b.ts"],
  absorption: [identical("src/a.ts"), identical("tests/a.test.ts")],
  old_text: "Wire riders (#7734)\nRefs #7734. Budget #7231 named.",
  successor_text: "Wire riders (#7734)\nFixes #7734\nSupersedes #8210 (fresh linear branch).",
};

describe("successor-proof verifier (#8112)", () => {
  it("passes when every old functional file is absorbed on main, same issue", () => {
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

  it("allows old-only files proven absorbed on main, naming them", () => {
    const { status, stdout } = runProof({
      ...base,
      old_files: [...base.old_files, "src/moved-away.ts", "src/identical.ts"],
      old_only_absorbed: [
        {
          path: "src/moved-away.ts",
          reason: "present at old base, absent on main (moved/deleted by merged work)",
        },
        { path: "src/identical.ts", reason: "identical to main" },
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
      old_only_absorbed: [{ path: "src/other.ts", reason: "identical to main" }],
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


  it("fails on successor subset alone: touched file not absorbed on main", () => {
    // The #8256/#8282 flaw: successor changed the same files, so subset
    // passed even though the old delta never landed on main.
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

  it("passes moved absorption naming the main path, fails unnamed", () => {
    const moved = {
      ...base,
      absorption: [
        identical("tests/a.test.ts"),
        {
          path: "src/a.ts",
          kind: "moved",
          moved_to: "src/supra/tik/a.ts",
          evidence: "old-head blob present on main at src/supra/tik/a.ts",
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
          evidence: "present at old base, absent on main",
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
