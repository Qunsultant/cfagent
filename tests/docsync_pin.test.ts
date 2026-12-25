/**
 * Doc-sync Policy Gate pin (owner direction 2026-12-20).
 * Registry completeness: every src/supra/<cap>/ capability is covered by
 * the derived {cap} template rule and has a capability doc; workflow/CI
 * areas are mapped; gate check (o) fails mapped code without owning doc
 * and passes with doc or explicit none-reason.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const root = path.resolve(__dirname, "..");
const registry = JSON.parse(
  fs.readFileSync(path.join(root, "config/doc-sync-map.json"), "utf8")
);

describe("doc-sync registry completeness", () => {
  it("covers every supra capability via derived template, capability doc exists", () => {
    const rule = registry.rules.find((r: any) => r.id === "supra-capability");
    expect(rule.code).toContain("src/supra/{cap}/**");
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
    const workflows = fs
      .readdirSync(path.join(root, ".github/workflows"))
      .filter((f) => f.endsWith(".yml"));
    expect(workflows.length).toBeGreaterThan(0);
  });

  it("every mapped doc target exists (template docs resolved per capability)", () => {
    for (const rule of registry.rules) {
      for (const doc of rule.docsAny ?? []) {
        if (!doc.includes("{cap}")) {
          expect(fs.existsSync(path.join(root, doc)), doc).toBe(true);
        }
      }
    }
  });
});

describe("doc-sync gate check (o)", () => {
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
    fs.writeFileSync(path.join(dir, "CHANGELOG.md"), "# C\n\n## [Unreleased]\n\n- base\n");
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
        [path.join(root, "scripts/ci/policy_gate.py"), "--base", "main", "--head", "HEAD"],
        {
          cwd: dir,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
          env: { ...process.env, PR_TITLE: "t", PR_BODY: body, PR_LABELS: "lane:ceo-aimp" },
        }
      );
    } catch (err: any) {
      return (err.stdout || "") + (err.stderr || "");
    }
  }

  const body =
    "Qunsultant/cfagent#7724 #ceo-aimp\nProcess documentation impact: updated\nOut of scope: none\nReuse class: enhancement\nDependencies: none\n";

  it("fails mapped supra code without owning doc, naming it", () => {
    const out = fixture({ "src/supra/supratap/core/x.ts": "export const x=1;\n" }, body);
    expect(out).toContain("(o) doc-sync [supra-capability]");
    expect(out).toContain("docs/supra/supratap.md");
  });

  it("passes with capability + solution docs in diff", () => {
    const out = fixture(
      {
        "src/supra/supratap/core/x.ts": "export const x=1;\n",
        "docs/supra/supratap.md": "# SupraTap\n",
        "docs/architecture/solution/supratap-solution.md": "# SupraTap design\n",
      },
      body
    );
    expect(out).not.toContain("(o) doc-sync");
  });

  it("fails named when solution doc missing", () => {
    const out = fixture(
      {
        "src/supra/supratap/core/x.ts": "export const x=1;\n",
        "docs/supra/supratap.md": "# SupraTap\n",
      },
      body
    );
    expect(out).toContain("(o) doc-sync [supra-capability]");
    expect(out).toContain("docs/architecture/solution/supratap-solution.md");
  });

  it("passes with explicit none reason, fails bare none", () => {
    const exempt = body.replace(
      "Process documentation impact: updated",
      "Process documentation impact: none — mechanical rename only, behavior unchanged"
    );
    expect(
      fixture({ "scripts/ci/x.py": "x=1\n" }, exempt)
    ).not.toContain("(o) doc-sync");
    const bare = body.replace(
      "Process documentation impact: updated",
      "Process documentation impact: none"
    );
    expect(fixture({ "scripts/ci/x.py": "x=1\n" }, bare)).toContain(
      "(o) doc-sync [cicd]"
    );
  });
});
