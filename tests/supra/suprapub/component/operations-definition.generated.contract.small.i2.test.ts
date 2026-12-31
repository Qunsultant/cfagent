/**
 * Generated mirrored contract (#8741): cases generated from
 * SUPRAPUB_DOOR_DEFINITIONS — every SupraPub operation is the
 * one CFO/CTO definition (defineOperation schema/permission/service,
 * frozen, retired spellings absent), SupraSec static scopes
 * derive from the same access declaration, and the derived
 * projection/catalogue/metadata cannot drift. Retires flat
 * tests/suprapub_door_registry_7647.test.ts title-preserved
 * (archived path-mirrored).
 */
import { readFileSync, existsSync as existsSync7827 } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  SUPRAPUB_DOOR_DEFINITIONS,
  SUPRAPUB_DOOR_OPERATIONS,
  SUPRAPUB_GENERATED_DEFINITIONS,
  SUPRAPUB_MCP_TOOL_METADATA,
  registerSupraPubMcpTools,
  supraPubDoorCatalogue,
} from "../../../../src/supra/suprapub/doors/operations";
import { SUPRAPUB_OPERATION_ACCESS } from "../../../../src/supra/suprapub/core/operationAccess";
import { resolveToolScope } from "../../../../src/supra/suprasec/core/authz/mcpPermissionPorts";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";

/**
 * Generated mirrored contract (#8741): cases generated from
 * SUPRAPUB_DOOR_DEFINITIONS — every SupraPub operation is the
 * one CFO/CTO definition (defineDoor schema/permission/service,
 * frozen, retired spellings absent), SupraSec static scopes
 * derive from the same access declaration, and the derived
 * projection/catalogue/metadata cannot drift. Retires flat
 * tests/suprapub_door_registry_7647.test.ts title-preserved
 * (archived path-mirrored).
 */

