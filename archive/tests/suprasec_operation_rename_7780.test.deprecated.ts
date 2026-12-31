// @deprecated superseded-by: tests/suprasec_operation_rename_7780.test.ts (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
/**
 * #7780 — rename without consumer effect (owner directive
 * 2026-12-16): one operation definition per operation, immutable
 * operationId as the consumer binding, mutable name label, API
 * gateway name + MCP tool name both derived from the one name in
 * the CFO naming standard (owner approved 2026-12-16):
 * `api_<slug>_<operation>` / `mcp_<slug>_<operation>` — identical
 * remainder, underscore separator. Direct service handler (MCP
 * never wraps HTTP), no aliases.
 *
 * Rename simulation: change the name fixture; derived API + MCP
 * names change together while operationId, schema and handler are
 * unchanged — so a consumer bound by operationId needs no source
 * change. Platform-wide mechanism: CTO #7843 / SupraVia #7845
 * (not landed); this registry is shaped to consume it.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  SUPRASEC_API_ENDPOINTS,
  SUPRASEC_API_NAMES,
  SUPRASEC_GATEWAY_OPERATIONS,
  SUPRASEC_MCP_TOOLS,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
  deriveSupraSecMcpToolName,
  renameSupraSecOperation,
  supraSecApiName,
  supraSecApiPath,
  supraSecGatewayCatalogue,
  supraSecMcpToolName,
  supraSecOperation,
} from "../src/supra/suprasec/gateway/operations";

describe("suprasec operation registry (#7780 rename-without-effect)", () => {
  it("CFO standard: api_sec_<operation> / mcp_sec_<operation>, identical remainder", () => {
    // #7877: 70 registered operations; the five service
    // operations keep their exact endpoints/names, first.
    expect(SUPRASEC_API_ENDPOINTS).toHaveLength(70);
    expect([...SUPRASEC_API_ENDPOINTS].slice(0, 5)).toEqual([
      "GET /api/v2/sec/gateway",
      "GET /api/v2/sec/idp-profile/config",
      "POST /api/v2/sec/idp-profile/config",
      "GET /api/v2/sec/governance/halt",
      "POST /api/v2/sec/governance/halt",
    ]);
    expect([...SUPRASEC_API_NAMES].slice(0, 5)).toEqual([
      "api_sec_gateway_catalogue",
      "api_sec_get_idp_profile_config",
      "api_sec_write_idp_profile_config",
      "api_sec_get_governed_halt",
      "api_sec_write_governed_halt",
    ]);
    expect([...SUPRASEC_MCP_TOOLS].slice(0, 5)).toEqual([
      "mcp_sec_gateway_catalogue",
      "mcp_sec_get_idp_profile_config",
      "mcp_sec_write_idp_profile_config",
      "mcp_sec_get_governed_halt",
      "mcp_sec_write_governed_halt",
    ]);
    // Parity pin: identical remainder, only the gateway prefix differs.
    for (const op of SUPRASEC_GATEWAY_OPERATIONS) {
      const apiName = deriveSupraSecApiName(op.name);
      const mcpName = deriveSupraSecMcpToolName(op.name);
      expect(apiName.startsWith("api_sec_")).toBe(true);
      expect(mcpName.startsWith("mcp_sec_")).toBe(true);
      expect(apiName.slice("api_".length)).toBe(mcpName.slice("mcp_".length));
      expect(apiName).not.toContain(".");
      expect(mcpName).not.toContain(".");
    }
    const catalogue = supraSecGatewayCatalogue();
    expect(catalogue.operations.map((op) => op.apiName)).toEqual([
      ...SUPRASEC_API_NAMES,
    ]);
    expect(catalogue.operations.map((op) => op.mcpToolName)).toEqual([
      ...SUPRASEC_MCP_TOOLS,
    ]);
  });

  it("operationIds are unique and consumers bind by operationId", () => {
    const ids = SUPRASEC_GATEWAY_OPERATIONS.map((op) => op.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const op of SUPRASEC_GATEWAY_OPERATIONS) {
      expect(supraSecOperation(op.operationId)).toBe(op);
      expect(supraSecApiPath(op.operationId)).toBe(
        deriveSupraSecApiPath(op.name),
      );
      expect(supraSecApiName(op.operationId)).toBe(
        deriveSupraSecApiName(op.name),
      );
      expect(supraSecMcpToolName(op.operationId)).toBe(
        deriveSupraSecMcpToolName(op.name),
      );
    }
    const catalogue = supraSecGatewayCatalogue();
    expect(catalogue.operations.map((op) => op.operationId)).toEqual(ids);
  });

  it("rename simulation: name change moves API + MCP together, identity unchanged", () => {
    const op = supraSecOperation("suprasec:op:governed-halt-read")!;
    const renamed = renameSupraSecOperation(op, "kill-switch/state.get");
    // Consumer binding, schema and handler are the same objects.
    expect(renamed.operationId).toBe(op.operationId);
    expect(renamed.inputSchema).toBe(op.inputSchema);
    expect(renamed.outputSchema).toBe(op.outputSchema);
    expect(renamed.handler).toBe(op.handler);
    expect(renamed.method).toBe(op.method);
    expect(renamed.access).toBe(op.access);
    // Both derived names change together from the one new name.
    expect(deriveSupraSecApiPath(renamed.name)).toBe(
      "/api/v2/sec/kill-switch/state",
    );
    expect(deriveSupraSecApiName(renamed.name)).toBe(
      "api_sec_get_kill_switch_state",
    );
    expect(deriveSupraSecMcpToolName(renamed.name)).toBe(
      "mcp_sec_get_kill_switch_state",
    );
    // Identical remainder after the rename too.
    expect(deriveSupraSecApiName(renamed.name).slice(4)).toBe(
      deriveSupraSecMcpToolName(renamed.name).slice(4),
    );
    expect(deriveSupraSecApiPath(renamed.name)).not.toBe(
      deriveSupraSecApiPath(op.name),
    );
    expect(deriveSupraSecMcpToolName(renamed.name)).not.toBe(
      deriveSupraSecMcpToolName(op.name),
    );
  });

  it("no literal sec path/tool name outside the registry derivation", () => {
    for (const file of [
      "src/supra/suprasec/gateway/securitySettingsRoutes.ts",
      "src/supra/suprasec/mcp/securitySettingsTools.ts",
      "src/supra/suprasec/gateway/operations.ts",
      "src/mcps/v2/server.ts",
    ]) {
      const source = readFileSync(file, "utf8");
      for (const tool of [...SUPRASEC_MCP_TOOLS, ...SUPRASEC_API_NAMES]) {
        expect(source, `${file} must not hand-list ${tool}`).not.toContain(
          `"${tool}"`,
        );
      }
      expect(source).not.toContain('"/api/v2/sec/gateway"');
      expect(source).not.toContain('"/api/v2/sec/idp-profile/config"');
      expect(source).not.toContain('"/api/v2/sec/governance/halt"');
    }
    // Both surfaces generate from the registry and call the handler.
    expect(
      readFileSync("src/supra/suprasec/gateway/securitySettingsRoutes.ts", "utf8"),
    ).toContain("SUPRASEC_GATEWAY_OPERATIONS");
    expect(
      readFileSync("src/supra/suprasec/mcp/securitySettingsTools.ts", "utf8"),
    ).toContain("op.handler(env");
    expect(readFileSync("src/mcps/v2/server.ts", "utf8")).toContain(
      "...SUPRASEC_MCP_TOOL_METADATA",
    );
  });
});
