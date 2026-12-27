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
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MARKER = /superseded-by"?\s*[:=]\s*"?([^\s"'`)\],;]+)/;
const RATCHET = [
  "successorLess",
  "unmarked",
  "missingSuccessor",
  "deprecatedSuccessor",
  "duplicateExtra",
  "archiveEqualsLive",
  "doubleArchive",
  "handDoor",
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

export function census(root) {
  const archiveDir = join(root, "archive");
  const files = walk(archiveDir).sort();
  const byHash = new Map();
  const entries = [];
  for (const file of files) {
    const rel = relative(root, file).split("\\").join("/");
    const buf = readFileSync(file);
    const digest = hash(buf);
    if (buf.length > 0)
      byHash.set(digest, [...(byHash.get(digest) ?? []), rel]);
    const text = buf.subarray(0, 262144).toString("utf8");
    const m = text.match(MARKER);
    const successor = m ? m[1].replace(/[.:]+$/, "") : null;
    const successorPath = successor ? join(root, successor) : null;
    const successorExists =
      !!successorPath &&
      existsSync(successorPath) &&
      statSync(successorPath).isFile();
    let successorDeprecated = false;
    if (successor && successorExists) {
      if (
        successor.startsWith("archive/") ||
        successor.includes(".deprecated.")
      ) {
        successorDeprecated = true;
      } else {
        const head = readFileSync(join(root, successor))
          .subarray(0, 4096)
          .toString("utf8");
        successorDeprecated = /@deprecated|superseded-by/.test(head);
      }
    }
    const liveRel = rel.replace(/^archive\//, "");
    const livePath = join(root, liveRel);
    const archiveEqualsLive =
      existsSync(livePath) &&
      statSync(livePath).isFile() &&
      hash(readFileSync(livePath)) === digest;
    const hasEvidenceRecord =
      /approver/i.test(text) && /observation/i.test(text);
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
    detail: {
      unmarked: entries.filter((e) => !e.successor).map((e) => e.rel),
      missingSuccessor: entries
        .filter((e) => e.successor && !e.successorExists)
        .map((e) => `${e.rel} -> ${e.successor}`),
      deprecatedSuccessor: entries
        .filter((e) => e.successorDeprecated)
        .map((e) => `${e.rel} -> ${e.successor}`),
      duplicateGroups,
      archiveEqualsLive: entries
        .filter((e) => e.archiveEqualsLive)
        .map((e) => e.rel),
      markedEntries: entries
        .filter((e) => e.successor)
        .map((e) => `${e.rel} -> ${e.successor}`),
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
  const cfg = JSON.parse(
    readFileSync(join(root, "config/ci/conformance-census.json"), "utf8"),
  );
  const code = walk(join(root, cfg.srcRoot)).filter(
    (f) =>
      cfg.codeExtensions.some((e) => f.endsWith(e)) &&
      !f.includes(cfg.deprecatedMarker),
  );
  const rel = (f) => relative(root, f).split("\\").join("/");
  const generated = (f) =>
    readFileSync(f)
      .subarray(0, 4096)
      .toString("utf8")
      .includes(cfg.generatedHeader) ||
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
    handDoor: code.filter(
      (f) => rel(f).includes(cfg.handDoorSegment) && !generated(f),
    ).length,
    duplicateHome: duplicateGroups.reduce((n, g) => n + g.length - 1, 0),
    nonResident: code.filter(
      (f) => !cfg.residentPrefixes.some((p) => rel(f).startsWith(p)),
    ).length,
    manualTest: tests.filter(
      (f) =>
        !f.split("/").pop().includes(cfg.generatedTestMarker) &&
        !rel(f).includes("/generated/"),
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
  const baselinePath = resolve(
    root,
    arg("--baseline", "config/archive-census-baseline.json"),
  );
  const current = { ...census(root), ...conformanceCensus(root) };
  const { detail, ...counts } = current;
  console.log(
    `ARCHIVE_CENSUS entries=${counts.entries} marked=${counts.marked} ` +
      `unmarked=${counts.unmarked} missingSuccessor=${counts.missingSuccessor} ` +
      `successorLess=${counts.successorLess} deprecatedSuccessor=${counts.deprecatedSuccessor} ` +
      `duplicateGroups=${counts.duplicateGroups} duplicateExtra=${counts.duplicateExtra} ` +
      `archiveEqualsLive=${counts.archiveEqualsLive} doubleArchive=${counts.doubleArchive} handDoor=${counts.handDoor} duplicateHome=${counts.duplicateHome} nonResident=${counts.nonResident} manualTest=${counts.manualTest}`,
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
    console.log(
      `ARCHIVE_CENSUS_BASELINE_WRITTEN ${relative(root, baselinePath)}`,
    );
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
      `ARCHIVE_CENSUS_SHRUNK ${shrunk.join(", ")} — regenerate baseline in this PR: node scripts/ci/archive-census.mjs --write-baseline`,
    );
  console.log("ARCHIVE_CENSUS_PASS");
  return 0;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(main(process.argv.slice(2)));
}
