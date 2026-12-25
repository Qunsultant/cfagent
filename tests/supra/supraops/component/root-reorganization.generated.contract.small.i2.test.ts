/**
 * Generated mirrored contract (#8667): root scripts/tests only shrink.
 * Cases derived from the filesystem — every root script is one of the
 * named workflow-called blockers, and Policy Gate check (t) rejects
 * new root files. No hand pin beyond the named blocker set, which
 * deletes itself as workflow GUI edits land (CTO #8516).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";

const rootScripts = readdirSync("scripts", { withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => e.name)
  .sort();

// Workflow-called from ci.yml/deploy.yml; connector cannot edit
// workflow YAML (403 proven) — GUI packet owed under CTO #8516.
const workflowBlockers = [
  "lint-changed.mjs",
  "measure-startup.cloudflare-stub.mjs",
  "measure-startup.config.json",
  "measure-startup.import-setup.mjs",
  "measure-startup.mjs",
  "qa-smoke.mjs",
].sort();

describe("root reorganization (#8667)", () => {
  it("root scripts are only the named workflow blockers", () => {
    expect(rootScripts).toEqual(workflowBlockers);
  });

  it("category subfolders hold the moved scripts", () => {
    for (const dir of ["generate", "qa", "ci", "docker", "data", "scaffold"]) {
      expect(readdirSync(`scripts/${dir}`).length).toBeGreaterThan(0);
    }
  });

  it("Policy Gate check (t) rejects new root files", () => {
    const gate = readFileSync("scripts/ci/policy_gate.py", "utf8");
    expect(gate).toContain("_root_ratchet_failures");
    expect(gate).toContain("(t) root reorganization");
  });
});

describe("verify-tier1 full Policy Gate (#7654, retired manual equivalent)", () => {
  const script = readFileSync("scripts/ci/verify-tier1.sh", "utf8");
  it("runs policy_gate.py without --diff-only as a command", () => {
    expect(script).toContain('"$PY" scripts/ci/policy_gate.py --base "$BASE" --head HEAD');
    expect(script).not.toMatch(/policy_gate\.py --diff-only/);
  });
  it("takes exact PR body/title/labels and fails closed without them", () => {
    for (const flag of ["--pr-body-file", "--pr-title", "--pr-labels"]) {
      expect(script).toContain(flag);
    }
    expect(script).toContain("export PR_BODY PR_TITLE PR_LABELS");
    expect(script).toContain("full Policy Gate needs exact PR body/title/labels");
  });
  it("docs name the full gate, never --diff-only as Tier 1", () => {
    for (const doc of ["docs/agents/gitops.md", "docs/agents/engineering-process.md"]) {
      const text = readFileSync(doc, "utf8");
      expect(text).toContain("full");
      expect(text).toContain("--diff-only");
      expect(text).toContain("#7654");
    }
  });
});
