// Format check, line-scoped with baseline debt named (#9080).
//
// A one-line touch must not inherit a whole file's pre-existing
// formatting debt: a changed file fails only when a line this PR
// changed is itself unformatted (the formatting diff intersects the
// changed-line ranges). Pre-existing debt on untouched lines is
// reported by name as baseline debt and does not block; debt shrinks
// when a PR touches those lines. A new file has every line changed,
// so it must be fully formatted.
//
// Mechanism: prettier formats the head content; `git diff -U0`
// head->formatted names the debt lines (minus ranges), and
// `git diff -U0 base...HEAD` names the changed lines (plus ranges).
// Generated artifacts excluded: never hand-edited, formatter
// included (#8612). Code/config only: markdown has its own doc
// conventions, and checking it would force whole-file reformats of
// pre-existing docs on any touch.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Line ranges from unified-diff hunks: side "-" (old) or "+" (new). */
export function parseDiffRanges(diffText, side) {
  const ranges = [];
  const re =
    side === "-"
      ? /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/
      : /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;
  for (const line of String(diffText ?? "").split("\n")) {
    const m = line.match(re);
    if (!m) continue;
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    // A zero-count hunk (pure insertion/deletion) still implicates
    // the line it lands on, so it cannot smuggle debt past the check.
    ranges.push({ start, end: start + Math.max(count, 1) - 1 });
  }
  return ranges;
}

function linesInRanges(ranges) {
  const lines = new Set();
  for (const r of ranges) for (let n = r.start; n <= r.end; n++) lines.add(n);
  return lines;
}

/**
 * Blocking debt = formatting-debt lines this PR changed.
 * Baseline debt = pre-existing debt on untouched lines (named, not
 * blocking). Pure: planted tests drive it without prettier/git.
 */
export function formatDebtVerdict(changedRanges, debtRanges) {
  const changed = linesInRanges(changedRanges);
  const blocking = [];
  const baselineDebt = [];
  for (const line of [...linesInRanges(debtRanges)].sort((a, b) => a - b)) {
    (changed.has(line) ? blocking : baselineDebt).push(line);
  }
  return { blocking, baselineDebt };
}

function gitDiffRanges(args, side) {
  const r = spawnSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" });
  // git diff exits 1 when differences exist; that is the signal, not
  // an error. Anything else fails closed.
  if (r.status !== 0 && r.status !== 1) {
    throw new Error(`git ${args[0]} failed: ${r.stderr || r.status}`);
  }
  return parseDiffRanges(r.stdout, side);
}

function prettierFormat(file, content) {
  const bin = join(REPO_ROOT, "node_modules", ".bin", "prettier");
  const cmd = existsSync(bin) ? bin : "npx";
  const args = [
    ...(existsSync(bin) ? [] : ["prettier"]),
    "--config",
    "config/prettierrc.json",
    "--ignore-path",
    "config/prettierignore",
    "--stdin-filepath",
    file,
  ];
  const r = spawnSync(cmd, args, { cwd: REPO_ROOT, input: content, encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error(`prettier failed on ${file}: ${(r.stderr || "").trim()}`);
  }
  return r.stdout;
}

export function checkFile(file, base, scratchDir) {
  const content = readFileSync(join(REPO_ROOT, file), "utf8");
  const formatted = prettierFormat(file, content);
  if (formatted === content) return { file, blocking: [], baselineDebt: [] };
  const formattedPath = join(scratchDir, "formatted");
  writeFileSync(formattedPath, formatted);
  const debtRanges = gitDiffRanges(
    ["diff", "--no-index", "-U0", "--", join(REPO_ROOT, file), formattedPath],
    "-",
  );
  const changedRanges = gitDiffRanges(["diff", "-U0", `${base}...HEAD`, "--", file], "+");
  return { file, ...formatDebtVerdict(changedRanges, debtRanges) };
}

export function changedFormatFiles(base) {
  // Explicit file args bypass prettier --ignore-path, so the ignore
  // list (config/prettierignore, #8698) is applied here mechanically.
  const ignored = new Set(
    readFileSync(join(REPO_ROOT, "config/prettierignore"), "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#")),
  );
  try {
    return execFileSync("git", ["diff", "--name-only", "--diff-filter=d", `${base}...HEAD`], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter(
        (f) =>
          /\.(ts|tsx|js|mjs|json)$/.test(f) &&
          f !== "package-lock.json" &&
          !f.includes("/generated/") &&
          !f.includes(".generated.") &&
          !ignored.has(f),
      );
  } catch {
    return [];
  }
}

export function main(base = process.env.BASE_REF || "origin/main") {
  const files = changedFormatFiles(base);
  if (!files.length) {
    console.log("format: no changed files");
    return 0;
  }
  const scratchDir = mkdtempSync(join(tmpdir(), "format-check-"));
  let failed = 0;
  for (const file of files) {
    let verdict;
    try {
      verdict = checkFile(file, base, scratchDir);
    } catch (e) {
      console.log(`::error file=${file},title=format-check::${e.message}`);
      failed++;
      continue;
    }
    if (verdict.baselineDebt.length) {
      console.log(
        `format: ${file} baseline debt on ${verdict.baselineDebt.length} untouched line(s) ` +
          `(${verdict.baselineDebt.slice(0, 10).join(",")}${verdict.baselineDebt.length > 10 ? ",…" : ""}) — not blocking this PR`,
      );
    }
    if (verdict.blocking.length) {
      failed++;
      console.log(
        `::error file=${file},line=${verdict.blocking[0]},title=format-check::` +
          `${file}: changed line(s) ${verdict.blocking.join(",")} are not prettier-formatted; ` +
          `run prettier on the changed lines`,
      );
    }
  }
  if (!failed) console.log(`format: ${files.length} changed file(s) clean on changed lines`);
  return failed ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main());
}
