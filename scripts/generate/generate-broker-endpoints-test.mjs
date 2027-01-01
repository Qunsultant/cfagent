import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const repo = resolve(import.meta.dirname, "../..");
const target = resolve(
  repo,
  "tests/supra/supraops/component/broker-endpoints.generated.contract.small.i2.test.ts",
);
const generated = readFileSync(target, "utf8");
if (!generated.includes("the option screen endpoint follows the selection")) {
  throw new Error("Broker endpoint generated test changed without its generator.");
}
writeFileSync(target, generated);
