#!/usr/bin/env node
/**
 * Archive census gate (#8290, SupraOne census layer).
 *
 * Derived census of the archive/ tree — never a hand-maintained list:
 * entries, canonical `superseded-by: <path>` markers, successor exists,
 * successor-less (unmarked or named successor missing), deprecated
 * successors, duplicate content groups, archive copy identical to a
 * live file (archive=live).
 *
 * Resolution classification (owner 2026-12-27): every entry that
 * still owes a successor proof (successor-less, deprecated
 * successor, or double-archive) is classified by the one derived
 * census into exactly one resolution class with its owning bucket
 * and any mechanically derived candidate successor — no hand list:
 * delete-duplicate (archive/archive/**), fix-marker (marker names
 * a missing/deprecated successor), mark-successor (live file at
 * the path-mirrored home), verify-candidate (one live same-name
 * file elsewhere), ambiguous-candidate (several), restore-or-retire
 * (code with no candidate: functionality may be lost, owning
 * capability restores through its definition or proves obsolete),
 * document-disposition / config-disposition (no candidate).
 * A candidate is evidence to verify, never proof: the marker is
 * added only after equivalence and zero-caller proof (SupraOne).
 *
 * Ratchet: successorLess / unmarked / missingSuccessor /
 * deprecatedSuccessor / duplicateExtra / archiveEqualsLive /
 * doubleArchive (archive/archive/** copies, owner 2026-12-27) may only
 * fall against config/archive-census-baseline.json. Any increase fails
 * with an exact coded line; a decrease passes and names the baseline
 * regeneration owed in the same PR. Missing baseline fails closed.
 *
 * Usage: node scripts/ci/archive-census.mjs [--root <dir>]
 *        [--baseline <file>] [--write-baseline] [--json]
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MARKER = /superseded-by"?\s*[:=]\s*"?([^\s"'`)\],;]+)/;
// A successor is deprecated only when it declares itself so with the
// canonical marker; prose mentioning superseded-by (canonical live
// homes describing their archived copy) is not a deprecation.
const DEPRECATED_DECLARATION = /@deprecated[^\n]*superseded-by\s*[:=]/;
const RATCHET = [
  "successorLess",
  "unmarked",
  "missingSuccessor",
  "deprecatedSuccessor",
  "duplicateExtra",
  "archiveEqualsLive",
  "doubleArchive",
  "duplicateHome",
  "nonResident",
  "manualTest",
];

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.isFile() ? [p] : [];
  });
}

function hash(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

const CODE_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".css", ".html"]);
const DOC_EXT = new Set([".md", ".txt"]);

function liveIndex(root) {
  const byBasename = new Map();
  const walkLive = (dir) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === ".git" || e.name === "node_modules" || e.name === "archive") continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) walkLive(p);
      else if (e.isFile()) {
        const rel = relative(root, p).split("\\").join("/");
        byBasename.set(e.name, [...(byBasename.get(e.name) ?? []), rel]);
      }
    }
  };
  walkLive(root);
  return byBasename;
}

function ownerBucket(rel) {
  const parts = rel.split("/").slice(1);
  const supra = parts.indexOf("supra");
  if (supra >= 0 && parts[supra + 1]) return parts[supra + 1];
  if (parts.length < 2) return "(root)";
  return parts[1].includes(".") ? parts[0] : parts.slice(0, 2).join("/");
}

const liveSuccessorCache = new Map();
function isLiveSuccessor(root, rel) {
  const key = `${root}\0${rel}`;
  if (liveSuccessorCache.has(key)) return liveSuccessorCache.get(key);
  const result = computeLiveSuccessor(root, rel);
  liveSuccessorCache.set(key, result);
  return result;
}
function computeLiveSuccessor(root, rel) {
  if (!rel || rel.startsWith("archive/") || rel.includes(".deprecated.")) return false;
  const p = join(root, rel);
  if (!existsSync(p) || !statSync(p).isFile()) return false;
  const head = readFileSync(p).subarray(0, 4096).toString("utf8");
  return !DEPRECATED_DECLARATION.test(head);
}

export function classifyResolution(root, entries, byBasename) {
  const resolution = [];
  for (const e of entries) {
    const needs =
      !e.successor ||
      !e.successorExists ||
      e.successorDeprecated ||
      e.rel.startsWith("archive/archive/");
    if (!needs) continue;
    const mirrored = e.rel.replace(/^archive\//, "").replace(/\.deprecated(\.[^.]+)$/, "$1");
    const mirroredCandidate = isLiveSuccessor(root, mirrored) ? mirrored : null;
    const name = basename(e.rel).replace(/\.deprecated(\.[^.]+)$/, "$1");
    const sameName = (byBasename.get(name) ?? []).filter((c) => isLiveSuccessor(root, c));
    const candidate = mirroredCandidate ?? (sameName.length === 1 ? sameName[0] : null);
    let cls;
    let reason;
    if (e.rel.startsWith("archive/archive/")) {
      cls = "delete-duplicate";
      reason = "double-archive copy; single-archive home is the record";
    } else if (e.successor && !e.successorExists) {
      cls = "fix-marker";
      reason = `marker names missing successor ${e.successor}`;
    } else if (e.successorDeprecated) {
      cls = "fix-marker";
      reason = `marker names deprecated successor ${e.successor}`;
    } else if (mirroredCandidate) {
      cls = "mark-successor";
      reason = "live file at path-mirrored home; verify equivalence, then mark";
    } else if (sameName.length === 1) {
      cls = "verify-candidate";
      reason = "one live same-name file; verify equivalence, then mark or restore";
    } else if (sameName.length > 1) {
      cls = "ambiguous-candidate";
      reason = `${sameName.length} live same-name files; owning lane names the successor or restores`;
    } else {
      const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
      if (CODE_EXT.has(ext)) {
        cls = "restore-or-retire";
        reason = "code with no candidate successor; functionality may be lost";
      } else if (DOC_EXT.has(ext)) {
        cls = "document-disposition";
        reason = "document with no candidate successor; point at owning doc or record retirement";
      } else {
        cls = "config-disposition";
        reason =
          "config/data with no candidate successor; name consuming successor or record retirement";
      }
    }
    resolution.push({
      path: e.rel,
      class: cls,
      owner: ownerBucket(e.rel),
      candidate,
      candidates: cls === "ambiguous-candidate" ? sameName.slice(0, 10) : undefined,
      reason,
    });
  }
  const byClass = {};
  const byOwner = {};
  for (const r of resolution) {
    byClass[r.class] = (byClass[r.class] ?? 0) + 1;
    byOwner[r.owner] = (byOwner[r.owner] ?? 0) + 1;
  }
  return { total: resolution.length, byClass, byOwner, entries: resolution };
}

export function census(root) {
  const archiveDir = join(root, "archive");
  const files = walk(archiveDir).sort();
  const byHash = new Map();
  const entries = [];
  for (const file of files) {
    const rel = relative(root, file).split("\\").join("/");
    const buf = readFileSync(file);
    const digest = hash(buf);
    if (buf.length > 0) byHash.set(digest, [...(byHash.get(digest) ?? []), rel]);
    const text = buf.subarray(0, 262144).toString("utf8");
    const m = text.match(MARKER);
    const successor = m ? m[1].replace(/[.:]+$/, "") : null;
    const successorPath = successor ? join(root, successor) : null;
    const successorExists =
      !!successorPath && existsSync(successorPath) && statSync(successorPath).isFile();
    let successorDeprecated = false;
    if (successor && successorExists) {
      if (successor.startsWith("archive/") || successor.includes(".deprecated.")) {
        successorDeprecated = true;
      } else {
        const head = readFileSync(join(root, successor)).subarray(0, 4096).toString("utf8");
        successorDeprecated = DEPRECATED_DECLARATION.test(head);
      }
    }
    const liveRel = rel.replace(/^archive\//, "");
    const livePath = join(root, liveRel);
    const archiveEqualsLive =
      existsSync(livePath) &&
      statSync(livePath).isFile() &&
      hash(readFileSync(livePath)) === digest;
    const hasEvidenceRecord = /approver/i.test(text) && /observation/i.test(text);
    entries.push({
      rel,
      successor,
      successorExists,
      successorDeprecated,
      archiveEqualsLive,
      hasEvidenceRecord,
    });
  }
  const duplicateGroups = [...byHash.values()].filter((g) => g.length > 1);
  const resolution = classifyResolution(root, entries, liveIndex(root));
  const count = (fn) => entries.filter(fn).length;
  const unmarked = count((e) => !e.successor);
  const missingSuccessor = count((e) => e.successor && !e.successorExists);
  return {
    entries: entries.length,
    marked: count((e) => e.successor),
    unmarked,
    missingSuccessor,
    successorLess: unmarked + missingSuccessor,
    deprecatedSuccessor: count((e) => e.successorDeprecated),
    duplicateGroups: duplicateGroups.length,
    duplicateExtra: duplicateGroups.reduce((n, g) => n + g.length - 1, 0),
    archiveEqualsLive: count((e) => e.archiveEqualsLive),
    doubleArchive: count((e) => e.rel.startsWith("archive/archive/")),
    resolution: {
      total: resolution.total,
      byClass: resolution.byClass,
      byOwner: resolution.byOwner,
    },
    detail: {
      resolution: resolution.entries,
      unmarked: entries.filter((e) => !e.successor).map((e) => e.rel),
      missingSuccessor: entries
        .filter((e) => e.successor && !e.successorExists)
        .map((e) => `${e.rel} -> ${e.successor}`),
      deprecatedSuccessor: entries
        .filter((e) => e.successorDeprecated)
        .map((e) => `${e.rel} -> ${e.successor}`),
      duplicateGroups,
      archiveEqualsLive: entries.filter((e) => e.archiveEqualsLive).map((e) => e.rel),
      markedEntries: entries.filter((e) => e.successor).map((e) => `${e.rel} -> ${e.successor}`),
      evidenceRecordGaps: entries
        .filter((e) => e.successor && !e.hasEvidenceRecord)
        .map((e) => e.rel),
    },
  };
}

/** Conformance census (#8116/#8163): hand doors, duplicate homes,
 * non-resident code, manual tests — same generated baseline, same
 * ratchet, parameters externalized in config/ci/conformance-census.json. */
