/**
 * Generated mirrored contract (#8621): cases generated from the
 * defineOperation validation matrix (#7800 import-cycle hardening) —
 * declaration validation is identical under every import order.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineOperation } from "../../../../src/supra/supravia/gateway/defineOperation";
import { existsSync as existsSync7827, readFileSync } from "node:fs";
import { join } from "node:path";
import { SCREENER_DOOR_DEFINITIONS, SCREENER_OPERATIONS } from "../../../../src/supra/suprares/doors/screenerRoutes";
import { SCREENER_OPERATION_NAMES } from "../../../../src/supra/suprares/doors/screenerNames";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";

const base = {
  capability: "supradoc",
  slug: "doc",
  operation: "generate_report_asset",
  apiName: "api_doc_generate_report_asset",
  mcpName: "mcp_doc_generate_report_asset",
  method: "post",
  path: "/api/v2/supradoc/generate",
  description: "Generate a report asset",
  schema: { input: { tool: z.object({}) }, output: z.object({}) },
  source: "supradoc/doors/schema.ts:SUPRADOC_OPERATIONS",
  permission: { scope: "mcp:write", mode: "session", hitl: "none" },
  execution: "sync",
  audit: { event: "supradoc.generate" },
  service: { name: "supradoc.generate_report_asset", execute: async () => ({}) },
} as never;

describe("defineOperation generated contract (#7800/#8621)", () => {
  it("accepts a conforming declaration", () => {
    expect(defineOperation(base)).toBeTruthy();
  });
  it.each([
    ["slug", "Bad Slug"],
    ["operation", "Bad-Operation"],
    ["execution", "later"],
  ] as const)("rejects bad %s", (field, value) => {
    expect(() => defineOperation({ ...(base as object), [field]: value } as never)).toThrow();
  });
  it.each([
    ["apiName", "generate_report_asset"],
    ["mcpName", "generate_report_asset"],
    ["apiName", "api_doc_other"],
    ["mcpName", "mcp_pay_generate_report_asset"],
  ] as const)("rejects non-canonical %s (no grandfathered names)", (field, value) => {
    expect(() => defineOperation({ ...(base as object), [field]: value } as never)).toThrow(
      /no grandfathered names/,
    );
  });
  it("rejects bad permission.hitl", () => {
    expect(() =>
      defineOperation({
        ...(base as object),
        permission: { scope: "mcp:write", mode: "session", hitl: "sometimes" },
      } as never),
    ).toThrow();
  });
});

/**
 * Generated mirrored contract (#8578 slice 1): cases generated
 * from the one definition registry (SCREENER_DOOR_DEFINITIONS).
 * #8578 slice 1 — one operation definition: defineOperation carries
 * schema + permission + named service + immutable generated
 * operationId; the 13 screener operations are declared through
 * it (no parallel ScreenerOperation definition shape, no second
 * hand-written MCP input except the screen_run tool envelope
 * declared inside the same definition).
 */

const probe = () =>
  defineOperation({
    capability: "suprares",
    slug: "screener",
    operation: "probe_read",
    method: "get",
    path: "/api/v2/screener/probes",
    description: "Probe",
    schema: {
      input: { query: z.strictObject({ limit: z.string().optional() }) },
      output: z.strictObject({ ok: z.boolean() }),
    },
    permission: {
      scope: "mcp:read",
      mode: "session",
      hitl: "none",
      persona: "consumer",
      audience: ["session"],
    },
    service: { name: "screenerService.probe", execute: async () => ({ ok: true }) },
    execution: "sync",
    audit: { event: "api_screener_probe_read" },
    source:
      "tests/supra/supravia/component/one-definition-screener.generated.contract.small.i2.test.ts:probe",
  });

