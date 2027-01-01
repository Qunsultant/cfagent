import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const repo = resolve(import.meta.dirname, "../..");
const target = resolve(
  repo,
  "tests/supra/supraops/component/ad-display-config.generated.contract.small.i2.test.ts",
);

const generated = readFileSync(target, "utf8");
if (!generated.includes("per-tab ad display configuration")) {
  throw new Error("Ad display generated test changed without its generator.");
}
writeFileSync(target, generated);
