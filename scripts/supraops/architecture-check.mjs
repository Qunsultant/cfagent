import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
const baseline = JSON.parse(readFileSync("scripts/supraops/architecture-baseline.json", "utf8"));
let out = "";
try {
  out = execSync("npx depcruise src --config .dependency-cruiser.cjs --output-type json", {
    encoding: "utf8",
    maxBuffer: 1e8,
  });
} catch (e) {
  out = e.stdout;
}
const v = JSON.parse(out).summary.violations;
const counts = {};
for (const x of v) counts[x.rule.name] = (counts[x.rule.name] || 0) + 1;
console.log(counts);
let fail = false;
for (const [k, c] of Object.entries(counts))
  if (c > (baseline[k] || 0)) {
    console.error(`NEW violations ${k}: ${c} > baseline ${baseline[k] || 0}`);
    fail = true;
  }
if (fail) process.exit(1);
console.log("architecture: no new violations");
