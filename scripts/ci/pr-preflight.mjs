#!/usr/bin/env node
/**
 * PR preflight producer (#8823 mechanism slice).
 *
 * Anticipates Policy Gate (scripts/ci/policy_gate.py) constraints LOCALLY,
 * before push, and outputs an exact fix plan instead of one failure per CI
 * round-trip. Born from the #8825 loop: body lines -> (r) pairing count ->
 * (i) rename-pairing (covering file rename-paired, not added) -> archive
 * copy -> (r) count again (archive rename is not a retired manual). Each
 * step was predictable from the diff; this producer predicts all of them
 * at once, fail-closed.
 *
 * It does not replace the gate: policy_gate.py stays authoritative in CI.
 * This is the producer half — run before push, fix everything it names,
 * then push once.
 *
 * Usage:
 *   node scripts/ci/pr-preflight.mjs --base origin/main --head HEAD \
 *     --body-file pr-body.md [--title "..."] [--labels lane:cpo-dhmp,auto-merge]
 *   node scripts/ci/pr-preflight.mjs --fixture fixture.json [--json]
 *
 * Fixture shape (also the analyze() input):
 *   { title, body, labels: [],
 *     entries: [{ status: "A|M|D|R100", path, oldPath?, baseContent?, headContent? }],
 *     pairedRenames: [[oldPath, newPath]],   // git --find-renames=20%
 *     census: { base: {total, families?}, head: {total, families?} },
 *     docSyncMap: { rules: [...], exemption? },
 *     deleteOnlyCommits: number,
 *     mergeTree: { ok, conflicts: [] },          // vs current base ref
 *     catalog: { touched, lost: [], baseCount, headCount, pin, pinTouched },
 *     migration: { touched, dups: [], lost: [], baseCount, headCount } }
 *
 * Merge-tree / outcome-catalog union / migration-registry checks ported
 * from the COO local pr-preflight.sh into this one repo home (owner split
 * 2026-12-26, complement CPO #8827): the queue merges head onto current
 * main, so a conflict, a lost outcome code, or a lost/duplicated
 * migration version is predicted here, before push, not discovered live.
 *
 * Exit 0 = predicted green. Exit 1 = predicted failures, each with a FIX
 * line naming the exact manual to retire into which added file, archive
 * copies needed, and body lines to add. Exit 2 = cannot evaluate
 * (fail-closed: unknown is never green).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Definitions copied semantically from policy_gate.py (the authority):
// _is_test_file, _is_generated_test, _is_flat_manual_test, grammar.
export const isTestFile = (p) =>
  p.startsWith("tests/") && /\.(test|spec)\.(ts|tsx|js|jsx)$/.test(p);
export const isGeneratedTest = (p) =>
  isTestFile(p) && (p.split("/").pop().includes("generated") || p.includes("/generated/"));
const isFlatManualTest = (p) => isTestFile(p) && !p.startsWith("tests/supra/");
const MIRRORED_GRAMMAR =
  /^tests\/supra\/[^/]+\/(component|component-integration|system|system-integration|acceptance|static)\/[^/]+\.[a-z][a-z-]*\.(small|medium|large)\.(i1|i2|i3)\.test\.(ts|tsx)$/;

export function testNames(content) {
  if (!content) return [];
  return [...content.matchAll(/\b(?:it|test|describe)\s*\(\s*["'`]([^"'`]+)["'`]/g)].map((m) =>
    m[1].trim(),
  );
}

/** Multiset subset: every old title verbatim, distinct counterpart each. */
export function exactCovers(oldNames, newNames) {
  const remaining = [...newNames];
  for (const old of oldNames) {
    const i = remaining.indexOf(old);
    if (i === -1) return false;
    remaining.splice(i, 1);
  }
  return oldNames.length > 0;
}

