#!/usr/bin/env node
/**
 * Approval-criteria registry generator (owner 2027-01-01).
 *
 * Direction: docs/supra/supraops/verify.md markdown is the
 * requirements source for every check — categorized conformance,
 * convergence, generation, optimization, maturity, or other;
 * classified mechanical or judgment; mechanism and proof named.
 * Code conforms and evolves to meet the document, document first.
 * This generator derives config/ci/pr-approval-criteria.json from
 * the markdown tables for machine consumption; the JSON is never
 * the documentation. --check fails registry drift from the
 * document. Policy check (al) independently fails document,
 * registry, or check-code mismatch.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const check = process.argv.includes("--check");
const docRel = "docs/supra/supraops/verify.md";
const registryRel = "config/ci/pr-approval-criteria.json";
const doc = readFileSync(path.join(root, docRel), "utf8");
const BEGIN = "<!-- BEGIN approval-criteria requirements";
const END = "<!-- END approval-criteria requirements -->";
const start = doc.indexOf(BEGIN);
const end = doc.indexOf(END);
if (start < 0 || end < start) {
  console.error(`${docRel}: approval-criteria requirements markers missing; failing closed`);
  process.exit(1);
}
const criteria = [];
const sections = [];
let section = null;
for (const line of doc.slice(start, end).split("\n")) {
  const heading = line.match(/^## (\d+\. .+)$/);
  if (heading) {
    section = {
      title: heading[1],
      automation: "",
      from: null,
      to: null,
      note: "",
    };
    sections.push(section);
    continue;
  }
  const subtotal = line.match(/^Subtotal: \d+ criteria\.\s*(.*)$/);
  if (subtotal && section) {
    section.note = subtotal[1].trim();
    continue;
  }
  const row = line.match(/^\| (\d+) \| ([^|]+) \| `([^`]+)` \|$/);
  if (!row) continue;
  const mechanism = row[3].trim();
  const category = mechanism.match(/; category: ([a-z-]+), (blocking|tracked)/);
  const checkCategory = mechanism.match(/; check: ([a-z]+)$/);
  if (!category || !checkCategory) {
    console.error(
      `criterion ${row[1]} missing category/check classification in ${docRel}; failing closed`,
    );
    process.exit(1);
  }
  const entry = {
    id: Number(row[1]),
    criterion: row[2].trim(),
    mechanism,
    kind: category[1] === "keep-mechanical" ? "mechanical" : "judgment",
    category: category[1],
    blocking: category[2] === "blocking",
    checkCategory: checkCategory[1],
  };
  const reviewer = mechanism.match(/; reviewer: ([^;]+);/);
  if (entry.kind === "judgment") {
    if (!reviewer) {
      console.error(`criterion ${row[1]} judgment without reviewer in ${docRel}; failing closed`);
      process.exit(1);
    }
    entry.reviewer = reviewer[1].trim();
  }
  criteria.push(entry);
  if (section) {
    if (section.from === null) section.from = entry.id;
    section.to = entry.id;
  }
}
criteria.forEach((c, i) => {
  if (c.id !== i + 1) {
    console.error(`approval-criteria id sequence broken at ${c.id}; failing closed`);
    process.exit(1);
  }
});
const automationByTitle = {
  "Mechanical Blocking": "Mechanical blocking",
  Judgment: "Judgment blocking",
  Tracked: "Tracked non-blocking",
  Documentation: "Automated/partial blocking",
  Duty: "Automated/partial blocking",
  Ownership: "Judgment blocking",
};
for (const s of sections) {
  const key = Object.keys(automationByTitle).find((k) => s.title.includes(k));
  s.automation = automationByTitle[key] ?? "Blocking";
  if (!s.note) delete s.note;
}
const registry = {
  _generated: `Generated from ${docRel} by scripts/generate/generate-approval-criteria.mjs; markdown is the requirements source, never hand-edit this JSON as documentation.`,
  document: docRel,
  sections,
  criteria,
};
const rendered = `${JSON.stringify(registry, null, 2)}\n`;
const registryPath = path.join(root, registryRel);
if (check) {
  if (readFileSync(registryPath, "utf8") !== rendered) {
    console.error(
      `${registryRel} drift from ${docRel} requirements — regenerate with node scripts/generate/generate-approval-criteria.mjs; document first, code conforms`,
    );
    process.exit(1);
  }
  console.log(`${registryRel} is generated from ${docRel} (${criteria.length} criteria).`);
} else {
  writeFileSync(registryPath, rendered);
  console.log(`generated ${registryRel} from ${docRel} (${criteria.length} criteria)`);
}
