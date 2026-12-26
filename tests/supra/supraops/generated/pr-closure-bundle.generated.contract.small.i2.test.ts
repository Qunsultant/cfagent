// Generated mirrored contract for zero-approval PR closure (#8818).
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const root = process.cwd();
function bundle(absorption: unknown[], comments: unknown[] = []) {
  return {
    old_pr: 10, old_author: "alice",
    old_text: "Fixes #5 Superseded by #11",
    successor_pr: 11, successor_merged: true, successor_merge_commit: "m",
    successor_text: "Fixes #5 Supersedes #10", successor_files: ["src/x.ts"],
    old_files: ["src/x.ts", "src/payment/flow.ts"],
    absorption, old_comments: comments,
    generated_obsolete: [{ path: "src/payment/flow.ts", record_id: "aaaaaaaaaaaaaaaa", sensitive: true, facts: {} }],
  };
}
function verify(b: unknown) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "closure-")), "bundle.json");
  fs.writeFileSync(file, JSON.stringify(b));
  try {
    const out = execFileSync("python3", ["-m", "pr_closure", "--successor-proof", file],
      { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONPATH: "scripts/ci" } });
    return JSON.parse(out);
  } catch (e: any) { return JSON.parse(e.stdout); }
}
describe("zero-approval closure (#8818)", () => {
  it("mechanical absorption PASSes, builder self-close, bundle audit hash", () => {
    const r = verify(bundle([
      { path: "src/x.ts", kind: "identical", evidence: "blob identical" },
      { path: "src/payment/flow.ts", kind: "identical", evidence: "blob identical" },
    ]));
    expect(r.safe_to_close).toBe(true);
    expect(r.approval).toBe("none");
    expect(r.self_close_on_pass).toBe(true);
    expect(r.bundle_hash).toMatch(/^[0-9a-f]{16}$/);
  });
  it("discard exceptions fail closed even with approval/claim comments", () => {
    const r = verify(bundle([
      { path: "src/x.ts", kind: "obsolete", evidence: "gone" },
      { path: "src/payment/flow.ts", kind: "obsolete-generated", evidence: "gen", record_id: "aaaaaaaaaaaaaaaa" },
    ], [
      { author: "bob", body: "Obsolete-Approval: record=aaaaaaaaaaaaaaaa" },
      { author: "bob", body: "Closure-Approval: bundle=x sensitive=1:y" },
      { author: "bob", body: "Obsolete-Evidence: path=src/x.ts proposed-by=@alice equivalence=gone" },
    ]));
    expect(r.safe_to_close).toBe(false);
    expect(r.reasons.join(" ")).toContain("zero approval");
    expect(r.reasons.join(" ")).toContain("harvest");
  });
  it("preview subcommand exists; closure policy externalized", () => {
    const main = fs.readFileSync(path.resolve(root, "scripts/ci/pr_closure/__main__.py"), "utf8");
    expect(main).toContain('"preview": _preview_main');
    const config = JSON.parse(fs.readFileSync(path.resolve(root, "config/ci/pr-closure.json"), "utf8"));
    expect(config.closure.approval).toBe("none");
    expect(config.closure.exceptions).toContain("fail-closed");
    expect(config.bundle_approval).toBeUndefined();
  });
});
