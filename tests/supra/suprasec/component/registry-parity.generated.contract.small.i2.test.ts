import { describe, expect, it } from "vitest";
import { readFileSync, existsSync as existsSync7827 } from "node:fs";
import {
  SUPRASEC_API_ENDPOINTS,
  SUPRASEC_API_NAMES,
  SUPRASEC_DOOR_OPERATIONS,
  SUPRASEC_EXCLUDED_SEC_ROUTES,
  SUPRASEC_MCP_TOOLS,
  SUPRASEC_MCP_TOOL_METADATA,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
  deriveSupraSecMcpToolName,
  renameSupraSecOperation,
  supraSecDoorCatalogue,
} from "../../../../src/supra/suprasec/doors/operations";
import { carryResolvedCaller } from "../../../../src/supra/suprasec/doors/callerCarrier";
import { resolveApiCaller } from "../../../../src/supra/suprasec/doors/resolveApiCaller";
import { requireAuth } from "../../../../src/supra/suprasec/doors/auth";
import type { Env } from "../../../../src/types";
import { resolveToolScope } from "../../../../src/supra/suprasec/core/authz/mcpPermissionPorts";
import { SUPRAPUB_OPERATION_ACCESS } from "../../../../src/supra/suprapub/core/operationAccess";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";

/**
 * Generated mirrored contract (#8621/#8643): cases generated from
 * the one SupraSec operation registry definitions — retires flat
 * manual tests/suprasec_registry_parity_7877.test.ts on generated
 * equivalence, titles preserved.
 */
/**
 * #7877 — SupraSec registry completion parity pin (under #7666,
 * naming #7843): every /api/v2/sec/* route is a registered
 * operation (immutable operationId, api_sec_/mcp_sec_ identical
 * remainder, one zod schema pair, direct in-process handler) or
 * a named exclusion with reason. Inventory on fresh main
 * 2026-12-17: 72 routes = 70 registered (5 service + 65 route)
 * + 2 deprecated role-grants aliases excluded (#6165).
 */

