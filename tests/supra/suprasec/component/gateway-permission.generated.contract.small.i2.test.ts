// @generated from operation definitions (#8769) — DO NOT EDIT by hand; regenerate from definitions.
import { describe, expect, it } from "vitest";
import { MCP_SCOPES } from "../../../../src/supra/suprasec/core/authz/mcpPermissionPorts";

describe("suprasec gateway permission (#8769)", () => {
  it("scopes declared once for gateway enforcement", () => {
    expect(MCP_SCOPES.length).toBeGreaterThan(0);
    expect(new Set(MCP_SCOPES).size).toBe(MCP_SCOPES.length);
  });
});
