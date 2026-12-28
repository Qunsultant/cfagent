import { execSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// AI-DLC generative SDLC: definition validator (check u) + archive census (checks r/i)
// fold into existing checks; canonical npm run preflight orchestrates locally, CI confirms.
for (const s of [
  "archive-census",
  "gen-check",
  "validate-definitions",
  
])
  execSync(`node scripts/supraops/${s}.mjs`, {
    cwd: REPO_ROOT,
    stdio: "inherit",
  });
for (const s of ["format-check", "knip-report", "architecture-check", "generated-tests"])
  execSync(`node scripts/supraops/${s}.mjs`, { cwd: REPO_ROOT, stdio: "inherit" });
execSync("npx ast-grep scan --config config/sgconfig.yml", { cwd: REPO_ROOT, stdio: "inherit" });
execSync(
  "npx jscpd src --config config/jscpd.json --min-lines 20 --reporters console --threshold 100",
  { cwd: REPO_ROOT, stdio: "inherit" },
);
execSync("npx syncpack lint --config config/syncpackrc.json", { cwd: REPO_ROOT, stdio: "inherit" });
execSync("npm run qa:spectral", { cwd: REPO_ROOT, stdio: "inherit" });

execSync("node scripts/data/apply-baseline.mjs --proof",{cwd:REPO_ROOT,stdio:"inherit"});
execSync("node scripts/data/regenerate-baseline.mjs --check --base origin/main",{cwd:REPO_ROOT,stdio:"inherit"});
