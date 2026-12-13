import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

function stripJsonComments(raw: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < raw.length && raw[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/")) i++;
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

describe("#6775 Permanent zero-MCP-in-DO CI boundary gate", () => {
  it("wrangler.jsonc binds zero MCP Durable Objects and retires OptionsScannerMCP in v16 and SessionStore in v17", () => {
    const raw = readFileSync(join(ROOT, "wrangler.jsonc"), "utf8");
    const parsed = JSON.parse(stripJsonComments(raw)) as {
      durable_objects: { bindings: Array<{ name: string; class_name: string }> };
      migrations: Array<{ tag: string; deleted_classes?: string[] }>;
    };

    const bindingNames = parsed.durable_objects.bindings.map((b) => b.name);
    const classNames = parsed.durable_objects.bindings.map((b) => b.class_name);

    expect(bindingNames).not.toContain("OPTIONS_SCANNER_MCP");
    expect(classNames).not.toContain("OptionsScannerMCP");
    expect(classNames).not.toContain("SessionStore");

    const v16 = parsed.migrations.find((m) => m.tag === "v16");
    expect(v16?.deleted_classes).toContain("OptionsScannerMCP");
    const v17 = parsed.migrations.find((m) => m.tag === "v17");
    expect(v17?.deleted_classes).toContain("SessionStore");
  });

  it("src/server.ts and src/server/exports.ts do not export OptionsScannerMCP", () => {
    const server = readFileSync(join(ROOT, "src", "server.ts"), "utf8");
    const exportsFile = readFileSync(join(ROOT, "src", "server", "exports.ts"), "utf8");
    expect(server).not.toContain("OptionsScannerMCP");
    expect(exportsFile).not.toContain("OptionsScannerMCP");
  });

  it("OrchestratorAgent, ScheduledAgent, and AiSearchAgent carry zero DO MCP server/client dependencies", () => {
    const orchestrator = readFileSync(join(ROOT, "src", "agents", "orchestrator.ts"), "utf8");
    const mcpChatNlq = readFileSync(
      join(ROOT, "src", "server", "routes", "handlers", "mcpChatNlq.ts"),
      "utf8",
    );
    const aiSearchPaths = readFileSync(join(ROOT, "src", "agents", "aiSearchPaths.ts"), "utf8");

    expect(orchestrator).not.toContain("waitForMcpConnections");
    expect(orchestrator).not.toContain("ensureMeshMcpDiscovery");
    expect(orchestrator).not.toMatch(/from\s+["']\.\/orchestrator\/meshMcpClient["']/);
    expect(mcpChatNlq).not.toMatch(/from\s+["'][^"']*mcps\//);
    expect(mcpChatNlq).toContain('if (path.endsWith("/mcp"))');
    expect(aiSearchPaths).not.toMatch(/from\s+["'][^"']*RemoteMcpClient/i);
    expect(aiSearchPaths).not.toContain("new RemoteMcpClient");
    expect(aiSearchPaths).not.toMatch(/env\.AI_SEARCH_MCP_ENDPOINT/);
  });
});
