import { describe, expect, it } from "vitest";
import { API_ENDPOINT_CATALOG, IAAA_CATALOG_GAPS } from "../src/supra/supraexp/hubs/exphub/security/iaaaEndpointCatalog";
import { buildMcpCatalog } from "../src/mcps/openaimp/catalog";
import { buildMcpServerOasfRecord } from "../src/services/oasfRecords";

describe("#6772 FS-4 API endpoints: Worker MCP catalog & endpoint metadata", () => {
  it("iaaaEndpointCatalog describes Worker-hosted /mcp, /api/mcp/catalog, and /mcp/scanner without DO references", () => {
    const mcp = API_ENDPOINT_CATALOG.find((e) => e.id === "api-mcp");
    const mcpCatalog = API_ENDPOINT_CATALOG.find((e) => e.id === "mcp-catalog");
    const scanner = API_ENDPOINT_CATALOG.find((e) => e.id === "mcp-scanner");

    expect(mcp).toBeDefined();
    expect(mcp?.authNote).toContain("workerHandler.ts");
    expect(mcp?.authNote).not.toContain("ORCHESTRATOR_AGENT");
    expect(mcp?.authNote).not.toContain("DO");

    expect(mcpCatalog).toBeDefined();
    expect(mcpCatalog?.path).toBe("/api/v2/mcp/catalogs");
    expect(mcpCatalog?.method).toBe("GET");

    expect(scanner).toBeDefined();
    expect(scanner?.authNote).toContain("workerScannerHandler.ts");
    expect(scanner?.authNote).not.toContain("public_scanner");
    expect(scanner?.source).toContain("workerScannerHandler.ts");
  });

  it("scanner tool gap rows cite workerScannerHandler.ts instead of cloudflareWalletsScanner.ts", () => {
    const scannerRows = IAAA_CATALOG_GAPS.filter((r) =>
      ["screen_options", "scanner_status", "get_scan_job", "list_scan_jobs"].includes(r.item),
    );
    expect(scannerRows).toHaveLength(4);
    for (const row of scannerRows) {
      expect(row.source).toBe("src/mcps/scanner/workerScannerHandler.ts");
    }
  });

  it("served MCP catalog and OASF MCP server record build cleanly without DO dependencies", () => {
    const catalog = buildMcpCatalog();
    expect(catalog.server.name).toBeTruthy();
    expect(catalog.tools.length).toBeGreaterThan(100);

    const oasf = buildMcpServerOasfRecord({ createdAt: "2026-11-29T00:00:00Z" });
    expect(oasf).toBeDefined();
    expect(JSON.stringify(oasf)).toContain("/mcp");
  });
});
