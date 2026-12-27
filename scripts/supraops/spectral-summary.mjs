/**
 * Spectral summary gate (#8109): raw Spectral output is never stored.
 * Parameters live in config/quality-gates.json (ci.spectral); retention
 * is the existing ci.artifactRetentionDays. This module aggregates
 * errors/warnings by rule into the generated summary home, gates on
 * errors, and ratchets warnings down against the previously committed
 * summary (derived baseline, no manual pin): any warning increase,
 * total or per rule, fails with an exact coded line. Delta only is
 * printed; the summary file is the trend record.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const config = JSON.parse(readFileSync(join(root, "config/quality-gates.json"), "utf8"));
const spectral = config.ci.spectral;
const summaryPath = join(root, spectral.summaryPath);

let raw = "";
try {
  raw = execFileSync(
    "npx",
    [
      "spectral",
      "lint",
      "--ruleset",
      spectral.ruleset,
      "--format",
      "json",
      "--fail-on-unmatched-globs",
      spectral.document,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
} catch (error) {
  raw = error.stdout ?? "";
  if (!raw) {
    console.error(`QA_SPECTRAL_FAILED ${error.message}`);
    process.exit(1);
  }
}
const results = JSON.parse(raw.slice(raw.indexOf("[")));
const byRule = {};
let errors = 0;
let warnings = 0;
for (const result of results) {
  const severity = result.severity === 0 ? "errors" : "warnings";
  if (severity === "errors") errors += 1;
  else warnings += 1;
  byRule[result.code] ??= { errors: 0, warnings: 0 };
  byRule[result.code][severity] += 1;
}
const summary = {
  _generated: "scripts/supraops/spectral-summary.mjs from config/quality-gates.json ci.spectral; do not edit",
  document: spectral.document,
  retentionDays: config.ci.artifactRetentionDays,
  totals: { errors, warnings },
  byRule: Object.fromEntries(Object.entries(byRule).sort(([a], [b]) => a.localeCompare(b))),
};

const previous = existsSync(summaryPath) ? JSON.parse(readFileSync(summaryPath, "utf8")) : null;
mkdirSync(dirname(summaryPath), { recursive: true });
writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);

const delta = previous
  ? `errors ${previous.totals.errors}->${errors} warnings ${previous.totals.warnings}->${warnings}`
  : `errors ${errors} warnings ${warnings} (first summary)`;
console.log(`SPECTRAL_SUMMARY ${spectral.summaryPath} ${delta}`);

let failed = false;
if (errors > 0) {
  console.error(`QA_SPECTRAL_ERRORS errors=${errors}`);
  failed = true;
}
if (previous) {
  for (const [rule, counts] of Object.entries(summary.byRule)) {
    const before = previous.byRule?.[rule]?.warnings ?? 0;
    if (counts.warnings > before) {
      console.error(`QA_SPECTRAL_WARNING_RATCHET rule=${rule} warnings ${before}->${counts.warnings}`);
      failed = true;
    }
  }
  if (warnings > previous.totals.warnings) {
    console.error(`QA_SPECTRAL_WARNING_RATCHET total warnings ${previous.totals.warnings}->${warnings}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