describe("suprapub one definition (#8741)", () => {
  it.each(SUPRAPUB_DOOR_DEFINITIONS.map((d) => [d.mcpName, d] as const))(
    "%s is a frozen defineOperation definition (schema/permission/service)",
    (_name, definition) => {
      expect(Object.isFrozen(definition)).toBe(true);
      expect(definition.capability).toBe("suprapub");
      expect(definition.slug).toBe("pub");
      expect(definition.operationId).toBe(`api_pub_${definition.operation}`);
      expect(definition.mcpName).toBe(`mcp_pub_${definition.operation}`);
      expect(definition.schema.input).toBeDefined();
      expect(definition.schema.output).toBeDefined();
      expect(definition.permission).toMatchObject({
        scope: SUPRAPUB_OPERATION_ACCESS[definition.operation].scope,
        mode: "session",
        hitl: SUPRAPUB_OPERATION_ACCESS[definition.operation].hitl,
      });
      expect(definition.service.name).toMatch(/^suprapub\./);
      expect(typeof definition.service.execute).toBe("function");
      expect(definition.execution).toBe("sync");
      expect(definition.audit.event).toBe(definition.mcpName);
      // Retired parallel spellings are not declared fields.
      const declared = definition as unknown as Record<string, unknown>;
      expect(declared.name).toBeUndefined();
      expect(declared.featureFlag).toBeUndefined();
      expect(declared.ingressPath).toBeUndefined();
      // SupraSec static scope derives from the same access
      // declaration — the gate cannot drift from the definition.
      expect(resolveToolScope(definition.mcpName)).toBe(
        SUPRAPUB_OPERATION_ACCESS[definition.operation].scope,
      );
    },
  );

  it("MCP registration registers every definition through registerMcpOperations", () => {
    const registered: string[] = [];
    const server = {
      registerTool: (name: string) => registered.push(name),
    };
    registerSupraPubMcpTools(
      server as never,
      {},
      {
        userLogin: "operator",
        principalKind: "session",
      },
    );
    expect(registered).toEqual(SUPRAPUB_DOOR_DEFINITIONS.map((d) => d.mcpName));
  });

  it("generated definitions are the definitions, not a projection", () => {
    expect(SUPRAPUB_GENERATED_DEFINITIONS).toBe(SUPRAPUB_DOOR_DEFINITIONS);
    expect(SUPRAPUB_DOOR_OPERATIONS.map((op) => op.definition)).toEqual([
      ...SUPRAPUB_DOOR_DEFINITIONS,
    ]);
  });

  it("no hand-registered pub_* tool or metadata in the MCP server", () => {
    const server = readFileSync("src/mcps/v2/server.ts", "utf8");
    expect(server).not.toMatch(/"pub_[a-z_]+"/);
    expect(server).toContain("registerSupraPubMcpTools(server, env, caller)");
    expect(server).toContain("...SUPRAPUB_MCP_TOOL_METADATA");
    const operations = readFileSync("src/supra/suprapub/doors/operations.ts", "utf8");
    expect(operations).not.toContain(".registerTool(");
    expect(operations).toContain("registerMcpOperations(");
    expect(operations).toContain("defineOperation<");
  });

  it("no hand-written pub route in the REST routes file", () => {
    const routes = readFileSync("src/api/v2/routes/suprapubRoutes.ts", "utf8");
    expect(routes).not.toMatch(/\/api\/v2\/pub\//);
    expect(routes).toContain("SUPRAPUB_DOOR_OPERATIONS");
  });

  it("catalogue is derived from the registry (api + mcp per op)", () => {
    const catalogue = supraPubDoorCatalogue();
    for (const op of SUPRAPUB_DOOR_OPERATIONS) {
      expect(catalogue.doors).toContainEqual({
        name: op.name,
        surface: "api",
        path: op.path,
        description: op.description,
      });
      expect(catalogue.doors).toContainEqual({
        name: op.name,
        surface: "mcp",
        path: "/mcp/v2",
        description: op.description,
      });
      expect(op.name).toMatch(/^mcp_pub_[a-z_]+$/);
      expect(op.path).toMatch(/^\/api\/v2\/pub\//);
    }
    expect(SUPRAPUB_MCP_TOOL_METADATA.map((m) => m.name)).toEqual(
      SUPRAPUB_DOOR_OPERATIONS.map((op) => op.name),
    );
  });

  it("every operation input schema is strict", () => {
    for (const op of SUPRAPUB_DOOR_OPERATIONS) {
      expect(() => op.inputSchema.parse({ unexpected: true })).toThrow();
    }
  });

  it("tekhub internal door is internal-only; composition route carries auth", () => {
    const compose = readFileSync("docker-compose.yml", "utf8");
    const tekhub = compose.split(/\n  tekhub:\n/)[1]?.split(/\n  [a-z-]+:\n/)[0] ?? "";
    expect(tekhub).not.toMatch(/\n    ports:/);
    const wrangler = readFileSync("wrangler.tekhub.jsonc", "utf8");
    expect(wrangler).toContain('"workers_dev": false');
    expect(wrangler).not.toContain('"routes"');
    const composition = readFileSync("src/api/v2/routes/platformRoutes.ts", "utf8");
    expect(composition).toContain('c.get("caller")');
    expect(composition).toContain("401");
    expect(supraPubDoorCatalogue().channels).toContain("social");
  });

  it("send operation is in the registry as a write POST door (#7858)", async () => {
    const op = SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === "mcp_pub_send");
    expect(op?.path).toBe("/api/v2/pub/send");
    expect(op?.method).toBe("post");
    expect(op?.scope).toBe("mcp:write");
    const output = op?.outputSchema.parse(
      await op.handler({}, { channel: "slack", text: "hi", deliveryKey: "k1" }),
    ) as { ok: boolean; status: string; error?: string };
    expect(output.ok).toBe(false);
    expect(output.status).toBe("failed");
    expect(output.error).toMatch(/unauthenticated/);
    expect(SUPRAPUB_MCP_TOOL_METADATA.find((m) => m.name === "mcp_pub_send")?.scope).toBe(
      "mcp:write",
    );
  });

  it("social operation is in the registry with descriptor handler", async () => {
    const op = SUPRAPUB_DOOR_OPERATIONS.find((o) => o.name === "mcp_pub_social_channel");
    expect(op?.path).toBe("/api/v2/pub/social");
    const output = op?.outputSchema.parse(await op.handler({}, {})) as {
      channel: string;
      platforms: unknown[];
    };
    expect(output.channel).toBe("social");
    expect(output.platforms).toHaveLength(5);
  });
});

describe("suprapub seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "suprapub");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});

// Capability residency (#7665): suprapub consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("suprapub capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = [
      "src/supra/suprapub/adapters/channelRecipientVerification.ts",
      "src/supra/suprapub/adapters/cloudflareEmailSender.ts",
      "src/supra/suprapub/adapters/deliverJobRun.ts",
      "src/supra/suprapub/adapters/deliverJobs.ts",
      "src/supra/suprapub/adapters/followupChainServices.ts",
      "src/supra/suprapub/adapters/lifecycleEmail.ts",
      "src/supra/suprapub/adapters/optionsRunEmail.ts",
      "src/supra/suprapub/adapters/orderExecutionNotifier.ts",
      "src/supra/suprapub/adapters/reportDispatch.ts",
      "src/supra/suprapub/adapters/researchDelivery.ts",
      "src/supra/suprapub/adapters/screenerDigest.ts",
      "src/supra/suprapub/adapters/screenerFollowupDelivery.ts",
      "src/supra/suprapub/adapters/screenerPublishers.ts",
      "src/supra/suprapub/adapters/screenerSlackDelivery.ts",
      "src/supra/suprapub/adapters/socialDelivery.ts",
      "src/supra/suprapub/adapters/tradingWebhooks.ts",
      "src/supra/suprapub/adapters/userEmailDestination.ts",
      "src/supra/suprapub/adapters/workflowScreenDelivery.ts",
    ];
    expectResidency7665(consumers.length).toBeGreaterThan(0);
    for (const file of consumers) {
      const text = readResidencyFile7665(file, "utf8");
      expectResidency7665(
        /supra(obs|pri|brk)\//.test(text) || /@supra\/(obs|pri|brk)/.test(text),
        file,
      ).toBe(true);
      expectResidency7665(text.includes("src/observability/"), file).toBe(false);
      expectResidency7665(text.includes("src/telemetry/"), file).toBe(false);
      expectResidency7665(text.includes("src/privacy/"), file).toBe(false);
      expectResidency7665(text.includes("src/breakers/"), file).toBe(false);
    }
  });
});
