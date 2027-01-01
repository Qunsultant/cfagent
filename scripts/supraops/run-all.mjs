import { execSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// AI-DLC generative SDLC: definition validator (check u) + archive census (checks r/i)
// fold into existing checks; canonical npm run preflight orchestrates locally, CI confirms.
//
// Named verification (#9080): every leg emits one ::error annotation
// naming the leg when it fails, so the SupraOps QA check never reports
// one opaque red. Leg order and commands are unchanged.
function runLeg(name, command) {
  try {
    execSync(command, { cwd: REPO_ROOT, stdio: "inherit" });
    console.log(`QA_SUPRAOPS_PASS ${name}`);
  } catch (error) {
    console.log(
      `::error title=QA_SUPRAOPS_FAIL ${name}::qa:supraops leg '${name}' failed: ${command}`,
    );
    throw error;
  }
}
for (const s of ["archive-census", "gen-check", "validate-definitions"])
  runLeg(s, `node scripts/ci/${s}.mjs`);
for (const s of ["format-check", "knip-report", "architecture-check", "generated-tests", "noop-manual-census"])
  runLeg(s, `node scripts/supraops/${s}.mjs`);
runLeg("ast-grep", "npx ast-grep scan --config config/sgconfig.yml");
runLeg(
  "jscpd",
  "npx jscpd src --config config/jscpd.json --min-lines 20 --reporters console --threshold 100",
);
runLeg("syncpack", "npx syncpack lint --config config/syncpackrc.json");
runLeg("spectral", "npm run qa:spectral");
runLeg("apply-baseline-proof", "node scripts/data/apply-baseline.mjs --proof");
runLeg(
  "regenerate-baseline-check",
  "node scripts/data/regenerate-baseline.mjs --check --base origin/main",
);
