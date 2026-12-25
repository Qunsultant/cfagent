import { execSync } from "node:child_process";
for (const s of [
  "format-check",
  "knip-report",
  "architecture-check",
  "generated-tests",
])
  execSync(`node scripts/supraops/${s}.mjs`, { stdio: "inherit" });
