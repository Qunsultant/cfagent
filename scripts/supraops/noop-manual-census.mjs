#!/usr/bin/env node
/**
 * Noop/manual census (owner 2027-01-01): daily mechanical review
 * that nothing silent-success or manual was introduced. Counts
 * check (am) pattern matches on the tree from the externalized
 * patterns/allowlist in config/ci/policy-gate.json; a rise above
 * the declared baseline fails SupraOps QA (pull request, push to
 * main, and the daily scorecard successor consumes this count).
 * Baseline only falls: regenerate by lowering
 * premerge.noopManualBaselineCount in the PR that removes matches.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const policy = JSON.parse(readFileSync(path.join(root, "config/ci/policy-gate.json"), "utf8"));
const block = policy.premerge;
const patterns = block.noopManualPatterns.map((entry) => ({
  klass: entry.class,
  regex: new RegExp(entry.pattern.replace(/^\(\?i\)/, ""), "i"),
}));
const allowPrefixes = block.noopManualAllowlistPrefixes;
const allowContains = block.noopManualAllowlistContains;
const extensions = block.noopManualCodeExtensions;
const scanRoots = block.noopManualScanRoots;

function walk(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

let count = 0;
const byClass = {};
for (const scanRoot of scanRoots) {
  const abs = path.join(root, scanRoot);
  let files = [];
  try {
    files = statSync(abs).isDirectory() ? walk(abs, []) : [abs];
  } catch {
    continue;
  }
  for (const file of files) {
    const rel = path.relative(root, file);
    if (allowPrefixes.some((p) => rel.startsWith(p))) continue;
    if (allowContains.some((p) => rel.includes(p))) continue;
    if (!extensions.some((ext) => rel.endsWith(ext))) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    for (const line of lines) {
      for (const { klass, regex } of patterns) {
        if (regex.test(line)) {
          count += 1;
          byClass[klass] = (byClass[klass] ?? 0) + 1;
          break;
        }
      }
    }
  }
}
// Test provenance census: generated/custom/hybrid per capability,
// unclassified target zero (reported daily, ratchet successor).
const provenance = { generated: 0, custom: 0, hybrid: 0, unclassified: 0 };
try {
  for (const file of walk(path.join(root, "tests"), [])) {
    const rel = path.relative(root, file);
    if (!/\.(test|spec)\./.test(rel)) continue;
    const klass = ["generated", "custom", "hybrid"].find(
      (k) => rel.includes(`/supra/`) && rel.split("/")[3] === k,
    );
    provenance[klass ?? "unclassified"] += 1;
  }
} catch {}
console.log(
  "TEST_PROVENANCE_CENSUS " +
    Object.entries(provenance)
      .map(([k, n]) => `${k}=${n}`)
      .join(" "),
);
const baseline = block.noopManualBaselineCount;
console.log(
  `NOOP_MANUAL_CENSUS count=${count} baseline=${baseline} ` +
    Object.entries(byClass)
      .map(([klass, n]) => `${klass}=${n}`)
      .join(" "),
);
if (typeof baseline !== "number" || count > baseline) {
  console.error(
    `NOOP_MANUAL_CENSUS_FAIL count ${count} above baseline ${baseline}: ` +
      "a noop/manual pattern was introduced; remove it or lower " +
      "the baseline only in the PR that removes matches",
  );
  process.exit(1);
}
console.log("NOOP_MANUAL_CENSUS_PASS");
