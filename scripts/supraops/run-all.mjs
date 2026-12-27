import { execSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// CI integration: full-verification mechanisms run in SupraOps QA every PR
for (const s of ["archive-census", "gen-check", "validate-definitions"])
  execSync(`node scripts/ci/${s}.mjs`, { cwd: REPO_ROOT, stdio: "inherit" });
for (const s of ["format-check", "knip-report", "architecture-check", "generated-tests"])
  execSync(`node scripts/supraops/${s}.mjs`, { cwd: REPO_ROOT, stdio: "inherit" });
execSync("npx ast-grep scan --config config/sgconfig.yml", { cwd: REPO_ROOT, stdio: "inherit" });
execSync("npx jscpd src --config config/jscpd.json --min-lines 20 --reporters console --threshold 100", { cwd: REPO_ROOT, stdio: "inherit" });
execSync("npx syncpack lint --config config/syncpackrc.json", { cwd: REPO_ROOT, stdio: "inherit" });