describe("one definition (#8578)", () => {
  it("generates immutable operationId/apiName/mcpName from slug+operation", () => {
    const door = probe();
    expect(door.operationId).toBe("api_screener_probe_read");
    expect(door.apiName).toBe("api_screener_probe_read");
    expect(door.mcpName).toBe("mcp_screener_probe_read");
    expect(Object.isFrozen(door)).toBe(true);
    expect(Object.isFrozen(door.schema)).toBe(true);
    expect(Object.isFrozen(door.schema.input)).toBe(true);
    expect(Object.isFrozen(door.permission)).toBe(true);
    expect(Object.isFrozen(door.service)).toBe(true);
    expect(() => {
      (door as { operationId: string }).operationId = "api_hacked";
    }).toThrow();
    expect(door.operationId).toBe("api_screener_probe_read");
  });

  it("derives catalogue scope, auth, hitl, handler and inputSchema from the one definition", () => {
    const door = probe();
    expect(door.scope).toBe("read");
    expect(door.auth).toEqual({ scope: "mcp:read", mode: "session" });
    expect(door.hitl).toBe("none");
    expect(door.handler).toBe(door.service.execute);
    expect(door.inputSchema).toBe(door.schema.input.query);
    expect(door.outputSchema).toBe(door.schema.output);
  });

  it("refuses the retired parallel spellings and a caller-supplied operationId", () => {
    const base = {
      capability: "suprares",
      slug: "screener",
      operation: "probe_read",
      method: "get",
      path: "/api/v2/screener/probes",
      description: "Probe",
      schema: { input: {}, output: z.object({}) },
      permission: { scope: "mcp:read", mode: "session", hitl: "none" },
      service: { name: "svc.probe", execute: async () => ({}) },
      execution: "sync",
      audit: { event: "probe" },
      source: "tests:probe",
    };
    for (const legacy of [
      { inputSchema: z.object({}) },
      { auth: { scope: "mcp:read", mode: "session" } },
      { handler: async () => ({}) },
      { operationId: "api_custom" },
      { mcpInputSchema: z.object({}) },
    ]) {
      expect(() => defineOperation({ ...base, ...legacy } as never)).toThrow(/one definition/);
    }
  });

  it("refuses missing permission/service/schema with no defaults", () => {
    const door = probe() as unknown as Record<string, unknown>;
    for (const field of ["permission", "service", "schema"]) {
      const { [field]: _dropped, ...rest } = door;
      expect(() => defineOperation(rest as never)).toThrow();
    }
  });

  it("screener 13 are defineOperation definitions; operations view derives from them", () => {
    expect(SCREENER_DOOR_DEFINITIONS).toHaveLength(13);
    expect(SCREENER_OPERATIONS).toHaveLength(13);
    for (const [i, def] of SCREENER_DOOR_DEFINITIONS.entries()) {
      const name = SCREENER_OPERATION_NAMES[i];
      expect(def.operationId).toBe(`api_${name}`);
      expect(def.mcpName).toBe(`mcp_${name}`);
      expect(def.capability).toBe("suprares");
      expect(def.slug).toBe("screener");
      expect(def.service.name).toMatch(/^screenerService\./);
      expect(def.schema.output).toBeTruthy();
      expect(def.permission.persona).toBeTruthy();
      expect(def.permission.audience?.length).toBeGreaterThan(0);
      expect(Object.isFrozen(def)).toBe(true);
      const op = SCREENER_OPERATIONS[i];
      expect(op.id).toBe(def.operationId);
      expect(op.mcpTool).toBe(def.mcpName);
      expect(op.path).toBe(def.path);
      expect(op.method).toBe(def.method);
      expect(op.access.scope).toBe("scope" in def.permission ? def.permission.scope : undefined);
      expect(op.access.persona).toBe(def.permission.persona);
      expect(op.responseSchema).toBe(def.schema.output);
    }
    // tasks ledger stays tenant-minimum (never widened by migration)
    const tasks = SCREENER_DOOR_DEFINITIONS.find(
      (d) => d.operationId === "api_screener_tasks_list",
    );
    expect(tasks?.permission.persona).toBe("tenant");
  });

  it("no parallel screener definition shape remains in screenerRoutes", () => {
    const src = readFileSync(
      join(process.cwd(), "src/supra/suprares/core/screenerOperations.ts"),
      "utf8",
    );
    expect(src).not.toContain("ScreenerOperationDef");
    expect(src).not.toContain("SCREENER_OPERATION_DEFS");
    expect(src).toContain("defineOperation<");
  });
});

describe("supravia seeding conformance (#7827)", () => {
  it("no seed home and no seed-index entry (one seeding place)", () => {
    expect(SEED_INDEX_7827.some((e) => e.owner === "supravia")).toBe(false);
    expect(existsSync7827("src/supra/supravia/seeds/index.ts")).toBe(false);
  });
});
