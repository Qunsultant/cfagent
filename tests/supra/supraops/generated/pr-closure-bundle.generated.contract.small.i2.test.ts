// Generated mirrored contract for one-bundle PR closure approval (#8816).
// Retires flat manual tests/pr_closure_watchdog_5741.test.ts (both titles
// preserved verbatim, assertions superset).
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const WATCHDOG_YML = fs.readFileSync(path.resolve(root, ".github/workflows/pr-closed.yml"), "utf8");
const VERIFY_PY = fs.readFileSync(path.resolve(root, "scripts/ci/pr_closure/diff.py"), "utf8");

function bundle(comments: unknown[], extra: Record<string, unknown> = {}) {
  return {
    old_pr: 10, old_author: "alice", old_head_sha: "h",
    old_text: "Fixes #5 Superseded by #11",
    successor_pr: 11, successor_merged: true, successor_merge_commit: "m",
    successor_text: "Fixes #5 Supersedes #10", successor_files: [],
    old_files: ["src/pay.ts", "src/x.ts"],
    absorption: [
      { path: "src/pay.ts", kind: "obsolete-generated", evidence: "gen", record_id: "aaaaaaaaaaaaaaaa" },
      { path: "src/x.ts", kind: "obsolete", evidence: "gone" },
    ],
    generated_obsolete: [{ path: "src/pay.ts", record_id: "aaaaaaaaaaaaaaaa", sensitive: true, facts: {} }],
    old_comments: comments, ...extra,
  };
}
function verify(b: unknown) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "closure-")), "bundle.json");
  fs.writeFileSync(file, JSON.stringify(b));
  try {
    const out = execFileSync("python3", ["-m", "pr_closure", "--successor-proof", file], { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONPATH: "scripts/ci" } });
    return JSON.parse(out);
  } catch (e: any) { return JSON.parse(e.stdout); }
}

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
  });
  it("one non-author bundle approval closes sensitive + obsolete entries", () => {
    const fail = verify(bundle([]));
    expect(fail.safe_to_close).toBe(false);
    expect(fail.reasons.join(" ")).toContain(fail.bundle_approval_line);
    const pass = verify(bundle([{ author: "bob", body: fail.bundle_approval_line }]));
    expect(pass.safe_to_close).toBe(true);
    expect(pass.bundle_approved_by).toBe("bob");
  });
  it("self-approval and changed bundle fail closed with named reasons", () => {
    const fail = verify(bundle([]));
    expect(verify(bundle([{ author: "alice", body: fail.bundle_approval_line }])).safe_to_close).toBe(false);
    const changed = verify(bundle([{ author: "bob", body: fail.bundle_approval_line }], { old_files: ["src/pay.ts", "src/x.ts", "src/y.ts"] }));
    expect(changed.safe_to_close).toBe(false);
    expect(changed.reasons.length).toBeGreaterThan(0);
  });
  it("bot approval never counts; sensitive set is bound", () => {
    const fail = verify(bundle([]));
    expect(fail.bundle_approval_line).toContain("sensitive=1:");
    expect(verify(bundle([{ author: "dependabot[bot]", body: fail.bundle_approval_line }])).safe_to_close).toBe(false);
  });
  it("preview dispatch closes nothing; config externalized", () => {
    expect(WATCHDOG_YML).toContain("preview_old_pr");
    expect(WATCHDOG_YML).toContain("closure-preview");
    expect(WATCHDOG_YML).toContain("python3 -m pr_closure preview");
    const config = JSON.parse(fs.readFileSync(path.resolve(root, "config/ci/pr-closure.json"), "utf8"));
    expect(config.bundle_approval.marker).toBe("Closure-Approval");
  });
});
