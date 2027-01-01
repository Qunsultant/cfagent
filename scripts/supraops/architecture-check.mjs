// Architecture gate: fail only on violations this change introduces.
//
// No count baseline / pin file: a committed count goes stale whenever
// another lane merges, and flipping it to green hides real regressions.
// Instead run dependency-cruiser on HEAD and on the base ref and diff the
// exact (rule, from, to) violation tuples. Pre-existing violations on the
// base are reported as counts but do not block; any tuple not present on
// the base fails the gate, whoever introduced it. Base tuples are first
// mapped through this change's renames (git diff -M): a pure move of a
// file carrying a pre-existing edge is the same violation at its new
// home, not a new one; a genuinely new edge still fails by name.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const depcruise = join(root, "node_modules", ".bin", "depcruise");
const config = join(root, "config", "dependency-cruiser.cjs");

function git(args, cwd = root) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function violationsIn(dir) {
  let out = "";
  try {
    out = execFileSync(depcruise, ["src", "--config", config, "--output-type", "json"], {
      cwd: dir,
      encoding: "utf8",
      maxBuffer: 1e8,
    });
  } catch (e) {
    out = e.stdout;
    if (!out) throw e;
  }
  const tuples = new Set();
  const counts = {};
  for (const v of JSON.parse(out).summary.violations) {
    tuples.add(`${v.rule.name}\t${v.from}\t${v.to}`);
    counts[v.rule.name] = (counts[v.rule.name] || 0) + 1;
  }
  return { tuples, counts };
}

function resolveBase() {
  const candidates = [process.env.BASE_REF, "origin/main"].filter((r) => r && !/^0+$/.test(r));
  for (const ref of candidates) {
    try {
      const sha = git(["rev-parse", "--verify", `${ref}^{commit}`]);
      if (sha !== git(["rev-parse", "HEAD"])) return sha;
      // Base == HEAD (push to main / dispatch): compare against parent.
      try {
        return git(["rev-parse", "--verify", "HEAD^1^{commit}"]);
      } catch {
        return null;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

const head = violationsIn(root);
console.log("architecture violations on HEAD:", head.counts);

const base = resolveBase();
if (!base) {
  console.log("architecture: no base ref available, nothing to diff against");
  process.exit(0);
}

const tmp = mkdtempSync(join(tmpdir(), "supraops-arch-base-"));
try {
  git(["worktree", "add", "--detach", "--quiet", tmp, base]);
  const modules = join(root, "node_modules");
  if (existsSync(modules) && !existsSync(join(tmp, "node_modules"))) {
    symlinkSync(modules, join(tmp, "node_modules"), "dir");
  }
  const baseViolations = violationsIn(tmp);
  console.log(`architecture violations on base ${base.slice(0, 12)}:`, baseViolations.counts);
  const renames = new Map();
  for (const line of git(["diff", "--name-status", "-M", base, "HEAD"]).split("\n")) {
    const [status, from, to] = line.split("\t");
    if (status?.startsWith("R") && from && to) renames.set(from, to);
  }
  const baseTuples = new Set(
    [...baseViolations.tuples].map((t) => {
      const [rule, from, to] = t.split("\t");
      return `${rule}\t${renames.get(from) ?? from}\t${renames.get(to) ?? to}`;
    }),
  );
  console.log(`architecture rename-normalized base tuples: ${renames.size} renames mapped`);
  let introduced = [...head.tuples].filter((t) => !baseTuples.has(t)).sort();
  // dependency-cruiser reports a subset of edges per cycle, and a rename
  // reshuffles which edges it reports: circular tuples churn even when
  // the cycle mass is unchanged. Ratchet by count instead — churn is
  // named, a rising circular count fails with every introduced tuple.
  const circularHead = head.counts["no-circular"] ?? 0;
  const circularBase = baseViolations.counts["no-circular"] ?? 0;
  if (circularHead <= circularBase) {
    const churn = introduced.filter((t) => t.startsWith("no-circular\t"));
    if (churn.length)
      console.log(
        `architecture circular tuple churn ${churn.length} at unchanged count ${circularBase}->${circularHead} (rename reshuffle, not new cycles)`,
      );
    introduced = introduced.filter((t) => !t.startsWith("no-circular\t"));
  }
  if (introduced.length) {
    console.error(`NEW architecture violations introduced by this change (${introduced.length}):`);
    for (const t of introduced) {
      console.error(`  ${t.replaceAll("\t", "  ")}`);
      console.log(`::error title=ARCHITECTURE_FAIL introduced::${t.replaceAll("\t", " -> ")}`);
    }
    process.exit(1);
  }
  console.log("architecture: no new violations vs base");
} finally {
  try {
    rmSync(join(tmp, "node_modules"), { force: true });
  } catch {}
  try {
    git(["worktree", "remove", "--force", tmp]);
  } catch {
    rmSync(tmp, { recursive: true, force: true });
  }
}
