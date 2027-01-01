import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const repo = resolve(import.meta.dirname, "../..");
const target = resolve(
  repo,
  "tests/supra/supraops/component/aop-migration-pins.generated.contract.small.i2.test.ts",
);
const generated = readFileSync(target, "utf8");
if (!generated.includes("AOP migration backlog pins")) {
  throw new Error("AOP migration generated test changed without its generator.");
}
writeFileSync(target, generated);
