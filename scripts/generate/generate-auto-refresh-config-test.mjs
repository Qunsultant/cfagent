import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const repo = resolve(import.meta.dirname, "../..");
const target = resolve(
  repo,
  "tests/supra/supraops/component/auto-refresh-config.generated.contract.small.i2.test.ts",
);
const generated = readFileSync(target, "utf8");
if (!generated.includes("auto-refresh config externalization")) {
  throw new Error("Auto-refresh generated test changed without its generator.");
}
writeFileSync(target, generated);
