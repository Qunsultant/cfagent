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
