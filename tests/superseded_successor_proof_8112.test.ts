import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Behaviour tests for successor-proof mode (#8112): a merged successor that
// declares `Supersedes #<old>` closes the old PR automatically iff same issue
// + old changed-file set subset of successor's (+docs/changelog allowance).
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

const base = {
  old_pr: 8210,
  successor_pr: 8248,
  old_files: ["src/a.ts", "tests/a.test.ts"],
  successor_files: ["src/a.ts", "tests/a.test.ts", "src/b.ts"],
  old_text: "Wire riders (#7734)\nRefs #7734. Budget #7231 named.",
  successor_text: "Wire riders (#7734)\nFixes #7734\nSupersedes #8210 (fresh linear branch).",
};

describe("successor-proof verifier (#8112)", () => {
  it("passes when old file set is a subset of the successor's, same issue", () => {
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
    expect(result.message).toContain("old-only functional");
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
