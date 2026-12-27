// superseded-by: tests/mcp_inputschema_derived_7055.test.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Pin tests for #7055 (G1 of the #6439 generation programme) — MCP
 * inputSchema is derived from zod, never hand-written.
 *
 * One zod schema per tool is the single source. The catalogue advertises
 * the schema derived from it (`zodSchemaToJsonSchema`, which wraps zod
 * v4's native `z.toJSONSchema`); the hand-written `jsonSchema` literals
 * are deleted. These pins fail the build if:
 *
 *  1. any registered tool still carries a hand-written `jsonSchema`;
 *  2. the advertised `inputSchema` differs from the zod-derived schema
 *     for any tool;
 *  3. a derived schema is not an object schema (the MCP `inputSchema`
 *     contract);
 *  4. the `jsonSchema` token survives anywhere in the tool definitions
 *     (a leftover literal is dead code that can drift again).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PLATFORM_MCP_TOOLS, platformMcpToolDefinitions } from "../src/mcps/openaimp/commands";
import { zodSchemaToJsonSchema } from "../src/api/commercialSchemas";

describe("mcp inputSchema derived 7055 — one zod schema, generated inputSchema", () => {
  it("no registered tool carries a hand-written jsonSchema", () => {
    const offenders = PLATFORM_MCP_TOOLS
      .filter((tool) => "jsonSchema" in tool)
      .map((tool) => tool.name);
    expect(offenders).toEqual([]);
  });

  it("advertised inputSchema equals the zod-derived schema for every tool", () => {
    const defs = new Map(
      platformMcpToolDefinitions().map((d) => [d.name, d.inputSchema]),
    );
    const mismatches: string[] = [];
    for (const tool of PLATFORM_MCP_TOOLS) {
      const derived = zodSchemaToJsonSchema(tool.zodSchema);
      try {
        expect(defs.get(tool.name)).toEqual(derived);
      } catch {
        mismatches.push(tool.name);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("every derived inputSchema is an object schema with properties", () => {
    for (const tool of PLATFORM_MCP_TOOLS) {
      const derived = zodSchemaToJsonSchema(tool.zodSchema) as Record<
        string,
        unknown
      >;
      expect(derived.type).toBe("object");
      expect(derived.properties).toBeDefined();
    }
  });

  it("the jsonSchema token survives nowhere in the tool definitions", () => {
    const files = readdirSync(join(__dirname, "../src/mcps/openaimp"))
      .filter((f) => f.endsWith(".ts"))
      .map((f) => join(__dirname, "../src/mcps/openaimp", f));
    files.push(join(__dirname, "../src/services/platformDomainCommands.ts"));
    const hits: string[] = [];
    for (const file of files) {
      if (readFileSync(file, "utf8").includes("jsonSchema")) hits.push(file);
    }
    expect(hits).toEqual([]);
  });
});
