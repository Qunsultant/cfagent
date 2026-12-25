import { execSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
mkdirSync("src/generated/qa", { recursive: true });
let out = "";
try {
  out = execSync("npx knip --config config/knip.json --reporter compact", { encoding: "utf8" });
} catch (e) {
  out = e.stdout || "";
}
writeFileSync("src/generated/qa/knip-report.txt", out);
console.log(out.split("\n").slice(0, 50).join("\n"));
console.log("knip report: src/generated/qa/knip-report.txt (review artifact)");
