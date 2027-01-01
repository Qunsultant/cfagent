// superseded-by: tests/supra/supraops/component/scanner-persist-audit-reroute.generated.contract.small.i2.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("OptionsScannerMCP deprecation & stateless Worker scanner (#6932)", () => {
  it("legacy OptionsScannerMCP is deprecated in place with zero McpAgent/DO calls and replaced by workerScannerHandler", () => {
    const legacy = readFileSync(
      resolve(process.cwd(), "src/mcps/scanner/cloudflareWalletsScanner.ts"),
      "utf8",
    );
    expect(legacy).toContain("@deprecated");
    expect(legacy).not.toMatch(/extends\s+McpAgent/);
    expect(legacy).not.toMatch(/\bactorGateway\.(stub|dispatch)\b/);

    const workerHandler = readFileSync(
      resolve(process.cwd(), "src/mcps/scanner/workerScannerHandler.ts"),
      "utf8",
    );
    expect(workerHandler).not.toMatch(/extends\s+McpAgent/);
    expect(workerHandler).not.toContain("actorGateway.dispatch");
  });
});
