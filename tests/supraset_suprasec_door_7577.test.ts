/**
 * #7577 — SupraSet + SupraSec doors: catalogue, barrel/alias,
 * API + MCP surfaces share one field-level zod schema per surface.
 * Source-shape pins plus port behaviour (login scoping, HITL
 * default, kill-switch refusal). CI-verified; connector route.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  SUPRASET_API_ENDPOINTS,
  SUPRASET_MCP_TOOLS,
  SUPRASET_REGISTRY_ENTRY,
  SupraSetDoorCatalogueSchema,
  supraSetDoorCatalogue,
} from "@supra/set";
import {
  SUPRASEC_API_ENDPOINTS,
  SUPRASEC_MCP_TOOLS,
  SUPRASEC_REGISTRY_ENTRY,
  SupraSecDoorCatalogueSchema,
  supraSecDoorCatalogue,
} from "@supra/sec";
import {
  loginSettingsPort,
  readLoginSetting,
  writeLoginSetting,
  type AsyncSettingsPort,
} from "@supra/set";
import { getReportDispatchHitlD1, setReportDispatchHitlD1 } from "@supra/set";
import { IdpProfileConfigWriteSchema } from "../src/supra/suprasec/config/idpSchemas";
import { GovernedHaltWriteSchema } from "../src/supra/suprasec/config/governanceSchemas";
import { ManagedSettingWriteSchema } from "@supra/set";

function memoryPort(): AsyncSettingsPort & { rows: Map<string, string> } {
  const rows = new Map<string, string>();
  return {
    rows,
    get: async (key) => rows.get(key) ?? null,
    set: async (key, value) => {
      rows.set(key, value);
    },
    has: async (key) => rows.has(key),
    delete: async (key) => rows.delete(key),
  };
}

describe("supraset door (#7577)", () => {
  it("catalogue parses against the one schema, both surfaces", () => {
    const cat = supraSetDoorCatalogue();
    expect(SupraSetDoorCatalogueSchema.parse(cat)).toEqual(cat);
    expect(cat.surfaces).toEqual(["api", "mcp"]);
    expect(cat.apiEndpoints).toEqual([...SUPRASET_API_ENDPOINTS]);
    expect(cat.mcpTools).toEqual([...SUPRASET_MCP_TOOLS]);
    expect(cat.apiEndpoints).toHaveLength(12);
    expect(cat.mcpTools).toHaveLength(12);
  });
  it("registry entry names alias + barrel module", () => {
    expect(SUPRASET_REGISTRY_ENTRY.alias).toBe("@supra/set");
    expect(SUPRASET_REGISTRY_ENTRY.module).toBe("src/supra/supraset/index.ts");
    expect(readFileSync("tsconfig.json", "utf8")).toContain('"@supra/set"');
    expect(readFileSync("vite.config.ts", "utf8")).toContain('"@supra/set"');
  });
  it("both surfaces registered", () => {
    expect(readFileSync("src/api/v2/app.ts", "utf8")).toContain("registerV2SupraSetRoutes(app)");
    const server = readFileSync("src/mcps/v2/server.ts", "utf8");
    // #7829: metadata + registration generated from operations, no literals.
    expect(server).toContain("SUPRASET_MCP_TOOL_METADATA");
    expect(server).toContain("registerSupraSetMcpTools(server, env, caller)");
    const ops = readFileSync("src/supra/supraset/doorCatalogue.ts", "utf8");
    for (const tool of SUPRASET_MCP_TOOLS) expect(ops).toContain(`name: "${tool}"`);
  });
  it("login-scoped keys never collide across logins", async () => {
    const port = memoryPort();
    await writeLoginSetting(port, "alice", "stock_copilot:cadence", "daily");
    await writeLoginSetting(port, "bob", "stock_copilot:cadence", "weekly");
    expect(await readLoginSetting(port, "alice", "stock_copilot:cadence")).toBe("daily");
    expect(await readLoginSetting(port, "bob", "stock_copilot:cadence")).toBe("weekly");
    expect([...port.rows.keys()].sort()).toEqual([
      "login:alice:stock_copilot:cadence",
      "login:bob:stock_copilot:cadence",
    ]);
    expect(await loginSettingsPort(port, "alice").get("stock_copilot:cadence")).toBe("daily");
  });
  it("HITL default ON; only explicit off disables", async () => {
    const port = memoryPort();
    expect(await getReportDispatchHitlD1(port)).toBe(true);
    await setReportDispatchHitlD1(port, false);
    expect(await getReportDispatchHitlD1(port)).toBe(false);
  });
  it("managed-setting write schema is field-level and strict (supravia-SW-2)", () => {
    expect(ManagedSettingWriteSchema.parse({ key: "report_dispatch_hitl", value: "1" }).scope).toBe(
      "global",
    );
    expect(() => ManagedSettingWriteSchema.parse({ key: "Bad Key", value: "1" })).toThrow();
    expect(() => ManagedSettingWriteSchema.parse({ key: "a:b", value: "1", extra: 1 })).toThrow();
    // Generic managed-setting door does not collide with the COO
    // SupraSet family door (/api/v2/set/settings/{family}, #7629).
    expect(SUPRASET_API_ENDPOINTS).toContain("GET /api/v2/set/managed-settings/{key}");
    expect(SUPRASET_API_ENDPOINTS).toContain("POST /api/v2/set/managed-settings");
    expect(SUPRASET_API_ENDPOINTS).not.toContain("GET /api/v2/set/settings/{key}");
  });
});

describe("suprasec door (#7577)", () => {
  it("catalogue parses against the one schema, both surfaces", () => {
    const cat = supraSecDoorCatalogue();
    expect(SupraSecDoorCatalogueSchema.parse(cat)).toEqual(cat);
    expect(cat.surfaces).toEqual(["api", "mcp"]);
    expect(cat.apiEndpoints).toEqual([...SUPRASEC_API_ENDPOINTS]);
    expect(cat.mcpTools).toEqual([...SUPRASEC_MCP_TOOLS]);
    expect(cat.apiEndpoints).toHaveLength(70); // #7877 registry completion
    expect(cat.mcpTools).toHaveLength(70);
  });
  it("registry entry names alias + barrel module", () => {
    expect(SUPRASEC_REGISTRY_ENTRY.alias).toBe("@supra/sec");
    expect(SUPRASEC_REGISTRY_ENTRY.module).toBe("src/supra/suprasec/index.ts");
    expect(readFileSync("tsconfig.json", "utf8")).toContain('"@supra/sec"');
    expect(readFileSync("vite.config.ts", "utf8")).toContain('"@supra/sec"');
  });
  it("both surfaces registered", () => {
    expect(readFileSync("src/api/v2/app.ts", "utf8")).toContain("registerV2SupraSecRoutes(app)");
    const server = readFileSync("src/mcps/v2/server.ts", "utf8");
    // sec_* metadata is derived from the operations registry (#7780
    // rename-without-effect), never hand-listed literals.
    expect(server).toContain("...SUPRASEC_MCP_TOOL_METADATA");
    for (const tool of SUPRASEC_MCP_TOOLS) expect(server).not.toContain(`"${tool}"`);
  });
  it("IdP write schema: retentionDays 0 allowed, negative/unknown refused", () => {
    expect(
      IdpProfileConfigWriteSchema.parse({
        storeAll: true,
        excludedAttributes: [],
        retentionDays: 0,
      }).retentionDays,
    ).toBe(0);
    expect(() =>
      IdpProfileConfigWriteSchema.parse({
        storeAll: true,
        excludedAttributes: [],
        retentionDays: -1,
      }),
    ).toThrow();
    expect(() =>
      IdpProfileConfigWriteSchema.parse({
        storeAll: true,
        excludedAttributes: [],
        retentionDays: 1,
        extra: 1,
      }),
    ).toThrow();
  });
  it("governed-halt write schema defaults scope global", () => {
    expect(GovernedHaltWriteSchema.parse({ state: "halted", setBy: "op", reason: "r" }).scope).toBe(
      "global",
    );
    expect(() =>
      GovernedHaltWriteSchema.parse({ state: "paused", setBy: "op", reason: "r" }),
    ).toThrow();
    expect(() =>
      GovernedHaltWriteSchema.parse({ state: "halted", setBy: "op", reason: "r", extra: 1 }),
    ).toThrow();
  });
});

describe("orchestrator settings estate moved (#7577 (g))", () => {
  it("moved modules are gone from src; originals archived path-mirrored (#8128 6c-0)", () => {
    expect(existsSync("src/agents/orchestrator/researchConfigDoor.ts")).toBe(false);
    expect(existsSync("src/agents/orchestrator/idpProfileConfig.ts")).toBe(false);
    expect(existsSync("src/agents/orchestrator/governanceSeed.ts")).toBe(false);
    expect(existsSync("src/agents/orchestrator/settingsWebhook.ts")).toBe(false);
    expect(existsSync("src/agents/settingsWebhookNotify.ts")).toBe(false);
    // §22: moved modules retire by deprecation rename, then archive
    // path-mirrored out of the agent folder (#8128 6c-0).
    for (const name of [
      "settingsWebhook",
      "researchConfigDoor",
      "idpProfileConfig",
      "governanceSeed",
      "pipelinePolicySettings",
    ]) {
      expect(existsSync(`src/agents/orchestrator/${name}.deprecated.ts`)).toBe(false);
      expect(existsSync(`archive/src/agents/orchestrator/${name}.deprecated.ts`)).toBe(true);
    }
    expect(existsSync("src/agents/orchestrator/pipelinePolicySettings.ts")).toBe(false);
  });
});
