import { execSync } from "node:child_process";
// AI-DLC generative SDLC: definition validator (check u) + archive census (checks r/i)
// fold into existing checks; canonical npm run preflight orchestrates locally, CI confirms.
for (const s of ["archive-census", "validate-definitions"])
  execSync(`node scripts/ci/${s}.mjs`, { stdio: "inherit" });
for (const s of ["format-check", "knip-report", "architecture-check", "generated-tests"])
  execSync(`node scripts/supraops/${s}.mjs`, { stdio: "inherit" });
execSync("npx ast-grep scan --config config/sgconfig.yml", { stdio: "inherit" });
execSync("npx jscpd src --config config/jscpd.json --min-lines 20 --reporters console --threshold 100", { stdio: "inherit" });
execSync("npx syncpack lint --config config/syncpackrc.json", { stdio: "inherit" });
