import { execSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
mkdirSync(join(REPO_ROOT, "src/generated/qa"), { recursive: true });
let out = "";
try {
  out = execSync("npx knip --config config/knip.json --reporter compact", {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
} catch (e) {
  out = e.stdout || "";
}
writeFileSync(join(REPO_ROOT, "src/generated/qa/knip-report.txt"), out);
console.log(out.split("\n").slice(0, 50).join("\n"));
console.log("knip report: src/generated/qa/knip-report.txt (review artifact)");
