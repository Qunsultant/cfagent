import { execSync } from "node:child_process";
for (const s of ["format-check", "knip-report", "architecture-check", "generated-tests"])
  execSync(`node scripts/supraops/${s}.mjs`, { stdio: "inherit" });
execSync("npx ast-grep scan", { stdio: "inherit" });
execSync("npx jscpd src --min-lines 20 --reporters console --threshold 100", { stdio: "inherit" });
execSync("npx syncpack lint", { stdio: "inherit" });