/** Dice bigram ratio — local approximation of the gate's SequenceMatcher. */
export function similarity(a, b) {
  if (a === b) return 1;
  const grams = (s) => {
    const g = new Map();
    for (let i = 0; i < s.length - 1; i++)
      g.set(s.slice(i, i + 2), (g.get(s.slice(i, i + 2)) ?? 0) + 1);
    return g;
  };
  const ga = grams(a);
  const gb = grams(b);
  let hit = 0;
  for (const [k, v] of ga) hit += Math.min(v, gb.get(k) ?? 0);
  return (2 * hit) / Math.max(1, a.length - 1 + (b.length - 1));
}

/** Distinct bipartite assignment, fuzzy edge at ratio >= 0.55 (gate rule). */
export function fuzzyCovers(oldNames, newNames) {
  if (!oldNames.length) return false;
  const matchToOld = new Array(newNames.length).fill(-1);
  const augment = (i, seen) => {
    for (let j = 0; j < newNames.length; j++) {
      if (seen[j] || similarity(oldNames[i], newNames[j]) < 0.55) continue;
      seen[j] = true;
      if (matchToOld[j] === -1 || augment(matchToOld[j], seen)) {
        matchToOld[j] = i;
        return true;
      }
    }
    return false;
  };
  return oldNames.every((_, i) => augment(i, new Array(newNames.length).fill(false)));
}

export function archiveCandidates(deleted) {
  const dot = deleted.lastIndexOf(".");
  const stem = dot > 0 ? deleted.slice(0, dot) : deleted;
  const ext = dot > 0 ? deleted.slice(dot + 1) : "";
  const candidates = [
    `archive/${deleted}`,
    ext ? `archive/${stem}.deprecated.${ext}` : `archive/${deleted}.deprecated`,
    ext ? `${stem}.deprecated.${ext}` : `${deleted}.deprecated`,
  ];
  // Double-archive allowance (policy_gate.py #8959): deleting
  // archive/archive/X where the single-archive home archive/X already
  // exists on head removes a duplicate copy, not content.
  if (deleted.startsWith("archive/archive/")) candidates.push(deleted.slice("archive/".length));
  return candidates;
}

/** Outcome-catalog union: no code present on base may be lost on head. */
export function catalogUnionCheck(baseKeys, headKeys) {
  const head = new Set(headKeys);
  return {
    baseCount: baseKeys.length,
    headCount: headKeys.length,
    lost: [...new Set(baseKeys.filter((k) => !head.has(k)))].sort(),
  };
}

