import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
describe("supraflo home slice1 #7948", () => {
  it("pure stage engine lives in capability home, not workflows", () => {
    for (const f of ["stageBatching", "stageConfig", "stageAdvice"]) {
      expect(existsSync(`src/supra/supraflo/core/${f}.ts`)).toBe(true);
      expect(existsSync(`src/workflows/${f}.ts`)).toBe(false);
    }
  });
});