export function conformanceCensus(root) {
  const cfg = JSON.parse(readFileSync(join(root, "config/ci/conformance-census.json"), "utf8"));
  const code = walk(join(root, cfg.srcRoot)).filter(
    (f) => cfg.codeExtensions.some((e) => f.endsWith(e)) && !f.includes(cfg.deprecatedMarker),
  );
  const rel = (f) => relative(root, f).split("\\").join("/");
  const generated = (f) =>
    readFileSync(f).subarray(0, 4096).toString("utf8").includes(cfg.generatedHeader) ||
    f.split("/").pop().includes(cfg.generatedTestMarker);
  const byHash = new Map();
  for (const f of code) {
    const buf = readFileSync(f);
    if (buf.length >= cfg.duplicateMinBytes)
      byHash.set(hash(buf), [...(byHash.get(hash(buf)) ?? []), rel(f)]);
  }
  const duplicateGroups = [...byHash.values()].filter((g) => g.length > 1);
  const tests = walk(join(root, cfg.testsRoot)).filter((f) =>
    f.split("/").pop().includes(cfg.testMarker),
  );
  return {
    duplicateHome: duplicateGroups.reduce((n, g) => n + g.length - 1, 0),
    nonResident: code.filter((f) => !cfg.residentPrefixes.some((p) => rel(f).startsWith(p))).length,
    manualTest: tests.filter(
      (f) =>
        !f.split("/").pop().includes(cfg.generatedTestMarker) &&
        !rel(f).includes("/generated/") &&
        !rel(f).startsWith("tests/supra/supraivv/playwright/"),
    ).length,
    duplicateHomeGroups: duplicateGroups,
  };
}

