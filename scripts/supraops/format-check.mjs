import { execSync } from "node:child_process";
const base = process.env.BASE_REF || "origin/main";
let files = [];
try {
  files = execSync(`git diff --name-only ${base}...HEAD`, { encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(ts|tsx|js|mjs|json|md)$/.test(f));
} catch {}
if (!files.length) {
  console.log("format: no changed files");
  process.exit(0);
}
execSync(`npx prettier --check ${files.map((f) => JSON.stringify(f)).join(" ")}`, {
  stdio: "inherit",
});
