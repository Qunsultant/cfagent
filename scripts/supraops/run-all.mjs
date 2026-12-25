import { execSync } from "node:child_process";
for (const s of ["format-check", "knip-report", "architecture-check"])
  execSync(`node scripts/supraops/${s}.mjs`, { stdio: "inherit" });
