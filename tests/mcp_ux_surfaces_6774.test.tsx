import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const CLIENT_DIR = join(__dirname, "..", "src", "client");

describe("#6774 FS-1 UX-URL: Worker-hosted MCP UI surfaces", () => {
  it("MCP UX components contain zero DO-hosted MCP references and use ui primitives", () => {
    const files = [
      "McpApiExplorer.tsx",
      "IaaaAdminPanel.tsx",
      // #8602 residency: ApiKeysPanel lives in the SupraExp home.
      "../supra/supraexp/hubs/exphub/security/ApiKeysPanel.tsx",
      "search/tabs/ToolSearchTab.tsx",
      "WorkflowsHub.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(CLIENT_DIR, rel), "utf8");
      expect(src).not.toContain("ORCHESTRATOR_AGENT");
      expect(src).not.toContain("OptionsScannerMCP");
      expect(src).not.toContain("public_scanner");
      expect(src).not.toContain("Durable Object");
    }

    const explorer = readFileSync(join(CLIENT_DIR, "McpApiExplorer.tsx"), "utf8");
    expect(explorer).toContain("./components/ui");
    expect(explorer).toContain("fetchMcpCatalog");
    expect(explorer).toContain("/mcp/v2");
  });
});
