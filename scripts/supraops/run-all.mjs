import { execSync } from "node:child_process";
// CI integration: full-verification mechanisms run in SupraOps QA every PR
for (const s of ["archive-census", "gen-check", "validate-definitions"])
  execSync(`node scripts/ci/${s}.mjs`, { stdio: "inherit" });
for (const s of ["format-check", "knip-report", "architecture-check", "generated-tests"])
  execSync(`node scripts/supraops/${s}.mjs`, { stdio: "inherit" });
execSync("npx ast-grep scan --config config/sgconfig.yml", { stdio: "inherit" });
execSync("npx jscpd src --config config/jscpd.json --min-lines 20 --reporters console --threshold 100", { stdio: "inherit" });
execSync("npx syncpack lint --config config/syncpackrc.json", { stdio: "inherit" });
