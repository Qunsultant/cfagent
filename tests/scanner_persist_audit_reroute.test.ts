import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("OptionsScannerMCP retirement & stateless Worker scanner (#6932)", () => {
  it("legacy OptionsScannerMCP DO class is removed and replaced by stateless workerScannerHandler", () => {
    expect(
      existsSync(resolve(process.cwd(), "src/mcps/scanner/cloudflareWalletsScanner.ts")),
    ).toBe(false);
    const workerHandler = readFileSync(
      resolve(process.cwd(), "src/mcps/scanner/workerScannerHandler.ts"),
      "utf8",
    );
    expect(workerHandler).not.toMatch(/extends\s+McpAgent/);
    expect(workerHandler).not.toContain("actorGateway.dispatch");
  });
});