export function compare(current, baseline) {
  const failures = [];
  const shrunk = [];
  for (const metric of RATCHET) {
    if (typeof baseline?.[metric] !== "number") {
      failures.push(`ARCHIVE_CENSUS_FAIL baseline-missing-metric ${metric}`);
    } else if (current[metric] > baseline[metric]) {
      failures.push(
        `ARCHIVE_CENSUS_FAIL ${metric} baseline=${baseline[metric]} current=${current[metric]}`,
      );
    } else if (current[metric] < baseline[metric]) {
      shrunk.push(`${metric} ${baseline[metric]}->${current[metric]}`);
    }
  }
  return { failures, shrunk };
}

function main(argv) {
  const arg = (name, fallback) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : fallback;
  };
  const root = resolve(arg("--root", process.cwd()));
  const baselinePath = resolve(root, arg("--baseline", "config/archive-census-baseline.json"));
  // Gate-computed delta (owner 2027-01-01): census is computed from
  // source at the base ref and at head; no hand-edited baseline file
  // in the PR diff and no body claim is required or trusted. In CI
  // BASE_REF is the PR base sha, and in the merge group it is the
  // merge-group base sha, so queued PRs are re-judged serially
  // against current main and the same shrink cannot count twice.
  const baseRef = arg("--base-ref", process.env.BASE_REF || "");
  if (baseRef && !argv.includes("--write-baseline")) {
    const tmp = mkdtempSync(join(tmpdir(), "census-base-"));
    try {
      execFileSync("sh", ["-c", `git -C "$1" archive "$2" | tar -x -C "$3"`, "sh", root, baseRef, tmp], { stdio: "pipe" });
      const baseCounts = { ...census(tmp), ...conformanceCensus(tmp) };
      const headCounts = { ...census(root), ...conformanceCensus(root) };
      const { failures, shrunk } = compare(headCounts, baseCounts);
      console.log(`ARCHIVE_CENSUS_DELTA gate-computed base=${baseRef} ` +
        RATCHET.map((k) => `${k} ${baseCounts[k]}->${headCounts[k]}`).join(", "));
      for (const f of failures) console.error(f);
      if (failures.length > 0) return 1;
      if (shrunk.length > 0) console.log(`ARCHIVE_CENSUS_SHRUNK ${shrunk.join(", ")}`);
      console.log("ARCHIVE_CENSUS_PASS");
      return 0;
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  }
  const current = { ...census(root), ...conformanceCensus(root) };
  const { detail, ...counts } = current;
  console.log(
    `ARCHIVE_CENSUS entries=${counts.entries} marked=${counts.marked} ` +
      `unmarked=${counts.unmarked} missingSuccessor=${counts.missingSuccessor} ` +
      `successorLess=${counts.successorLess} deprecatedSuccessor=${counts.deprecatedSuccessor} ` +
      `duplicateGroups=${counts.duplicateGroups} duplicateExtra=${counts.duplicateExtra} ` +
      `archiveEqualsLive=${counts.archiveEqualsLive} doubleArchive=${counts.doubleArchive} duplicateHome=${counts.duplicateHome} nonResident=${counts.nonResident} manualTest=${counts.manualTest}`,
  );
  console.log(
    `ARCHIVE_RESOLUTION total=${current.resolution.total} ` +
      Object.entries(current.resolution.byClass)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join(" "),
  );
  if (argv.includes("--json")) console.log(JSON.stringify(current, null, 2));
  if (argv.includes("--write-baseline")) {
    writeFileSync(
      baselinePath,
      JSON.stringify(
        {
          _comment:
            "Generated by scripts/ci/archive-census.mjs --write-baseline (#8290). Ratchet: counts may only fall; regenerate in the same PR that shrinks them.",
          ...Object.fromEntries(RATCHET.map((k) => [k, counts[k]])),
        },
        null,
        2,
      ) + "\n",
    );
    console.log(`ARCHIVE_CENSUS_BASELINE_WRITTEN ${relative(root, baselinePath)}`);
    return 0;
  }
  if (!existsSync(baselinePath)) {
    console.error(
      `ARCHIVE_CENSUS_FAIL baseline-missing ${relative(root, baselinePath)} — run --write-baseline`,
    );
    return 1;
  }
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  const { failures, shrunk } = compare(counts, baseline);
  for (const f of failures) console.error(f);
  if (failures.length > 0) {
    console.error(
      "archive census ratchet: successor-less/unmarked/duplicate/archive=live counts never increase — name an existing successor with the canonical superseded-by marker, or restore/consolidate (#8290)",
    );
    return 1;
  }
  if (shrunk.length > 0)
    console.log(
      `ARCHIVE_CENSUS_SHRUNK ${shrunk.join(", ")} — baseline file is no longer hand-maintained; delta is gate-computed vs base ref`,
    );
  console.log("ARCHIVE_CENSUS_PASS");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
