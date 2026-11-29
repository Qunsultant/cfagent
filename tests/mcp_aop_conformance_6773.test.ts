import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveEnvironmentConfig } from "../src/config/environment";
import { resolveOutcome } from "../src/outcomes/outcomeAspects";

describe("#6773 FS-2 AOP compliance across Worker MCP", () => {
  it("FAILURE_MCP_SCANNER_RECEIPT_REQUIRED is registered in outcomeCatalog.json", () => {
    const resolved = resolveOutcome("FAILURE_MCP_SCANNER_RECEIPT_REQUIRED");
    expect(resolved.resolved).toBe(true);
    expect(resolved.code).toBe("FAILURE_MCP_SCANNER_RECEIPT_REQUIRED");
    expect(resolved.entry?.httpStatus).toBe(401);
    expect(resolved.entry?.category).toBe("auth");
    expect(resolved.entry?.retryable).toBe(false);
  });

  it("externalizes all MCP & scanner runtime defaults in environment.config.json", () => {
    const mcp = resolveEnvironmentConfig({}).workerSettings.mcp;
    expect(mcp.enabled).toBe(true);
    expect(mcp.protocolVersion).toBe("2024-11-05");
    expect(mcp.serverName).toBe("openaimp");
    expect(mcp.scannerServerName).toBe("OptionsScannerMCP");
    expect(mcp.scannerPriceUsd).toBe(0.05);
    expect(mcp.scannerReceiptTtlSeconds).toBe(604800);
    expect(mcp.jobsListDefaultLimit).toBe(20);
    expect(mcp.jobsListMaxLimit).toBe(100);
    expect(mcp.remoteCallTimeoutMs).toBe(20000);
  });

  it("Worker MCP & scanner handlers wire structured logging, config, and security context", () => {
    const workerHandler = readFileSync(
      join(__dirname, "..", "src", "mcps", "openaimp", "workerHandler.ts"),
      "utf8"
    );
    const scannerHandler = readFileSync(
      join(__dirname, "..", "src", "mcps", "scanner", "workerScannerHandler.ts"),
      "utf8"
    );

    expect(workerHandler).toContain("resolveEnvironmentConfig");
    expect(workerHandler).toContain("createStructuredLogger");
    expect(workerHandler).toContain("establishMcpToolContext");
    expect(workerHandler).toContain("executionWaiter");

    expect(scannerHandler).toContain("resolveEnvironmentConfig");
    expect(scannerHandler).toContain("createStructuredLogger");
    expect(scannerHandler).toContain("FAILURE_MCP_SCANNER_RECEIPT_REQUIRED");
    expect(scannerHandler).toContain("executionWaiter");
  });
});