describe("suprasec registry parity (#7877)", () => {
  it("SupraPub static scopes derive from the one access declaration (#8741)", () => {
    for (const [operation, access] of Object.entries(SUPRAPUB_OPERATION_ACCESS)) {
      expect(resolveToolScope(`pub_${operation}`)).toBe(access.scope);
    }
  });

  it("72 sec routes: 70 registered operations + 2 named exclusions", () => {
    expect(SUPRASEC_DOOR_OPERATIONS).toHaveLength(70);
    expect(SUPRASEC_EXCLUDED_SEC_ROUTES).toHaveLength(2);
    expect(SUPRASEC_DOOR_OPERATIONS.length + SUPRASEC_EXCLUDED_SEC_ROUTES.length).toBe(72);
    for (const excluded of SUPRASEC_EXCLUDED_SEC_ROUTES) {
      expect(excluded.path.startsWith("/api/v2/sec/")).toBe(true);
      expect(excluded.reason.length).toBeGreaterThan(40);
      // Excluded routes are not operations: no catalogue entry.
      expect(SUPRASEC_API_ENDPOINTS).not.toContain(
        `${excluded.method.toUpperCase()} ${excluded.path}`,
      );
    }
    const catalogue = supraSecDoorCatalogue();
    expect(catalogue.operations).toHaveLength(70);
    expect(catalogue.excludedRoutes).toHaveLength(2);
  });

  it("operationIds, names, remainders, endpoints are unique", () => {
    const ids = SUPRASEC_DOOR_OPERATIONS.map((op) => op.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.startsWith("suprasec:op:")).toBe(true);
    expect(new Set(SUPRASEC_API_NAMES).size).toBe(70);
    expect(new Set(SUPRASEC_MCP_TOOLS).size).toBe(70);
    expect(new Set(SUPRASEC_API_ENDPOINTS).size).toBe(70);
    expect(SUPRASEC_MCP_TOOL_METADATA.map((t) => t.name)).toEqual([...SUPRASEC_MCP_TOOLS]);
  });

  it("identical remainder on every operation; one schema pair each", () => {
    for (const op of SUPRASEC_DOOR_OPERATIONS) {
      const apiName = deriveSupraSecApiName(op.name);
      const mcpName = deriveSupraSecMcpToolName(op.name);
      expect(apiName.slice("api_".length)).toBe(mcpName.slice("mcp_".length));
      expect(apiName).toMatch(/^api_sec_[a-z0-9_]+$/);
      expect(mcpName).toMatch(/^mcp_sec_[a-z0-9_]+$/);
      expect(deriveSupraSecApiPath(op.name).startsWith("/api/v2/sec/")).toBe(true);
      expect(op.inputSchema).toBeDefined();
      expect(op.outputSchema).toBeDefined();
      // Exactly one handler binding: service handler xor door ref.
      expect(Boolean(op.handler) !== Boolean(op.handlerRef)).toBe(true);
    }
  });

  it("rename simulation on a route operation moves both doors together", () => {
    const op = SUPRASEC_DOOR_OPERATIONS.find(
      (o) => o.operationId === "suprasec:op:iaaa-membership-grant",
    )!;
    const renamed = renameSupraSecOperation(op, "iaaa/member/grant.grant");
    expect(renamed.operationId).toBe(op.operationId);
    expect(renamed.inputSchema).toBe(op.inputSchema);
    expect(renamed.handlerRef).toBe(op.handlerRef);
    expect(deriveSupraSecApiName(renamed.name)).toBe("api_sec_iaaa_member_grant");
    expect(deriveSupraSecMcpToolName(renamed.name)).toBe("mcp_sec_iaaa_member_grant");
  });

  it("registrars hand-list no sec route; doors generate from registry", () => {
    for (const file of [
      "src/supra/suprasec/doors/iaaaRoutes.ts",
      "src/supra/suprasec/doors/authPublicRoutes.ts",
      "src/supra/suprasec/doors/securitySettingsRoutes.ts",
      "src/supra/suprasec/mcp/securitySettingsTools.ts",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toContain('path: "/api/v2/sec/');
      expect(source, file).toContain("SUPRASEC_DOOR_OPERATIONS");
    }
    // MCP never wraps HTTP: no fetch in the MCP door.
    expect(readFileSync("src/supra/suprasec/mcp/securitySettingsTools.ts", "utf8")).not.toContain(
      "fetch(",
    );
  });

  it("caller carrier is fail-closed for non-HTTP principal kinds", async () => {
    const env = {} as Env;
    const bare = new Request("https://worker.internal/api/v2/sec/iaaa/overview");
    expect(await requireAuth(bare, env)).toBeNull();

    const apiKey = new Request("https://worker.internal/api/v2/sec/admin/service-user/status");
    carryResolvedCaller(apiKey, {
      userLogin: "someone",
      principalKind: "api-key",
      session: null,
    });
    expect(await resolveApiCaller(apiKey, env)).toBeNull();
    expect(await requireAuth(apiKey, env)).toBeNull();

    const sessionReq = new Request("https://worker.internal/api/v2/sec/iaaa/overview");
    const session = { githubLogin: "someone" } as never;
    carryResolvedCaller(sessionReq, {
      userLogin: "someone",
      principalKind: "session",
      session,
    });
    expect(await requireAuth(sessionReq, env)).toBe(session);
    const caller = await resolveApiCaller(sessionReq, env);
    expect(caller?.userLogin).toBe("someone");
    expect(caller?.principalKind).toBe("session");
  });
});

describe("suprasec seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "suprasec");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});

// @generated from operation definitions (#8769) — DO NOT EDIT by hand; regenerate from definitions.
import { describe, expect, it } from "vitest";
import { MCP_SCOPES } from "../../../../src/supra/suprasec/core/authz/mcpPermissionPorts";

describe("suprasec gateway permission (#8769)", () => {
  it("scopes declared once for gateway enforcement", () => {
    expect(MCP_SCOPES.length).toBeGreaterThan(0);
    expect(new Set(MCP_SCOPES).size).toBe(MCP_SCOPES.length);
  });
});