/** Migration versions from the ALL_MIGRATIONS registry array only. */
export function migrationVersions(content) {
  if (!content) return [];
  const m = content.match(/export const ALL_MIGRATIONS[^[]*\[(.*?)\];/s);
  if (!m) return [];
  return [...m[1].matchAll(/MIGRATION_(\d{4})_/g)].map((x) => x[1]);
}

/** Migration registry: no duplicates on head, no base version lost. */
export function migrationRegistryCheck(baseVersions, headVersions) {
  const head = new Set(headVersions);
  return {
    baseCount: baseVersions.length,
    headCount: headVersions.length,
    dups: [...new Set(headVersions.filter((v, i) => headVersions.indexOf(v) !== i))].sort(),
    lost: [...new Set(baseVersions.filter((v) => !head.has(v)))].sort(),
  };
}

function archivePairs(deleted, oldContent, headContentByPath) {
  if (oldContent == null) return null;
  // Double-archive duplicate: paired by path regardless of version
  // drift between the two archived copies (policy_gate.py #8959).
  if (deleted.startsWith("archive/archive/")) {
    const home = deleted.slice("archive/".length);
    if (headContentByPath.has(home)) return home;
  }
  for (const candidate of archiveCandidates(deleted)) {
    const content = headContentByPath.get(candidate);
    if (content == null) continue;
    if (content === oldContent) return candidate;
    if (!content.endsWith(oldContent)) continue;
    const prefix = content.slice(0, content.length - oldContent.length);
    if (!prefix.includes("deprecated-marker")) continue;
    const stripped = prefix
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*(\/\/|#|<!--|-->).*$/gm, "");
    if (stripped.trim() === "") return candidate;
  }
  return null;
}

const BODY_LINES = [
  [
    "a",
    /(\b(fixes|closes|resolves)\s+#\d+|(OpenAIMP|Qunsultant)\/cfagent#\d+)/i,
    "linked issue: add 'Part of Qunsultant/cfagent#N' (or Fixes #N) to the body",
  ],
  [
    "h",
    /process documentation impact\s*:/i,
    "add 'Process documentation impact: <docs updated same PR | none — reason>'",
  ],
  ["k", /out of scope\s*:/i, "add 'Out of scope: <named | None>'"],
  ["l", /reuse class\s*:\s*(reuse|enhancement|new)\b/i, "add 'Reuse class: reuse|enhancement|new'"],
  ["l", /dependencies\s*:/i, "add 'Dependencies: <named | None>'"],
  [
    "m3",
    /ADD\.md conformance\s*:/i,
    "add 'ADD.md conformance: <standard(s) touched + enforcement mechanism>'",
  ],
  ["c", /#[A-Za-z][A-Za-z0-9]*-[A-Za-z0-9]+/, "add agent hashtag '#<agent>-<id>'"],
];

export function analyze(input) {
  const failures = [];
  const fixes = [];
  const fail = (check, message, fix) => {
    failures.push({ check, message });
    if (fix) fixes.push(fix);
  };
  const body = input.body ?? "";
  const labels = input.labels ?? [];
  const entries = input.entries ?? [];
  const touched = entries.map((e) => e.path);
  const added = entries.filter((e) => ["A", "C", "T"].includes(e.status[0])).map((e) => e.path);
  const deleted = entries.filter((e) => e.status[0] === "D").map((e) => e.path);
  const renamed = entries.filter((e) => e.status[0] === "R").map((e) => [e.oldPath, e.path]);
  const paired = new Set((input.pairedRenames ?? renamed).map(([o, n]) => `${o}\0${n}`));
  const headContent = new Map(
    entries.filter((e) => e.headContent != null).map((e) => [e.path, e.headContent]),
  );
  const baseContent = new Map(
    entries.filter((e) => e.baseContent != null).map((e) => [e.oldPath ?? e.path, e.baseContent]),
  );
  const isPureDocs =
    touched.length > 0 &&
    touched.every(
      (f) =>
        (f.startsWith("docs/") || f.endsWith(".md")) &&
        !f.startsWith("changelog.d/") &&
        !f.startsWith("src/") &&
        !f.startsWith("tests/") &&
        !f.startsWith("scripts/"),
    );

  // ---- body lines (a)(b)(c)(h)(k)(l)(m3)(q) ----
  if (!isPureDocs) {
    for (const [check, re, fix] of BODY_LINES) {
      if (!re.test(body)) fail(check, `PR body missing required line (${check})`, `body: ${fix}`);
    }
    if (
      !labels.some((l) => l.startsWith("lane:")) &&
      !/lane:[a-zA-Z0-9_-]+/.test(body) &&
      !/#[A-Za-z][A-Za-z0-9]*-[A-Za-z0-9]+/.test(body)
    ) {
      fail("b", "no lane:* label and no agent hashtag", "labels: add lane:<lane> (and auto-merge)");
    }
    const gen = body.match(
      /^[^\S\n]*(?:[-*]\s*)?(?:\[[ x]\]\s*)?generation\s*:\s*(generated|behavior|not-applicable)\b(.*)$/im,
    );
    if (!gen) {
      fail(
        "q",
        "no 'Generation:' line",
        "body: add 'Generation: generated <generated test path> retired equivalent manual test <path> deleted same PR, no new manual pin/census'",
      );
    } else {
      if (!gen[0].toLowerCase().includes("no new manual pin/census")) {
        fail(
          "q",
          "Generation line lacks 'no new manual pin/census'",
          "body: append ', no new manual pin/census' to the Generation line",
        );
      }
      if (
        gen[1].toLowerCase() === "generated" &&
        !/tests\/[^\s]*generated[^\s]*|scripts\/generate\/|npm run gen|gen:check/.test(gen[2] ?? "")
      ) {
        fail(
          "q",
          "Generation: generated names no evidence",
          "body: name the generated test path in the Generation line",
        );
      }
    }
    const dec = body.match(/decision documentation\s*:\s*(.+)$/im);
    if (!dec) {
      fail(
        "q",
        "no 'Decision documentation:' line",
        "body: add 'Decision documentation: docs/<doc updated in this diff>.md'",
      );
    } else if (!/^none\b/i.test(dec[1].trim())) {
      const named = dec[1].match(/docs\/[\w./-]+\.md|AGENTS\.md/g) ?? [];
      if (!named.length || !named.some((p) => touched.includes(p))) {
        fail(
          "q",
          `Decision documentation names ${named[0] ?? "no doc"}, not in diff`,
          `docs: update ${named[0] ?? "the named doc"} in this PR or declare 'none — <reason>'`,
        );
      }
    }
    if (
      !entries.some((e) => e.path.startsWith("changelog.d/") && e.status[0] === "A") &&
      !touched.includes("CHANGELOG.md")
    ) {
      fail("d", "no changelog.d fragment added", "add changelog.d/<issue>-<slug>.md fragment");
    }
  }

  // ---- (r) structure + generation pairing ----
  for (const p of added) {
    if (isFlatManualTest(p) || p.startsWith("tests/generated/")) {
      fail(
        "r",
        `new flat manual test ${p}`,
        `move ${p} to tests/supra/<capability>/<level>/<subject>.generated.contract.small.i2.test.ts`,
      );
    }
    if (isTestFile(p) && p.startsWith("tests/supra/") && !MIRRORED_GRAMMAR.test(p)) {
      fail(
        "r",
        `unclassified mirrored test ${p}`,
        `rename ${p} to QA grammar <subject>.<type>.<size>.<integrity>.test.ts`,
      );
    }
    if (/^scripts\/[^/]+$/.test(p) || /^tests\/[^/]+$/.test(p)) {
      fail("t", `new root file ${p}`, `move ${p} into its category subfolder`);
    }
    if (p.startsWith("archive/") && /\.tsx?$/.test(p) && !/\.deprecated\.tsx?$/.test(p)) {
      fail(
        "i",
        `archived code without .deprecated: ${p}`,
        `rename ${p} to ${p.replace(/(\.tsx?)$/, ".deprecated$1")}`,
      );
    }
  }
  const generatedAdded = [
    ...added.filter(isGeneratedTest),
    ...renamed.map(([, n]) => n).filter(isGeneratedTest),
  ];
  const genLine = body.match(/generation\s*:\s*(generated|behavior|not-applicable)\b(.*)$/im);
  const namedRetired = new Set(
    [...(genLine?.[2] ?? "").matchAll(/tests\/[\w./-]+\.(?:test|spec)\.(?:tsx|ts|jsx|js)/g)].map(
      (m) => m[0],
    ),
  );
  const actualRetired = new Set([
    ...deleted.filter((p) => isTestFile(p) && !isGeneratedTest(p)),
    ...renamed
      .filter(([o, n]) => isTestFile(o) && !isGeneratedTest(o) && isGeneratedTest(n))
      .map(([o]) => o),
  ]);
  const pairedCount = [...namedRetired].filter((p) => actualRetired.has(p)).length;
  const trulyAddedTests = added.filter(isTestFile);
  if (generatedAdded.length && pairedCount < generatedAdded.length) {
    const short = generatedAdded.length - pairedCount;
    fail(
      "r",
      `generated families ${generatedAdded.length} > named+actual retired manuals ${pairedCount} (short ${short}); ` +
        `named=[${[...namedRetired].join(", ")}] actual=[${[...actualRetired].join(", ")}]`,
      `retire ${short} more flat manual test(s): append each manual's assertions into a TRULY-ADDED test file ` +
        `(${trulyAddedTests.join(", ") || "none yet — create one generated family"}), delete the manual same PR, ` +
        `and name it in the Generation line. WARNING: an archive/ identical copy excuses (i) but does NOT count ` +
        `as actual retired for (r) — archive renames keep this count short (the #8825 loop)`,
    );
  }
  for (const p of namedRetired) {
    if (!isGeneratedTest(p) && !actualRetired.has(p)) {
      fail(
        "r",
        `Generation line names ${p} but it is not deleted/renamed-to-generated in this diff`,
        `delete ${p} same PR (assertions carried into its generated family) or remove it from the Generation line`,
      );
    }
  }

  // ---- census shrink (r) ----
  const census = input.census;
  if (census?.base && census?.head) {
    if (census.head.total > census.base.total) {
      fail(
        "r",
        `manual census growth ${census.base.total}->${census.head.total}`,
        "retire manual tests until census strictly falls",
      );
    }
    const codeTouched = touched.some(
      (p) => (p.startsWith("src/") || p.startsWith("scripts/")) && !p.endsWith(".md"),
    );
    if (
      (codeTouched || generatedAdded.length) &&
      census.base.total > 0 &&
      census.head.total >= census.base.total
    ) {
      fail(
        "r",
        `manual census does not decrease ${census.base.total}->${census.head.total}`,
        "retire at least one equivalent manual test same PR (rename to mirrored manual is not retirement)",
      );
    }
    for (const fam of new Set([
      ...Object.keys(census.base.families ?? {}),
      ...Object.keys(census.head.families ?? {}),
    ])) {
      if ((census.head.families?.[fam] ?? 0) > (census.base.families?.[fam] ?? 0)) {
        fail("r", `manual census growth in family ${fam}`, `retire a ${fam} manual same PR`);
      }
    }
  }

  // ---- (i) deletion / rename-pairing simulation ----
  for (const del of deleted) {
    const old = baseContent.get(del);
    if (archiveCandidates(del).some((c) => added.includes(c))) continue;
    if (archivePairs(del, old, headContent)) continue;
    if (old != null && [...headContent.values()].includes(old)) continue; // identical blob lives on
    if (archiveCandidates(del).some((c) => headContent.has(c))) continue; // already archived
    if (!isTestFile(del)) {
      const successor = renamed.find(([o]) => o === del)?.[1];
      if (successor && paired.has(`${del}\0${successor}`)) continue;
      fail(
        "i",
        `deletes non-test file ${del} without archive/live successor`,
        `archive ${del} path-mirrored as ${archiveCandidates(del)[1]} (identical content + deprecated-marker header), ` +
          `or deprecate in place; note archive copy does not satisfy (r) pairing`,
      );
      continue;
    }
    const oldNames = testNames(old);
    if (!oldNames.length) {
      fail(
        "i",
        `deletes test ${del} with no extractable titles — rename allowance unavailable`,
        `archive ${del} as ${archiveCandidates(del)[1]} identical + deprecated-marker header`,
      );
      continue;
    }
    // Gate only credits ADDED files; rename-paired files are invisible here.
    const coveringAdded = trulyAddedTests.filter((p) => {
      const names = testNames(headContent.get(p));
      return (
        (paired.has(`${del}\0${p}`) || exactCovers(oldNames, names)) && fuzzyCovers(oldNames, names)
      );
    });
    if (coveringAdded.length) continue;
    const coveringRenamed = renamed
      .map(([, n]) => n)
      .filter((p) => isTestFile(p) && fuzzyCovers(oldNames, testNames(headContent.get(p))));
    if (coveringRenamed.length) {
      fail(
        "i",
        `deletes ${del}: titles preserved only in rename-paired ${coveringRenamed.join(", ")} — ` +
          `gate credits ADDED files only, so (i) fails (the #8825 loop)`,
        `split ${del} assertions into its own TRULY-ADDED generated family ` +
          `(tests/supra/<capability>/component/<subject>.generated.contract.small.i2.test.ts), ` +
          `name ${del} retired in Generation line; that new family raises the (r) count by one, so retire ` +
          `one further manual into a truly-added file in the same PR — plan both now, not after CI`,
      );
    } else {
      const missing = oldNames.filter(
        (n) => !trulyAddedTests.some((p) => testNames(headContent.get(p)).includes(n)),
      );
      fail(
        "i",
        `deletes ${del}: no added test file preserves its titles`,
        `append ${del} assertions (titles verbatim, distinct) into a truly-added generated family ` +
          `(${trulyAddedTests.join(", ") || "create one"}) before deleting; missing titles: ${missing.slice(0, 5).join(" | ") || "fuzzy-distinct assignment fails"}`,
      );
    }
  }
  if ((input.deleteOnlyCommits ?? 0) > 5) {
    fail(
      "i",
      `${input.deleteOnlyCommits} single-file delete-only commits (>5 batched-rename guard)`,
      "batch moves into one rename commit; never per-file delete commits",
    );
  }

  // ---- (o) doc-sync ----
  const map = input.docSyncMap;
  if (map?.rules && !isPureDocs) {
    const exemption = map.exemption?.bodyPattern;
    if (!(exemption && new RegExp(exemption, "i").test(body))) {
      const touchedSet = new Set(touched);
      for (const rule of map.rules) {
        const pattern = rule.code ?? rule.pattern ?? rule.match;
        const docs = rule.docs ?? rule.documents ?? (rule.doc ? [rule.doc] : []);
        if (!pattern || !docs.length) continue;
        const re = new RegExp(
          "^" +
            pattern
              .split("{cap}")
              .map((part) =>
                part
                  .replace(/[.+^${}()|[\]\\]/g, "\\$&")
                  .replace(/\*\*/g, "\u0001")
                  .replace(/\*/g, "[^/]*")
                  .replace(/\u0001/g, ".*"),
              )
              .join("(?<cap>[^/]+)") +
            "$",
        );
        const caps = new Set();
        for (const p of touched) {
          const m = p.match(re);
          if (m) caps.add(m.groups?.cap ?? "");
        }
        for (const cap of caps) {
          for (const doc of docs) {
            const resolved = doc.replaceAll("{cap}", cap);
            if (!touchedSet.has(resolved)) {
              fail(
                "o",
                `doc-sync: code matching ${pattern} requires ${resolved} in same diff`,
                `update ${resolved} same PR and name it in 'Relevant documents:'`,
              );
            }
          }
        }
      }
      if (
        !/relevant documents\s*:/i.test(body) &&
        !/process documentation impact\s*:\s*none/i.test(body)
      ) {
        fail(
          "o",
          "no 'Relevant documents:' line",
          "body: add 'Relevant documents: <docs updated in diff>' (each must be in diff)",
        );
      } else {
        const rel = body.match(/relevant documents\s*:\s*(.+)$/im)?.[1] ?? "";
        for (const doc of rel.match(/docs\/[\w./-]+\.md/g) ?? []) {
          if (!touchedSet.has(doc)) {
            fail(
              "o",
              `Relevant documents names ${doc} not in diff`,
              `update ${doc} same PR or remove it from the line`,
            );
          }
        }
      }
    }
  }

  // ---- merge-tree vs current base (what the queue will actually do) ----
  if (input.mergeTree && !input.mergeTree.ok) {
    fail(
      "merge-tree",
      `merge-tree vs base conflicts: ${(input.mergeTree.conflicts ?? []).join(", ") || "unmergeable"}`,
      "rebase onto current main and resolve, or file an r2 from current main; push-files cannot fix a conflicted base",
    );
  }

  // ---- outcome-catalog union + pin (only if the slice touches it) ----
  const catalog = input.catalog;
  if (catalog?.touched) {
    if (catalog.lost?.length) {
      fail(
        "catalog-union",
        `outcome catalog loses ${catalog.lost.length} code(s) vs base: ${catalog.lost.join(", ")} (base=${catalog.baseCount} head=${catalog.headCount})`,
        "restore the lost outcome codes (union with current main) before filing",
      );
    }
    if (catalog.pinTouched && catalog.pin != null && catalog.pin !== catalog.headCount) {
      fail(
        "catalog-union",
        `catalog pin ${catalog.pin} != head count ${catalog.headCount}`,
        "bump the outcome-catalog pin to the head count before filing",
      );
    }
  }

  // ---- migration registry (only if the slice touches it) ----
  const migration = input.migration;
  if (migration?.touched && (migration.dups?.length || migration.lost?.length)) {
    fail(
      "migration-registry",
      `migration registry dups=[${(migration.dups ?? []).join(", ")}] lost=[${(migration.lost ?? []).join(", ")}] (base=${migration.baseCount} head=${migration.headCount})`,
      "renumber duplicate migrations and restore lost versions (union with current main) before filing",
    );
  }

  return {
    ok: failures.length === 0,
    failures,
    fixes,
    summary: {
      generatedAdded: generatedAdded.length,
      pairedRetired: pairedCount,
      added: added.length,
      deleted: deleted.length,
      renamed: renamed.length,
    },
  };
}

// ---- CLI: derive the fixture from git, exactly as the gate sees it ----
function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}
function show(ref, path, cwd) {
  try {
    return git(["show", `${ref}:${path}`], cwd);
  } catch {
    return null;
  }
}
function manualCensus(ref, cwd) {
  const files = git(["ls-tree", "-r", "--name-only", ref], cwd).split("\n").filter(Boolean);
  const manual = files.filter(
    (p) => isTestFile(p) && !isGeneratedTest(p) && !p.startsWith("archive/"),
  );
  const families = {};
  for (const p of manual) {
    const fam = p.startsWith("tests/supra/") ? p.split("/")[2] : "flat";
    families[fam] = (families[fam] ?? 0) + 1;
  }
  return { total: manual.length, families };
}
export function fixtureFromGit({ base, head, body, title, labels, cwd = process.cwd() }) {
  const mergeBase = git(["merge-base", base, head], cwd).trim();
  const status = git(["diff", "--name-status", "-M", `${mergeBase}...${head}`], cwd);
  const entries = status
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const parts = line.split("\t");
      const entry = parts[0].startsWith("R")
        ? { status: parts[0], oldPath: parts[1], path: parts[2] }
        : { status: parts[0], path: parts[1] };
      if (entry.status[0] === "D" || entry.oldPath)
        entry.baseContent = show(mergeBase, entry.oldPath ?? entry.path, cwd);
      if (entry.status[0] !== "D") entry.headContent = show(head, entry.path, cwd);
      return entry;
    });
  // Archive candidates already on head (already-archived allowance).
  for (const e of entries.filter((x) => x.status[0] === "D")) {
    for (const c of archiveCandidates(e.path)) {
      const content = show(head, c, cwd);
      if (content != null && !entries.some((x) => x.path === c)) {
        entries.push({ status: "M", path: c, headContent: content });
      }
    }
  }
  const pairedRenames = git(
    ["diff", "--name-status", "--find-renames=20%", `${mergeBase}...${head}`],
    cwd,
  )
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"))
    .filter((p) => p.length === 3 && p[0].startsWith("R"))
    .map((p) => [p[1], p[2]]);
  const commits = git(["rev-list", "--no-merges", `${mergeBase}..${head}`], cwd)
    .split("\n")
    .filter(Boolean);
  // Batched-rename guard counts only delete-only commits NOT paired with a
  // rename successor or identical archive copy (gate rule).
  const renamePairedOld = new Set(
    pairedRenames.filter(([, n]) => !n.startsWith("archive/")).map(([o]) => o),
  );
  let deleteOnlyCommits = 0;
  for (const c of commits) {
    const lines = git(["diff-tree", "--no-commit-id", "--name-status", "-r", c], cwd)
      .split("\n")
      .filter(Boolean);
    if (lines.length === 1 && lines[0].startsWith("D\t")) {
      const del = lines[0].split("\t")[1];
      const entry = entries.find((e) => e.path === del && e.status[0] === "D");
      const archivePaired =
        entry &&
        archivePairs(
          del,
          entry.baseContent,
          new Map(entries.filter((e) => e.headContent != null).map((e) => [e.path, e.headContent])),
        );
      // Path already absent at PR base (main deleted it too): the
      // branch delete commit removes nothing from the PR diff, so it
      // is not an unpaired batched-rename delete (#8947).
      const absentAtBase = show(base, del, cwd) == null;
      if (!renamePairedOld.has(del) && !archivePaired && !absentAtBase) deleteOnlyCommits++;
    }
  }
  let docSyncMap = null;
  try {
    docSyncMap = JSON.parse(show(base, "config/doc-sync-map.json", cwd) ?? "null");
  } catch {
    /* gate: invalid JSON fails there */
  }
  // Merge-tree vs the current base ref (not merge-base): exactly the
  // merge the queue performs. Exit 1 = conflicts, named in the output.
  let mergeTree = { ok: true, conflicts: [] };
  try {
    git(["merge-tree", "--write-tree", "--name-only", base, head], cwd);
  } catch (e) {
    const lines = String(e.stdout ?? "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    mergeTree = { ok: false, conflicts: lines.slice(1, 11) };
  }
  // Catalog/migration guards key on slice-touched (merge-base entries),
  // checks compare head vs current base — a stale base must not
  // false-fail untouched files, and a touched file must not lose
  // anything current main has.
  const touchedPaths = new Set(entries.map((e) => e.path));
  const catalogKeys = (ref) => {
    try {
      return Object.keys(
        JSON.parse(show(ref, "src/outcomes/outcomeCatalog.json", cwd) ?? "{}").outcomes ?? {},
      );
    } catch {
      return [];
    }
  };
  const catalogTouched = touchedPaths.has("src/outcomes/outcomeCatalog.json");
  const catalogPinTouched = touchedPaths.has("tests/outcome_catalog_2381.test.ts");
  const pinMatch = catalogPinTouched
    ? (show(head, "tests/outcome_catalog_2381.test.ts", cwd) ?? "").match(/toHaveLength\((\d+)\)/)
    : null;
  const catalog = {
    touched: catalogTouched,
    pinTouched: catalogPinTouched,
    pin: pinMatch ? Number(pinMatch[1]) : null,
    ...(catalogTouched
      ? catalogUnionCheck(catalogKeys(base), catalogKeys(head))
      : { lost: [], baseCount: 0, headCount: 0 }),
  };
  const migrationTouched = touchedPaths.has("src/data/migrationRunner.ts");
  const migration = {
    touched: migrationTouched,
    ...(migrationTouched
      ? migrationRegistryCheck(
          migrationVersions(show(base, "src/data/migrationRunner.ts", cwd)),
          migrationVersions(show(head, "src/data/migrationRunner.ts", cwd)),
        )
      : { dups: [], lost: [], baseCount: 0, headCount: 0 }),
  };
  return {
    title,
    body,
    labels,
    entries,
    pairedRenames,
    deleteOnlyCommits,
    mergeTree,
    catalog,
    migration,
    docSyncMap,
    census: {
      base: manualCensus(mergeBase, cwd),
      head: manualCensus(head, cwd),
    },
  };
}

function main(argv) {
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  let input;
  if (arg("--fixture")) {
    input = JSON.parse(readFileSync(arg("--fixture"), "utf8"));
  } else {
    const bodyFile = arg("--body-file");
    if (!bodyFile) {
      console.error("PREFLIGHT_FAIL cannot evaluate: --body-file required (fail-closed)");
      return 2;
    }
    input = fixtureFromGit({
      base: arg("--base") ?? "origin/main",
      head: arg("--head") ?? "HEAD",
      body: readFileSync(bodyFile, "utf8"),
      title: arg("--title") ?? "",
      labels: (arg("--labels") ?? "").split(",").filter(Boolean),
    });
  }
  const result = analyze(input);
  if (argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(
      `PREFLIGHT_PASS generated=${result.summary.generatedAdded} pairedRetired=${result.summary.pairedRetired}`,
    );
  } else {
    for (const f of result.failures) console.log(`PREFLIGHT_FAIL (${f.check}) ${f.message}`);
    console.log("FIX PLAN (apply all before push):");
    for (const fix of result.fixes) console.log(`  FIX: ${fix}`);
  }
  return result.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (e) {
    console.error(`PREFLIGHT_FAIL cannot evaluate: ${e.message} (fail-closed)`);
    process.exit(2);
  }
}
