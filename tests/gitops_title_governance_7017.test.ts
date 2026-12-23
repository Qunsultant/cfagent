import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as path from "node:path";

const read = (relativePath: string) =>
  readFileSync(path.resolve(__dirname, "..", relativePath), "utf8");

const gitops = read("docs/agents/gitops.md") + read("docs/agents/supraops/release.md");
const issueTemplates = [
  ".github/ISSUE_TEMPLATE/task.md",
  ".github/ISSUE_TEMPLATE/task.yml",
  ".github/ISSUE_TEMPLATE/bug_report.md",
  ".github/ISSUE_TEMPLATE/enterprise_architecture.md",
].map(read);
const prTemplates = [
  ".github/pull_request_template.md",
  ".github/PULL_REQUEST_TEMPLATE/docs.md",
  ".github/PULL_REQUEST_TEMPLATE/hotfix.md",
].map(read);

// The two live task templates (task.yml is the form, task.md the markdown
// template) carry the runtime filing sections; gitops §5 keeps them in sync.
const liveTaskTemplates = [
  ".github/ISSUE_TEMPLATE/task.md",
  ".github/ISSUE_TEMPLATE/task.yml",
].map(read);

// The five runtime filing sections (#7065): each must appear verbatim in
// gitops and in both live task templates.
const runtimeFilingSections = [
  "SupraStack capabilities used at runtime",
  "SupraStack capabilities NOT used at runtime",
  "Workflows changed",
  "default R2 always",
  "Live-verification plan",
];

const titleGrammar =
  "[SupraHub: <SupraStack capability>][Product: <product>][Feature: <feature>] <Build|Optimize|Retire>";

describe("gitops SupraHub title governance (#7017)", () => {
  it("states the title grammar and body mirror in gitops", () => {
    expect(gitops).toContain(titleGrammar);
    expect(gitops).toContain("SupraHub capability:");
    expect(gitops).toContain("Product:");
    expect(gitops).toContain("Feature:");
    expect(gitops).toContain("Verb:");
    expect(gitops).toContain("docs/supra/supralab.md");
    expect(gitops).toContain("SupraReg");
  });

  it("requires use-case, user-journey, and capability verbs", () => {
    expect(gitops).toContain("Use-case:");
    expect(gitops).toContain("User-journey:");
    expect(gitops).toContain(
      "SupraStack capabilities for this use-case and user-journey"
    );
    expect(gitops).toContain("built/optimized/retired");
  });

  it("requires systematic, systemic, platform-wide, full-stack delivery with no loose ends", () => {
    expect(gitops).toContain(
      "systematic, systemic, platform-wide, full-stack, and with no loose ends"
    );
    expect(gitops).toContain(
      "defined and implemented once and only once and reused without duplication"
    );
    expect(gitops).toContain("Surface checklist");
    expect(gitops).toContain("Systemic check");
    expect(gitops).toContain("Loose-ends register");
    expect(gitops).toContain("Full-stack proof");
  });

  it("blocks §15 PASS while loose ends lack filed sub-issues", () => {
    expect(gitops).toContain(
      "§15 cannot be posted as PASS while any out-of-scope item lacks a filed sub-issue link"
    );
    expect(gitops).toContain(
      "Use-case and user-journey capability actuals"
    );
    expect(gitops).toContain("Loose-ends register actuals");
  });

  it("requires non-cloud-browser live verification where a live surface exists", () => {
    expect(gitops).toContain("non-cloud browser");
    expect(gitops).toContain("expected-versus-actual counts");
    expect(gitops).toContain(
      "cloud-browser or unit-only verification does not satisfy"
    );
  });

  it("keeps every issue template synchronized with the required fields", () => {
    for (const template of issueTemplates) {
      expect(template).toContain(titleGrammar);
      expect(template).toContain("SupraHub capability:");
      expect(template).toContain("Product:");
      expect(template).toContain("Feature:");
      expect(template).toContain("Verb:");
      expect(template).toContain("Use-case:");
      expect(template).toContain("User-journey:");
      expect(template).toContain(
        "SupraStack capabilities for this use-case and user-journey"
      );
      expect(template).toContain("Surface checklist");
      expect(template).toContain("Systemic check");
      expect(template).toContain("Loose-ends register");
      expect(template).toContain(
        "Use-case and user-journey capability actuals"
      );
    }
  });

  it("keeps every PR template synchronized with the required fields", () => {
    for (const template of prTemplates) {
      expect(template).toContain("SupraHub capability:");
      expect(template).toContain("Product:");
      expect(template).toContain("Feature:");
      expect(template).toContain("Verb:");
      expect(template).toContain("Use-case:");
      expect(template).toContain("User-journey:");
      expect(template).toContain("Surface checklist");
      expect(template).toContain("Systemic check");
      expect(template).toContain("Loose-ends register");
      expect(template).toContain("non-cloud browser");
    }
  });

  it("requires the five runtime filing answers in gitops (#7065)", () => {
    for (const section of runtimeFilingSections) {
      expect(gitops).toContain(section);
    }
    expect(gitops).toContain("performed autonomously");
    expect(gitops).toContain("non-cloud browser by default");
  });

  it("keeps the live task templates synchronized on the five runtime filing sections (#7065)", () => {
    for (const template of liveTaskTemplates) {
      for (const section of runtimeFilingSections) {
        expect(template).toContain(section);
      }
      expect(template).toContain("performed autonomously");
    }
  });

  it("requires SupraHub conformance to suprahub.md (#7111)", () => {
    expect(gitops).toContain("docs/supra/suprahub.md");
    expect(gitops).toContain("SupraHub conformance");
    expect(gitops).toContain(
      "Every change MUST conform to `docs/supra/suprahub.md`"
    );
    expect(gitops).toContain("no existing implementation is duplicated");
    expect(gitops).toContain("tests/suprahub_conformance_7111.test.ts");
  });

  it("keeps the live task templates synchronized on the SupraHub conformance field (#7111)", () => {
    for (const template of liveTaskTemplates) {
      expect(template).toContain("SupraHub conformance");
      expect(template).toContain("Owning hub");
      expect(template).toContain("No existing implementation duplicated");
    }
  });
});
