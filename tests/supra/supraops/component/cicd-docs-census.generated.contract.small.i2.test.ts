/**
 * Generated mirrored contract (#8716): CI/CD docs census, retired
 * from flat manual tests/cicd_docs_census.test.ts with every title
 * and assertion preserved; manual-tests census shrinks by one.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import * as path from "node:path";

// Census pin for docs/architecture/domains/cicd/machinery-reference.md (#7712, moved #8758). The doc is the machinery
// reference companion to gitops.md; this pin keeps its facts identical to
// the files on disk so drift fails CI in the PR that causes it:
//   (a) census table <-> .github/workflows/ on disk (active + retired)
//   (b) every config key documented (config/ci/enrollment.json,
//       config/ci/watchdog.json top-level keys, target fields, params keys)
//   (c) required-check names match the gate workflows' job names
//   (d) every census row carries a non-empty trigger summary

const root = path.resolve(__dirname, "../../../..");
const cicdPath = path.join(root, "docs/architecture/domains/cicd/machinery-reference.md");
const workflowsDir = path.join(root, ".github/workflows");
const archiveWorkflowsDir = path.join(root, "archive/workflows");
const archiveGithubWorkflowsDir = path.join(root, "archive/.github/workflows");

interface CensusRow {
  file: string;
  workflowName: string;
  purpose: string;
  triggers: string;
  requiredCheck: string;
  owningLane: string;
  status: string;
}

function parseCensus(doc: string): CensusRow[] {
  const rows: CensusRow[] = [];
  for (const line of doc.split("\n")) {
    if (!line.startsWith("| `")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length < 7) continue;
    const fileMatch = cells[0].match(/`([^`]+)`/);
    if (!fileMatch) continue;
    rows.push({
      file: fileMatch[1],
      workflowName: cells[1],
      purpose: cells[2],
      triggers: cells[3],
      requiredCheck: cells[4],
      owningLane: cells[5],
      status: cells[6],
    });
  }
  return rows;
}

function baseName(p: string): string {
  return p.split("/").pop() ?? p;
}

function sortedSet(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

function jobNames(workflowFile: string): string[] {
  const content = readFileSync(path.join(workflowsDir, workflowFile), "utf-8");
  // Job-level `name:` sits at exactly 4 spaces of indent (job key at 2);
  // step-level names (artifacts etc.) are deeper and must not match.
  const names: string[] = [];
  for (const match of content.matchAll(/^ {4}name:\s*(.+?)\s*$/gm)) {
    names.push(match[1].replace(/^["']|["']$/g, ""));
  }
  return names;
}

describe("CI/CD docs census pin (#7712)", () => {
  const doc = readFileSync(cicdPath, "utf-8");
  const census = parseCensus(doc);

  it("census table lists every active workflow exactly once, and vice versa", () => {
    const diskActive = sortedSet(
      readdirSync(workflowsDir).filter((f) => f.endsWith(".yml"))
    );
    const activeRows = census.filter((r) => r.status === "active");
    const docActive = activeRows.map((r) => baseName(r.file));

    // Exactly once: no duplicate rows.
    expect(docActive.length).toBe(new Set(docActive).size);
    // Both directions: doc set == disk set.
    expect(sortedSet(docActive)).toEqual(diskActive);
  });

  it("census table lists every retired workflow exactly once, and vice versa", () => {
    const diskRetired = sortedSet([
      ...readdirSync(workflowsDir).filter((f) => f.endsWith(".deprecated")),
      ...(existsSync(archiveWorkflowsDir)
        ? readdirSync(archiveWorkflowsDir)
        : []),
      ...(existsSync(archiveGithubWorkflowsDir)
        ? readdirSync(archiveGithubWorkflowsDir)
        : []),
    ]);
    const retiredRows = census.filter((r) => r.status === "retired");
    const docRetired = retiredRows.map((r) => baseName(r.file));

    expect(docRetired.length).toBe(new Set(docRetired).size);
    expect(sortedSet(docRetired)).toEqual(diskRetired);
  });

  it("every census row carries a non-empty trigger summary", () => {
    expect(census.length).toBeGreaterThan(0);
    for (const row of census) {
      expect(row.triggers.length, `triggers for ${row.file}`).toBeGreaterThan(0);
      expect(row.workflowName.length, `name for ${row.file}`).toBeGreaterThan(0);
      expect(row.purpose.length, `purpose for ${row.file}`).toBeGreaterThan(0);
      expect(["active", "retired"]).toContain(row.status);
    }
  });

  it("documents every key in config/ci/enrollment.json", () => {
    const config = JSON.parse(
      readFileSync(path.join(root, "config/ci/enrollment.json"), "utf-8")
    ) as Record<string, unknown>;
    for (const key of Object.keys(config)) {
      expect(doc, `auto-merge.json key ${key}`).toContain(key);
    }
  });

  it("documents every key in config/ci/watchdog.json (top-level, target fields, params)", () => {
    const watchdogsPath = path.join(root, "config/ci/watchdog.json");
    expect(existsSync(watchdogsPath), "config/ci/watchdog.json exists").toBe(true);
    const config = JSON.parse(readFileSync(watchdogsPath, "utf-8")) as Record<
      string,
      unknown
    >;
    for (const key of Object.keys(config)) {
      expect(doc, `watchdog.json key ${key}`).toContain(key);
    }
    const targets = config.targets as Array<Record<string, unknown>>;
    expect(Array.isArray(targets)).toBe(true);
    for (const target of targets) {
      for (const field of Object.keys(target)) {
        expect(doc, `watchdog target field ${field}`).toContain(field);
      }
      if (typeof target.id === "string") {
        expect(doc, `watchdog target id ${target.id}`).toContain(target.id);
      }
      const params = target.params as Record<string, unknown> | undefined;
      if (params && typeof params === "object") {
        for (const paramKey of Object.keys(params)) {
          expect(doc, `watchdog params key ${paramKey}`).toContain(paramKey);
        }
      }
    }
  });

  it("required-check names match the gate workflows' job names", () => {
    const required: Record<string, string[]> = {
      "ci.yml": ["Load Active Environment", "Test & Build (Node 22) [PROD]"],
      "policy-gate.yml": ["Policy Gate"],
      "codeql.yml": ["Analyze (javascript-typescript)"],
      "gitleaks.yml": ["Gitleaks secret scan"],
    };
    for (const [file, checks] of Object.entries(required)) {
      const names = jobNames(file);
      for (const check of checks) {
        expect(names, `${file} job names`).toContain(check);
        expect(doc, `cicd.md required check ${check}`).toContain(check);
      }
    }
  });
});
