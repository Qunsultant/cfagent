// Generated contract test (screener-v2-url successor, #8823).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import "../../suprares/component/screener-generation.generated.contract.small.i2.test";
describe("screener-v2-url generated successor", () => {
  it("nav config is readable for screener routes", () => {
    expect(
      readFileSync("src/supra/supraexp/config/nav-config.json", "utf8").length,
    ).toBeGreaterThan(0);
  });
});
