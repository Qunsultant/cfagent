import { execSync } from "node:child_process";
// Generated artifacts excluded: never hand-edited, formatter included (#8612).
// Code/config only: markdown has its own doc conventions, and checking it
// would force whole-file reformats of pre-existing docs on any touch.
const base = process.env.BASE_REF || "origin/main";
let files = [];
try {
  files = execSync(`git diff --name-only --diff-filter=d ${base}...HEAD`, {
    encoding: "utf8",
  })
    .split("\n")
    .filter(
      (f) =>
        /\.(ts|tsx|js|mjs|json)$/.test(f) &&
        f !== "package-lock.json" &&
        !/^generated\//.test(f) &&
        !f.includes("/generated/") &&
        !f.includes(".generated."),
    );
} catch {}
if (!files.length) {
  console.log("format: no changed files");
  process.exit(0);
}
execSync(`npx prettier --check ${files.map((f) => JSON.stringify(f)).join(" ")}`, {
  stdio: "inherit",
});
