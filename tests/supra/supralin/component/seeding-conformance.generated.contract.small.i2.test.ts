/**
 * Generated mirrored suite (#7827 seeding conformance, check (r)):
 * seeding assertion derived from the generated seed index, plus
 * flat manual test tests/supralin_door_7790.test.ts retired into this home
 * title-preserved on generated equivalence.
 */
import { describe, expect, it } from "vitest";
import { existsSync as existsSync7827, readFileSync, existsSync } from "node:fs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";
import {
  SUPRALIN_API_ENDPOINTS,
  SUPRALIN_MCP_TOOLS,
  SUPRALIN_REGISTRY_ENTRY,
  SupraLinAuditEventWriteSchema,
  SupraLinDoorCatalogueSchema,
  SupraLinShardReconcileWriteSchema,
  SupraLinUsageReconcileWriteSchema,
  recordSupraLinAudit,
  reconcileUsageEventsFromD1Source,
  supraLinDoorCatalogue,
} from "@supra/lin";
import type { Env } from "../../../../src/types";

/**
 * #7790 — SupraLin doors: catalogue, barrel/alias, API + MCP
 * surfaces share one field-level strict zod schema per operation;
 * audit door fails closed unbound; moved modules deprecated with
 * zero consumers.
 */

describe("supralin door (#7790)", () => {
  it("catalogue parses against the one schema, both surfaces", () => {
    const cat = supraLinDoorCatalogue();
    expect(SupraLinDoorCatalogueSchema.parse(cat)).toEqual(cat);
    expect(cat.surfaces).toEqual(["api", "mcp"]);
    expect(cat.apiEndpoints).toEqual([...SUPRALIN_API_ENDPOINTS]);
    expect(cat.mcpTools).toEqual([...SUPRALIN_MCP_TOOLS]);
    expect(cat.apiEndpoints).toHaveLength(4);
    expect(cat.mcpTools).toHaveLength(4);
  });

  it("registry entry names alias + barrel module", () => {
    expect(SUPRALIN_REGISTRY_ENTRY.alias).toBe("@supra/lin");
    expect(SUPRALIN_REGISTRY_ENTRY.module).toBe("src/supra/supralin/index.ts");
    expect(readFileSync("tsconfig.json", "utf8")).toContain('"@supra/lin"');
    expect(readFileSync("vite.config.ts", "utf8")).toContain('"@supra/lin"');
  });

  it("both surfaces registered", () => {
    expect(readFileSync("src/api/v2/app.ts", "utf8")).toContain("registerV2SupraLinRoutes(app)");
    const server = readFileSync("src/mcps/v2/server.ts", "utf8");
    // #7829: metadata + registration generated from operations, no literals.
    expect(server).toContain("SUPRALIN_MCP_TOOL_METADATA");
    expect(server).toContain("registerSupraLinMcpTools(server, env, caller)");
    const ops = readFileSync("src/supra/supralin/doorCatalogue.ts", "utf8");
    for (const tool of SUPRALIN_MCP_TOOLS) expect(ops).toContain(`name: "${tool}"`);
  });

  it("operation schemas are field-level strict", () => {
    expect(
      SupraLinAuditEventWriteSchema.safeParse({
        type: "x",
        agent: "orchestrator",
        payload: {},
        bogus: 1,
      }).success,
    ).toBe(false);
    expect(SupraLinUsageReconcileWriteSchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(SupraLinUsageReconcileWriteSchema.safeParse({ limit: 10 }).success).toBe(true);
    expect(
      SupraLinShardReconcileWriteSchema.safeParse({
        tenantId: "t1",
        railsJobs: [
          {
            jobId: "j1",
            status: "completed",
            capability: "screen",
            createdAt: "2026-12-15T00:00:00.000Z",
            updatedAt: "2026-12-15T00:00:00.000Z",
            bogus: true,
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("audit door fails closed when AGENT_DB is unbound", async () => {
    await expect(
      recordSupraLinAudit({} as Env, { sessionId: "s1" }, "test.event", "orchestrator", {}),
    ).rejects.toThrow(/audit store is unavailable/);
  });

  it("usage reconcile from D1 is a named refusal when unbound", async () => {
    const result = await reconcileUsageEventsFromD1Source({});
    expect(result.refused).toMatch(/AGENT_DB unbound/);
    expect(result.checked).toBe(0);
  });

  it("moved modules deprecated by rename, originals gone", () => {
    for (const name of ["usageEventsReconcile", "usageEventsDoors", "shardJobReconcile"]) {
      expect(existsSync(`src/agents/orchestrator/${name}.ts`)).toBe(false);
      expect(existsSync(`archive/src/agents/orchestrator/${name}.deprecated.ts`)).toBe(true);
      expect(existsSync(`src/supra/supralin/core/${name}.ts`)).toBe(true);
    }
    const orch = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
    expect(orch).not.toContain("private async recordAudit");
    expect(orch).toContain('from "@supra/lin"');
  });
});

describe("supralin seeding conformance (#7827)", () => {
  it("no seed home and no seed-index entry (one seeding place)", () => {
    expect(SEED_INDEX_7827.some((e) => e.owner === "supralin")).toBe(false);
    expect(existsSync7827("src/supra/supralin/seeds/index.ts")).toBe(false);
  });
});

describe("supralin catalogue projection naming (#8769)", () => {
  it("canonical target names derive api_lin_/mcp_lin_ from slug+operation", async () => {
    const { projectOperation } =
      await import("../../../../src/supra/suprareg/catalogue/operations");
    const op = projectOperation({
      capability: "supralin",
      slug: "lin",
      operation: "probe_read",
      scope: "mcp:read",
      method: "get",
      path: "/api/v2/lin/probe",
      description: "probe",
      source: "supralin/doorCatalogue.ts:probe",
    });
    expect(op.canonicalApiName).toBe("api_lin_probe_read");
    expect(op.canonicalMcpName).toBe("mcp_lin_probe_read");
    expect(op.apiName).toBe(op.canonicalApiName);
    expect(op.mcpName).toBe(op.canonicalMcpName);
  });
});

// Capability residency (#7665): supralin consumers resolve privacy,
// observability and breaker code from the new SupraPri/SupraObs/
// SupraBrk homes, never the archived pre-home locations.
import { readFileSync as readResidencyFile7665 } from "node:fs";
import {
  describe as describeResidency7665,
  expect as expectResidency7665,
  it as itResidency7665,
} from "vitest";

describeResidency7665("supralin capability residency (#7665)", () => {
  itResidency7665("consumers import from the new capability homes", () => {
    const consumers = [
      "src/supra/supralin/core/usageEventsDoors.ts",
      "src/supra/supralin/core/usageEventsReconcile.ts",
      "src/supra/supralin/doors/auditDoor.ts",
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
