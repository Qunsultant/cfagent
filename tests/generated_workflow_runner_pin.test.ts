import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs generator, no types
import { GENERATED_WORKFLOWS, ciRunner, generateWorkflow } from "../scripts/ci/workflows/generate.mjs";

describe("generated workflow runner pins (#9109)", () => {
  it("runner comes from config/ci/quality-gates.json ci.runner", () => {
    const gates = JSON.parse(readFileSync("config/ci/quality-gates.json", "utf-8"));
    expect(ciRunner()).toBe(gates.ci.runner);
  });
  it("generated workflows equal config-template output, no hand pin", () => {
    for (const name of GENERATED_WORKFLOWS) {
      const onDisk = readFileSync(`.github/workflows/${name}`, "utf-8");
      expect(onDisk).toBe(generateWorkflow(name));
      expect(onDisk).toContain(`runs-on: ${ciRunner()}`);
      expect(onDisk).not.toContain("ubuntu-latest");
    }
  });
});
