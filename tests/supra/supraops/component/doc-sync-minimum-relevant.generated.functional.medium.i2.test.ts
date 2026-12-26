/**
 * Doc-sync minimum + relevant documents (#8685, owner 2026-12-25):
 * capability doc + SupraWay doc + plan + solution doc are the minimum
 * for a capability slice, never a cap; every other relevant document
 * is named on the PR Relevant documents line and gate-verified in-diff
 * by Policy Gate check (o). Retires flat tests/docsync_pin.test.ts.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const root = process.cwd();
const registry = JSON.parse(
  fs.readFileSync(path.join(root, "config/doc-sync-map.json"), "utf8")
);

describe("doc-sync registry minimum four", () => {
  it("covers every supra capability via derived template, capability doc exists", () => {
    const rule = registry.rules.find((r: any) => r.id === "supra-capability");
    expect(rule.code).toContain("src/supra/{cap}/**");
    expect(rule.docsAll).toContain("docs/supra/{cap}.md");
    expect(rule.docsAll).toContain("docs/supra/supraways/{cap}-supraway.md");
    expect(rule.docsAll).toContain(
      "docs/architecture/solution/{cap}-solution.md"
    );
    const plan = (rule.docsGroups ?? []).find((g: any) => g.id === "plan");
    expect(plan?.any?.length).toBeGreaterThan(0);
    const caps = fs
      .readdirSync(path.join(root, "src/supra"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    expect(caps.length).toBeGreaterThan(20);
    for (const cap of caps) {
      expect(
        fs.existsSync(path.join(root, "docs/supra", `${cap}.md`)),
        `${cap} capability doc`
      ).toBe(true);
    }
  });

  it("maps workflow and CI areas to cicd/gitops docs that exist", () => {
    const rule = registry.rules.find((r: any) => r.id === "cicd");
    expect(rule.code).toContain(".github/workflows/**");
    expect(rule.code).toContain("scripts/ci/**");
    for (const doc of rule.docsAny ?? []) {
      expect(fs.existsSync(path.join(root, doc)), doc).toBe(true);
    }
  });

  it("every mapped doc target exists (template docs resolved per capability)", () => {
    for (const rule of registry.rules) {
      for (const doc of [...(rule.docsAny ?? []), ...(rule.docsAll ?? [])]) {
        if (!doc.includes("{cap}")) {
          expect(fs.existsSync(path.join(root, doc)), doc).toBe(true);
        }
      }
    }
  });
});

describe("doc-sync gate check (o) minimum + relevant", () => {
  function fixture(files: Record<string, string>, body: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docsync-"));
    const git = (args: string[]) =>
      execFileSync("git", args, { cwd: dir, encoding: "utf8" });
    git(["init", "-b", "main"]);
    git(["config", "user.email", "t@example.com"]);
    git(["config", "user.name", "T"]);
    fs.mkdirSync(path.join(dir, "config"), { recursive: true });
    fs.copyFileSync(
      path.join(root, "config/doc-sync-map.json"),
      path.join(dir, "config/doc-sync-map.json")
    );
    fs.writeFileSync(
      path.join(dir, "CHANGELOG.md"),
      "# C\n\n## [Unreleased]\n\n- base\n"
    );
    git(["add", "-A"]);
    git(["commit", "-m", "base"]);
    git(["checkout", "-b", "pr"]);
    for (const [p, c] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
      fs.writeFileSync(path.join(dir, p), c);
    }
    fs.mkdirSync(path.join(dir, "changelog.d"), { recursive: true });
    fs.writeFileSync(path.join(dir, "changelog.d/x.md"), "### Changed\n\n- x\n");
    git(["add", "-A"]);
    git(["commit", "-m", "pr"]);
    try {
      return execFileSync(
        "python3",
        [
          path.join(root, "scripts/ci/policy_gate/__main__.py"),
          "--base",
          "main",
          "--head",
          "HEAD",
        ],
        {
          cwd: dir,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
          env: {
            ...process.env,
            PR_TITLE: "t",
            PR_BODY: body,
            PR_LABELS: "lane:coo-spr9",
          },
        }
      );
    } catch (err: any) {
      return (err.stdout || "") + (err.stderr || "");
    }
  }

  const body =
    "Qunsultant/cfagent#8685 #coo-spr9\n" +
    "Process documentation impact: updated\n" +
    "Relevant documents: none beyond minimum — fixture slice, no other document names this surface\n" +
    "Out of scope: none\nReuse class: enhancement\nDependencies: none\n" +
    "Generation: behavior — gate fixture, no enumeration surface; no new manual pin/census\n" +
    "Decision documentation: docs/agents/documentation-promotion.md\n";

  const minimum = {
    "src/supra/supratap/core/x.ts": "export const x=1;\n",
    "docs/supra/supratap.md": "# SupraTap\n",
    "docs/supra/supraways/supratap-supraway.md": "# SupraTap way\n",
    "docs/plans/supratap-plan.md": "# SupraTap plan\n",
    "docs/architecture/solution/supratap-solution.md": "# solution\n",
    "docs/agents/documentation-promotion.md": "# promotion\n",
  };

  it("fails mapped supra code without owning doc, naming it", () => {
    const out = fixture(
      { "src/supra/supratap/core/x.ts": "export const x=1;\n" },
      body
    );
    expect(out).toContain("(o) doc-sync [supra-capability]");
    expect(out).toContain("docs/supra/supratap.md");
  });

  it("fails named when solution doc missing", () => {
    const {
      ["docs/architecture/solution/supratap-solution.md"]: _drop,
      ...rest
    } = minimum;
    const out = fixture(rest, body);
    expect(out).toContain("(o) doc-sync [supra-capability]");
    expect(out).toContain("docs/architecture/solution/supratap-solution.md");
  });

  it("passes with capability + solution docs in diff", () => {
    expect(fixture(minimum, body)).not.toContain("(o) doc-sync");
  });

  it("fails named when SupraWay doc missing", () => {
    const { ["docs/supra/supraways/supratap-supraway.md"]: _drop, ...rest } =
      minimum;
    const out = fixture(rest, body);
    expect(out).toContain("(o) doc-sync [supra-capability]");
    expect(out).toContain("docs/supra/supraways/supratap-supraway.md");
  });

  it("fails named when plan missing", () => {
    const { ["docs/plans/supratap-plan.md"]: _drop, ...rest } = minimum;
    const out = fixture(rest, body);
    expect(out).toContain("missing required plan document");
  });

  it("fails without Relevant documents line", () => {
    const noRel = body.replace(/Relevant documents:.*\n/, "");
    expect(fixture(minimum, noRel)).toContain(
      "(o) doc-sync [relevant-documents]"
    );
  });

  it("fails when named relevant document is outside the diff", () => {
    const named = body.replace(
      /Relevant documents:.*/,
      "Relevant documents: docs/agents/gitops.md"
    );
    const out = fixture(minimum, named);
    expect(out).toContain("[relevant-documents]");
    expect(out).toContain("docs/agents/gitops.md");
  });

  it("passes with named relevant document in diff", () => {
    const named = body.replace(
      /Relevant documents:.*/,
      "Relevant documents: docs/agents/documentation-promotion.md"
    );
    expect(fixture(minimum, named)).not.toContain("(o) doc-sync");
  });

  it("passes with explicit none reason, fails bare none", () => {
    const exempt = body.replace(
      "Process documentation impact: updated",
      "Process documentation impact: none — mechanical rename only, behavior unchanged"
    );
    expect(fixture({ "scripts/ci/x.py": "x=1\n" }, exempt)).not.toContain(
      "(o) doc-sync"
    );
    const bare = body.replace(
      "Process documentation impact: updated",
      "Process documentation impact: none"
    );
    expect(fixture({ "scripts/ci/x.py": "x=1\n" }, bare)).toContain(
      "(o) doc-sync [cicd]"
    );
  });
});
