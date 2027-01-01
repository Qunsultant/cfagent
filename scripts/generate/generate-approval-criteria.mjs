#!/usr/bin/env node
/**
 * Approval-criteria table generator (#8116, owner 2026-12-31).
 *
 * Single source: config/ci/pr-approval-criteria.json (162 criteria
 * + section declarations). This generator renders the criteria
 * tables + automation summary inside the GENERATED markers in
 * docs/supra/supraops/verify.md; hand-editing that block is drift
 * and --check (wired into gen:check/gen:all) fails. Policy check
 * (al) independently fails registry/document mismatch, an
 * unregistered policy check/full-verification step, or an entry
 * without mechanism/judgment reviewer.
 *
 * Usage:
 *   node scripts/generate/generate-approval-criteria.mjs
 *   node scripts/generate/generate-approval-criteria.mjs --check
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const check = process.argv.includes("--check");
const registry = JSON.parse(
  readFileSync(path.join(root, "config/ci/pr-approval-criteria.json"), "utf8"),
);
const docPath = path.join(root, registry.document);
const BEGIN =
  "<!-- BEGIN GENERATED approval-criteria (scripts/generate/generate-approval-criteria.mjs from config/ci/pr-approval-criteria.json; do not hand-edit) -->";
const END = "<!-- END GENERATED approval-criteria -->";

const criteria = registry.criteria ?? [];
const sections = registry.sections ?? [];
if (!criteria.length || !sections.length) {
  console.error(
    "approval-criteria registry missing criteria/sections; failing closed",
  );
  process.exit(1);
}
criteria.forEach((c, i) => {
  if (c.id !== i + 1 || !c.criterion || !c.mechanism) {
    console.error(
      `approval-criteria registry entry ${i} malformed; failing closed`,
    );
    process.exit(1);
  }
});
let covered = 0;
const blocks = [];
for (const section of sections) {
  const rows = criteria.filter(
    (c) => c.id >= section.from && c.id <= section.to,
  );
  if (rows.length !== section.to - section.from + 1) {
    console.error(
      `approval-criteria section ${section.title} range mismatch; failing closed`,
    );
    process.exit(1);
  }
  covered += rows.length;
  blocks.push(
    [
      `## ${section.title}`,
      "",
      `Subtotal: ${rows.length} criteria.${section.note ? ` ${section.note}` : ""}`,
      "",
      "| # | Criterion | Implementing code / config |",
      "|---:|---|---|",
      ...rows.map((c) => `| ${c.id} | ${c.criterion} | \`${c.mechanism}\` |`),
    ].join("\n"),
  );
}
if (covered !== criteria.length) {
  console.error(
    "approval-criteria sections do not cover every criterion; failing closed",
  );
  process.exit(1);
}
blocks.push(
  [
    "## Automation summary",
    "",
    "| Category | Criteria | Automation |",
    "|---|---:|---|",
    ...sections.map(
      (s) => `| ${s.title} | ${s.to - s.from + 1} | ${s.automation} |`,
    ),
    `| **Total** | **${criteria.length}** | |`,
  ].join("\n"),
);
const generated = `${BEGIN}\n\n${blocks.join("\n\n")}\n\n${END}`;
const doc = readFileSync(docPath, "utf8");
const start = doc.indexOf(BEGIN);
const end = doc.indexOf(END);
if (start < 0 || end < start) {
  console.error(
    `${registry.document}: GENERATED approval-criteria markers missing; failing closed`,
  );
  process.exit(1);
}
const next = doc.slice(0, start) + generated + doc.slice(end + END.length);
if (check) {
  if (next !== doc) {
    console.error(
      `${registry.document}: approval-criteria table drift from config/ci/pr-approval-criteria.json — regenerate with node scripts/generate/generate-approval-criteria.mjs, never hand-edit`,
    );
    process.exit(1);
  }
  console.log(
    `${registry.document} approval-criteria table is up to date (${criteria.length} criteria).`,
  );
} else {
  writeFileSync(docPath, next);
  console.log(
    `generated ${registry.document} approval-criteria table (${criteria.length} criteria)`,
  );
}
