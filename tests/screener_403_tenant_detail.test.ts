import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { projectScreenerResponse } from "../src/supra/suprares/doors/screenerRoutes";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("screener 403 tenant detail", () => {
  it("projection preserves error-only refusal body (never strips to {})", () => {
    const out = projectScreenerResponse("screen_run", {
      error: "Tenant mismatch: run tenant must equal the verified account tenant.",
    }) as Record<string, unknown>;
    expect(out.error).toContain("Tenant mismatch");
  });

  it("manual paid-screen callers derive tenant from account, not env default", () => {
    for (const f of [
      "src/server/routes/handlers/paidStockScreenSeam.ts",
      "src/server/routes/handlers/screenerResearch.ts",
      "src/agents/orchestrator/nlqPorts.ts",
    ]) {
      const src = read(f);
      expect(src, f).not.toContain('tenant: { kind: "fixed"');
      expect(src, f).toContain('kind: "account"');
    }
  });

  it("tenant-mismatch 403 carries a named code", () => {
    const src = read("src/server/routes/handlers/paidStockScreenSeam.ts");
    expect(src).toContain('code: "FAILURE_COMMERCIAL_FORBIDDEN"');
  });
});
