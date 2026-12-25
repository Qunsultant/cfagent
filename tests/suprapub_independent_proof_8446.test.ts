/**
 * #8446 — SupraPub independent proof: one barrel root, zero
 * ResearchAgent/DO in home, SupraReg catalogue consumed by
 * TekHub, Scalar/OpenAPI + MCP surfaces derive from the one
 * registry. No other workflow executes.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SUPRAPUB_DOOR_OPERATIONS,
  SUPRAPUB_GENERATED_DEFINITIONS,
  SUPRAPUB_MCP_TOOL_METADATA,
} from "@supra/pub/doors";
import { operationEntries } from "@supra/reg/operations";
import { createTekhubApp } from "../src/platforms/tekhub/worker";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

describe("suprapub independent proof (#8446)", () => {
  it("home root is one barrel; no ResearchAgent/DO reference in home", () => {
    const root = readdirSync("src/supra/suprapub").filter((n) =>
      n.endsWith(".ts"),
    );
    expect(root).toEqual(["index.ts"]);
    for (const file of walk("src/supra/suprapub")) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toContain("getResearchAgent");
      expect(text, file).not.toContain("runAgentTool");
      expect(text, file).not.toMatch(/from "[^"]*agents\/research-agent"/);
    }
  });

  it("SupraReg catalogue carries every pub operation (derived)", () => {
    const reg = operationEntries("pub");
    expect(reg.map((o) => o.mcpName).sort()).toEqual(
      SUPRAPUB_DOOR_OPERATIONS.map((o) => o.name).sort(),
    );
    expect(SUPRAPUB_MCP_TOOL_METADATA.map((m) => m.name).sort()).toEqual(
      SUPRAPUB_DOOR_OPERATIONS.map((o) => o.name).sort(),
    );
  });

  it("gateway generated definitions derive from one registry (#8523)", () => {
    expect(SUPRAPUB_GENERATED_DEFINITIONS).toHaveLength(
      SUPRAPUB_DOOR_OPERATIONS.length,
    );
    for (const [i, def] of SUPRAPUB_GENERATED_DEFINITIONS.entries()) {
      const op = SUPRAPUB_DOOR_OPERATIONS[i];
      expect(def.operationId).toBe(op.name);
      expect(def.apiName).toBe(`api_pub_${op.operation}`);
      expect(def.mcpName).toBe(`mcp_pub_${op.operation}`);
      expect(def.schema.input).toBe(op.inputSchema);
      expect(def.schema.output).toBe(op.outputSchema);
      expect(def.permission).toBe(op.scope);
      expect(def.service).toBe(op.handler);
    }
    // No NLQ/direct-service surface in home: Copilot MCP only.
    for (const file of walk("src/supra/suprapub")) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(
        /from "[^"]*(nlq|Nlq)[^"]*"/,
      );
    }
  });

  it("TekHub door list derives from SupraReg; catalogue op serves", async () => {
    const app = createTekhubApp();
    const door = await app.request("/api/v2/tekhub/door");
    expect(door.status).toBe(200);
    const body = (await door.json()) as { doors: Array<{ operation: string }> };
    expect(body.doors.map((d) => d.operation).sort()).toEqual(
      SUPRAPUB_DOOR_OPERATIONS.map((o) => o.name).sort(),
    );
    const catalogue = await app.request("/api/v2/pub/door");
    expect(catalogue.status).toBe(200);
  });
});
