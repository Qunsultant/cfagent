/**
 * Policy Gate Guards Tests (#1684)
 *
 * Verifies that scripts/supraops/verify/policy_gate/__main__.py reliably enforces:
 * - (a) linked issue presence, either owner form (issue #2511):
 *   OpenAIMP/cfagent#N and Qunsultant/cfagent#N both pass, non-closing
 *   form keeps passing, neither form still fails
 * - (b) lane label (lane:*)
 * - (c) agent hashtag (#<agent>-<id>)
 * - (d) CHANGELOG entry under ## [Unreleased]
 * - (e) docs scope guard (docs PR cannot touch code/tests)
 * - (f) stale base reversion guard (cannot delete recently merged main additions)
 * - (i) no-deletion rule (issue #1894, supersedes (g)): no file may be
 *   deleted at all, with no label bypass; retire by deprecating in place.
 *   Exception (issue #1917): a deleted TEST file passes when an added
 *   test file covers every one of its test names (no title lost) and
 *   git pairs the two as a rename at a 20% threshold (or coverage is
 *   exact); non-test deletions still fail unconditionally
 * - (j) deprecation completeness (issue #1894): a new deprecation marker
 *   in code must name what superseded it
 * - head evaluation (issue #1894): a merge-commit HEAD resolves to the
 *   PR branch head, so (f)/(i)/(j) see the branch tree
 * - body-only attribution (issue #1894): (a)/(b)/(c) read the PR body
 *   and labels only; commit messages are not fallback context
 * - (h) process documentation line (gitops §23: PR body must carry the
 *   §9 "Process documentation impact:" checklist line, presence only)
 * - (k) out-of-scope line (gitops §5/§9, issue #4099: PR body must carry
 *   the §9 "Out of scope:" line, presence only; "None" is a valid value)
 * - (n) pin discipline (suprahub-SW-23): literal-count pins and
 *   hand-maintained expected lists in pin/census suites fail; derived
 *   invariants (0/1) and named pin-source pass; a new census suite
 *   must derive from filesystem/registry/catalogue
 * - (p) client bundle boundary (#8518): src/client / SupraExp value
 *   imports of a server capability barrel fail; /client entries,
 *   @supra/exp, and type-only imports pass
 * - (y) no code imports from docs/ (#8550): src/scripts value imports
 *   resolving into docs/ fail; seeds home, comments, type-only pass
 * - (s) DO growth ratchet (#8477): wrangler DO bindings/classes only shrink
 * - (r) generated mirrored tests (#8621): no new flat manual tests,
 *   capability code requires generated mirrored delta + manual retirement
 * - (l) reuse-class + dependencies lines (gitops §5/§9, issue #5124:
 *   PR body must carry the §9 "Reuse class:" line naming one of reuse /
 *   enhancement / new, and the §9 "Dependencies:" line, presence only;
 *   "None" is a valid Dependencies value)
 * - (q) fleet routines (owner 2026-12-25, issue #8610: "Generation:"
 *   line naming generated/behavior/not-applicable + no-new-manual-
 *   pin/census declaration; "Decision documentation:" line naming a
 *   document in the same diff or none-with-reason; #8743: behavior/
 *   not-applicable on src/supra/** names residue issue + why)
 * - (u) capability-definition manual-surface gate (#8695/#8743):
 *   content scan of src/** added lines for hand operation
 *   registries at any path, proven generated/definition exemptions
 * - (z) archive convergence (SupraOne #8287, owner 2026-12-27):
 *   touched archive entries carry canonical superseded-by naming a
 *   live successor; double-archive rejected; derived census
 *   successorLess/deprecatedSuccessor/doubleArchive never increases
 * - (ac) standards allow/block (owner 2026-12-27): config-driven
 *   from config/full-verification.json standards, trusted-base,
 *   diff-scoped, block wins over blanket allow, expired allow
 *   fails; blocks Stock-hub naming, PII telemetry, unstructured
 *   console logs, raw hex in src/client, missing business PR
 *   fields (Use-case / User-journey / Value and impact)
 *   successorLess/deprecatedSuccessor/doubleArchive never increases;
 *   pure-docs archive markdown still runs (z); archive census
 *   classifies every successor-less entry into one resolution class
 *
 * Uses an isolated, temporary git repository to ensure deterministic test
 * execution across all environments and shallow CI clones.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import * as fs from "node:fs";
import * as os from "node:os";

const PYTHON_BIN = process.platform === "win32" ? "python" : "python3";
const SCRIPT_PATH = path.resolve(__dirname, "../../../../scripts/supraops/verify/policy_gate/__main__.py");

let tempRepoDir = "";

function runGit(repoDir: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd: repoDir,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function runPolicyGate(
  env: Record<string, string>,
  args: string[] = ["--base", "main", "--head", "HEAD"],
  cwd: string = tempRepoDir,
): { stdout: string; status: number } {
  try {
    const stdout = execFileSync(PYTHON_BIN, [SCRIPT_PATH, ...args], {
      env: { ...process.env, GITHUB_EVENT_NAME: "pull_request", ...env },
      cwd,
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { stdout, status: 0 };
  } catch (err: any) {
    const stdout = (err.stdout || "") + "\n" + (err.stderr || "");
    return { stdout, status: err.status ?? 1 };
  }
}

// Check (r) census (#8643): synthetic pass branches retire the flat
// tiny manual test (archive copy, titles preserved) so the manual
// census strictly shrinks with no generated-family delta.
function retireTinyFixture(dir: string): void {
  const tiny = path.join(dir, "tests", "tiny.test.ts");
  if (!fs.existsSync(tiny)) return;
  const content = fs.readFileSync(tiny, "utf8");
  fs.unlinkSync(tiny);
  fs.mkdirSync(path.join(dir, "archive", "tests"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "archive", "tests", "tiny.test.deprecated.ts"),
    "// @deprecated superseded-by: CHANGELOG.md\n" + content,
  );
}

describe("Policy Gate Guards (#1684)", () => {
  beforeAll(() => {
    tempRepoDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-policy-test-"));
    runGit(tempRepoDir, ["init", "-b", "main"]);
    runGit(tempRepoDir, ["config", "user.email", "test@example.com"]);
    runGit(tempRepoDir, ["config", "user.name", "Test Runner"]);

    // Initial structure: CHANGELOG, src file, test file
    fs.mkdirSync(path.join(tempRepoDir, "src"), { recursive: true });
    fs.mkdirSync(path.join(tempRepoDir, "tests"), { recursive: true });

    fs.writeFileSync(
      path.join(tempRepoDir, "CHANGELOG.md"),
      "# Changelog\n\n## [Unreleased]\n\n- Base initial unreleased change\n",
    );
    fs.writeFileSync(path.join(tempRepoDir, "src", "index.ts"), "export const a = 1;\n");
    fs.mkdirSync(path.join(tempRepoDir, "config"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "config", "residency.json"),
      JSON.stringify({
        allowedOutsideFamilies: [
          { family: "(root)", reason: "planted gate fixture family" },
          { family: "client", reason: "planted gate fixture family" },
        ],
      }),
    );
    fs.writeFileSync(
      path.join(tempRepoDir, "tests", "unit.test.ts"),
      "test('truthy', () => {});\n",
    );
    // Tiny base file for the exact-title move fixture (issue #1917).
    fs.writeFileSync(
      path.join(tempRepoDir, "tests", "tiny.test.ts"),
      `
it("tiny alpha", () => { expect(1).toBe(1); });
it("tiny beta", () => { expect(2).toBe(2); });
`,
    );
    // Base file for the rename-allowance fixtures (issue #1917): a test
    // file whose titles embed a vocabulary token, renamed throughout
    // on the fixture branches below.
    fs.writeFileSync(
      path.join(tempRepoDir, "tests", "old_modes.test.ts"),
      `
import { resolveFossSwitch, levelsForFossSwitch } from "../src/fossModes";

// Shared neutral helpers: identical in both files by design.
const NEUTRAL_TABLE = [1, 2, 3, 4, 5, 6, 7, 8];
function neutralSum(values: number[]): number {
  let total = 0;
  for (const v of values) {
    total += v;
  }
  return total;
}
function neutralCheck(value: number): boolean {
  return value > 0 && value < 1000;
}
const NEUTRAL_EXPECTED = neutralSum(NEUTRAL_TABLE);

describe("MCP foss commands", () => {
  it("F01 /foss/quote default: NVDA, no audit; mcp mode audits foss.quote.fetched", () => {
    expect(resolveFossSwitch("mcp")).toBe("mcp");
  });
  it("F01 /foss/quote invalid mode fails closed to rest + audits foss.config_error", () => {
    expect(resolveFossSwitch("bogus")).toBe("rest");
  });
  it("F02 /foss/bars default: fuller envelope + provider yfinance, no audit", () => {
    expect(levelsForFossSwitch("session")).toEqual(["session"]);
  });
});

describe("REST foss routes", () => {
  it("F01 /foss/fundamentals default: NVDA, no audit", () => {
    expect(resolveFossSwitch("rest")).toBe("rest");
  });
  it("fossModes resolver", () => {
    expect(levelsForFossSwitch("user")).toEqual(["user"]);
  });
});
`,
    );

    fs.mkdirSync(path.join(tempRepoDir, "docs", "plans"), { recursive: true });
    for (let i = 1; i <= 7; i++) {
      fs.writeFileSync(
        path.join(tempRepoDir, "docs", "plans", `report-${i}.md`),
        `# Report ${i}\n\ncompletion record ${i}\n`,
      );
    }
    // Identical duplicate already in its home folder on main (#8051).
    fs.mkdirSync(path.join(tempRepoDir, "docs", "plans", "domain"), { recursive: true });
    fs.copyFileSync(
      path.join(tempRepoDir, "docs", "plans", "report-1.md"),
      path.join(tempRepoDir, "docs", "plans", "domain", "report-1.md"),
    );
    // Already-archived copy on main (#8051): live stub remains.
    fs.mkdirSync(path.join(tempRepoDir, "archive", "docs", "plans"), { recursive: true });
    fs.copyFileSync(
      path.join(tempRepoDir, "docs", "plans", "report-2.md"),
      path.join(tempRepoDir, "archive", "docs", "plans", "report-2.deprecated.md"),
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "chore: initial commit"]);

    // Branch 1: docs PR that improperly touches a src file
    runGit(tempRepoDir, ["checkout", "-b", "branch-docs-scope-violation"]);
    fs.appendFileSync(path.join(tempRepoDir, "src", "index.ts"), "export const b = 2;\n");
    runGit(tempRepoDir, ["commit", "-am", "docs: update docs but touch src"]);

    // Branch 2: branch deleting a test file
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-test-deletion"]);
    fs.unlinkSync(path.join(tempRepoDir, "tests", "unit.test.ts"));
    runGit(tempRepoDir, ["commit", "-am", "refactor: delete test file"]);

    // Branch 3: stale base branch that merely PREDATES a file added to main.
    // Issue #3917: this is staleness, not a reversion — the merge queue keeps
    // main's file, so (f) reports an advisory and does not fail.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-stale-reversion"]);
    // Advance main with a newly added file the branch never sees
    runGit(tempRepoDir, ["checkout", "main"]);
    fs.writeFileSync(
      path.join(tempRepoDir, "src", "new_feature.ts"),
      "export const newF = true;\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: new feature on main"]);

    // Branch 4: fully valid compliant feature branch
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-compliant"]);
    fs.writeFileSync(
      path.join(tempRepoDir, "CHANGELOG.md"),
      "# Changelog\n\n## [Unreleased]\n\n- **Awesome feature (#1684):** compliant change #CTO-mbshr\n- Base initial unreleased change\n",
    );
    fs.writeFileSync(path.join(tempRepoDir, "src", "feature.ts"), "export const feat = 1;\n");
    runGit(tempRepoDir, ["add", "-A"]);
    retireTinyFixture(tempRepoDir);
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: valid feature"]);

    // Branch 5: fragment-only PR (issue #1801) — no CHANGELOG change.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-fragment"]);
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1684-feature.md"),
      "### Added\n\n- **Fragment feature (#1684):** changelog.d entry\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: fragment-only change"]);

    // Branch 6: header-only fragment — passes no gate: no entry line.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-fragment-empty"]);
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(path.join(tempRepoDir, "changelog.d", "1684-empty.md"), "### Added\n");
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: header-only fragment"]);

    // Branch 7: neither a CHANGELOG entry nor a fragment.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-no-changelog"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "nochange.ts"), "export const n = 1;\n");
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: no changelog at all"]);

    // Branch 8: deletes a src file (no-deletion rule covers every file).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-src-deletion"]);
    fs.unlinkSync(path.join(tempRepoDir, "src", "index.ts"));
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1894-src-del.md"),
      "### Added\n\n- **Src deletion fixture (#1894):** no-deletion test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: delete src file"]);

    // Branch 8b: emptied file moved to repo-root archive/, path mirrored
    // with .deprecated (gitops section 22) — a move, not a deletion.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-archive-move"]);
    fs.unlinkSync(path.join(tempRepoDir, "src", "index.ts"));
    fs.mkdirSync(path.join(tempRepoDir, "archive", "src"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "archive", "src", "index.deprecated.ts"),
      "/** @deprecated emptied by extraction; superseded-by: CHANGELOG.md. Proof ledger only. */\nexport {};\n",
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "5828-archive-move.md"),
      "### Added\n\n- **Archive move fixture (#5828):** archive lifecycle test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    retireTinyFixture(tempRepoDir);
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: archive emptied src file"]);

    // Branch 8c: snapshot-style archive move — identical copies added at
    // mirrored archive/ paths in one commit, then one delete-only commit
    // per old path (7 > guard limit 5). Paired moves are renames.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-archive-paired"]);
    fs.mkdirSync(path.join(tempRepoDir, "archive", "docs", "plans"), { recursive: true });
    for (let i = 1; i <= 7; i++) {
      const original = fs.readFileSync(
        path.join(tempRepoDir, "docs", "plans", `report-${i}.md`),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tempRepoDir, "archive", "docs", "plans", `report-${i}.md`),
        `<!-- @deprecated superseded-by: CHANGELOG.md -->\n${original}`,
      );
    }
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "7808-archive-paired.md"),
      "### Added\n\n- **Archive paired fixture (#7808):** batched-rename guard test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: add archive copies"]);
    for (let i = 1; i <= 7; i++) {
      fs.unlinkSync(path.join(tempRepoDir, "docs", "plans", `report-${i}.md`));
      runGit(tempRepoDir, ["add", "-A"]);
      runGit(tempRepoDir, ["commit", "-m", `refactor: archive report ${i}`]);
    }

    // Branch 8d: same shape but archive copies are edited — not identical
    // paired moves, so the batched-rename guard must still fail.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-archive-edited"]);
    fs.mkdirSync(path.join(tempRepoDir, "archive", "docs", "plans"), { recursive: true });
    for (let i = 1; i <= 7; i++) {
      fs.writeFileSync(
        path.join(tempRepoDir, "archive", "docs", "plans", `report-${i}.md`),
        `# Report ${i}\n\nedited summary only\n`,
      );
    }
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "7808-archive-edited.md"),
      "### Added\n\n- **Archive edited fixture (#7808):** batched-rename guard test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: add edited archive copies"]);
    for (let i = 1; i <= 7; i++) {
      fs.unlinkSync(path.join(tempRepoDir, "docs", "plans", `report-${i}.md`));
      runGit(tempRepoDir, ["add", "-A"]);
      runGit(tempRepoDir, ["commit", "-m", `refactor: archive edited report ${i}`]);
    }

    // Branch 8e: archive copies carry only a deprecation header
    // prepended to identical content — paired moves (#7847).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-archive-header"]);
    fs.mkdirSync(path.join(tempRepoDir, "archive", "docs", "plans"), { recursive: true });
    for (let i = 1; i <= 7; i++) {
      const original = fs.readFileSync(
        path.join(tempRepoDir, "docs", "plans", `report-${i}.md`),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tempRepoDir, "archive", "docs", "plans", `report-${i}.deprecated.md`),
        `/** @deprecated superseded-by: CHANGELOG.md. Archived path-mirrored. */\n${original}`,
      );
    }
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "7847-archive-header.md"),
      "### Added\n\n- **Archive header fixture (#7847):** batched-rename guard test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: add header archive copies"]);
    for (let i = 1; i <= 7; i++) {
      fs.unlinkSync(path.join(tempRepoDir, "docs", "plans", `report-${i}.md`));
      runGit(tempRepoDir, ["add", "-A"]);
      runGit(tempRepoDir, ["commit", "-m", `refactor: archive header report ${i}`]);
    }

    // Branch 8f: snapshot-style live-successor move — identical copies
    // added at new live paths in one commit, then one delete-only
    // commit per old path (7 > guard limit 5). Git pairs each old/new
    // path as a rename in the overall diff, so these are renames, not
    // per-file deletions (#8051 ADR domain move).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-live-successor-paired"]);
    fs.mkdirSync(path.join(tempRepoDir, "docs", "plans", "domain"), { recursive: true });
    for (let i = 1; i <= 7; i++) {
      fs.copyFileSync(
        path.join(tempRepoDir, "docs", "plans", `report-${i}.md`),
        path.join(tempRepoDir, "docs", "plans", "domain", `report-${i}.md`),
      );
    }
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "8051-live-successor.md"),
      "### Added\n\n- **Live successor fixture (#8051):** batched-rename guard test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "docs: add live successor copies"]);
    for (let i = 1; i <= 7; i++) {
      fs.unlinkSync(path.join(tempRepoDir, "docs", "plans", `report-${i}.md`));
      runGit(tempRepoDir, ["add", "-A"]);
      runGit(tempRepoDir, ["commit", "-m", `docs: move report ${i} to domain`]);
    }

    // Branch 8g: identical duplicate — deleting the loose copy whose
    // identical blob already lives in its home folder removes no
    // content (#8051 slice 5).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-identical-duplicate"]);
    fs.unlinkSync(path.join(tempRepoDir, "docs", "plans", "report-1.md"));
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "8051-duplicate.md"),
      "### Changed\n\n- **Duplicate fixture (#8051):** identical duplicate removal\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "docs: remove identical duplicate report"]);

    // Branch 8h: already archived — deleting live stub whose
    // path-mirrored archive copy exists on main (#8051 slice 5).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-already-archived"]);
    fs.unlinkSync(path.join(tempRepoDir, "docs", "plans", "report-2.md"));
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "8051-archived.md"),
      "### Changed\n\n- **Archived fixture (#8051):** already-archived stub removal\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "docs: remove already-archived stub"]);

    // Branch 9: deprecation that names its superseding module.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-deprecation-good"]);
    fs.appendFileSync(
      path.join(tempRepoDir, "src", "index.ts"),
      "/**\n * @deprecated Do not use. Superseded by src/feature.ts - use feature instead.\n */\nexport const oldApi = 1;\n",
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1894-dep-good.md"),
      "### Added\n\n- **Deprecation fixture (#1894):** complete deprecation\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    retireTinyFixture(tempRepoDir);
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: deprecate old API"]);

    // Branch 10: deprecation that names nothing superseding it.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-deprecation-bad"]);
    fs.appendFileSync(
      path.join(tempRepoDir, "src", "index.ts"),
      "// @deprecated Do not use this anymore.\nexport const oldApi2 = 1;\n",
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1894-dep-bad.md"),
      "### Added\n\n- **Deprecation fixture (#1894):** incomplete deprecation\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: deprecate without successor"]);

    // Branch 10b (#3504): conversational prose mentioning the word "deprecated"
    // in comments/code without being a formal deprecation marker.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-deprecation-prose"]);
    fs.appendFileSync(
      path.join(tempRepoDir, "src", "index.ts"),
      "// Fallback handler for deprecated endpoints from legacy callers.\nexport const handleLegacy = 2;\n",
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "3504-dep-prose.md"),
      "### Added\n\n- **Deprecation prose fixture (#3504):** conversational prose test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    retireTinyFixture(tempRepoDir);
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: fallback for deprecated endpoint"]);

    // Branch 11: attribution lives ONLY in the commit message (must fail
    // under body-only attribution: body carries no ref, no hashtag).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-commit-attribution"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "commitattr.ts"), "export const c = 1;\n");
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1894-attr.md"),
      "### Added\n\n- **Attribution fixture (#1894):** commit-only attribution\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, [
      "commit",
      "-m",
      "feat: commit attribution",
      "-m",
      "Fixes #1684 #CISO-bhdm",
    ]);

    // Branch 12: heavily-edited test rename (issue #1917) — titles and
    // identifiers renamed throughout, two tests added. Similarity must
    // sit below git's default 50% rename threshold (so the pair reports
    // D+A and only the allowance can pass it) and above the 20% pairing
    // floor. Verified by the test run, not by construction.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-test-rename-allowed"]);
    fs.unlinkSync(path.join(tempRepoDir, "tests", "old_modes.test.ts"));
    fs.mkdirSync(path.join(tempRepoDir, "tests", "supra", "supraivv", "component"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(
        tempRepoDir,
        "tests",
        "supra",
        "supraivv",
        "component",
        "new-modes.generated.functional.small.i1.test.ts",
      ),
      `
import {
  resolveMarketDataSwitch,
  levelsForMarketDataSwitch,
} from "../src/marketDataModes";

// Shared neutral helpers: identical in both files by design.
const NEUTRAL_TABLE = [1, 2, 3, 4, 5, 6, 7, 8];
function neutralSum(values: number[]): number {
  let total = 0;
  for (const v of values) {
    total += v;
  }
  return total;
}
function neutralCheck(value: number): boolean {
  return value > 0 && value < 1000;
}
const NEUTRAL_EXPECTED = neutralSum(NEUTRAL_TABLE);

// Renamed from the foss vocabulary; every old test is preserved.
describe("MCP market-data commands", () => {
  it("F01 /market-data/quote default: NVDA, no audit; mcp mode audits market_data.quote.fetched", () => {
    expect(resolveMarketDataSwitch("mcp")).toBe("mcp");
  });
  it("F01 /market-data/quote invalid mode fails closed to rest + audits market_data.config_error", () => {
    expect(resolveMarketDataSwitch("bogus")).toBe("rest");
  });
  it("F02 /market-data/bars default: fuller envelope + provider yfinance, no audit", () => {
    expect(levelsForMarketDataSwitch("session")).toEqual(["session"]);
  });
  it("F02 /market-data/bars rest mode honors an explicit provider", () => {
    expect(levelsForMarketDataSwitch("session", "yfinance")).toEqual(["session"]);
  });
});

describe("REST market-data routes", () => {
  it("F01 /market-data/fundamentals default: NVDA, no audit", () => {
    expect(resolveMarketDataSwitch("rest")).toBe("rest");
  });
  it("marketDataModes resolver", () => {
    expect(levelsForMarketDataSwitch("user")).toEqual(["user"]);
  });
  it("marketDataModes resolver rejects values outside each switch", () => {
    expect(resolveMarketDataSwitch("nope")).toBe("rest");
  });
});
`,
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1917-rename-ok.md"),
      "### Added\n\n- **Rename fixture (#1917):** allowed test rename\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: rename test file with edits"]);

    // Branch 13: same rename but one old test dropped — must still fail (i).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-test-rename-drops-test"]);
    fs.unlinkSync(path.join(tempRepoDir, "tests", "old_modes.test.ts"));
    fs.mkdirSync(path.join(tempRepoDir, "tests", "supra", "supraivv", "component"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(
        tempRepoDir,
        "tests",
        "supra",
        "supraivv",
        "component",
        "new-modes.functional.small.i1.test.ts",
      ),
      `


// Shared neutral helpers: identical in both files by design.
const NEUTRAL_TABLE = [1, 2, 3, 4, 5, 6, 7, 8];
function neutralSum(values: number[]): number {
  let total = 0;
  for (const v of values) {
    total += v;
  }
  return total;
}
function neutralCheck(value: number): boolean {
  return value > 0 && value < 1000;
}
const NEUTRAL_EXPECTED = neutralSum(NEUTRAL_TABLE);

describe("MCP market-data commands", () => {
  it("F01 /market-data/quote default: NVDA, no audit; mcp mode audits market_data.quote.fetched", () => {
    expect(resolveMarketDataSwitch("mcp")).toBe("mcp");
  });
  it("F01 /market-data/quote invalid mode fails closed to rest + audits market_data.config_error", () => {
    expect(resolveMarketDataSwitch("bogus")).toBe("rest");
  });
});

describe("REST market-data routes", () => {
  it("F01 /market-data/fundamentals default: NVDA, no audit", () => {
    expect(resolveMarketDataSwitch("rest")).toBe("rest");
  });
  it("marketDataModes resolver", () => {
    expect(levelsForMarketDataSwitch("user")).toEqual(["user"]);
  });
});
`,
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1917-rename-drop.md"),
      "### Added\n\n- **Rename fixture (#1917):** rename that drops a test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: rename test file dropping one test"]);

    // Branch 14: test file deleted, unrelated new test file added — must fail (i).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-test-deletion-unrelated-add"]);
    fs.unlinkSync(path.join(tempRepoDir, "tests", "old_modes.test.ts"));
    fs.writeFileSync(
      path.join(tempRepoDir, "tests", "unrelated.test.ts"),
      `

describe("arithmetic", () => {
  it("adds two numbers", () => {
    expect(1 + 2).toBe(3);
  });
  it("multiplies two numbers", () => {
    expect(2 * 3).toBe(6);
  });
});
`,
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1917-unrelated-add.md"),
      "### Added\n\n- **Rename fixture (#1917):** deletion plus unrelated file\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: delete test file, add unrelated file"]);

    // Branch 15: heavily-edited NON-test rename — allowance is test-only, must fail (i).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-src-rename-heavy-edit"]);
    fs.unlinkSync(path.join(tempRepoDir, "src", "index.ts"));
    fs.writeFileSync(
      path.join(tempRepoDir, "src", "renamed.ts"),
      `export const renamed = "unrelated content";
export function renamedHelper(): number {
  return 42;
}
`,
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1917-src-rename.md"),
      "### Added\n\n- **Rename fixture (#1917):** heavily-edited src rename\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: rename src file with heavy edits"]);

    // Branch 16: verbatim-title move (issue #1917) — titles identical,
    // bodies rewritten, unpaired even at 20%: only the exact-title
    // fallback can pass it.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-test-move-exact-titles"]);
    fs.unlinkSync(path.join(tempRepoDir, "tests", "tiny.test.ts"));
    fs.mkdirSync(path.join(tempRepoDir, "tests", "supra", "supraivv", "component"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(
        tempRepoDir,
        "tests",
        "supra",
        "supraivv",
        "component",
        "tiny.generated.functional.small.i1.test.ts",
      ),
      `
import { somethingElse } from "../src/elsewhere";
describe("rewritten wrapper", () => {
  it("tiny alpha", () => {
    const value = computeSomethingCompletelyDifferent();
    expect(value).toBeGreaterThan(0);
    expect(value).toBeLessThan(1000000);
  });
  it("tiny beta", () => {
    const other = anotherUnrelatedComputation("x", "y", "z");
    expect(other).toBeDefined();
  });
});
`,
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1917-exact-move.md"),
      "### Added\n\n- **Rename fixture (#1917):** verbatim-title move\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "refactor: move test file keeping titles"]);
  });

  afterAll(() => {
    if (tempRepoDir && fs.existsSync(tempRepoDir)) {
      try {
        fs.rmSync(tempRepoDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error on Windows
      }
    }
  });

  it("rejects PR missing linked issue", () => {
    const res = runPolicyGate({
      PR_TITLE: "feat: add awesome feature",
      PR_BODY: "## Agent\n#CTO-mbshr",
      PR_LABELS: "lane:cto-mbshr",
    });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(a) linked issue");
  });

  it("accepts a Qunsultant-form linked issue reference, non-closing (issue #2511)", () => {
    const res = runPolicyGate({
      PR_TITLE: "feat: admin provisioning UI",
      PR_BODY:
        "Related: Qunsultant/cfagent#2511 (not closing: the issue closes only after live proof).\n\n## Agent\n#ceo-aimp\n\nProcess documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
      PR_LABELS: "lane:ceo-aimp",
    });
    expect(res.stdout).not.toContain("(a) linked issue");
  });

  it("accepts an OpenAIMP-form linked issue reference, non-closing (issue #2511)", () => {
    const res = runPolicyGate({
      PR_TITLE: "feat: admin provisioning UI",
      PR_BODY:
        "Related: OpenAIMP/cfagent#2511 (not closing: the issue closes only after live proof).\n\n## Agent\n#ceo-aimp\n\nProcess documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
      PR_LABELS: "lane:ceo-aimp",
    });
    expect(res.stdout).not.toContain("(a) linked issue");
  });

  it("still rejects a body with neither owner reference (issue #2511)", () => {
    const res = runPolicyGate({
      PR_TITLE: "feat: admin provisioning UI",
      PR_BODY:
        "No linked issue here.\n\n## Agent\n#ceo-aimp\n\nProcess documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
      PR_LABELS: "lane:ceo-aimp",
    });
    expect(res.stdout).toContain("(a) linked issue");
  });

  it("rejects PR missing lane label or agent hashtag in body", () => {
    const res = runPolicyGate({
      PR_TITLE: "feat: add awesome feature (#100)",
      PR_BODY: "Fixes #100\nNo agent hashtag here",
      PR_LABELS: "unrelated-label",
    });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(b) lane label");
  });

  it("rejects PR missing agent hashtag", () => {
    const res = runPolicyGate({
      PR_TITLE: "feat: add awesome feature (#100)",
      PR_BODY: "Fixes #100",
      PR_LABELS: "lane:cto-mbshr",
    });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(c) agent hashtag");
  });

  it("rejects Product: cfagent — product is SupraHub, cfagent is repo only", () => {
    const res = runPolicyGate({
      PR_TITLE: "[SupraHub: SupraOps][Product: cfagent][Feature: x] Optimize y",
      PR_BODY: "Fixes #100\n## Agent\n#ceo-aimp\nProduct: cfagent",
      PR_LABELS: "lane:ceo-aimp",
    });
    expect(res.stdout).toContain("(x) product name");
  });

  it("catches docs-scoped PRs touching code files", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "docs(architecture): update architecture docs (#1684) #CTO-mbshr",
        PR_BODY: "Fixes #1684\n## Agent\n#CTO-mbshr",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-docs-scope-violation"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(e) docs scope");
  });

  it("rejects any file deletion under the no-deletion rule (supersedes (g))", () => {
    const resWithoutLabel = runPolicyGate(
      {
        PR_TITLE: "refactor: cleanup tests (#1684) #CTO-mbshr",
        PR_BODY: "Fixes #1684\n## Agent\n#CTO-mbshr",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-test-deletion"],
    );
    expect(resWithoutLabel.status).toBe(1);
    expect(resWithoutLabel.stdout).toContain("(i) no deletion");
  });

  it("rejects test deletion even with allow-test-deletion label (label no longer permits deletions)", () => {
    const resWithLabel = runPolicyGate(
      {
        PR_TITLE: "refactor: retirement cleanup (#1684) #CTO-mbshr",
        PR_BODY: "Fixes #1684\n## Agent\n#CTO-mbshr",
        PR_LABELS: "lane:cto-mbshr allow-test-deletion",
      },
      ["--base", "main", "--head", "branch-test-deletion"],
    );
    expect(resWithLabel.status).toBe(1);
    expect(resWithLabel.stdout).toContain("(i) no deletion");
  });

  it("passes a branch that merely predates main's additions, with an advisory (#3917)", () => {
    const resStale = runPolicyGate(
      {
        PR_TITLE: "feat: stale branch work (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-stale-reversion"],
    );
    expect(resStale.stdout).toContain("(f) advisory");
    expect(resStale.stdout).not.toContain("(f) stale base reversion");
  });

  it("fails a real deletion under (i) while (f) stays a diagnostic (#3917)", () => {
    // Enforcement of "do not lose main's file" lives in (i), which forbids
    // every deletion; (f) only reports which of main's additions the branch
    // predates. A branch that takes main's file and then removes it is red
    // under (i) — the rule that owns deletion — not under a staleness check.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "fixture-base-3917"]);
    fs.writeFileSync(
      path.join(tempRepoDir, "src", "late_file_3917.ts"),
      "export const late = 1;\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: another lane lands a file"]);
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-real-revert-3917"]);
    runGit(tempRepoDir, [
      "merge",
      "fixture-base-3917",
      "--no-ff",
      "-m",
      "bring the branch up to date",
    ]);
    fs.unlinkSync(path.join(tempRepoDir, "src", "late_file_3917.ts"));
    runGit(tempRepoDir, ["commit", "-am", "feat: drop the file the base just added"]);
    try {
      const resRevert = runPolicyGate(
        {
          PR_TITLE: "feat: revert someone else's file (#1684) #CTO-mbshr",
          PR_BODY:
            "Fixes #1684\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
          PR_LABELS: "lane:cto-mbshr",
        },
        ["--base", "fixture-base-3917", "--head", "branch-real-revert-3917"],
      );
      expect(resRevert.status).toBe(1);
      expect(resRevert.stdout).toContain("(i) no deletion");
      expect(resRevert.stdout).toContain("late_file_3917.ts");
    } finally {
      runGit(tempRepoDir, ["checkout", "main"]);
    }
  });

  it("validates that a compliant PR format passes all policy gate checks", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: add awesome feature (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("passes Policy Gate (d) with only a changelog.d fragment (issue #1801)", () => {
    runGit(tempRepoDir, ["checkout", "branch-fragment"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: fragment-only change (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-fragment"],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("rejects a header-only changelog.d fragment with no entry line", () => {
    runGit(tempRepoDir, ["checkout", "branch-fragment-empty"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: header-only fragment (#1684) #CTO-mbshr",
        PR_BODY: "Fixes #1684\n\n## Agent\n#CTO-mbshr",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-fragment-empty"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(d) CHANGELOG");
  });

  it("rejects a PR missing the process documentation checklist line (gitops §23)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: add awesome feature (#1684) #CTO-mbshr",
        PR_BODY: "Fixes #1684\n\n## Agent\n#CTO-mbshr",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(h) process documentation");
  });

  it("passes Policy Gate (h) when the process documentation line is present", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: add awesome feature (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("rejects a PR missing the out-of-scope line (gitops §5/§9, issue #4099)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: add awesome feature (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(k) out of scope");
  });

  it("passes Policy Gate (k) when the out-of-scope line is present", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: add awesome feature (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: [Out-of-Scope] rollout runbook — see #4099\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("rejects a PR missing the reuse-class line (gitops §5/§9, issue #5124)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: add awesome feature (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(l) reuse class");
  });

  it("rejects a PR with an invalid reuse-class value (gitops §5/§9, issue #5124)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: add awesome feature (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: something\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(l) reuse class");
  });

  it("rejects a PR missing the dependencies line (gitops §5/§9, issue #5124)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: add awesome feature (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — extends the existing gate",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(l) dependencies");
  });

  it("passes Policy Gate (l) when the reuse-class and dependencies lines are present", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: add awesome feature (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: new — new watchdog handler\n\nDependencies: #4050 (open) — parent epic\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  const routineBody = (generation: string, decision: string) =>
    "Fixes #8610\n\n## Agent\n#CBO-mlops\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\n" +
    generation +
    "\n\n" +
    decision +
    "\n\nADD.md conformance: fixture — Policy Gate check (m)";

  it("rejects a PR missing the generation line (issue #8610)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: routines (#8610) #CBO-mlops",
        PR_BODY: routineBody("", "Decision documentation: none — no decision made here"),
        PR_LABELS: "lane:cbo-mlops",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(q) generation");
  });

  it("rejects a generation line without the no-new-manual-pin/census declaration (issue #8610)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: routines (#8610) #CBO-mlops",
        PR_BODY: routineBody(
          "Generation: generated — tests/supra/thing/component/thing.generated.contract.small.i2.test.ts from the one definition",
          "Decision documentation: none — no decision made here",
        ),
        PR_LABELS: "lane:cbo-mlops",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(q) generation");
    expect(res.stdout).toContain("no new manual pin/census");
  });

  it("rejects a PR missing the decision-documentation line (issue #8610)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: routines (#8610) #CBO-mlops",
        PR_BODY: routineBody("Generation: behavior — gate fixtures; no new manual pin/census", ""),
        PR_LABELS: "lane:cbo-mlops",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(q) decision documentation");
  });

  it("rejects a decision document named but not in the diff, and bare none (issue #8610)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const named = runPolicyGate(
      {
        PR_TITLE: "feat: routines (#8610) #CBO-mlops",
        PR_BODY: routineBody(
          "Generation: behavior — gate fixtures; no new manual pin/census",
          "Decision documentation: docs/agents/documentation-promotion.md updated",
        ),
        PR_LABELS: "lane:cbo-mlops",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(named.status).toBe(1);
    expect(named.stdout).toContain("(q) decision documentation");
    expect(named.stdout).toContain("not in this PR's diff");
    const bare = runPolicyGate(
      {
        PR_TITLE: "feat: routines (#8610) #CBO-mlops",
        PR_BODY: routineBody(
          "Generation: behavior — gate fixtures; no new manual pin/census",
          "Decision documentation: none",
        ),
        PR_LABELS: "lane:cbo-mlops",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(bare.status).toBe(1);
    expect(bare.stdout).toContain("(q) decision documentation");
  });

  it("passes Policy Gate (q) with both routine lines in valid form (issue #8610)", () => {
    runGit(tempRepoDir, ["checkout", "branch-compliant"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: routines (#8610) #CBO-mlops",
        PR_BODY: routineBody(
          "Generation: generated — tests/supra/thing/component/thing.generated.contract.small.i2.test.ts derived from the one definition; no new manual pin/census",
          "Decision documentation: none — no decision made in this change",
        ),
        PR_LABELS: "lane:cbo-mlops",
      },
      ["--base", "main", "--head", "branch-compliant"],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("rejects a PR with neither a CHANGELOG entry nor a fragment", () => {
    runGit(tempRepoDir, ["checkout", "branch-no-changelog"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: no changelog at all (#1684) #CTO-mbshr",
        PR_BODY: "Fixes #1684\n\n## Agent\n#CTO-mbshr",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-no-changelog"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(d) CHANGELOG");
  });

  it("rejects a src file deletion under the no-deletion rule", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: delete src file (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-src-deletion"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(i) no deletion");
    expect(res.stdout).toContain("src/index.ts");
  });

  it("passes an emptied file moved to archive/ path-mirrored .deprecated (gitops section 22)", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: archive emptied src file (#5828) #ceo-aimp",
        PR_BODY:
          "Fixes #5828\n\n## Agent\n#ceo-aimp\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:ceo-aimp",
      },
      ["--base", "main", "--head", "branch-archive-move"],
    );
    expect(res.stdout).not.toContain("(i) no deletion");
    expect(res.status).toBe(0);
  });

  it("passes >5 delete-only commits paired with identical mirrored archive copies", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: archive plans reports (#7808) #ceo-aimp",
        PR_BODY:
          "Fixes #7785\n\n## Agent\n#ceo-aimp\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:ceo-aimp",
      },
      ["--base", "main", "--head", "branch-archive-paired"],
    );
    expect(res.stdout).not.toContain("batched-rename guard");
    expect(res.status).toBe(0);
  });

  it("rejects >5 delete-only commits whose archive copies are edited", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: archive edited plans reports (#7808) #ceo-aimp",
        PR_BODY:
          "Fixes #7785\n\n## Agent\n#ceo-aimp\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:ceo-aimp",
      },
      ["--base", "main", "--head", "branch-archive-edited"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("batched-rename guard");
  });

  it("passes >5 delete-only commits paired with deprecation-header archive copies", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: archive header plans reports (#7847) #coo-spr9",
        PR_BODY:
          "Fixes #7846\n\n## Agent\n#coo-spr9\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:coo-spr9",
      },
      ["--base", "main", "--head", "branch-archive-header"],
    );
    expect(res.stdout).not.toContain("batched-rename guard");
    expect(res.status).toBe(0);
  });

  it("passes >5 delete-only commits paired with live rename successors", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "docs: move reports to domain folder (#8051) #ceo-aimp",
        PR_BODY:
          "Fixes #8051\n\n## Agent\n#ceo-aimp\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:ceo-aimp",
      },
      ["--base", "main", "--head", "branch-live-successor-paired"],
    );
    expect(res.stdout).not.toContain("batched-rename guard");
    expect(res.status).toBe(0);
  });

  it("passes deleting an identical duplicate already in its home folder", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "docs: remove identical duplicate report (#8051) #ceo-aimp",
        PR_BODY:
          "Fixes #8051\n\n## Agent\n#ceo-aimp\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:ceo-aimp",
      },
      ["--base", "main", "--head", "branch-identical-duplicate"],
    );
    expect(res.stdout).not.toContain("no deletion");
    expect(res.status).toBe(0);
  });

  it("passes deleting a live stub already archived path-mirrored", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "docs: remove already-archived stub (#8051) #ceo-aimp",
        PR_BODY:
          "Fixes #8051\n\n## Agent\n#ceo-aimp\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:ceo-aimp",
      },
      ["--base", "main", "--head", "branch-already-archived"],
    );
    expect(res.stdout).not.toContain("no deletion");
    expect(res.status).toBe(0);
  });

  it("passes a deprecation that names its superseding module", () => {
    runGit(tempRepoDir, ["checkout", "branch-deprecation-good"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: deprecate old API (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-deprecation-good"],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("rejects a deprecation that names no superseding module", () => {
    runGit(tempRepoDir, ["checkout", "branch-deprecation-bad"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: deprecate without successor (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", "main", "--head", "branch-deprecation-bad"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(j) deprecation");
  });

  it("passes conversational prose mentioning the word 'deprecated' without a successor (#3504)", () => {
    runGit(tempRepoDir, ["checkout", "branch-deprecation-prose"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: fallback for deprecated endpoint (#3504) #ceo-aimp",
        PR_BODY:
          "Fixes #3504\n\n## Agent\n#ceo-aimp\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:ceo-aimp",
      },
      ["--base", "main", "--head", "branch-deprecation-prose"],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("rejects attribution that lives only in commit messages (body-only rule)", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: commit attribution",
        PR_BODY: "No refs here",
        PR_LABELS: "unrelated-label",
      },
      ["--base", "main", "--head", "branch-commit-attribution"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(a) linked issue");
    expect(res.stdout).toContain("(c) agent hashtag");
  });

  it("allows a heavily-edited test rename when every old test name has a counterpart (issue #1917)", () => {
    runGit(tempRepoDir, ["checkout", "branch-test-rename-allowed"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: rename test file with edits (#1917) #CAIO-quns",
        PR_BODY:
          "Fixes #1917\n\n## Agent\n#CAIO-quns\n\n- [ ] Process documentation impact: gitops §22 + AGENTS.md updated\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: generated — tests/supra/supraivv/component/x.generated.functional.small.i1.test.ts; retires tests/old_modes.test.ts; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:caio-quns",
      },
      ["--base", "main", "--head", "branch-test-rename-allowed"],
    );
    expect(res.stdout).not.toContain("(i) no deletion");
    expect(res.stdout).toContain(
      "(i) allowed rename: tests/old_modes.test.ts -> tests/supra/supraivv/component/new-modes.generated.functional.small.i1.test.ts",
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("still rejects a test rename that drops one old test (issue #1917)", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: rename test file dropping one test (#1917) #CAIO-quns",
        PR_BODY:
          "Fixes #1917\n\n## Agent\n#CAIO-quns\n\n- [ ] Process documentation impact: gitops §22 + AGENTS.md updated\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:caio-quns",
      },
      ["--base", "main", "--head", "branch-test-rename-drops-test"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(i) no deletion");
    expect(res.stdout).toContain("tests/old_modes.test.ts");
  });

  it("still rejects a test deletion paired with an unrelated new test file (issue #1917)", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: delete test file, add unrelated file (#1917) #CAIO-quns",
        PR_BODY:
          "Fixes #1917\n\n## Agent\n#CAIO-quns\n\n- [ ] Process documentation impact: gitops §22 + AGENTS.md updated\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:caio-quns",
      },
      ["--base", "main", "--head", "branch-test-deletion-unrelated-add"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(i) no deletion");
    expect(res.stdout).toContain("tests/old_modes.test.ts");
  });

  it("still rejects a heavily-edited non-test rename: the allowance is test-only (issue #1917)", () => {
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: rename src file with heavy edits (#1917) #CAIO-quns",
        PR_BODY:
          "Fixes #1917\n\n## Agent\n#CAIO-quns\n\n- [ ] Process documentation impact: gitops §22 + AGENTS.md updated\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:caio-quns",
      },
      ["--base", "main", "--head", "branch-src-rename-heavy-edit"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(i) no deletion");
    expect(res.stdout).toContain("src/index.ts");
  });

  it("allows a verbatim-title move even when unpaired at 20% (issue #1917)", () => {
    runGit(tempRepoDir, ["checkout", "branch-test-move-exact-titles"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "refactor: move test file keeping titles (#1917) #CAIO-quns",
        PR_BODY:
          "Fixes #1917\n\n## Agent\n#CAIO-quns\n\n- [ ] Process documentation impact: gitops §22 + AGENTS.md updated\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: generated — tests/supra/supraivv/component/x.generated.functional.small.i1.test.ts; retires tests/tiny.test.ts; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:caio-quns",
      },
      ["--base", "main", "--head", "branch-test-move-exact-titles"],
    );
    expect(res.stdout).not.toContain("(i) no deletion");
    expect(res.stdout).toContain(
      "(i) allowed rename: tests/tiny.test.ts -> tests/supra/supraivv/component/tiny.generated.functional.small.i1.test.ts",
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("evaluates each queued PR individually on merge_group so PR #2 cannot mask a missing changelog or body edit in PR #1 (#2499)", () => {
    runGit(tempRepoDir, ["checkout", "branch-fragment"]);
    // Stacked merge_group where PR #1 (branch-no-changelog) has no changelog, while PR #2 (branch-fragment) does
    const stackedBad = JSON.stringify([
      {
        number: 101,
        title: "feat: first PR missing changelog (#1684)",
        body: "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [x] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        labels: ["lane:cto-mbshr"],
        head: "branch-no-changelog",
      },
      {
        number: 102,
        title: "feat: second PR with fragment (#1684)",
        body: "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [x] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        labels: ["lane:cto-mbshr"],
        head: "branch-fragment",
      },
    ]);
    const resMasked = runPolicyGate(
      {
        GITHUB_EVENT_NAME: "merge_group",
        MERGE_GROUP_PRS_JSON: stackedBad,
      },
      ["--base", "main", "--head", "branch-fragment"],
    );
    expect(resMasked.status).toBe(1);
    expect(resMasked.stdout).toContain("[PR #101] (d) CHANGELOG");

    // Compliant queued PR passes both per-PR metadata/tree checks and aggregate tree check
    const stackedGood = JSON.stringify([
      {
        number: 102,
        title: "feat: second PR with fragment (#1684)",
        body: "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [x] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        labels: ["lane:cto-mbshr"],
        head: "branch-fragment",
      },
    ]);
    const resGood = runPolicyGate(
      {
        GITHUB_EVENT_NAME: "merge_group",
        MERGE_GROUP_PRS_JSON: stackedGood,
      },
      ["--base", "main", "--head", "branch-fragment"],
    );
    expect(resGood.status).toBe(0);
    expect(resGood.stdout).toContain("Policy gate passed");
  });

  it("still rejects file deletions (i) on merge_group event (#2497, #2499)", () => {
    const res = runPolicyGate(
      {
        GITHUB_EVENT_NAME: "merge_group",
        MERGE_GROUP_PRS_JSON: JSON.stringify([
          {
            number: 103,
            title: "refactor: delete src file (#1684)",
            body: "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [x] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
            labels: ["lane:cto-mbshr"],
            head: "branch-src-deletion",
          },
        ]),
      },
      ["--base", "main", "--head", "branch-src-deletion"],
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("[PR #103] (i) no deletion");
    expect(res.stdout).toContain("src/index.ts");
  });

  it("detects a stale branch through a merge commit via head resolution (f)", () => {
    // Branch from current main; main then adds a fresh file the branch
    // never sees. The CI-style merge commit must NOT hide the staleness:
    // resolving HEAD to its second parent (the branch head) makes (f)
    // see the branch tree. This test advances main and merges, so it
    // runs last.
    runGit(tempRepoDir, ["checkout", "-b", "branch-merge-sim"]);
    runGit(tempRepoDir, ["checkout", "main"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "fresh.ts"), "export const fresh = 1;\n");
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: fresh file on main"]);
    const mainWithFresh = runGit(tempRepoDir, ["rev-parse", "main"]);
    runGit(tempRepoDir, ["checkout", "branch-merge-sim"]);
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1894-sim.md"),
      "### Added\n\n- **Sim fragment (#1894):** merge-head test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: sim fragment"]);
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["merge", "branch-merge-sim", "--no-ff", "-m", "ci merge simulation"]);
    const mergeHead = runGit(tempRepoDir, ["rev-parse", "main"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: sim fragment (#1684) #CTO-mbshr",
        PR_BODY:
          "Fixes #1684\n\n## Agent\n#CTO-mbshr\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:cto-mbshr",
      },
      ["--base", mainWithFresh, "--head", mergeHead],
    );
    // #3917: this branch never deleted main's file — it predates it, and the
    // queue merges it — so (f) reports the advisory, and resolving HEAD to the
    // branch head still NAMES the file (the staleness is not hidden).
    expect(res.stdout).toContain("(f) advisory");
    expect(res.stdout).toContain("fresh.ts");
    expect(res.stdout).not.toContain("(f) stale base reversion");
  });

  it("merge_group per-PR check: does not false-fail (f)/(i) when main advanced after PR was cut (#2519)", () => {
    // Regression test for issue #2519 root cause 2:
    // Before the fix, policy_gate.py passed base=origin/main to evaluate_policy
    // for each queued PR. If main advanced (another PR merged) between when the
    // PR was opened and when the merge-group gate ran, git-diff(main, pr.head)
    // treated every file added to main since branching as "deleted by this PR",
    // producing spurious (f)/(i) failures.
    //
    // After the fix, the script computes pr_base = git merge-base main pr.head
    // so each PR is only diffed against its own authored commits.
    //
    // Setup:
    //   1. current main already has src/fresh.ts (from the test above).
    //   2. We create a branch from main~1 (before fresh.ts), add mq_fix.ts +
    //      changelog.
    //   3. We create a merge commit on main that combines main + the PR branch
    //      (this is the merge_group "merged head" — it has both fresh.ts AND
    //      mq_fix.ts). The aggregate tree check uses this merge commit as --head
    //      so it sees no deletions.
    //   4. The per-PR check uses prHead (lacks fresh.ts) but with the merge-base
    //      fix it diffs only against main~1, so fresh.ts is not seen as deleted.
    const mainBeforeFresh = runGit(tempRepoDir, [
      "rev-parse",
      "main~1", // the commit just before fresh.ts was added to main
    ]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-mq-no-false-positive", mainBeforeFresh]);

    // Add a compliant src file and changelog fragment on this branch
    fs.writeFileSync(path.join(tempRepoDir, "src", "mq_fix.ts"), "export const mqFix = true;\n");
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "2519-mq-fix.md"),
      "### Fixed\n\n- **MQ deadlock fix (#2519):** per-PR merge-base diff\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    retireTinyFixture(tempRepoDir);
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "fix: mq false positive regression (#2519) #CFO-qunso"]);
    const prHead = runGit(tempRepoDir, ["rev-parse", "HEAD"]);

    // Build the merge_group merge commit: merge the PR branch into main.
    // This commit has BOTH fresh.ts (from main) AND mq_fix.ts (from PR branch),
    // so the aggregate tree check (base=currentMain, head=mergeCommit) sees
    // only additions, never deletions.
    const currentMain = runGit(tempRepoDir, ["rev-parse", "main"]);
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, [
      "merge",
      "branch-mq-no-false-positive",
      "--no-ff",
      "-m",
      "ci(merge_group): merge branch-mq-no-false-positive into main",
    ]);
    const mergeCommit = runGit(tempRepoDir, ["rev-parse", "HEAD"]);

    const prJson = JSON.stringify([
      {
        number: 200,
        title: "fix: mq false positive regression (#2519) #CFO-qunso",
        body: "Fixes #2519\n\n## Agent\n#CFO-qunso\n\n- [x] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        labels: ["lane:cfo-qunso"],
        // prHead is cut from main~1, so it lacks fresh.ts.
        // The per-PR merge-base fix should diff it against main~1 only.
        head: prHead,
      },
    ]);

    // --base=currentMain (has fresh.ts), --head=mergeCommit (has both files).
    // Aggregate: diff(currentMain..mergeCommit) = only mq_fix.ts + changelog added, no deletions.
    // Per-PR:   merge-base(currentMain, prHead) = mainBeforeFresh;
    //           diff(mainBeforeFresh..prHead) = only mq_fix.ts + changelog added, no deletions.
    const res = runPolicyGate(
      {
        GITHUB_EVENT_NAME: "merge_group",
        MERGE_GROUP_PRS_JSON: prJson,
      },
      ["--base", currentMain, "--head", mergeCommit],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
    // Confirm fresh.ts is NOT reported as a false (f) or (i) failure
    expect(res.stdout).not.toContain("(f) stale base reversion");
    expect(res.stdout).not.toContain("(i) no deletion");
  });

  it("resolves branch parent when main was merged into the PR branch (#2546)", () => {
    // When main is merged into the PR branch, parent 0 is the branch and parent 1 is main.
    // policy_gate must inspect the branch parent, not main, ensuring CHANGELOG fragment is detected.
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-merge-main"]);
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "2546-sim.md"),
      "### Added\n\n- **Sim fragment (#2546):** merge main into branch test\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: branch commit with changelog"]);
    runGit(tempRepoDir, [
      "merge",
      "main",
      "--no-ff",
      "-m",
      "Merge branch 'main' into branch-merge-main",
    ]);
    const branchHead = runGit(tempRepoDir, ["rev-parse", "HEAD"]);
    const res = runPolicyGate(
      {
        PR_TITLE: "feat: branch with merged main (#2546) #COO-spr9",
        PR_BODY:
          "Fixes #2546\n\n## Agent\n#COO-spr9\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        PR_LABELS: "lane:coo-spr9",
      },
      ["--base", "main", "--head", branchHead],
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
    expect(res.stdout).not.toContain("(d) CHANGELOG");
  });

  it("allows zero-touch merge for pure documentation PRs (#2555)", () => {
    // A pure documentation PR modifying only docs/ passes without
    // issue reference (a), lane label (b), hashtag (c), changelog (d), or process doc line (h).
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-pure-docs"]);
    fs.mkdirSync(path.join(tempRepoDir, "docs", "agentic-org"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "docs", "agentic-org", "platforms.md"),
      "# Platforms\n\nDocs content update without code or ceremony.\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "docs: update platforms documentation"]);
    const docsHead = runGit(tempRepoDir, ["rev-parse", "HEAD"]);

    const res = runPolicyGate(
      {
        PR_TITLE: "Create docs/agentic-org/platforms.md",
        PR_BODY: "Adding platforms documentation.",
        PR_LABELS: "",
      },
      ["--base", "main", "--head", docsHead],
    );

    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
    expect(res.stdout).not.toContain("(a) linked issue");
    expect(res.stdout).not.toContain("(b) lane label");
    expect(res.stdout).not.toContain("(c) agent hashtag");
    expect(res.stdout).not.toContain("(d) CHANGELOG");
    expect(res.stdout).not.toContain("(h) process documentation");
  });

  it("allows zero-touch docs PR in merge_group after merging main (#2555)", () => {
    // When main has new commits and was merged into a pure docs PR,
    // merge_group evaluates the per-PR check without (f) stale base reversion.
    runGit(tempRepoDir, ["checkout", "main"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "new_feature.ts"), "export const b = 2;\n");
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: new feature on main"]);
    const currentMain = runGit(tempRepoDir, ["rev-parse", "main"]);

    runGit(tempRepoDir, ["checkout", "branch-pure-docs"]);
    runGit(tempRepoDir, [
      "merge",
      "main",
      "--no-ff",
      "-m",
      "Merge branch 'main' into branch-pure-docs",
    ]);
    const docsHead = runGit(tempRepoDir, ["rev-parse", "HEAD"]);

    const prJson = JSON.stringify([
      {
        number: 2554,
        title: "Create docs/agentic-org/platforms.md",
        body: "Adding platforms documentation.",
        labels: [],
        head: docsHead,
      },
    ]);

    const res = runPolicyGate(
      {
        GITHUB_EVENT_NAME: "merge_group",
        MERGE_GROUP_PRS_JSON: prJson,
      },
      ["--base", currentMain, "--head", docsHead],
    );

    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
    expect(res.stdout).not.toContain("(f) stale base reversion");
  });

  it("merge_group per-PR check does not false-fail check (f) when main advanced since PR was cut (#2571)", () => {
    // When multiple PRs are processed in merge_group, downstream PR branches cut
    // from older main lack commits added to main. The aggregate check validates
    // the queue-rebased tree, so per-PR check must not false-fail (f).
    runGit(tempRepoDir, ["checkout", "main"]);
    // Own manual test so the (r) census shrink does not depend on
    // shared-repo state left by earlier tests.
    fs.mkdirSync(path.join(tempRepoDir, "tests"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "tests", "manual2571.test.ts"),
      "test('manual2571', () => {});\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "test: manual2571 fixture"]);
    fs.writeFileSync(
      path.join(tempRepoDir, "src", "main_new_file_2571.ts"),
      "export const newFile = true;\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "feat: new file on main (#2571)"]);
    const currentMain = runGit(tempRepoDir, ["rev-parse", "HEAD"]);

    // Create PR branch from commit before the new file
    const oldBase = runGit(tempRepoDir, ["rev-parse", "HEAD~1"]);
    runGit(tempRepoDir, ["checkout", "-b", "branch-old-base-2571", oldBase]);
    fs.writeFileSync(
      path.join(tempRepoDir, "src", "pr_file_2571.ts"),
      "export const prFile = true;\n",
    );
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "2571-test.md"),
      "### Fixed\n\n- **CI/CD merge queue fix (#2571):** skip stale base on per-PR check\n",
    );
    fs.unlinkSync(path.join(tempRepoDir, "tests", "manual2571.test.ts"));
    fs.mkdirSync(path.join(tempRepoDir, "archive", "tests"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "archive", "tests", "manual2571.test.deprecated.ts"),
      "// @deprecated superseded-by: CHANGELOG.md\ntest('manual2571', () => {});\n",
    );
    runGit(tempRepoDir, ["add", "-A"]);
    runGit(tempRepoDir, ["commit", "-m", "fix: pr commit (#2571) #COO-spr9"]);
    const prHead = runGit(tempRepoDir, ["rev-parse", "HEAD"]);

    // Merge PR into main to form the merge_group tree (has both files)
    runGit(tempRepoDir, ["checkout", "main"]);
    runGit(tempRepoDir, [
      "merge",
      "branch-old-base-2571",
      "--no-ff",
      "-m",
      "ci(merge_group): rebased queue tree",
    ]);
    const queueTreeHead = runGit(tempRepoDir, ["rev-parse", "HEAD"]);

    const prJson = JSON.stringify([
      {
        number: 2571,
        title: "fix: pr test (#2571) #COO-spr9",
        body: "Fixes #2571\n\n## Agent\n#COO-spr9\n\n- [ ] Process documentation impact: none\n\nOut of scope: none\n\nReuse class: enhancement — fixture body\n\nDependencies: none\n\nGeneration: behavior — fixture body; no new manual pin/census\n\nDecision documentation: none — fixture body, no decision made\n\nADD.md conformance: fixture — Policy Gate check (m)",
        labels: ["lane:coo-spr9"],
        head: prHead,
      },
    ]);

    const res = runPolicyGate(
      {
        GITHUB_EVENT_NAME: "merge_group",
        MERGE_GROUP_PRS_JSON: prJson,
      },
      ["--base", currentMain, "--head", queueTreeHead],
    );

    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
    expect(res.stdout).not.toContain("(f) stale base reversion");
  });

  // (n) Pin discipline (suprahub-SW-23): self-contained fixture repos.
  function pinFixture(files: Record<string, string>): { status: number; stdout: string } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-pin-gate-"));
    try {
      runGit(dir, ["init", "-b", "main"]);
      runGit(dir, ["config", "user.email", "test@example.com"]);
      runGit(dir, ["config", "user.name", "Test Runner"]);
      fs.mkdirSync(path.join(dir, "tests"), { recursive: true });
      fs.mkdirSync(path.join(dir, "changelog.d"), { recursive: true });
      fs.writeFileSync(
        path.join(dir, "CHANGELOG.md"),
        "# Changelog\n\n## [Unreleased]\n\n- base\n",
      );
      fs.writeFileSync(path.join(dir, "tests", "unit.test.ts"), "test('truthy', () => {});\n");
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "chore: base"]);
      runGit(dir, ["checkout", "-b", "branch-pin"]);
      fs.unlinkSync(path.join(dir, "tests", "unit.test.ts"));
      fs.mkdirSync(path.join(dir, "tests", "supra", "supraivv", "static"), { recursive: true });
      for (const [name, content] of Object.entries(files)) {
        fs.writeFileSync(
          path.join(dir, "tests", "supra", "supraivv", "static", name),
          content + "test('truthy', () => {});\n",
        );
      }
      fs.writeFileSync(
        path.join(dir, "changelog.d", "7800-pin.md"),
        "### Added\n\n- pin discipline fixture\n",
      );
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "test: pin fixture"]);
      return runPolicyGate(
        {
          PR_TITLE: "test(pin): fixture",
          PR_BODY:
            "Qunsultant/cfagent#7800\n#clo-arsi\nProcess documentation impact: none\nOut of scope: none\nReuse class: enhancement\nDependencies: none\nGeneration: generated — tests/supra/supraivv/static/x.generated.static.small.i1.test.ts; retires tests/unit.test.ts; no new manual pin/census\nDecision documentation: none — fixture body, no decision made\nADD.md conformance: fixture",
          PR_LABELS: "lane:clo-arsi",
        },
        ["--base", "main", "--head", "HEAD"],
        dir,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("(n) rejects a literal-count pin in a pin suite (SW-23)", () => {
    const res = pinFixture({
      "catalogue-pin.generated.static.small.i1.test.ts":
        "import { expect, it } from 'vitest';\nit('size', () => { expect([1,2,3].length).toBe(27); });\n",
    });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(n) pin discipline");
    expect(res.stdout).toContain("literal-count");
  });

  it("(n) passes derived invariant pins: 0/1 and source-derived size (SW-23)", () => {
    const res = pinFixture({
      "catalogue-pin.generated.static.small.i1.test.ts":
        "import { readdirSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nit('one home', () => { const homes = readdirSync('tests'); expect(homes.filter((f) => f === 'x').length).toBe(1); expect(homes.length).toBe(homes.length); });\n",
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("(n) rejects a hand-maintained expected list, passes named pin-source (SW-23)", () => {
    const bad = pinFixture({
      "things-census.generated.static.small.i1.test.ts":
        "import { readdirSync } from 'node:fs';\nimport { expect, it } from 'vitest';\nconst EXPECTED_THINGS = ['a', 'b', 'c'];\nit('census', () => { expect(readdirSync('tests').sort()).toEqual(EXPECTED_THINGS); });\n",
    });
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain("hand-maintained");
    const good = pinFixture({
      "things-census.generated.static.small.i1.test.ts":
        "// pin-source: fixed protocol vocabulary in docs/supra/supraway.md\nimport { expect, it } from 'vitest';\nconst EXPECTED_THINGS = ['a', 'b', 'c'];\nit('census', () => { expect(EXPECTED_THINGS.length).toBe(3); });\n",
    });
    expect(good.status).toBe(0);
  });

  it("(n) rejects a new census suite with no derivation (SW-23)", () => {
    const res = pinFixture({
      "things-census.generated.static.small.i1.test.ts":
        "import { expect, it } from 'vitest';\nit('census', () => { expect('a').toBe('a'); });\n",
    });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("no derivation");
  });

  // (p) Client bundle boundary (#8518): self-contained fixture repos.
  function clientFixture(content: string): { status: number; stdout: string } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-client-gate-"));
    try {
      runGit(dir, ["init", "-b", "main"]);
      runGit(dir, ["config", "user.email", "test@example.com"]);
      runGit(dir, ["config", "user.name", "Test Runner"]);
      fs.mkdirSync(path.join(dir, "src", "client"), { recursive: true });
      fs.mkdirSync(path.join(dir, "changelog.d"), { recursive: true });
      fs.writeFileSync(
        path.join(dir, "CHANGELOG.md"),
        "# Changelog\n\n## [Unreleased]\n\n- base\n",
      );
      fs.writeFileSync(path.join(dir, "src", "client", "main.tsx"), "export const a = 1;\n");
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "chore: base"]);
      runGit(dir, ["checkout", "-b", "branch-client"]);
      fs.writeFileSync(path.join(dir, "src", "client", "main.tsx"), content);
      fs.writeFileSync(
        path.join(dir, "changelog.d", "8518-client.md"),
        "### Added\n\n- client boundary fixture\n",
      );
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "feat: client fixture"]);
      return runPolicyGate(
        {
          PR_TITLE: "feat(client): fixture",
          PR_BODY:
            "Qunsultant/cfagent#8518\n#COO-spr9\nProcess documentation impact: none\nOut of scope: none\nReuse class: enhancement\nDependencies: none\nGeneration: behavior — fixture body; no new manual pin/census\nDecision documentation: none — fixture body, no decision made\nADD.md conformance: fixture",
          PR_LABELS: "lane:coo-spr9",
        },
        ["--base", "main", "--head", "HEAD"],
        dir,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("(p) rejects client value import of a server capability barrel (#8518)", () => {
    const res = clientFixture(
      'import { APPROVED_FREE_QUOTA_FAMILIES } from "@supra/sec";\nexport const a = APPROVED_FREE_QUOTA_FAMILIES;\n',
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(p) client bundle boundary");
    expect(res.stdout).toContain("@supra/sec");
  });

  it("(p) rejects client value import of a server doors subpath (#8518)", () => {
    const res = clientFixture('import { door } from "@supra/sec/doors";\nexport const a = door;\n');
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(p) client bundle boundary");
  });

  it("(p) passes /client entry, @supra/exp, and type-only imports (#8518)", () => {
    const res = clientFixture(
      'import { AUTH_OUTCOME_PARAM } from "@supra/sec/client";\nimport { navConfigData } from "@supra/exp";\nimport type { UnifiedScheduleRecord } from "@supra/tik";\nexport const a = [AUTH_OUTCOME_PARAM, navConfigData];\nexport type R = UnifiedScheduleRecord;\n',
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("(p) passes multiline/inline type-only and relative client/SupraExp imports (#8518)", () => {
    const res = clientFixture(
      'import type {\n  UnifiedScheduleRecord,\n  ScheduleRunRecord,\n} from "@supra/tik";\nimport { type QuotaFamily } from "@supra/sec";\n\n\nexport const a = [AUTH_OUTCOME_PARAM, navConfigData];\nexport type R = UnifiedScheduleRecord | ScheduleRunRecord | QuotaFamily;\n',
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("(p) rejects relative server-barrel/components and mixed type+value imports (#8518)", () => {
    const res = clientFixture(
      'import { x } from "../supra/suprasec/index";\nimport { Panel } from "../supra/suprares/components/ScreenerCriteriaPanel";\n\nexport const a = [x, Panel, APPROVED_FREE_QUOTA_FAMILIES];\nexport type Q = QuotaFamily;\n',
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("../supra/suprasec/index");
    expect(res.stdout).toContain("../supra/suprares/components/ScreenerCriteriaPanel");
    expect(res.stdout).toContain("@supra/<slug>/client");
  });

  // (y) No code imports from docs/ (#8550): same fixture shape as (p),
  // server-side path. The manifest regression (#8405 -> #8442) is the
  // class: seed data imported from the documentation tree.
  function docsFixture(content: string): { status: number; stdout: string } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-docs-gate-"));
    try {
      runGit(dir, ["init", "-b", "main"]);
      runGit(dir, ["config", "user.email", "test@example.com"]);
      runGit(dir, ["config", "user.name", "Test Runner"]);
      fs.mkdirSync(path.join(dir, "src", "server"), { recursive: true });
      fs.mkdirSync(path.join(dir, "changelog.d"), { recursive: true });
      fs.writeFileSync(
        path.join(dir, "CHANGELOG.md"),
        "# Changelog\n\n## [Unreleased]\n\n- base\n",
      );
      fs.writeFileSync(path.join(dir, "src", "server", "main.ts"), "export const a = 1;\n");
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "chore: base"]);
      runGit(dir, ["checkout", "-b", "branch-docs"]);
      fs.writeFileSync(path.join(dir, "src", "server", "main.ts"), content);
      fs.writeFileSync(
        path.join(dir, "changelog.d", "8550-docs.md"),
        "### Added\n\n- docs import fixture\n",
      );
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "feat: docs fixture"]);
      return runPolicyGate(
        {
          PR_TITLE: "feat(server): fixture",
          PR_BODY:
            "Qunsultant/cfagent#8550\n#CISO-bhdm\nProcess documentation impact: none\nOut of scope: none\nReuse class: enhancement\nDependencies: none\nGeneration: behavior — fixture body; no new manual pin/census\nDecision documentation: none — fixture body, no decision made\nADD.md conformance: fixture",
          PR_LABELS: "lane:ciso-bhdm",
        },
        ["--base", "main", "--head", "HEAD"],
        dir,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("(y) rejects code value import resolving into docs/ (#8550)", () => {
    const res = docsFixture(
      'import seedManifest from "../../docs/architecture/domains/data/knowledge-corpus-seed-manifest.json";\nexport const a = seedManifest;\n',
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(y) no code imports from docs/");
    expect(res.stdout).toContain("knowledge-corpus-seed-manifest.json");
  });

  it("(y) passes capability seeds import, docs comment, and type-only docs import (#8550)", () => {
    const res = docsFixture(
      '// see docs/operations/data/knowledge-corpus.md\nimport seedManifest from "../supra/suprakno/seeds/knowledge-corpus-seed-manifest.json";\nimport type { Fixture } from "../../docs/fixture";\nexport const a = seedManifest;\nexport type F = Fixture;\n',
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  // (s) DO growth ratchet (#8477): self-contained fixture repos.
  function doFixture(headWrangler: string): { status: number; stdout: string } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-do-gate-"));
    try {
      runGit(dir, ["init", "-b", "main"]);
      runGit(dir, ["config", "user.email", "test@example.com"]);
      runGit(dir, ["config", "user.name", "Test Runner"]);
      fs.mkdirSync(path.join(dir, "changelog.d"), { recursive: true });
      fs.writeFileSync(
        path.join(dir, "CHANGELOG.md"),
        "# Changelog\n\n## [Unreleased]\n\n- base\n",
      );
      fs.writeFileSync(
        path.join(dir, "wrangler.jsonc"),
        '{ "durable_objects": { "bindings": [{ "name": "A_AGENT", "class_name": "AAgent" }] }, "migrations": [{ "tag": "v1", "new_sqlite_classes": ["AAgent"] }] }\n',
      );
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "chore: base"]);
      runGit(dir, ["checkout", "-b", "branch-do"]);
      fs.writeFileSync(path.join(dir, "wrangler.jsonc"), headWrangler);
      fs.writeFileSync(path.join(dir, "changelog.d", "8477-do.md"), "### Added\n\n- do fixture\n");
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "test: do fixture"]);
      return runPolicyGate(
        {
          PR_TITLE: "test(do): fixture",
          PR_BODY:
            "Qunsultant/cfagent#8477\n#COO-spr9\nProcess documentation impact: none\nOut of scope: none\nReuse class: enhancement\nDependencies: none\nGeneration: behavior — fixture body; no new manual pin/census\nDecision documentation: none — fixture body, no decision made\nADD.md conformance: fixture",
          PR_LABELS: "lane:coo-spr9",
        },
        ["--base", "main", "--head", "HEAD"],
        dir,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  it("(s) rejects a new DO binding/class (#8477)", () => {
    const res = doFixture(
      '{ "durable_objects": { "bindings": [{ "name": "A_AGENT", "class_name": "AAgent" }, { "name": "B_AGENT", "class_name": "BAgent" }] }, "migrations": [{ "tag": "v1", "new_sqlite_classes": ["AAgent"] }, { "tag": "v2", "new_sqlite_classes": ["BAgent"] }] }\n',
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(s) DO growth ratchet");
  });

  it("(s) passes shrinking to zero bindings with deleted_classes (#8477)", () => {
    const res = doFixture(
      '{ "durable_objects": { "bindings": [] }, "migrations": [{ "tag": "v1", "new_sqlite_classes": ["AAgent"] }, { "tag": "v2", "deleted_classes": ["AAgent"] }] }\n',
    );
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Policy gate passed");
  });

  it("(s) rejects a new migration adding a DO class without a binding (#8477)", () => {
    const res = doFixture(
      '{ "durable_objects": { "bindings": [{ "name": "A_AGENT", "class_name": "AAgent" }] }, "migrations": [{ "tag": "v1", "new_sqlite_classes": ["AAgent"] }, { "tag": "v2", "new_classes": ["BAgent"] }] }\n',
    );
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("new DO class BAgent");
  });

  // (u) Capability-definition manual-surface gate (#8695/#8743).
  // Planted bypasses must FAIL; conforming cases must PASS.
  const HAND_OPERATIONS =
    "export const THING_DOOR_OPERATIONS = [\n" +
    "  { scope: 'mcp:read', inputSchema: S, handler: () => 1 },\n];\n";
  const HAND_OPERATIONS_EXPANDED =
    "export const THING_DOOR_OPERATIONS = [\n" +
    "  { scope: 'mcp:read', inputSchema: S, handler: () => 1 },\n" +
    "  { scope: 'mcp:write', inputSchema: S, handler: () => 2 },\n];\n";

  function gateFixture(opts: {
    base?: Record<string, string>;
    head?: Record<string, string>;
    renames?: Array<[string, string]>;
    deletes?: string[];
    generation?: string;
    bodyExtra?: string;
  }): { status: number; stdout: string } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-capdef-gate-"));
    const writeAll = (files: Record<string, string>) => {
      for (const [rel, content] of Object.entries(files)) {
        const target = path.join(dir, rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content);
      }
    };
    try {
      runGit(dir, ["init", "-b", "main"]);
      runGit(dir, ["config", "user.email", "test@example.com"]);
      runGit(dir, ["config", "user.name", "Test Runner"]);
      writeAll({
        "CHANGELOG.md": "# Changelog\n\n## [Unreleased]\n\n- base\n",
        // Planted fixtures live under src/things/; residency check
        // (w) fixtures override this allowlist explicitly (#8716).
        "config/residency.json": JSON.stringify({
          allowedOutsideFamilies: [{ family: "things", reason: "planted gate fixture family" }],
        }),
        ...(opts.base ?? {}),
      });
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "chore: base"]);
      runGit(dir, ["checkout", "-b", "branch-capdef"]);
      for (const [oldPath, newPath] of opts.renames ?? []) {
        const target = path.join(dir, newPath);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.renameSync(path.join(dir, oldPath), target);
      }
      for (const rel of opts.deletes ?? []) fs.unlinkSync(path.join(dir, rel));
      writeAll(opts.head ?? {});
      writeAll({ "changelog.d/8743-capdef.md": "### Fixed\n\n- capdef fixture\n" });
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "feat: capdef fixture"]);
      return runPolicyGate(
        {
          PR_TITLE: "feat(capdef): fixture",
          PR_BODY:
            "Qunsultant/cfagent#8743\n#CFO-qunso\nProcess documentation impact: none — fixture body text\nOut of scope: none\nReuse class: enhancement\nDependencies: none\nGeneration: " +
            (opts.generation ?? "behavior — fixture body; no new manual pin/census") +
            "\nDecision documentation: none — fixture body, no decision made\nADD.md conformance: fixture\nOwning capability: thing supraops\nOwner consultation: #8743\nRCA: fixture\nShapes: fixture\nGate: fixture\nProof: fixture\nCensus: fixture\nGrandfather: none" +
            (opts.bodyExtra ?? ""),
          PR_LABELS: "lane:cfo-qunso",
        },
        ["--base", "main", "--head", "HEAD"],
        dir,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  const CONFORMING_DOOR =
    "export const THING_DOOR_DEFINITIONS = [defineDoor({ capability: 'thing', slug: 'thing', operation: 'read', method: 'get', path: '/api/v2/thing/read', description: 'read', schema: { input: {} }, permission: { scope: 'mcp:read', mode: 'session', hitl: 'none' }, service: { name: 'thing.read', execute: async () => 1 }, execution: 'sync', audit: { event: 'thing_read' }, source: 'thing/doors/operations.ts:THING_DOOR_DEFINITIONS' })];\n" +
    "export const THING_GENERATED_DEFINITIONS = THING_DOOR_DEFINITIONS;\n";

  function manualSurfaceFixture(
    relPath: string,
    content = "export const surface = [];\n",
  ): { status: number; stdout: string } {
    return gateFixture({ head: { [relPath]: content } });
  }

  it("(u) rejects a new manual catalogue file (#8695)", () => {
    const res = manualSurfaceFixture("src/things/catalogue/manualThings.ts");
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(u) capability definition: new manual surface");
  });

  it("(u) rejects a new manual registry/door file (#8695)", () => {
    const res = manualSurfaceFixture("src/things/thingRegistry.ts");
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(u) capability definition");
  });

  it("(u) passes generated and definition files with proven exemption (#8695/#8743)", () => {
    const gen = manualSurfaceFixture(
      "src/things/catalogue/things.generated.ts",
      "// GENERATED by `scripts/generate/things.mjs`. Do not hand-edit.\nexport const surface = [];\n",
    );
    expect(gen.status).toBe(0);
    const def = manualSurfaceFixture(
      "src/things/definition.ts",
      "export const definition = { identity: {}, operations: [], data: {}, ui: {}, testInvariants: [] };\n",
    );
    expect(def.status).toBe(0);
  });

  it("(u) rejects hand operations renamed outside doors/ (#8743)", () => {
    const planted = manualSurfaceFixture("src/things/operations.ts", HAND_OPERATIONS);
    expect(planted.status).toBe(1);
    expect(planted.stdout).toContain("hand operation registry in src/things/operations.ts");
    const renamed = gateFixture({
      base: { "src/things/doors/operations.ts": HAND_OPERATIONS },
      renames: [["src/things/doors/operations.ts", "src/things/operations.ts"]],
    });
    expect(renamed.status).toBe(1);
    expect(renamed.stdout).toContain("(u) capability definition: hand operation registry");
  });

  it("(u) rejects expanding an existing manual registry, passes removal (#8743)", () => {
    const expanded = gateFixture({
      base: { "src/things/operations.ts": HAND_OPERATIONS },
      head: { "src/things/operations.ts": HAND_OPERATIONS_EXPANDED },
    });
    expect(expanded.status).toBe(1);
    expect(expanded.stdout).toContain(
      "retired scope/inputSchema/outputSchema/handler operation entry",
    );
    const removal = gateFixture({
      base: { "src/things/operations.ts": HAND_OPERATIONS_EXPANDED },
      head: { "src/things/operations.ts": HAND_OPERATIONS },
    });
    expect(removal.status).toBe(0);
  });

  it("(u) rejects fake definition and fake generated names (#8743)", () => {
    const fakeDef = manualSurfaceFixture(
      "src/things/definition.ts",
      "export const identity = {};\n",
    );
    expect(fakeDef.status).toBe(1);
    expect(fakeDef.stdout).toContain("incomplete definition");
    const fakeDefName = manualSurfaceFixture("src/things/doors/fakeDefinition.ts");
    expect(fakeDefName.status).toBe(1);
    expect(fakeDefName.stdout).toContain("new manual surface");
    const fakeGen = manualSurfaceFixture("src/things/catalogue/things.generated.ts");
    expect(fakeGen.status).toBe(1);
    expect(fakeGen.stdout).toContain("(u) capability definition");
    const fakeProjection = manualSurfaceFixture(
      "src/things/projection.ts",
      "export const THING_GENERATED_DEFINITIONS = THING_OPERATIONS.map((o) => o);\n",
    );
    expect(fakeProjection.status).toBe(1);
    expect(fakeProjection.stdout).toContain("fake *_GENERATED_DEFINITIONS");
  });

  it("(u) passes defineDoor/defineOperation conforming declarations (#8743)", () => {
    const door = manualSurfaceFixture("src/things/operations.ts", CONFORMING_DOOR);
    expect(door.status).toBe(0);
    const operation = manualSurfaceFixture(
      "src/things/doors/operations.ts",
      "export const THING_OPERATIONS = [defineOperation({ capability: 'thing', slug: 'thing', operation: 'read', method: 'get', path: '/api/v2/thing/read', description: 'read', source: 'thing/doors/operations.ts:THING_OPERATIONS' })];\n",
    );
    expect(operation.status).toBe(0);
  });

  it("(u) rejects defineDoor mention/comment and incomplete or retired declarations (#8716)", () => {
    const mention = manualSurfaceFixture(
      "src/things/operations.ts",
      "// defineDoor({}) will replace this later\n" + HAND_OPERATIONS,
    );
    expect(mention.status).toBe(1);
    expect(mention.stdout).toContain("hand operation registry");
    const incomplete = manualSurfaceFixture(
      "src/things/operations.ts",
      "export const ops = [defineDoor({ capability: 'thing', slug: 'thing', operation: 'read', method: 'get', path: '/api/v2/thing/read', description: 'read', schema: { input: {} } })];\n",
    );
    expect(incomplete.status).toBe(1);
    expect(incomplete.stdout).toContain("defineDoor declaration missing");
    const retired = manualSurfaceFixture(
      "src/things/operations.ts",
      "export const ops = [defineDoor({ scope: 'mcp:read', inputSchema: S, handler: () => 1 })];\n",
    );
    expect(retired.status).toBe(1);
    expect(retired.stdout).toContain("retired spelling");
    const authoredName = manualSurfaceFixture(
      "src/things/operations.ts",
      "export const ops = [defineOperation({ capability: 'thing', slug: 'thing', operation: 'read', mcpName: 'read', method: 'get', path: '/api/v2/thing/read', description: 'read', source: 'thing/operations.ts:ops' })];\n",
    );
    expect(authoredName.status).toBe(1);
    expect(authoredName.stdout).toContain("no grandfathered names");
  });

  it("(u) rejects retired entry, push expansion and fake projection beside a conforming door (#8716)", () => {
    const retiredEntry = manualSurfaceFixture(
      "src/things/operations.ts",
      CONFORMING_DOOR +
        "export const extra = [{ scope: 'api:read', outputSchema: S, handler: () => 2 }];\n",
    );
    expect(retiredEntry.status).toBe(1);
    expect(retiredEntry.stdout).toContain("retired scope/inputSchema/outputSchema/handler");
    const push = gateFixture({
      base: { "src/things/operations.ts": HAND_OPERATIONS },
      head: {
        "src/things/operations.ts":
          HAND_OPERATIONS +
          "THING_DOOR_OPERATIONS.push({ scope: 'mcp:write', inputSchema: S, handler: () => 2 });\n",
      },
    });
    expect(push.status).toBe(1);
    expect(push.stdout).toContain("push hand-registry expansion");
    const projection = manualSurfaceFixture(
      "src/things/operations.ts",
      CONFORMING_DOOR +
        "export const OTHER_GENERATED_DEFINITIONS = THING_DOOR_DEFINITIONS.map((o) => o);\n",
    );
    expect(projection.status).toBe(1);
    expect(projection.stdout).toContain("fake *_GENERATED_DEFINITIONS .map projection");
    const alias = manualSurfaceFixture("src/things/operations.ts", CONFORMING_DOOR);
    expect(alias.status).toBe(0);
  });

  it("(u) rejects bare generated header and definition markers in comments (#8716)", () => {
    const bareHeader = manualSurfaceFixture(
      "src/things/catalogue/things.generated.ts",
      "// @generated DO NOT EDIT\nexport const surface = [];\n",
    );
    expect(bareHeader.status).toBe(1);
    expect(bareHeader.stdout).toContain("(u) capability definition");
    const commentMarkers = manualSurfaceFixture(
      "src/things/definition.ts",
      "// identity operations data ui testInvariants\nexport const definition = {};\n",
    );
    expect(commentMarkers.status).toBe(1);
    expect(commentMarkers.stdout).toContain("incomplete definition");
  });

  it("(q) rejects Generation: generated with no evidence, passes named evidence (#8716)", () => {
    const noEvidence = gateFixture({
      head: { "src/things/code.ts": "export const a = 1;\n" },
      generation: "generated — from the one definition; no new manual pin/census",
    });
    expect(noEvidence.status).toBe(1);
    expect(noEvidence.stdout).toContain("names no evidence");
    const evidence = gateFixture({
      head: { "src/things/code.ts": "export const a = 1;\n" },
      generation:
        "generated — tests/supra/thing/component/thing.generated.contract.small.i2.test.ts; no new manual pin/census",
    });
    expect(evidence.status).toBe(0);
  });

  it("(v) rejects registerTool alias and bracket expansion (#8716)", () => {
    const alias = gateFixture({
      head: {
        "src/things/tools.ts": "const rt = server.registerTool;\nrt('thing', {}, async () => 1);\n",
      },
    });
    expect(alias.status).toBe(1);
    expect(alias.stdout).toContain("(v) registerTool ratchet");
    const bracket = gateFixture({
      head: {
        "src/things/tools.ts": "server['registerTool']('thing', {}, async () => 1);\n",
      },
    });
    expect(bracket.status).toBe(1);
    expect(bracket.stdout).toContain("(v) registerTool ratchet");
  });

  it("(w) residency census: family growth and capability PR without shrink fail, shrink passes (#8716)", () => {
    const growth = gateFixture({
      base: {
        "config/residency.json": JSON.stringify({ allowedOutsideFamilies: [] }),
      },
      head: { "src/things/code.ts": "export const a = 1;\n" },
    });
    expect(growth.status).toBe(1);
    expect(growth.stdout).toContain("(w) residency census: src/things/");
    const base = {
      "config/residency.json": JSON.stringify({ allowedOutsideFamilies: [] }),
      "tests/unit.test.ts": "test('truthy', () => {});\n",
      "tests/supra/thing/component/thing.generated.contract.small.i2.test.ts":
        "import { it } from 'vitest';\nit('truthy', () => {});\n",
      "src/supra/thing/code.ts": "export const a = 1;\n",
      "src/things/legacy.ts": "export const legacy = 1;\n",
    };
    const head = {
      "src/supra/thing/code.ts": "export const a = 2;\n",
      "tests/supra/thing/component/thing.generated.contract.small.i2.test.ts":
        "import { it } from 'vitest';\nit('truthy', () => {});\nit('more', () => {});\n",
      "archive/tests/unit.test.deprecated.ts":
        "// @deprecated superseded-by: tests/supra/thing/component/thing.generated.contract.small.i2.test.ts\ntest('truthy', () => {});\n",
    };
    const generation =
      "behavior — residue #8333 because generation does not cover registrar homes yet; no new manual pin/census";
    const noShrink = gateFixture({
      base,
      head,
      deletes: ["tests/unit.test.ts"],
      generation,
    });
    expect(noShrink.status).toBe(1);
    expect(noShrink.stdout).toContain("(w) residency census: capability-code PR");
    const shrink = gateFixture({
      base,
      head: {
        ...head,
        "archive/src/things/legacy.deprecated.ts":
          "// @deprecated superseded-by: src/supra/thing/code.ts\nexport const legacy = 1;\n",
      },
      deletes: ["tests/unit.test.ts", "src/things/legacy.ts"],
      generation,
    });
    expect(shrink.status).toBe(0);
    // Static .html assets/entry shell are not capability code
    // (#8960): adding src/client/index.html + public pages does
    // not grow the residency census. Touched archive entry
    // carries its superseded-by proof in the same PR (check (z)).
    const htmlOnly = gateFixture({
      base: {
        "config/residency.json": JSON.stringify({ allowedOutsideFamilies: [] }),
        "tests/unit.test.ts": "test('truthy', () => {});\n",
        "tests/supra/thing/component/thing.generated.contract.small.i2.test.ts":
          "import { it } from 'vitest';\nit('truthy', () => {});\n",
      },
      head: {
        "src/client/index.html": "<!doctype html><title>x</title>\n",
        "src/client/public/strategies/iron_condor.html": "<!doctype html>\n",
        "tests/supra/thing/component/thing.generated.contract.small.i2.test.ts":
          "import { it } from 'vitest';\nit('truthy', () => {});\nit('more', () => {});\n",
        "archive/tests/unit.test.deprecated.ts":
          "// @deprecated superseded-by: tests/supra/thing/component/thing.generated.contract.small.i2.test.ts\ntest('truthy', () => {});\n",
      },
      deletes: ["tests/unit.test.ts"],
    });
    expect(htmlOnly.status).toBe(0);
  });

  it("(q) rejects behavior abuse on src/supra/**, passes named residue (#8743)", () => {
    const base = {
      "config/residency.json": JSON.stringify({ allowedOutsideFamilies: [] }),
      "tests/unit.test.ts": "test('truthy', () => {});\n",
      "tests/supra/thing/component/thing.generated.contract.small.i2.test.ts":
        "import { it } from 'vitest';\nit('truthy', () => {});\n",
      "src/supra/thing/code.ts": "export const a = 1;\n",
    };
    const head = {
      "src/supra/thing/code.ts": "export const a = 2;\n",
      "tests/supra/thing/component/thing.generated.contract.small.i2.test.ts":
        "import { it } from 'vitest';\nit('truthy', () => {});\nit('more', () => {});\n",
      "archive/tests/unit.test.deprecated.ts":
        "// @deprecated superseded-by: tests/supra/thing/component/thing.generated.contract.small.i2.test.ts\ntest('truthy', () => {});\n",
    };
    const abuse = gateFixture({ base, head, deletes: ["tests/unit.test.ts"] });
    expect(abuse.status).toBe(1);
    expect(abuse.stdout).toContain("(q) generation: src/supra/** capability code");
    const named = gateFixture({
      base,
      head,
      deletes: ["tests/unit.test.ts"],
      generation:
        "behavior — residue #8333 because generation does not cover registrar homes yet; no new manual pin/census",
    });
    expect(named.status).toBe(0);
  });

  it("(z) archive convergence: unmarked/missing/deprecated/double-archive fail, live successor passes (#8287)", () => {
    const unmarked = gateFixture({
      head: { "archive/src/old.deprecated.ts": "export const old = 1;\n" },
    });
    expect(unmarked.status).toBe(1);
    expect(unmarked.stdout).toContain(
      "(z) archive convergence: archive/src/old.deprecated.ts is unmarked",
    );
    const missing = gateFixture({
      head: {
        "archive/src/old.deprecated.ts":
          "// @deprecated superseded-by: src/gone.ts\nexport const old = 1;\n",
      },
    });
    expect(missing.status).toBe(1);
    expect(missing.stdout).toContain("missing successor src/gone.ts");
    const deprecated = gateFixture({
      base: { "src/old.deprecated.ts": "export const old = 1;\n" },
      head: {
        "archive/src/older.deprecated.ts":
          "// @deprecated superseded-by: src/old.deprecated.ts\nexport const older = 1;\n",
      },
    });
    expect(deprecated.status).toBe(1);
    expect(deprecated.stdout).toContain("deprecated successor src/old.deprecated.ts");
    const doubleArchive = gateFixture({
      base: { "src/live.ts": "export const live = 1;\n" },
      head: {
        "archive/archive/src/old.deprecated.ts":
          "// @deprecated superseded-by: src/live.ts\nexport const old = 1;\n",
      },
    });
    expect(doubleArchive.status).toBe(1);
    expect(doubleArchive.stdout).toContain("double-archive copy");
    const proven = gateFixture({
      base: { "src/live.ts": "export const live = 1;\n" },
      head: {
        "archive/src/old.deprecated.ts":
          "// @deprecated superseded-by: src/live.ts\nexport const old = 1;\n",
      },
    });
    expect(proven.stdout).not.toContain("(z) archive convergence");
    expect(proven.status).toBe(0);
  });

  // (ac) Standards allow/block (owner direction 2026-12-27).
  // Planted violations use the REAL standards block from
  // config/full-verification.json as the trusted-base config, so
  // the shipped patterns themselves are what fail/pass here.
  const REAL_STANDARDS = JSON.parse(
    fs.readFileSync(
      path.resolve(__dirname, "../../../../config/full-verification.json"),
      "utf8",
    ),
  ).standards;
  const BUSINESS_FIELDS =
    "\nUse-case: fixture use-case\nUser-journey: fixture journey\nValue and impact: fixture value";
  function standardsFixture(opts: {
    standards?: unknown;
    base?: Record<string, string>;
    head?: Record<string, string>;
    bodyExtra?: string;
  }): { status: number; stdout: string } {
    return gateFixture({
      base: {
        "config/residency.json": JSON.stringify({
          allowedOutsideFamilies: [
            { family: "things", reason: "planted gate fixture family" },
            { family: "client", reason: "planted gate fixture family" },
            { family: "observability", reason: "planted gate fixture family" },
          ],
        }),
        "config/full-verification.json": JSON.stringify({
          standards: opts.standards ?? REAL_STANDARDS,
        }),
        ...(opts.base ?? {}),
      },
      head: opts.head ?? {},
      bodyExtra: opts.bodyExtra ?? BUSINESS_FIELDS,
    });
  }

  it("(ac) blocks planted Stock-hub, PII telemetry, unstructured log, and hex violations", () => {
    const res = standardsFixture({
      head: {
        "src/things/hub.ts": 'export const tab = "stock-hub";\n',
        "src/things/telemetry.ts":
          'telemetry.track("signup", { email: user.email });\n',
        "src/things/log.ts": 'console.log("started");\n',
        "src/client/panel.tsx": 'export const color = "#ff0000";\n',
      },
    });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(ac) standards [stock-hub-naming]");
    expect(res.stdout).toContain("(ac) standards [pii-telemetry]");
    expect(res.stdout).toContain("(ac) standards [unstructured-log]");
    expect(res.stdout).toContain("(ac) standards [hex-client]");
  });

  it("(ac) passes Equity naming, PII-free telemetry, structured log, and token color", () => {
    const res = standardsFixture({
      head: {
        "src/things/hub.ts": 'export const tab = "equity-hub";\n',
        "src/things/telemetry.ts":
          'telemetry.track("signup", { plan: user.plan });\n',
        "src/things/log.ts": 'logger.info("started", { runId });\n',
        "src/client/panel.tsx": "export const color = tokens.accent;\n",
      },
    });
    expect(res.status).toBe(0);
  });

  it("(ac) block wins over a blanket allow and over a wrong-rule allow", () => {
    const blanket = standardsFixture({
      standards: {
        ...REAL_STANDARDS,
        allow: [
          {
            id: "blanket",
            paths: ["src/**"],
            reason: "planted blanket waiver",
            expires: "2999-01-01",
          },
        ],
      },
      head: { "src/things/hub.ts": "export const hub = StockHub;\n" },
    });
    expect(blanket.status).toBe(1);
    expect(blanket.stdout).toContain("(ac) standards [stock-hub-naming]");
    expect(blanket.stdout).toContain("block wins over a blanket allow");
    const wrongRule = standardsFixture({
      standards: {
        ...REAL_STANDARDS,
        allow: [
          {
            id: "wrong-rule",
            rules: ["hex-client"],
            paths: ["src/things/**"],
            reason: "planted wrong-rule waiver",
            expires: "2999-01-01",
          },
        ],
      },
      head: { "src/things/hub.ts": "export const hub = StockHub;\n" },
    });
    expect(wrongRule.status).toBe(1);
    expect(wrongRule.stdout).toContain("(ac) standards [stock-hub-naming]");
  });

  it("(ac) expired allow fails closed and no longer exempts", () => {
    const res = standardsFixture({
      standards: {
        ...REAL_STANDARDS,
        allow: REAL_STANDARDS.allow.map((entry: any) => ({
          ...entry,
          expires: "2000-01-01",
        })),
      },
      head: {
        "src/client/designTokens.ts": 'export const accent = "#ff0000";\n',
      },
    });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("expired 2000-01-01");
    expect(res.stdout).toContain("(ac) standards [hex-client]");
  });

  it("(ac) scoped unexpired allows exempt the token home and logger sink only", () => {
    const res = standardsFixture({
      head: {
        "src/client/designTokens.ts": 'export const accent = "#ff0000";\n',
        "src/observability/sink.ts": 'console.info("sink");\n',
      },
    });
    expect(res.status).toBe(0);
  });

  it("(ac) blocks missing or placeholder business PR fields", () => {
    const missing = standardsFixture({
      head: { "src/things/code.ts": "export const a = 1;\n" },
      bodyExtra: "",
    });
    expect(missing.status).toBe(1);
    expect(missing.stdout).toContain("no 'Use-case:' line");
    expect(missing.stdout).toContain("no 'User-journey:' line");
    expect(missing.stdout).toContain("no 'Value and impact:' line");
    const placeholder = standardsFixture({
      head: { "src/things/code.ts": "export const a = 1;\n" },
      bodyExtra:
        "\nUse-case: <name it>\nUser-journey: fixture\nValue and impact: fixture",
    });
    expect(placeholder.status).toBe(1);
    expect(placeholder.stdout).toContain("no 'Use-case:' line");
  });

  it("(ac) trusted base: head config cannot weaken the standards gate", () => {
    const res = standardsFixture({
      head: {
        "config/full-verification.json": JSON.stringify({
          standards: { allow: [], block: [], requiredBodyFields: [] },
        }),
        "src/things/hub.ts": "export const hub = StockHub;\n",
      },
    });
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("(ac) standards [stock-hub-naming]");
  });

  it("(ac) diff-scoped: untouched legacy violations do not fail", () => {
    const legacy = 'export const tab = "stock-hub";\nconsole.log("legacy");\n';
    const res = standardsFixture({
      base: { "src/things/legacy.ts": legacy },
      head: { "src/things/legacy.ts": legacy + "export const b = 2;\n" },
    });
    expect(res.status).toBe(0);
  });

  it("(z) archive convergence runs on pure-docs archive markdown (#8287)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-archive-docs-"));
    try {
      runGit(dir, ["init", "-b", "main"]);
      runGit(dir, ["config", "user.email", "test@example.com"]);
      runGit(dir, ["config", "user.name", "Test Runner"]);
      fs.writeFileSync(path.join(dir, "CHANGELOG.md"), "# Changelog\n\n## [Unreleased]\n");
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "chore: base"]);
      runGit(dir, ["checkout", "-b", "branch-archive-docs"]);
      fs.mkdirSync(path.join(dir, "archive", "docs"), { recursive: true });
      fs.writeFileSync(path.join(dir, "archive", "docs", "old.deprecated.md"), "# Old\n");
      runGit(dir, ["add", "-A"]);
      runGit(dir, ["commit", "-m", "docs: archive old doc"]);
      const result = runPolicyGate(
        {
          PR_TITLE: "docs: archive old doc",
          PR_BODY: "Qunsultant/cfagent#8287\n#CAIO-quns",
          PR_LABELS: "lane:caio-quns",
        },
        ["--base", "main", "--head", "HEAD"],
        dir,
      );
      expect(result.status).toBe(1);
      expect(result.stdout).toContain(
        "(z) archive convergence: archive/docs/old.deprecated.md is unmarked",
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
