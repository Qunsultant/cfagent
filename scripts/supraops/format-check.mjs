import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// Generated artifacts excluded: never hand-edited, formatter included (#8612).
// Code/config only: markdown has its own doc conventions, and checking it
// would force whole-file reformats of pre-existing docs on any touch.
const base = process.env.BASE_REF || "origin/main";
// Explicit file args bypass prettier --ignore-path, so the ignore
// list (config/prettierignore, #8698) is applied here mechanically.
const ignored = new Set(
  readFileSync(join(REPO_ROOT, "config/prettierignore"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#")),
);
let files = [];
try {
  files = execSync(`git diff --name-only --diff-filter=d ${base}...HEAD`, {
    cwd: REPO_ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter(
      (f) =>
        /\.(ts|tsx|js|mjs|json)$/.test(f) &&
        f !== "package-lock.json" &&
        !f.includes("/generated/") &&
        !f.includes(".generated.") &&
        !ignored.has(f),
    );
} catch {}
if (!files.length) {
  console.log("format: no changed files");
  process.exit(0);
}
execSync(
  `npx prettier --config config/prettierrc.json --ignore-path config/prettierignore --check ${files.map((f) => JSON.stringify(f)).join(" ")}`,
  {
    cwd: REPO_ROOT,
    stdio: "inherit",
  },
);
