/**
 * Generated mirrored contract (#8667): root scripts/tests only shrink.
 * Cases derived from the filesystem — every root script is one of the
 * named workflow-called blockers, and Policy Gate check (t) rejects
 * new root files. No hand pin beyond the named blocker set, which
 * deletes itself as workflow GUI edits land (CTO #8516).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const rootScripts = readdirSync("scripts", { withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => e.name)
  .sort();

// Six workflow-called root scripts moved by #8682; root scripts
// stay empty, check (t) rejects any return.
const workflowBlockers: string[] = [];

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
    const gate = readFileSync("scripts/supraops/verify/policy_gate/checks/check_t_root_layout.py", "utf8");
    expect(gate).toContain("_root_ratchet_failures");
    expect(gate).toContain("(t) root reorganization");
  });
});

describe("verify-tier1 full Policy Gate (#7654, retired manual equivalent)", () => {
  const script = readFileSync("scripts/ci/verify-tier1.sh", "utf8");
  it("runs policy_gate.py without --diff-only as a command", () => {
    expect(script).toContain('"$PY" scripts/supraops/verify/policy_gate/__main__.py --base "$BASE" --head HEAD');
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

describe("root folders/files layout (#8698)", () => {
  const layout = JSON.parse(readFileSync("config/root-layout.json", "utf8"));
  const entries = readdirSync(".", { withFileTypes: true }).filter(
    (e) => e.name !== ".git" && e.name !== "node_modules",
  );
  const dirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);
  const files = entries.filter((e) => e.isFile()).map((e) => e.name);
  const allowedDirs = new Set([
    ...layout.allowedRootDirs,
    ...layout.residualRootDirs.map((r: { path: string }) => r.path),
  ]);
  const allowedFiles = new Set([
    ...layout.allowedRootFiles,
    ...layout.residualRootFiles.map((r: { path: string }) => r.path),
  ]);

  it("every root folder/file is allowlisted or a named residual", () => {
    expect(dirs.filter((d) => !allowedDirs.has(d))).toEqual([]);
    expect(files.filter((f) => !allowedFiles.has(f))).toEqual([]);
    for (const residual of [...layout.residualRootDirs, ...layout.residualRootFiles]) {
      expect(residual.home).toBeTruthy();
      expect(residual.owner).toBeTruthy();
      expect(residual.blocker).toBeTruthy();
    }
  });

  it("moved folders/files live in their homes, old roots gone", () => {
    for (const home of [
      "config/backstage/templates/capability/template.yaml",
      "src/generated/qa/knip-report.txt",
      "src/data/evaluations/v1/manifest.json",
      "tests/evaluations/injection/v1/manifest.json",
      "src/generated/openapi/platformV2.ts",
      "src/generated/operations/legacy-census.json",
      "config/infra/pulumi/Pulumi.yaml",
      "config/policy/opa/suprahub/authz.rego",
      "config/rules/qa/no-deterministic-agent-import.yml",
      "docs/specs/README.md",
      "config/dependency-cruiser.cjs",
      "config/prettierrc.json",
      "config/catalog-info.yaml",
      "config/knip.json",
      "config/sgconfig.yml",
      "config/stryker.config.json",
      "config/jscpd.json",
      "config/prettierignore",
      "config/size-limit.json",
      "config/spectral.yaml",
      "config/syncpackrc.json",
      "config/eslint.config.mjs",
      "config/playwright.config.ts",
      "config/drizzle.sechub.config.ts",
      "config/workflows/deploy.yml",
      "config/workflows/policy-gate.yml",
      "archive/g.deprecated.txt",
      "archive/pr-body.deprecated.md",
    ]) {
      expect(existsSync(home), home).toBe(true);
    }
    for (const gone of [
      ".backstage",
      "artifacts",
      "evaluations",
      "generated",
      "infra",
      "policy",
      "rules",
      "specs",
      ".dependency-cruiser.cjs",
      ".prettierrc.json",
      "catalog-info.yaml",
      "knip.json",
      "sgconfig.yml",
      "stryker.config.json",
      ".jscpd.json",
      ".prettierignore",
      ".size-limit.json",
      ".spectral.yaml",
      ".syncpackrc.json",
      "eslint.config.mjs",
      "playwright.config.ts",
      "drizzle.sechub.config.ts",
      "tmp",
      "g.txt",
      "pr-body.md",
    ]) {
      expect(existsSync(gone), gone).toBe(false);
    }
  });
});

describe("platform tools introduction (Pulumi, Backstage, OPA)", () => {
  const read = (path: string) => readFileSync(path, "utf8");
  it("Pulumi TypeScript program exists, pinned, no cloud resources yet", () => {
    expect(existsSync("config/infra/pulumi/Pulumi.yaml")).toBe(true);
    expect(read("config/infra/pulumi/Pulumi.yaml")).toContain("runtime: nodejs");
    const pkg = JSON.parse(read("config/infra/pulumi/package.json"));
    expect(pkg.dependencies["@pulumi/pulumi"]).toBe("3.280.0");
    expect(read("config/infra/pulumi/index.ts")).toContain("@pulumi/pulumi");
  });

  it("Backstage catalog describes the system and component", () => {
    const catalog = read("config/catalog-info.yaml");
    expect(catalog).toContain("backstage.io/v1alpha1");
    expect(catalog).toContain("kind: System");
    expect(catalog).toContain("kind: Component");
    expect(existsSync("config/backstage/templates/capability/template.yaml")).toBe(true);
  });

  it("OPA policy is default-deny with tests, compose service pinned localhost-only", () => {
    const rego = read("config/policy/opa/suprahub/authz.rego");
    expect(rego).toContain("default allow := false");
    expect(existsSync("config/policy/opa/suprahub/authz_test.rego")).toBe(true);
    const compose = read("docker-compose.yml");
    expect(compose).toContain("openpolicyagent/opa:1.23.2");
    expect(compose).toContain("127.0.0.1:8181:8181");
    expect(compose).toContain("./config/policy/opa:/policy:ro");
  });

  it("tech-stack records all three as Decided, OPA no longer merely Proposed", () => {
    const stack = read("docs/architecture/foundations/technology/tech-stack.md");
    expect(stack).toMatch(/\| Pulumi \|.*\| Decided \|/);
    expect(stack).toMatch(/\| Backstage \|.*\| Decided \|/);
    expect(stack).toMatch(/\| Open Policy Agent \(OPA\) \|.*\| Decided \|/);
    expect(stack).not.toMatch(/\| Open Policy Agent \(OPA\) \|.*\| Proposed \|/);
  });
});

describe("Gitleaks configuration and allowlists", () => {
  // Titles/assertions preserved from retired flat
  // tests/gitleaks_config.test.ts (#8708 generated equivalence);
  // config path derived from the root-layout residual registry.
  const layout = JSON.parse(readFileSync("config/root-layout.json", "utf8"));
  const residual = layout.residualRootFiles.find(
    (r: { path: string }) => r.path === ".gitleaks.toml",
  );
  it("maintains .gitleaks.toml extending default rules with required allowlists", () => {
    expect(residual?.home).toBe("config/gitleaks.toml");
    expect(existsSync(".gitleaks.toml")).toBe(true);
    const content = readFileSync(".gitleaks.toml", "utf8");
    expect(content).toContain("[extend]");
    expect(content).toContain("useDefault = true");
    expect(content).toContain("[allowlist]");
    expect(content).toContain("tests/.*");
    expect(content).toContain("docs/.*");
    expect(content).toContain("commits = [");
  });
  it("maintains .gitleaksignore with historical suppression fingerprints", () => {
    expect(existsSync(".gitleaksignore")).toBe(true);
    const lines = readFileSync(".gitleaksignore", "utf8")
      .split("\n")
      .filter((l) => l.trim() && !l.startsWith("#"));
    expect(lines.length).toBeGreaterThanOrEqual(20);
    for (const line of lines) {
      expect(line.trim()).toMatch(/^[a-f0-9]{40}:.+:.+:\d+$/);
    }
  });
});
